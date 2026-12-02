import type {BtreeDatabase} from './btree.ts';
import {KeyInfo} from './comparison.ts';
import type {Expression} from './expression-compiler.ts';
import type {CteUseCarrier, ExprNode, SelectNode} from './parse.ts';
import type {PrivateStateLimits} from './private-state.ts';
import type {Op, ParameterBuilder, Program} from './program.ts';
import {resolvedExpressionCarrier, transientColumnNames, type ResolvedSelect, type ResolvedSource} from './resolve.ts';
import type {SchemaGraph} from './schema.ts';
import {fromClauseTermCanBeCoroutine, precedingFromCoroutineBarrier} from './select-from-route.ts';
import {legacyOrderPosition} from './select-order.ts';
import {emitSelectDestination, SelectProgramBuilder, type SelectDest} from './select-program.ts';
import {JSQLiteError} from './sqlite-error.ts';
import {planWhere} from './where-plan.ts';

type DestinationOwner={builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;destination:SelectDest};
type FillOwner=DestinationOwner & {destination:Extract<SelectDest,{kind:'ephemeral'}>};
type CompileContext={schema:SchemaGraph;database:BtreeDatabase;maxRows:number;maxWorkUnits:number;maxResultBytes:number;privateStateLimits:PrivateStateLimits};
type EmitChild=(child:SelectNode,context:CompileContext,owner:FillOwner)=>void;
// Only the existing child SELECT producers cross this boundary. They consume
// a destination and cannot decide the surrounding materialization schedule.
type ChildProducers={
 hasWindow:(child:SelectNode)=>boolean;
 hasAggregate:(child:SelectNode)=>boolean;
 compound:EmitChild;
 window:(plan:ResolvedSelect,context:CompileContext,owner:FillOwner)=>bigint|undefined;
 aggregate:EmitChild;
 physical:(child:SelectNode,plan:ResolvedSelect,context:CompileContext,owner:FillOwner,cursorFor:(source:ResolvedSource)=>number)=>void;
 scalar:EmitChild;
};

