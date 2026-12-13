import {JSQLiteError} from './sqlite-error.ts';
import {KeyInfo} from './comparison.ts';
import {expandAndResolveSelect, NameResolutionError, type ResolvedSource, type ResolvedExpressionBinding} from './resolve.ts';
import {SelectProgramBuilder, emitSelectDestination, openSelectTable, type SelectDest} from './select-program.ts';
import type {LimitRegisters} from './select-bounds.ts';
import type {ExprNode, SelectNode} from './parse.ts';
import type {SchemaGraph} from './schema.ts';
import type {BtreeDatabase} from './btree.ts';
import type {PrivateStateLimits} from './private-state.ts';
import type {Op, ParameterBuilder, Program} from './program.ts';

type Plan=ReturnType<typeof expandAndResolveSelect>;
type Columns={columns:Program['columns']};
type DestinationOwner={builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;destination:SelectDest};
type CompoundSelectOwner=DestinationOwner&{linkedPlan?:Plan;expressionBinding?:ResolvedExpressionBinding;sharedLimit?:LimitRegisters;scalarPrepared?:boolean};
type RowEmitter=(first:number,count:number)=>void;
type CompoundLimit={registers:LimitRegisters|undefined;stops:number[]};
type PositionedBinding={expressionBinding?:ResolvedExpressionBinding;cursorFor?:(source:ResolvedSource)=>number};
type ArmOwner=DestinationOwner&PositionedBinding&{ops:Op[];scalarPrepared?:boolean;compoundLimit?:CompoundLimit};
type CompileArgs=[select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits];
type LegacySimpleCompound={
  (...args:CompileArgs):Program|undefined;
  (...args:[...CompileArgs,CompoundSelectOwner]):Columns|undefined;
};

/** Adapters emit one producer on the supplied builder. In particular they
 * keep expression/AggInfo lookup in the caller and never run a Program. */
interface ArmCompilers {
  selectHasAggregate(select:SelectNode):boolean;
  selectHasWindow(select:SelectNode):boolean;
  flattenOrdinaryDerived(select:SelectNode,schema:SchemaGraph):SelectNode;
  compileOrderedCteUnionAll(...args:CompileArgs):Program|undefined;
  prepareGroupedPhysicalArms(select:SelectNode,schema:SchemaGraph):readonly Plan[]|undefined;
  compileSimpleTableCompound:LegacySimpleCompound;
  retainSelectParameters(select:SelectNode,parameters:ParameterBuilder):void;
  computeLimitRegisters(select:SelectNode,ops:Op[],allocate:()=>number,parameters:ParameterBuilder):LimitRegisters|undefined;
  compileWindowSelectLowering(plan:Plan,encoding:BtreeDatabase['encoding'],database:BtreeDatabase,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,schema:SchemaGraph,recursive:undefined,owner:DestinationOwner):{program:Columns};
  compileDerivedProducer(...args:[...CompileArgs,DestinationOwner&{emitRow:RowEmitter}]):Columns|undefined;
  resolveTransientArm(select:SelectNode,schema:SchemaGraph):Plan;
  compoundArmColumns(select:SelectNode,schema:SchemaGraph):Program['columns'];
  compileInnerTableSelect(select:SelectNode,plan:Plan,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner:ArmOwner&{schema?:SchemaGraph}):unknown;
  compileScalarSelect(select:SelectNode,encoding:BtreeDatabase['encoding'],maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,owner:{builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;emitRow:RowEmitter;destination?:SelectDest;linkedPlan?:Plan;expressionBinding?:ResolvedExpressionBinding;scalarPrepared?:boolean}):Columns;
  compileAggregateSelect(...args:[...CompileArgs,ArmOwner&{linkedPlan?:Plan;input?:{first:number;emit:(consume:()=>void)=>void}}]):Columns;
  emitPredicate(expr:NonNullable<ExprNode['reduction']>,ops:Op[],allocate:()=>number,parameters:ParameterBuilder):number;
  compileExpression(expr:ExprNode,ops:Op[],allocate:()=>number,parameters:ParameterBuilder):{register:number};
}

