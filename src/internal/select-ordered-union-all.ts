import {JSQLiteError} from './sqlite-error.ts';
import {KeyInfo, type BuiltinCollation} from './comparison.ts';
import {requireCollation} from './collation.ts';
import {explicitCollation, type Expression} from './expression-compiler.ts';
import {attachViewSources, expandAndResolveSelect, NameResolutionError, orderIntegerOrdinal, resolvedExpressionCollation, transientColumnNames as uniqueTransientColumnNames} from './resolve.ts';
import {sqliteAsciiFold, sqliteIdentifierEqual} from './sqlite-case.ts';
import {SelectProgramBuilder, emitSelectDestination, publishCoroutineOrder, type SelectDest} from './select-program.ts';
import type {SelectNode} from './parse.ts';
import type {SchemaGraph} from './schema.ts';
import type {BtreeDatabase} from './btree.ts';
import type {Op, ParameterBuilder, Program} from './program.ts';
import type {LimitRegisters} from './select-bounds.ts';
import {legacyOrderPosition} from './select-order.ts';
import type {PrivateStateLimits} from './private-state.ts';

type DestinationOwner={builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;destination:SelectDest;prepareCompoundArms?:()=>readonly Plan[]|undefined;matchedCompoundOrder?:readonly number[]};
type CompileArgs=[select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits];
type RowEmitter=(first:number,count:number)=>void;
type Result=SelectNode['result'][number];
type Plan=ReturnType<typeof expandAndResolveSelect>;

interface OrderedArmCompilers {
  expressionFromReduction(reduction:NonNullable<Result['reduction']>):Expression;
  expressionName(item:Result):string;
  sameExpression(a:Expression,b:Expression,distinguishConstructedTruth:boolean):boolean;
  isConstructedTruth(expression:Expression):boolean;
  flattenOrdinaryDerived(select:SelectNode,schema:SchemaGraph):SelectNode;
  substituteViewExpression(item:Result,columns:ReadonlyMap<string,Result>,qualifier:string):Result;
  andViewPredicates(left:SelectNode['where'],right:SelectNode['where']):SelectNode['where'];
  retainSelectParameters(select:SelectNode,parameters:ParameterBuilder):void;
  computeLimitRegisters(select:SelectNode,ops:Op[],allocate:()=>number,parameters:ParameterBuilder):LimitRegisters|undefined;
  prepareOrderedPhysicalArms(select:SelectNode,schema:SchemaGraph):readonly Plan[]|undefined;
  compoundArmColumns(select:SelectNode,schema:SchemaGraph):Program['columns'];
  positionedRetainedLimitArm(select:SelectNode,schema:SchemaGraph,allowDistinct?:boolean):boolean;
  compileResolvedTableProducer(...args:[...CompileArgs,DestinationOwner&{closeScan?:boolean;plan?:Plan}]):Program;
  positionedArmColumns(select:SelectNode,schema:SchemaGraph):Program['columns'];
  emitScalarCompoundMerge(...args:[...CompileArgs,SelectProgramBuilder<Op>,ParameterBuilder,SelectDest,(arm:SelectNode,emitRow:RowEmitter,destination:SelectDest,armIndex:number)=>void,{plans:readonly Plan[];limit:undefined;matchedColumns?:readonly number[]}?,boolean?]):void;
  selectHasAggregate(select:SelectNode):boolean;
  selectHasWindow(select:SelectNode):boolean;
  compileDerivedProducer(...args:[...CompileArgs,DestinationOwner&{linkedPlan?:Plan;scalarRetained?:true;closeScan?:boolean;emitRow?:RowEmitter}]):Program|undefined;
  compileWindowSelectLowering(plan:Plan,encoding:BtreeDatabase['encoding'],database:BtreeDatabase,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,schema:SchemaGraph,recursive:undefined,owner:DestinationOwner):unknown;
  compileAggregateSelect(...args:[...CompileArgs,DestinationOwner&{ops:Op[]}]):{columns:Program['columns']};
  compileInnerTableSelect(select:SelectNode,plan:Plan,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner:DestinationOwner&{ops:Op[];closeScan?:boolean;cursorFor?:(source:Plan['sources'][number])=>number}):unknown;
  compileScalarSelect(select:SelectNode,encoding:BtreeDatabase['encoding'],maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,owner:{builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;emitRow:RowEmitter}):unknown;
}