// select.c 0484/0488 and where.c's materialized read-site call. The schedule
// is independent of the retained sorted-index representation of the fill.
type Fill = {cursor:number; entry:number; returnRegister:number; outputRowLogEst?:bigint};
export function createMaterializedCteCompiler(
 decode:(reduction:NonNullable<ExprNode['reduction']>)=>Expression,
 describe:(child:SelectNode,schema:SchemaGraph)=>Program['columns'],
 resolve:(select:SelectNode,schema:SchemaGraph)=>ResolvedSelect,
 producers:ChildProducers,
){
 return function compileMaterializedCte(select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits,parent?:DestinationOwner):Program|{columns:Program['columns']}|undefined {
  const sources=select.from.cteDerived;if(!sources?.length||sources.length!==select.from.items.length||sources.length>2||select.hasDistinct||select.hasGroupBy||select.hasHaving||select.hasCompound||select.limit||select.offset)return undefined;
  // select.c consults the CteUse facts before tag-select-0482. Preserve the
  // ordinary derived compiler for an eligible coroutine, but retain this owner
  // for forced/repeated materialization. The CteUse object is shared across all
  // references and has its final prepare-time nUse before compilation begins.
  if(sources.length===1){const source=sources[0]!,item=select.from.items[source.index]!;if(fromClauseTermCanBeCoroutine({sourceCount:select.from.items.length,index:source.index,joinFromLeft:item.joinFromLeft,nextCross:false,leftOfRightJoin:select.from.items[0]!.leftOfRightJoin,updateFrom:false,coroutineOptimization:true,isCte:true,cteMaterialized:source.materialization==='materialized',cteUseCount:source.use.nUse,cteNotMaterialized:source.materialization==='not-materialized',earlierSubquery:precedingFromCoroutineBarrier(select,source.index,schema),selfJoinView:false}))return undefined;}
  const descriptors=new Map<CteUseCarrier,Program['columns']>(),names:(readonly string[])[]=[];
  for(const source of sources){let columns=descriptors.get(source.use);if(!columns){columns=describe(source.select,schema);descriptors.set(source.use,columns);}names[source.index]=transientColumnNames(source.select.result.map((e,i)=>e.alias??columns[i]?.name??`column${i+1}`));}
  // resolve.c owns source/column selection. This owner only adapts linked
  // logical columns to the materialized row registers allocated below.
  const plan=resolve(select,schema);
  // select.c materializes before the outer sqlite3WhereBegin. These legacy
  // loops implement ON only, not wherecode.c residual WHERE. Preserve resolver
  // diagnostics, then reject atomically rather than silently dropping filters.
  if(select.where)throw new JSQLiteError('unsupported','outer WHERE on this materialized CTE consumer is not implemented',{unsupportedClassification:'temporary'});
  const direct=(reduction:NonNullable<SelectNode['result'][number]['reduction']>):{source:number;column:number}|null=>{
   if(reduction.kind!=='reduction')return null;
   const use=resolvedExpressionCarrier(plan,reduction).column;
   if(!use||use.selectDepth!==0||use.columnIndex<0||use.mergedSources?.length)return null;
   const source=plan.sources.indexOf(use.source);
   return source<0?null:{source,column:use.columnIndex};
  };
  const projected=select.result.map(e=>e.reduction?direct(e.reduction):null);if(projected.some(x=>x===null))return undefined;
  let predicate:{left:{source:number;column:number};right:{source:number;column:number}}|null=null;if(sources.length===2&&select.from.items[1]!.on?.reduction){const tree=decode(select.from.items[1]!.on!.reduction!);if(tree.kind!=="binary"||tree.op!=="=")return undefined;const onReduction=select.from.items[1]!.on!.reduction!;if(onReduction.kind!=='reduction')return undefined;const operands=resolvedExpressionCarrier(plan,onReduction).children;if(operands.length!==2)return undefined;const left=direct(operands[0]!.reduction),right=direct(operands[1]!.reduction);if(!left||!right)return undefined;predicate={left,right};}else if(sources.length===2&&!select.from.items[1]!.joinFromLeft.cross)return undefined;
  if(select.orderBy.length>1)return undefined;if(select.orderBy.length===1){if(legacyOrderPosition(select.orderBy[0]!.expr,true,decode)!==1n||select.orderBy[0]!.descending||select.orderBy[0]!.nulls!==null)return undefined;}
  const context={schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits};
  const builder=parent?.builder??new SelectProgramBuilder<Op>(),ops=builder.ops,parameters:ParameterBuilder=parent?.parameters??{maximum:0,names:[],named:new Map()},owners=new Map<CteUseCarrier,Fill>(),cursors:number[]=[],readFills:(Fill|undefined)[]=[];
  // Legacy physical WHERE cursor identities remain root-owned.
  builder.reserveCursorsThrough(30);
  for(const source of sources){
   const prior=owners.get(source.use);
   if(prior!==undefined){
    // 0484: setup must demand the backing fill before duplicating its cursor.
    const cursor=builder.cursor();
    ops.push({code:'Gosub',p1:prior.returnRegister,p2:prior.entry},{code:'OpenDup',p1:cursor,p2:prior.cursor});
    cursors[source.index]=cursor;
    continue;
   }
   const columns=descriptors.get(source.use)!,ownerCursor=builder.cursor();cursors[source.index]=ownerCursor;
   const keyInfo=new KeyInfo({encoding:database.encoding,totalFieldCount:columns.length,keyFieldCount:columns.length,terms:columns.map(()=>({collation:'binary' as const}))});
   // 0488: setup skips the first fill body. Both call sites enter at Once,
   // whose cached path still returns to the current caller.
   const skipProducer=ops.length,ret=builder.register();
   ops.push({code:'Goto',p2:0});
   const entry=ops.length;
   ops.push({code:'Once',p1:builder.register(),p2:0},{code:'OpenEphemeral',p1:ownerCursor,keyInfo});
   const fill:Fill={cursor:ownerCursor,entry,returnRegister:ret};
   owners.set(source.use,fill);readFills[source.index]=fill;
   const child=source.select,owner:FillOwner={builder,parameters,destination:{kind:'ephemeral',cursor:ownerCursor}};
   if(child.hasCompound)producers.compound(child,context,owner);
   else if(producers.hasWindow(child)){
    const rows=producers.window(resolve(child,schema),context,owner);
    if(rows!==undefined)fill.outputRowLogEst=rows;
   }
   else if(producers.hasAggregate(child)||child.hasGroupBy||child.hasHaving)producers.aggregate(child,context,owner);
   else if(child.from.items.length){
    const plan=resolve(child,schema),cursors=new Map(plan.sources.map(source=>[source,builder.cursor()]));
    producers.physical(child,plan,context,owner,source=>cursors.get(source)!);
   }
   else producers.scalar(child,context,owner);
   ops.push({code:'EphemeralSort',p1:ownerCursor});
   (ops[entry] as {p2:number}).p2=ops.length;
   ops.push({code:'Return',p1:ret});
   (ops[skipProducer] as {p2:number}).p2=ops.length;
  }
  // Fill and binding remain in SrcItem order. Only the read-side levels
  // follow WHERE's selected path. Keep the existing schedule when any
  // reached producer does not yet publish a population.
  const scans=new Map<ResolvedSource,bigint>();
  for(const source of sources){
   const rows=owners.get(source.use)!.outputRowLogEst;
   if(rows!==undefined)scans.set(plan.sources[source.index]!,rows);
  }
  const selected=scans.size===sources.length&&sources.length>1
   ?planWhere(plan,{materializedScans:scans,neededColumns:plan.sources.map(()=>new Set()),orderBy:[]}).path
   :undefined;
  const levels=selected?.loops.map(loop=>loop.sourceOrdinal)??sources.map(source=>source.index);
  const bases:number[]=[],rewinds:number[]=[],starts:number[]=[];
  for(const source of sources)bases[source.index]=builder.range(descriptors.get(source.use)!.length);
  for(const i of levels){
   const source=sources.find(source=>source.index===i)!,fill=readFills[i];
   // where.c: call only when this loop level is entered. Re-entering the
   // inner level must still rewind it, but need not call the fill again.
   if(fill)ops.push({code:'Once',p1:builder.register(),p2:ops.length+2},{code:'Gosub',p1:fill.returnRegister,p2:fill.entry});
   rewinds[i]=ops.length;ops.push({code:'EphemeralRewind',p1:cursors[i]!,p2:0});
   starts[i]=ops.length;ops.push({code:'EphemeralData',p1:cursors[i]!,p2:bases[i]!,count:descriptors.get(source.use)!.length});
  }
  let skip:number|undefined;if(predicate){const test=builder.register(),at=(ref:{source:number;column:number})=>bases[ref.source]!+ref.column;ops.push({code:'Binary',op:'=',p1:at(predicate.left),p2:at(predicate.right),p3:test,collation:'binary'});skip=ops.length;ops.push({code:'IfNot',p1:test,p2:0});}
  const output=builder.range(projected.length);projected.forEach((v,i)=>ops.push({code:'Copy',p1:bases[v!.source]!+v!.column,p2:output+i}));emitSelectDestination(ops,parent?.destination??{kind:'output'},output,projected.length);
  const next:number[]=[];
  for(let depth=levels.length-1;depth>=0;depth--){const i=levels[depth]!;next[depth]=ops.length;ops.push({code:'EphemeralNext',p1:cursors[i]!,p2:starts[i]!});}
  const halt=ops.length;if(!parent)ops.push({code:'Halt'});
  levels.forEach((i,depth)=>{(ops[rewinds[i]!] as {p2:number}).p2=depth?next[depth-1]!:halt;});
  if(skip!==undefined)(ops[skip] as {p2:number}).p2=next.at(-1)!;
  const columns=projected.map((v,i)=>{
   // select.c columnTypeImpl follows the resolved SrcItem's attached SELECT
   // by position. Keep the exposed name independent of that arm's lineage.
   const {declaredType,database,table,origin}=plan.result[i]!.descriptor;
   return Object.freeze({name:select.result[i]!.alias??names[v!.source]![v!.column]!,declaredType,database,table,origin});
  });if(parent)return {columns:Object.freeze(columns)};
  return Object.freeze({ops:Object.freeze(ops),registers:builder.registers,encoding:database.encoding,columns:Object.freeze(columns),parameters:Object.freeze(parameters.names.map(name=>Object.freeze({name}))),database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
 };
}