// select.c:selectInnerLoop counts OFFSET before publication and decrements
// the common LIMIT after it. Scan/aggregate adapters receive the same bound
// registers and stop list but own their earlier (pre-projection) OFFSET gate.
function sharedPublication(ops:Op[],destination:SelectDest,limit:LimitRegisters|undefined,stops:number[]) {
  const emitRow=(first:number,count:number)=>{
    let skip=-1;if(limit?.offset!==undefined){skip=ops.length;ops.push({code:'IfPos',p1:limit.offset,p2:0,p3:1});}
    emitSelectDestination(ops,destination,first,count);
    if(limit){stops.push(ops.length);ops.push({code:'DecrJumpZero',p1:limit.count,p2:0});}
    if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
  };
  const patchStops=(end:number)=>{
    if(limit){(ops[limit.ifZero] as {p2:number}).p2=end;for(const stop of stops)(ops[stop] as {p2:number}).p2=end;}
  };
  return {emitRow,patchStops};
}

// multiSelect TK_ALL: carry one destination and continuation across arms.
function emitUnionAllArms<T>(
  ops: Op[], arms: readonly T[], destination: SelectDest,
  limit: LimitRegisters | undefined,
  emitArm: (arm: T, index: number, bounds: CompoundLimit, emitRow: (first: number,count: number) => void) => void,
  gateTail = false,
): void {
  const stops: number[] = [];
  const {emitRow,patchStops} = sharedPublication(ops, destination, limit, stops);
  for (const [index, arm] of arms.entries()) {
    if (gateTail && index && limit) {
      stops.push(ops.length);
      ops.push({code:'IfNot',p1:limit.count,p2:0});
    }
    emitArm(arm,index,{registers:limit,stops},emitRow);
  }
  patchStops(ops.length);
}

// The physical callers have already preflighted each arm; only the
// positioned sqlite3Select bodies are supplied here.
export function emitPreparedUnionAll<T>(
  builder: SelectProgramBuilder<Op>, arms: readonly T[], destination: SelectDest,
  limit: LimitRegisters | undefined,
  emitArm: (arm: T, destination: SelectDest, bounds: CompoundLimit) => void,
): void {
  // Physical callers expose the native tail gate. Retained adapters already
  // jump directly to the shared continuation from every bounded publication.
  emitUnionAllArms(builder.ops,arms,destination,limit,(arm,_index,bounds)=>emitArm(arm,destination,bounds),true);
}