const orderedArm=(select:SelectNode,arm:SelectNode['arms'][number]):SelectNode=>({...select,result:arm.result,from:arm.from,where:arm.where,hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,hasHaving:arm.hasHaving,groupBy:arm.groupBy??Object.freeze([]),having:arm.having??null,orderBy:Object.freeze([]),limit:null,offset:null,hasOrderBy:false,hasLimit:false,hasCompound:false,hasValues:arm.origin==='values',arms:Object.freeze([{...arm,operatorFromPrior:null,prior:null,next:null}])});

// A joined MATERIALIZED input stays in the arm's WHERE plan. This gate
// describes the existing merge capability, not a physical scan direction.
export function supportsRetainedJoinedOrder(select:SelectNode,{expressionFromReduction,selectHasAggregate,selectHasWindow}:Pick<OrderedArmCompilers,'expressionFromReduction'|'selectHasAggregate'|'selectHasWindow'>):boolean {
  // Leave ordinal range and later-arm width errors to the compound owner.
  // Only the width-one, in-range case can proceed to live merge emission.
  const ordinal=select.orderBy.length===1?legacyOrderPosition(select.orderBy[0]!.expr,true,expressionFromReduction):null;
  const descending=select.orderBy[0]?.descending;
  if(!select.hasCompound||select.arms.length<2||select.arms.slice(1).some(arm=>arm.operatorFromPrior!=='union-all')||
    select.limit||select.offset||ordinal===null||(!descending&&ordinal!==1n)||select.arms[0]!.result.length!==1)return false;
  const from=select.arms[0]!.from,cte=from.cteDerived?.[0];
  if(!cte||from.cteDerived?.length!==1||cte.materialization!=='materialized'||cte.use.nUse!==1||from.derived?.index!==cte.index||
    from.derivedSources?.some(source=>source.index!==cte.index)||from.items.length!==2)return false;
  return select.arms.every((raw,index)=>{
    const arm=orderedArm(select,raw);
    const width=arm.result.length;
    return (index===0||!arm.from.items.length)&&width>0&&(descending||width===1)&&arm.result.every(result=>!!result.reduction)&&!arm.hasValues&&!arm.hasDistinct&&
      !arm.hasGroupBy&&!arm.hasHaving&&!selectHasAggregate(arm)&&!selectHasWindow(arm);
  });
}

/** select.c:multiSelectByMerge. Compose arms and publication on the live
 * builder; adapters lower individual arms or supply shared merge mechanics. */
