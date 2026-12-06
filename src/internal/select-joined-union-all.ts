import {KeyInfo, type BuiltinCollation} from './comparison.ts';
import type {Expression} from './expression-compiler.ts';
import type {ExprNode, SelectNode} from './parse.ts';
import type {ParameterBuilder, Op, Program} from './program.ts';
import {expandAndResolveSelect, NameResolutionError, type ResolvedSelect} from './resolve.ts';
import {legacyOrderPosition} from './select-order.ts';
import {emitSelectDestination, publishCoroutineOrder, SelectProgramBuilder, type SelectDest} from './select-program.ts';
import {sqliteAsciiFold} from './sqlite-case.ts';
import {JSQLiteError} from './sqlite-error.ts';
import type {BtreeDatabase} from './btree.ts';
import type {PrivateStateLimits} from './private-state.ts';
import type {SchemaGraph} from './schema.ts';

type DestinationOwner = {builder:SelectProgramBuilder<Op>;parameters:ParameterBuilder;destination:SelectDest};
type CompileArgs = [select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,maxResultBytes:number,privateStateLimits:PrivateStateLimits];
type DecodeExpression = (reduction:NonNullable<ExprNode['reduction']>)=>Expression;
type EmitExpression = (expression:Expression,ops:Op[],allocate:()=>number,parameters:ParameterBuilder)=>number;
type EmitJoinedRows = (
  select:SelectNode, plan:ResolvedSelect, schema:SchemaGraph, database:BtreeDatabase, maxRows:number,
  maxWorkUnits:number, maxResultBytes:number, privateStateLimits:PrivateStateLimits,
  owner:DestinationOwner & {ops:Op[]},
)=>void;

// select.c multiSelectByMerge orders the arms independently. This legacy
// fallback instead feeds one eager sorter; move construction, not scheduling.
// The row producer adapter installs FROM inputs before lowering the scan.
export function createJoinedUnionAllCompiler(decode:DecodeExpression, emitExpression:EmitExpression, emitJoinedRows:EmitJoinedRows) {
  function compileJoinedUnionAll(...args:CompileArgs):Program|undefined;
  function compileJoinedUnionAll(...args:[...CompileArgs,parent:DestinationOwner]):{columns:Program['columns']}|undefined;
  function compileJoinedUnionAll(
    select:SelectNode,schema:SchemaGraph,database:BtreeDatabase,maxRows:number,maxWorkUnits:number,
    maxResultBytes:number,privateStateLimits:PrivateStateLimits,parent?:DestinationOwner,
  ):Program|{columns:Program['columns']}|undefined {
    const first=select.arms[0];
    if(!first||first.from.items.length<2||first.result.length!==1||
       select.arms.slice(1).some(arm=>arm.operatorFromPrior!=='union-all'||arm.from.items.length!==0||arm.where!==null||arm.result.length!==1)||
       select.orderBy.length!==1||select.limit||select.offset)return undefined;
    const term=select.orderBy[0]!;
    if(legacyOrderPosition(term.expr,true,decode)!==1n)return undefined;

    const leftSelect:SelectNode={...select,result:first.result,from:first.from,where:first.where,
      hasDistinct:first.hasDistinct,hasGroupBy:first.hasGroupBy,hasHaving:first.hasHaving,
      orderBy:Object.freeze([]),limit:null,offset:null,hasOrderBy:false,hasLimit:false,
      hasCompound:false,arms:Object.freeze([first])};
    let expanded:ResolvedSelect;
    try{expanded=expandAndResolveSelect(leftSelect,schema,null,parent?.builder.cursors??0);}
    catch(error){
      if(error instanceof NameResolutionError)throw new JSQLiteError('sqlite',error.message,{code:1,extendedCode:error.extendedCode});
      throw error;
    }

    const builder=parent?.builder??new SelectProgramBuilder<Op>(),ops=builder.ops;
    const allocate=()=>builder.register();
    const parameters:ParameterBuilder=parent?.parameters??{maximum:0,names:[],named:new Map()};
    const sorterCursor=Math.max(builder.cursors,...expanded.sources.map(source=>source.cursorId))+3;
    const collation=sqliteAsciiFold(expanded.result[0]!.descriptor.collation) as BuiltinCollation;
    builder.reserveCursorsThrough(sorterCursor);
    ops.push({code:'SorterOpen',p1:sorterCursor,keyInfo:new KeyInfo({
      encoding:database.encoding,totalFieldCount:1,keyFieldCount:1,
      terms:[{collation,desc:term.descending,nullsLarge:term.nulls==='last'?!term.descending:term.nulls==='first'?term.descending:false}],
    })});
    emitJoinedRows(leftSelect,expanded,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,
      {builder,ops,parameters,destination:{kind:'sorter',cursor:sorterCursor}});
    for(const arm of select.arms.slice(1)){
      const value=emitExpression(decode(arm.result[0]!.reduction!),ops,allocate,parameters);
      ops.push({code:'SorterInsert',p1:sorterCursor,keyStart:value,keyCount:1,payload:value,payloadCount:1});
    }

    const output=allocate(),sortAt=ops.length;
    const sort={code:'SorterSort' as const,p1:sorterCursor,emptyJump:0};
    ops.push(sort,{code:'SorterData',p1:sorterCursor,p2:output,count:1});
    emitSelectDestination(ops,parent?.destination??{kind:'output'},output,1);
    ops.push({code:'SorterNext',p1:sorterCursor,p2:sortAt+1});
    sort.emptyJump=ops.length;
    if(!parent)ops.push({code:'Halt'});
    const columns=Object.freeze(expanded.result.map(({name,descriptor:{declaredType,database,table,origin}})=>
      Object.freeze({name,declaredType,database,table,origin})));
    if(parent){publishCoroutineOrder(parent.destination,[0]);return {columns};}
    return Object.freeze({ops:Object.freeze(ops),registers:builder.registers,encoding:database.encoding,columns,
      parameters:Object.freeze(parameters.names.map(name=>Object.freeze({name}))),database,
      maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
  }
  return compileJoinedUnionAll;
}