export function createUnionAllCompiler({
  selectHasAggregate,selectHasWindow,flattenOrdinaryDerived,compileOrderedCteUnionAll,
  compileSimpleTableCompound,retainSelectParameters,computeLimitRegisters,prepareGroupedPhysicalArms,
  compileWindowSelectLowering,compileDerivedProducer,resolveTransientArm,
  compoundArmColumns,compileInnerTableSelect,compileScalarSelect,compileAggregateSelect,
  emitPredicate,compileExpression,
}:ArmCompilers) {
  function compileCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits):Program|undefined;
  function compileCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner:CompoundSelectOwner): {columns:Program['columns']}|undefined;
  function compileCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner?:CompoundSelectOwner):Program|{columns:Program['columns']}|undefined {
    if(!select.hasCompound||select.arms.slice(1).some(arm=>arm.operatorFromPrior!=="union-all"))return undefined;
    // select.c:multiSelect uses the merge destination for ORDER BY. Keep that
    // independently admitted route until its coroutine consumer is migrated.
    if(select.orderBy.length)return owner?undefined:compileOrderedCteUnionAll(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits);
    // DISTINCT is owned by each sqlite3Select/selectInnerLoop, not multiSelect.
    // A zero-source SELECT is one candidate; multirow VALUES needs its own filter.
    if(select.arms.some(arm=>arm.hasDistinct&&arm.origin==='values'))return undefined;
    // multiSelect TK_ALL must reach the installed resolved full-row producer,
    // not the narrower legacy derived adapter. Decide before emitting any arm.
    // sqlite3SelectExpand/resolveSelectStep own width: a raw '*' is one item,
    // not one result column. Let the resolved owner validate arity and bounds.
    if(select.arms.some(arm=>arm.from.derived&&arm.from.items.length>1)&&
       select.arms.every(arm=>arm.origin==='select'&&arm.from.items.length>0&&!arm.from.cteDerived?.length&&!arm.hasGroupBy&&!arm.hasHaving&&!selectHasAggregate({...select,...arm} as SelectNode)&&!selectHasWindow({...select,...arm} as SelectNode))&&
       !owner?.linkedPlan&&!owner?.expressionBinding&&!owner?.sharedLimit&&!owner?.scalarPrepared){
      return owner?compileSimpleTableCompound(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,owner):compileSimpleTableCompound(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits);
    }
    // Physical arms use expanded ELists before arity validation and emission.
    if(select.arms.every(arm=>arm.origin==='select'&&arm.from.items.length>0&&!arm.from.derived&&!arm.from.cteDerived?.length&&!arm.hasGroupBy&&!arm.hasHaving&&!selectHasAggregate({...select,...arm} as SelectNode)&&!selectHasWindow({...select,...arm} as SelectNode))&&
       !owner?.linkedPlan&&!owner?.expressionBinding&&!owner?.sharedLimit&&!owner?.scalarPrepared){
      return owner?compileSimpleTableCompound(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,owner):compileSimpleTableCompound(select,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits);
    }
    const arms=select.arms.map(arm=>({...select,result:arm.result,from:arm.from,where:arm.where,
      hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,hasHaving:arm.hasHaving,
      groupBy:arm.groupBy??Object.freeze([]),having:arm.having??null,orderBy:Object.freeze([]),limit:null,offset:null,
      hasOrderBy:false,hasLimit:false,hasCompound:false,
      arms:Object.freeze([{...arm,operatorFromPrior:null,prior:null,next:null}])} as SelectNode)).map(arm=>flattenOrdinaryDerived(arm,schema));
    // Limited producers need the ordinary scan's shared iLimit/iOffset contract.
    // Other specialized destinations must carry that contract before admission.
    if((select.limit||select.offset)&&arms.some(arm=>selectHasWindow(arm)))return undefined;
    const linkedArms=owner?.linkedPlan?.compoundArms??prepareGroupedPhysicalArms(select,schema);
    const widths=linkedArms?.map(arm=>arm.result.length)??arms.map(arm=>arm.result.length);
    const width=widths[0]!;
    if(widths.some(terms=>terms!==width))throw new JSQLiteError('sqlite','SELECTs to the left and right of UNION ALL do not have the same number of result columns',{code:1});
    const builder=owner?.builder??new SelectProgramBuilder<Op>(),ops=builder.ops;
    const parameters:ParameterBuilder=owner?.parameters??{maximum:0,names:[],named:new Map()};retainSelectParameters(select,parameters);
    const destination:SelectDest=owner?.destination??{kind:'output'};
    const limit=owner?.sharedLimit??(owner?.scalarPrepared?undefined:computeLimitRegisters(select,ops,()=>builder.register(),parameters));
    let columns:Program['columns']|undefined;
    // Resolve and emit each producer in order into the same VDBE. Errors from
    // any arm abort prepare before a partially constructed Program is published.
    // select.c:multiSelect shares its destination and CteUse across arm bodies.
    // Lowered CTEs are not schema tables; materialize the represented producer
    // in this builder, then scan an independent reader for each arm.
    const cteCursors=new Map<object,number>();
    emitUnionAllArms(ops,arms,destination,limit,(arm,armIndex,{stops},emitRow)=>{
      // resolveSelectStep keeps pOuterNC across pPrior; consume the linked arm
      // instead of resolving its EList/WHERE in an empty outer NameContext.
      const linkedArm=linkedArms?.[armIndex];
      const resolveArm=()=>linkedArm??expandAndResolveSelect(arm,schema,null,builder.cursors);
      // build.c:sqlite3SrcListAssignCursors shares Parse.nTab across SELECTs.
      // Linked sources carry lexical identities, not allocations in this Vdbe.
      // Claim live scan cursors by SrcItem identity, not outer references.
      const scanBindings=(plan:ReturnType<typeof expandAndResolveSelect>)=>{
        if(plan!==linkedArm)return {};
        const cursors=new Map(plan.sources.map(source=>[source,builder.cursor()]));
        return {cursorFor:(source:ResolvedSource)=>cursors.get(source)??source.cursorId};
      };
      const scalarOwner={builder,parameters,emitRow,destination,...(linkedArm?{linkedPlan:linkedArm}:{}),...(owner?.expressionBinding?{expressionBinding:owner.expressionBinding}:{}),scalarPrepared:true};
      if(selectHasWindow(arm)){
        let expanded:ReturnType<typeof expandAndResolveSelect>;
        try{expanded=resolveArm()}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
        const compiled=compileWindowSelectLowering(expanded,database.encoding,database,maxWorkUnits,maxResultBytes,privateStateLimits,schema,undefined,{builder,parameters,destination});
        if(compiled.program.columns.length!==width)throw new JSQLiteError('unsupported','window compound arm is not fully represented',{unsupportedClassification:'temporary'});
        columns??=compiled.program.columns;
        return;
      }
      const sources=arm.from.cteDerived;
      if(sources?.length){
        // select.c fromClauseTermCanBeCoroutine (2a)/(2b): NOT MATERIALIZED
        // permits independent repeated producers. Preserve the arm destination
        // in this builder instead of taking the shared CteUse spool branch.
        if(sources.length===1&&arm.from.items.length===1&&sources[0]!.materialization==='not-materialized'){
          const produced=compileDerivedProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,emitRow});
          if(!produced)throw new JSQLiteError('unsupported','non-materialized compound CTE producer is not represented',{unsupportedClassification:'temporary'});
          columns??=produced.columns;return;
        }
        const unsupported=()=>new JSQLiteError('unsupported','this compound CTE arm is not implemented',{unsupportedClassification:'temporary'});
        const aggregate=selectHasAggregate(arm)||arm.hasGroupBy||arm.hasHaving;
        if(sources.length!==1||arm.from.items.length!==1||arm.from.derived?.index!==0||(!aggregate&&(arm.where||arm.hasDistinct)))throw unsupported();
        const source=sources[0]!,producer=source.select;
        const physical=producer.from.items.length===1&&!producer.from.derived&&!producer.from.cteDerived?.length;
        if(producer.hasCompound||producer.hasOrderBy||producer.hasDistinct||producer.hasGroupBy||producer.hasHaving||producer.from.derived||selectHasAggregate(producer)||selectHasWindow(producer)||producer.arms.length!==1||!(["select","values"] as string[]).includes(producer.arms[0]!.origin)||producer.arms[0]!.valuesRows?.some(row=>row.length!==1)||(!physical&&(producer.from.items.length||producer.hasLimit||producer.where)))throw unsupported();
        // resolve.c binds the reader before emission. Use expanded producer
        // width for the backing row and bound EList positions for delivery.
        if((aggregate||!physical)&&producer.result.length!==1)throw unsupported();
        const parentPlan=linkedArm??resolveTransientArm(arm,schema);
        const producerColumns=compoundArmColumns(producer,schema),payloadWidth=producerColumns.length;
        const positions=parentPlan.result.map(result=>result.resolution==='direct'?result.columnIndex:null);
        if(payloadWidth!==1&&(aggregate||!physical||payloadWidth!==2))throw unsupported();
        if(!aggregate){
          if(parentPlan.result.length!==width||positions.some(index=>index===null||index<0||index>=payloadWidth))throw unsupported();
          columns??=Object.freeze(parentPlan.result.map((result,index)=>Object.freeze({...producerColumns[positions[index]!]!,name:result.name})));
        }
        let cursor=cteCursors.get(source.use);
        if(cursor===undefined){
          cursor=builder.cursor();cteCursors.set(source.use,cursor);
          // An uncorrelated CteUse lives for the execution, even when its
          // enclosing scalar SELECT is re-entered for each positioned row.
          // Keep the fill guard separate from expr.c's scalar result cache.
          const fillOnce=ops.length;
          ops.push({code:'Once',p1:builder.register(),p2:0});
          const destination=source.materialization==='materialized'?openSelectTable(builder,cursor,payloadWidth):{kind:'ephemeral' as const,cursor};
          if(destination.kind==='ephemeral')ops.push({code:'OpenEphemeral',p1:cursor,keyInfo:new KeyInfo({encoding:database.encoding,totalFieldCount:payloadWidth,keyFieldCount:payloadWidth,terms:producerColumns.map(()=>({collation:'binary' as const}))}),insertionOrder:true});
          const ret=builder.register(),call=ops.length;ops.push({code:'Gosub',p1:ret,p2:0},{code:'Goto',p2:0});
          (ops[call] as {p2:number}).p2=ops.length;
          let producerPlan:ReturnType<typeof expandAndResolveSelect>;
          try{producerPlan=expandAndResolveSelect(producer,schema,null,builder.cursors)}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
          // select.c tag-select-0488 delegates materialized row production
          // to sqlite3Select with SRT_EphemTab, including all VALUES ELists.
          if(physical)compileInnerTableSelect(producer,producerPlan,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{schema,builder,ops,parameters,destination});
          else compileScalarSelect(producer,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,{builder,parameters,emitRow:(first,count)=>emitSelectDestination(ops,destination,first,count)});
          ops.push({code:'Return',p1:ret});(ops[call+1] as {p2:number}).p2=ops.length;
          if(destination.kind==='ephemeral')ops.push({code:'EphemeralSort',p1:cursor});
          (ops[fillOnce] as {p2:number}).p2=ops.length;
        }
        const reader=builder.cursor();ops.push({code:'OpenDup',p1:reader,p2:cursor});
        const value=builder.range(payloadWidth);
        // select.c materializes the SrcItem before its consumer's AggInfo scan.
        // Reuse the existing positioned-input seam; never open rootPage 0 or
        // flatten away the MATERIALIZED fence. Aggregate output owns HAVING and
        // the enclosing compound's shared LIMIT/OFFSET/stop transitions.
        const scan=(consume:()=>void)=>{
          const table=source.materialization==='materialized';
          const rewind=ops.length;ops.push({code:table?'Rewind':'EphemeralRewind',p1:reader,p2:0});
          const loop=ops.length;
          if(table)for(let i=0;i<payloadWidth;i++)ops.push({code:'Column',p1:i,p2:value+i,p3:reader});
          else ops.push({code:'EphemeralData',p1:reader,p2:value,count:payloadWidth});
          consume();ops.push({code:table?'Next':'EphemeralNext',p1:reader,p2:loop});
          (ops[rewind] as {p2:number}).p2=ops.length;
        };
        if(aggregate){
          const compiled=compileAggregateSelect(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops,parameters,destination,linkedPlan:parentPlan,scalarPrepared:true,compoundLimit:{registers:limit,stops},...(owner?.expressionBinding?{expressionBinding:owner.expressionBinding}:{}),input:{first:value,emit:scan}});
          columns??=compiled.columns;
        }else{
          const passthrough=positions.length===payloadWidth&&positions.every((index,slot)=>index===slot);
          const output=passthrough?value:builder.range(positions.length);
          scan(()=>{
            if(!passthrough)positions.forEach((index,slot)=>ops.push({code:'Copy',p1:value+index!,p2:output+slot}));
            emitRow(output,positions.length);
          });
        }
        return;
      }
      if(selectHasAggregate(arm)||arm.hasGroupBy||arm.hasHaving){
        const result=compileAggregateSelect(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops,parameters,destination,...(linkedArm?{linkedPlan:linkedArm,...scanBindings(linkedArm)}:{}),...(owner?.expressionBinding?{expressionBinding:owner.expressionBinding}:{}),scalarPrepared:true,compoundLimit:{registers:limit,stops}});
        columns??=result.columns;
      }else if(arm.from.derived){
        // select.c flattenSubquery restrictions (4),(13)-(15): this retained
        // SrcItem needs a producer destination, never physical schema lookup.
        const produced=compileDerivedProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,emitRow});
        if(!produced)throw new JSQLiteError('unsupported','retained derived arm is not represented',{unsupportedClassification:'temporary'});
        columns??=produced.columns;
      }else if(arm.from.items.length||arm.where){
        let expanded:ReturnType<typeof expandAndResolveSelect>;
        try{expanded=resolveArm()}
        catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
        columns??=Object.freeze(expanded.result.map(result=>Object.freeze({name:result.name,declaredType:result.descriptor.declaredType,database:result.descriptor.database,table:result.descriptor.table,origin:result.descriptor.origin})));
        if(expanded.sources.length)compileInnerTableSelect(arm,expanded,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{schema,builder,ops,parameters,destination,...scanBindings(expanded),...(owner?.expressionBinding?{expressionBinding:owner.expressionBinding}:{}),scalarPrepared:true,compoundLimit:{registers:limit,stops}});
        else {
          if(!arm.hasValues&&!arm.hasGroupBy&&!arm.hasHaving){
            compileScalarSelect(arm,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,scalarOwner);
          }else{
            const allocate=()=>builder.register();let skip=-1;
            if(arm.where?.reduction){const predicate=emitPredicate(arm.where.reduction,ops,allocate,parameters);skip=ops.length;ops.push({code:'IfNot',p1:predicate,p2:0});}
            const first=builder.range(width);
            arm.result.forEach((item,index)=>{const value=compileExpression(item,ops,allocate,parameters).register;ops.push({code:'Copy',p1:value,p2:first+index});});
            emitRow(first,width);
            if(skip>=0)(ops[skip] as {p2:number}).p2=ops.length;
          }
        }
      }else{
        // resolve.c resolves even a zero-FROM arm before selectInnerLoop codes
        // its single row. Otherwise a bare unknown column becomes a late VM
        // expression instead of an atomic prepare error.
        let expanded:ReturnType<typeof expandAndResolveSelect>;
        try{expanded=resolveArm()}
        catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
        // multiSelectValues/selectInnerLoop owns every VALUES EList. Keep
        // scalar subquery hooks and lexical resolution in the shared row owner.
        if(arm.hasGroupBy||arm.hasHaving)throw new JSQLiteError('unsupported','zero-source grouped compound arm is not represented',{unsupportedClassification:'temporary'});
        const compiled=compileScalarSelect(arm,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,scalarOwner);
        columns??=compiled.columns;
      }
    });
    if(owner)return {columns:columns!};
    ops.push({code:'Halt'});
    return Object.freeze({ops:builder.finish(),registers:builder.registers,encoding:database.encoding,columns:columns!,parameters:Object.freeze(parameters.names.map(name=>Object.freeze({name}))),database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
  }

  // Older derived routes preflight here; prepared ordinary ALL callers
  // supply their resolved arms before destination allocation.
  function emitDerivedUnionAll(child:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,
    owner:DestinationOwner&{destination:Extract<SelectDest,{kind:'coroutine'}>;linkedPlan?:ReturnType<typeof expandAndResolveSelect>},tableAggregateAllProducer:boolean,endJumps:number[]):void {
    // resolve.c validates all arms before any coroutine op can be stepped.
    if(!owner.linkedPlan)for(const arm of child.arms){try{expandAndResolveSelect({...child,result:arm.result,from:arm.from,where:arm.where,groupBy:arm.groupBy??Object.freeze([]),hasGroupBy:arm.hasGroupBy,having:arm.having??null,hasHaving:arm.hasHaving,arms:Object.freeze([arm]),hasCompound:false,hasValues:arm.origin==='values',hasOrderBy:false,orderBy:Object.freeze([])} as SelectNode,schema)}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}}
    // multiSelect TK_ALL: the shared LIMIT is initialized before the first
    // arm; OFFSET counts candidate rows before the common destination.
    const {builder,parameters,destination:dest}=owner,ops=builder.ops;
    retainSelectParameters(child,parameters);
    const limit=computeLimitRegisters(child,ops,()=>builder.register(),parameters);
    emitUnionAllArms(ops,child.arms,dest,limit,(arm,index,{stops},emitRow)=>{
      const linkedPlan=owner.linkedPlan?.compoundArms?.[index];
      const cursors=linkedPlan&&new Map(linkedPlan.sources.map(source=>[source,builder.cursor()]));
      const bindings=cursors?{cursorFor:(source:ResolvedSource)=>cursors.get(source)??source.cursorId}:{};
      const armSelect={...child,result:arm.result,from:arm.from,where:arm.where,hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,groupBy:arm.groupBy??Object.freeze([]),hasHaving:arm.hasHaving,having:arm.having??null,arms:Object.freeze([arm]),hasCompound:false,hasValues:arm.origin==='values',hasOrderBy:false,orderBy:Object.freeze([]),hasLimit:false,limit:null,offset:null} as SelectNode;
      if(armSelect.hasGroupBy||selectHasAggregate(armSelect)){
        // multiSelect TK_ALL: each accumulator owns WHERE (including the
        // empty-input count row), then forwards its output to shared limits.
        compileAggregateSelect(armSelect,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops,parameters,destination:dest,...(linkedPlan?{linkedPlan,...bindings}:{}),compoundLimit:{registers:limit,stops}});
        return;
      }
      if(tableAggregateAllProducer){
        let plan:ReturnType<typeof expandAndResolveSelect>;
        try{plan=linkedPlan??expandAndResolveSelect(armSelect,schema,null,builder.cursors)}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
        compileInnerTableSelect(armSelect,plan,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{schema,builder,ops,parameters,destination:dest,...bindings,compoundLimit:{registers:limit,stops}});
        return;
      }
      if(arm.origin==='select'&&!arm.valuesRows){
        compileScalarSelect(armSelect,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,{builder,parameters,emitRow});
        return;
      }
      // multiSelectValues visits each VALUES EList in source order and
      // invokes selectInnerLoop on each one-row node. The shared scalar
      // owner supplies that expression/destination body, not a separate evaluator.
      for(const expressions of arm.valuesRows??[arm.result]){
        const rowSelect={...armSelect,result:expressions,hasValues:false,arms:Object.freeze([{...arm,result:expressions,origin:'select' as const,valuesRows:null}])};
        compileScalarSelect(rowSelect,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,{builder,parameters,emitRow});
      }
    });
    endJumps.push(ops.length);ops.push({code:'EndCoroutine',p1:dest.register,p2:0});
  }

  return {compileCteUnionAll,emitDerivedUnionAll};
}