export function createOrderedUnionAllCompiler({
  expressionFromReduction,expressionName,sameExpression,isConstructedTruth,
  flattenOrdinaryDerived,substituteViewExpression,andViewPredicates,
  retainSelectParameters,computeLimitRegisters,compoundArmColumns,positionedRetainedLimitArm,positionedArmColumns,compileResolvedTableProducer,emitScalarCompoundMerge,prepareOrderedPhysicalArms,
  selectHasAggregate,selectHasWindow,compileDerivedProducer,
  compileWindowSelectLowering,compileAggregateSelect,compileInnerTableSelect,compileScalarSelect,
}:OrderedArmCompilers) {
  function compileOrderedCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits):Program|undefined;
  function compileOrderedCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner:DestinationOwner): {columns:Program['columns']}|undefined;
  function compileOrderedCteUnionAll(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,owner?:DestinationOwner):Program|{columns:Program['columns']}|undefined {
    if(!select.orderBy.length||!select.hasCompound||select.arms.slice(1).some(arm=>arm.operatorFromPrior!=="union-all"))return undefined;
    const attached=attachViewSources(select,schema);
    const arms=attached.arms.map(arm=>orderedArm(attached,arm));
    const hasView=(arm:SelectNode)=>(arm.from.derivedSources??(arm.from.derived?[arm.from.derived]:[])).some(source=>source.view);
    const retainedJoin=arms[0]!;
    const mergeRetainedJoin=supportsRetainedJoinedOrder(select,{expressionFromReduction,selectHasAggregate,selectHasWindow});
    const joined=(arm:SelectNode)=>mergeRetainedJoin&&arm.from===retainedJoin.from;
    // Keep the existing bounded single-use CTE flatten restriction carrier,
    // but substitute before merge admission/key resolution as sqlite3Select does.
    for(let index=0;index<arms.length;index++){
      const arm=arms[index]!,derived=arm.from.derived,cte=arm.from.cteDerived;
      if(!derived||hasView(arm)||joined(arm))continue;
      if(!cte?.length){
        const lexicalColumns=arm.result.map(item=>{const tree=expressionFromReduction(item.reduction!);return {name:item.alias??(tree.kind==='column'?tree.name.split('.').at(-1)!:expressionName(item))};});
        const flattened=flattenOrdinaryDerived(arm,schema);
        if(flattened.from.derived)continue;
        // sqlite3Select column names are generated from the lexical EList
        // before flattening substitutes producer expressions.
        arms[index]={...flattened,result:Object.freeze(flattened.result.map((item,column)=>({...item,alias:lexicalColumns[column]!.name})))};continue;
      }
      if(!cte?.length||cte.length!==1||derived.index!==0||arm.from.items.length!==1||cte[0]!.materialization==='materialized'||cte[0]!.use.nUse!==1||derived.select.hasCompound||derived.select.hasDistinct||derived.select.hasGroupBy||derived.select.hasHaving||derived.select.hasOrderBy||derived.select.hasLimit||derived.select.from.derived||derived.select.from.items.length>1)return undefined;
      const producer=derived.select,qualifier=arm.from.items[0]!.alias??arm.from.items[0]!.tableName;
      const names=uniqueTransientColumnNames(producer.result.map(item=>item.alias??expressionName(item))),exposed=new Map(producer.result.map((item,index)=>[sqliteAsciiFold(names[index]!),item]));
      arms[index]={...arm,result:Object.freeze(arm.result.map(item=>substituteViewExpression(item,exposed,qualifier))),where:andViewPredicates(producer.where,arm.where?substituteViewExpression(arm.where,exposed,qualifier):null),from:producer.from};
    }

    if(arms.some(arm=>arm.hasGroupBy&&!arm.groupBy.length||arm.hasHaving&&!arm.having))throw new JSQLiteError('unsupported','unrepresented compound GROUP/HAVING carrier',{unsupportedClassification:'temporary'});
    const linkedArms=owner?.prepareCompoundArms ? owner.prepareCompoundArms() : prepareOrderedPhysicalArms(select,schema);
    const width=linkedArms?.[0]?.result.length??arms[0]!.result.length;
    if(!linkedArms&&arms.some(arm=>arm.result.length!==width))throw new JSQLiteError('sqlite','SELECTs to the left and right of UNION ALL do not have the same number of result columns',{code:1});
    // Preserve the legacy merge when no filtered arm needs positioned reads.
    // For a newly migrated compound every leaf must have an owned cleanup
    // path. Keep the residual collector for mixed specialized producers.
    const wrappedValues=(arm:SelectNode)=>{
      const source=arm.from.derived;
      return !!(source&&source.index===0&&arm.from.items.length===1&&!arm.from.cteDerived?.length&&
        source.select.hasValues&&!source.select.hasCompound&&!source.select.from.items.length&&
        !arm.hasGroupBy&&!arm.hasHaving&&!selectHasAggregate(arm)&&!selectHasWindow(arm));
    };
    const valuesPeer=arms.some(arm=>arm.hasValues||wrappedValues(arm));
    const retained=(arm:SelectNode)=>positionedRetainedLimitArm(arm,schema,valuesPeer);
    const positioned=mergeRetainedJoin||arms.some(arm=>arm.where&&retained(arm));
    const canMerge=(arm:SelectNode)=>joined(arm)||(positioned
      ? !arm.from.cteDerived?.length && (arm.from.derived
        ? retained(arm)||wrappedValues(arm)
        : !arm.from.derivedSources?.length&&!arm.hasGroupBy&&!arm.hasHaving&&!selectHasAggregate(arm)&&!selectHasWindow(arm))
      : (!arm.hasDistinct||arm.from.items.length>0||!arm.hasValues)&&
        (!arm.from.derived||!arm.where&&!arm.hasDistinct&&!arm.hasGroupBy&&!arm.hasHaving&&!arm.from.derived.select.from.derived)&&!arm.from.cteDerived?.length);
    // Positioned VALUES peers use the merge owner's per-arm NameContexts,
    // including the generated VALUES EList names. Preserve the old probe
    // for legacy dispatch (it only recognizes identity permutations).
    const mergeable=arms.every(canMerge),useMergeOrder=positioned&&valuesPeer&&mergeable;
    const orderIndexes=useMergeOrder?[]:select.orderBy.map((term,index)=>{
      // This prefix probe is not resolve.c:resolveCompoundOrderBy. Preserve the
      // lowered-shape split, but retain genuine structural TRUEFALSE matches
      // hidden by empty-list lowering. A rejected ordinal cannot match a result
      // INTEGER by payload; expr.c:sqlite3ExprCompare compares expression identity.
      let tree=expressionFromReduction(term.expr.reduction!);
      while(tree.kind==='collate')tree=tree.value;
      if(tree.kind!=='literal'||typeof tree.value!=='bigint'){
        return arms[0]!.result.findIndex(item=>item.reduction&&(sameExpression(tree,expressionFromReduction(item.reduction),true)||tree.kind==='column'&&sqliteIdentifierEqual(tree.name,item.alias??expressionName(item))));
      }
      const ordinal=orderIntegerOrdinal(term.expr);
      if(ordinal===null){
        if(!isConstructedTruth(tree))return -1;
        const truth=tree.value;
        return arms[0]!.result.findIndex(item=>{
          if(!item.reduction)return false;
          const result=expressionFromReduction(item.reduction);
          return result.kind==='literal'&&isConstructedTruth(result)&&result.value===truth;
        });
      }
      if(ordinal<1n||ordinal>BigInt(width)){
        const n=index+1,suffix=n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th';
        throw new JSQLiteError('sqlite',`${n}${suffix} ORDER BY term out of range - should be between 1 and ${width}`,{code:1});
      }
      return Number(ordinal)-1;
    });
    if(!useMergeOrder&&(orderIndexes.length!==width||orderIndexes.some((value,index)=>value!==index)))return undefined;
    if(mergeable){
      const builder=owner?.builder??new SelectProgramBuilder<Op>(),parameters:ParameterBuilder=owner?.parameters??{maximum:0,names:[],named:new Map()};
      if(!mergeRetainedJoin)retainSelectParameters(select,parameters);
      // Resolve the retained projection before publishing parameter slots to its caller.
      const columns=linkedArms?Object.freeze(linkedArms[0]!.result.map(({name,descriptor:{declaredType,database,table,origin}})=>Object.freeze({name,declaredType,database,table,origin}))):positioned&&(joined(arms[0]!)||retained(arms[0]!)||wrappedValues(arms[0]!))?positionedArmColumns(arms[0]!,schema):compoundArmColumns(arms[0]!,schema);
      if(mergeRetainedJoin)retainSelectParameters(select,parameters);
      emitScalarCompoundMerge({...select,arms:Object.freeze(arms.map((arm,index)=>({...arm.arms[0]!,result:linkedArms?.[index]?.result.map(item=>item.expression)??arm.result,from:arm.from,where:arm.where,operatorFromPrior:select.arms[index]!.operatorFromPrior})))},schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,builder,parameters,owner?.destination??{kind:'output'},(arm,emitRow,destination,armIndex)=>{
        if(positioned&&(joined(arm)||retained(arm)||wrappedValues(arm))){
          compileResolvedTableProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,closeScan:true});
          return;
        }
        if(positioned&&arm.hasValues){
          // insert.c:sqlite3MultiValues owns the source row yields. Their
          // reader is this arm's sorted SelectDest, not the merge output.
          compileScalarSelect(arm,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,
            {builder,parameters,emitRow:(first,count)=>emitSelectDestination(builder.ops,destination,first,count)});
          return;
        }
        if(hasView(arm)){
          const plan=linkedArms?.[armIndex];
          compileResolvedTableProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,closeScan:true,...(plan?{plan}:{})});
          return;
        }
        if(arm.from.derived){
          const produced=compileDerivedProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,scalarRetained:true,emitRow});
          if(!produced)throw new JSQLiteError('unsupported','ordered retained arm is not represented',{unsupportedClassification:'temporary'});
          return;
        }
        if(selectHasWindow(arm)){
          const expanded=expandAndResolveSelect(arm,schema,null,builder.cursors);
          compileWindowSelectLowering(expanded,database.encoding,database,maxWorkUnits,maxResultBytes,privateStateLimits,schema,undefined,{builder,parameters,destination});return;
        }
        if(selectHasAggregate(arm)||arm.hasGroupBy){compileAggregateSelect(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops:builder.ops,parameters,destination});return;}
        if(arm.hasHaving)throw new JSQLiteError('sqlite','HAVING clause on a non-aggregate query',{code:1});
        const linked=linkedArms?.[armIndex];
        const expanded=linked??expandAndResolveSelect(arm,schema,null,builder.cursors);
        const readers=linked&&new Map(linked.sources.map(source=>[source,builder.cursor()]));
        if(expanded.sources.length)compileInnerTableSelect(arm,expanded,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops:builder.ops,parameters,destination,closeScan:positioned,...(readers?{cursorFor:(source:Plan['sources'][number])=>readers.get(source)??source.cursorId}:{})});
        else{
          // where.c WHERE_DISTINCT_UNIQUE: no FROM emits at most one
          // candidate. Retain lexical resolution above; omit only dedup state.
          compileScalarSelect({...arm,hasDistinct:false,arms:Object.freeze(arm.arms.map(item=>({...item,hasDistinct:false})))},database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,{builder,parameters,emitRow:destination.kind==='coroutine'?(first,count)=>emitSelectDestination(builder.ops,destination,first,count):emitRow});
        }
      },linkedArms?{plans:linkedArms,limit:undefined,...(owner?.matchedCompoundOrder?{matchedColumns:owner.matchedCompoundOrder}:{})}:undefined,positioned);
      if(owner)return {columns};
      builder.ops.push({code:'Halt'});
      return Object.freeze({database,maxRows,ops:Object.freeze(builder.ops),registers:builder.registers,encoding:database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,parameters:Object.freeze(parameters.names.map(name=>Object.freeze({name}))),columns});
    }
    // Residual carriers still collect both arms in one typed sorter. This
    // is not the arm-local schedule of select.c:multiSelectByMerge.
    const builder=owner?.builder??new SelectProgramBuilder<Op>(),ops=builder.ops,parameters:ParameterBuilder=owner?.parameters??{maximum:0,names:[],named:new Map()};retainSelectParameters(select,parameters);
    const sorter=builder.cursor(),destination:SelectDest={kind:'sorter',cursor:sorter};
    // select.c:multiSelectCollSeq: first actual expression collation wins.
    const resultCollations:(BuiltinCollation|undefined)[]=Array(width).fill(undefined);
    const sorterOpen=ops.length;
    ops.push({code:'SorterOpen',p1:sorter,keyInfo:new KeyInfo({encoding:database.encoding,totalFieldCount:width,keyFieldCount:width,terms:select.orderBy.map((term,index)=>({collation:requireCollation(explicitCollation(expressionFromReduction(term.expr.reduction!))??'binary'),desc:term.descending,nullsLarge:term.nulls==='last'?!term.descending:term.nulls==='first'?term.descending:false}))})});
    const limit=computeLimitRegisters(select,ops,()=>builder.register(),parameters);
    let columns:Program['columns']|undefined;
    for(const originalArm of arms){
      const arm=originalArm;
      if(selectHasWindow(arm))return undefined;
      // Use the actual flattened/resolved arm, not the lexical CTE placeholder.
      let collationPlan:ReturnType<typeof expandAndResolveSelect>;
      try{collationPlan=expandAndResolveSelect(arm,schema,null,builder.cursors)}catch(error){if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});throw error;}
      for(let column=0;column<width;column++){
        if(resultCollations[column]!==undefined)continue;
        const expression=arm.result[column]!,result=collationPlan.result[column];
        const implicit=resolvedExpressionCollation(expression.reduction!,collationPlan)??(result?.source||result?.mergedSources?result.descriptor.collation:undefined);
        if(implicit!==undefined){
          const named=sqliteAsciiFold(implicit);
          if(named!=='binary'&&named!=='nocase'&&named!=='rtrim')throw new JSQLiteError('sqlite',`no such collation sequence: ${named}`,{code:1});
          resultCollations[column]=named;
        }
      }
      if(selectHasAggregate(arm)||arm.hasGroupBy){
        const result=compileAggregateSelect(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops,parameters,destination});columns??=result.columns;
      }else{
        if(arm.hasHaving)throw new JSQLiteError('sqlite','HAVING clause on a non-aggregate query',{code:1});
        const expanded=collationPlan;
        columns??=arm.hasValues?compoundArmColumns(arm,schema):Object.freeze(expanded.result.map(result=>Object.freeze({name:result.name,declaredType:result.descriptor.declaredType,database:result.descriptor.database,table:result.descriptor.table,origin:result.descriptor.origin})));
        if(hasView(arm)){
          compileResolvedTableProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,plan:expanded});
        }else if(arm.from.derived||arm.from.derivedSources?.length){
          // select.c tags 0482/0488: install the retained producer before WHERE
          // positions its reader. A transient table descriptor is not an OpenRead root.
          const produced=compileDerivedProducer(arm,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,parameters,destination,linkedPlan:expanded});
          if(!produced)throw new JSQLiteError('unsupported','ordered retained arm is not represented',{unsupportedClassification:'temporary'});
        }else if(expanded.sources.length){
          compileInnerTableSelect(arm,expanded,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,{builder,ops,parameters,destination});
        }else{
          if(arm.hasDistinct&&arm.hasValues)throw new JSQLiteError('unsupported','DISTINCT multirow VALUES producer is not represented',{unsupportedClassification:'temporary'});
          // selectInnerLoop destinations consume rows during shared expression
          // lowering, including every VALUES EList and scalar WHERE hooks.
          compileScalarSelect(arm,database.encoding,maxWorkUnits,maxResultBytes,privateStateLimits,schema,database,maxRows,{builder,parameters,emitRow:(first,count)=>emitSelectDestination(ops,destination,first,count)});
        }
      }
    }
    (ops[sorterOpen] as {keyInfo:KeyInfo}).keyInfo=new KeyInfo({encoding:database.encoding,totalFieldCount:width,keyFieldCount:width,terms:select.orderBy.map((term,index)=>({collation:requireCollation(explicitCollation(expressionFromReduction(term.expr.reduction!))??resultCollations[orderIndexes[index]!]??'binary'),desc:term.descending,nullsLarge:term.nulls==='last'?!term.descending:term.nulls==='first'?term.descending:false}))});
    const output=builder.range(width),sort=ops.length;
    ops.push({code:'SorterSort',p1:sorter,emptyJump:0},{code:'SorterData',p1:sorter,p2:output,count:width});
    // select.c:generateOutputSubroutine: OFFSET skips publication and LIMIT
    // is debited only for a published row. All exits use the caller continuation.
    const skip=limit?.offset===undefined?undefined:ops.push({code:'IfPos',p1:limit.offset,p2:0,p3:1})-1;
    emitSelectDestination(ops,owner?.destination??{kind:'output'},output,width);
    const exhausted=limit?ops.push({code:'DecrJumpZero',p1:limit.count,p2:0})-1:undefined;
    if(skip!==undefined)(ops[skip] as {p2:number}).p2=ops.length;
    ops.push({code:'SorterNext',p1:sorter,p2:sort+1});
    const end=ops.length;
    (ops[sort] as {emptyJump:number}).emptyJump=end;
    if(limit)(ops[limit.ifZero] as {p2:number}).p2=end;
    if(exhausted!==undefined)(ops[exhausted] as {p2:number}).p2=end;
    if(owner){publishCoroutineOrder(owner.destination,orderIndexes);return {columns:columns!};}
    ops.push({code:'Halt'});
    return Object.freeze({ops:builder.finish(),registers:builder.registers,encoding:database.encoding,columns:columns!,parameters:Object.freeze(parameters.names.map(name=>Object.freeze({name}))),database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
  }
  return compileOrderedCteUnionAll;
}
