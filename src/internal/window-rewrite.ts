import type {LemonValue} from "./lemon-runtime.ts";
import type {ExprNode, OrderTermNode, SelectNode} from "./parse.ts";
import {effectiveOrderTerm, deferredLikelyArgument, sameSortFlags, resolvedExpressionCarrier, type ResolvedExpressionCarrier, expressionStructurallyEqual, type ResolvedColumnUse, type ResolvedResult, type ResolvedSelect, type ResolvedSource, type ResolvedWindow} from "./resolve.ts";
import type {SqlToken} from "./tokenize.ts";
import {productions, tokenIds} from "../generated/parser-tables.ts";

type Reduction=Extract<LemonValue<SqlToken>,{kind:"reduction"}>;
export interface WindowExpressionBinding {readonly source:ResolvedSource;readonly columnIndex:number}
export interface WindowRewriteFunction {readonly window:ResolvedWindow;readonly regAccum:number;readonly regResult:number;readonly argumentColumn:number;readonly filterColumn:number|null;readonly filterCarrier:ResolvedExpressionCarrier|null}
export interface WindowRewriteSortTerm {readonly expression:ExprNode;readonly sourceExpression:ExprNode;readonly binding:WindowExpressionBinding|null;readonly source:"partition"|"order";readonly copiedIntegerToNull:boolean;readonly descending:boolean;readonly nulls:"first"|"last"|null}
export interface WindowLiftedExpression {readonly expression:ExprNode;readonly kind:"column"|"aggregate"|"window";readonly bufferColumn:number;readonly selectDepth:number;readonly aggregateDepthBefore:number|null;readonly aggregateDepthAfter:number|null;readonly correlatedFromScalarSubquery:boolean}
export interface WindowAggregateDepthRepair {readonly expression:ExprNode;readonly selectDepth:number;readonly aggregateDepthBefore:number;readonly aggregateDepthAfter:number}
export interface WindowRewriteOriginalProducer {
 readonly kind:"original";readonly nonFlattenable:true;readonly correlated:true;
 readonly sourcePredicates:readonly ResolvedExpressionCarrier[];
 readonly from:SelectNode["from"];readonly where:ExprNode|null;readonly groupBy:readonly ExprNode[];readonly having:ExprNode|null;
}
export interface WindowRewriteNestedProducer {
 readonly kind:"rewritten-select";readonly nonFlattenable:true;readonly correlated:true;
 readonly parentCompatibleGroup:number;readonly select:WindowRewrittenSelect;
}
export type WindowRewriteProducer=WindowRewriteOriginalProducer|WindowRewriteNestedProducer;
export interface WindowRewrittenSelect {
 readonly compatibleGroup:number;readonly subquery:WindowRewriteProducer;
}
export interface WindowRewriteLayer {
 readonly compatibleGroup:number;readonly windows:readonly WindowRewriteFunction[];readonly producerOrderBy:readonly WindowRewriteSortTerm[];readonly bufferExpressions:readonly ExprNode[];readonly bufferBindings:readonly (WindowExpressionBinding|null)[];readonly lifted:readonly WindowLiftedExpression[];readonly aggregateDepthRepairs:readonly WindowAggregateDepthRepair[];
 readonly iEphCsr:number;readonly duplicateCursors:readonly [number,number,number];readonly regGosub:number;readonly addrGosub:number;
 readonly handoff:readonly [{readonly code:"Gosub";readonly register:number;readonly address:number},{readonly code:"Return";readonly register:number}];
 readonly producer:WindowRewriteProducer;
}
type WindowRewriteLayerState=Omit<WindowRewriteLayer,"producer">;
export interface WindowRewriteGraph {
 readonly source:ResolvedSelect;readonly layers:readonly WindowRewriteLayer[];readonly root:WindowRewrittenSelect|null;
 readonly outer:Readonly<{orderBy:readonly OrderTermNode[];effectiveOrderBy:readonly ReturnType<typeof effectiveOrderTerm>[];originalOrderBy:readonly OrderTermNode[];orderPrefixElided:boolean;limit:ExprNode|null;offset:ExprNode|null;result:readonly ResolvedResult[]}>;
 readonly movedClauses:readonly ["from","where","groupBy","having"];readonly retainedClauses:readonly ["orderBy","limit","offset"];
 readonly multipleWindowPartitions:boolean;readonly frameExecution:"unsupported";
}
function leaves(node:LemonValue<SqlToken>):SqlToken[]{return node.kind==="terminal"?(node.value?[node.value]:[]):node.children.flatMap(leaves)}
function expression(node:Reduction,alias?:string):ExprNode{return Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(node)),reduction:node,...(alias===undefined?{}:{alias})})}
const expressionChild=(node:Reduction)=>node.children.find((child):child is Reduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
/** expr.c:sqlite3ExprIsInteger(...,0). Lemon parentheses have no C Expr
 * counterpart. Unary signs recurse, but do not make a wide literal inline. */
function inlineInteger(node:Reduction,resolved:ResolvedSelect):boolean {
 const alias=resolved.aliasUses?.get(node);
 if(alias)return inlineInteger(alias,resolved);
 if(node.signature==='expr ::= LP expr RP'||node.signature==='expr ::= PLUS|MINUS expr'){
  const child=expressionChild(node);
  return !!child&&inlineInteger(child,resolved);
 }
 const term=node.children[0];
 if(node.signature!=='expr ::= term'||term?.kind!=='reduction'||term.signature!=='term ::= INTEGER')return false;
 const literal=leaves(term)[0];
 // parse.y (including QNUMBER) and util.c:sqlite3GetInt32 give decimal
 // and hex INTEGER tokens EP_IntValue only for a nonnegative int32 magnitude.
 return literal?.kind==='integer'&&BigInt(literal.text.replaceAll('_',''))<=0x7fffffffn;
}
function integerSortTarget(value:ExprNode,resolved:ResolvedSelect):Reduction|undefined {
 let node=value.reduction;
 while(node?.kind==='reduction'){
  const next=resolved.aliasUses?.get(node)??deferredLikelyArgument(node)??
   (node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= expr COLLATE')?expressionChild(node):undefined);
  if(!next)return inlineInteger(node,resolved)?node:undefined;
  node=next;
 }
}
const nullTermRule=productions.find(production=>production.signature==='term ::= NULL|FLOAT|BLOB')!.id;
const exprTermRule=productions.find(production=>production.signature==='expr ::= term')!.id;
/** window.c:exprListAppendList copies, then changes the selected Expr to
 * TK_NULL, leaving enclosing COLLATE/likelihood and the original peer tree. */
function copySortExpression(value:ExprNode,target:Reduction|undefined,resolved:ResolvedSelect):ExprNode {
 const copy=(node:LemonValue<SqlToken>):LemonValue<SqlToken>=>{
  if(node.kind==='terminal')return Object.freeze({...node,value:Object.freeze({...node.value})});
  const alias=target&&resolved.aliasUses?.get(node);
  if(alias)return copy(alias);
  if(node===target){
   const token=Object.freeze({...leaves(node)[0]!,kind:'keyword' as const,text:'NULL'});
   const leaf=Object.freeze({kind:'terminal' as const,tokenId:tokenIds.NULL,value:token});
   const term=Object.freeze({kind:'reduction' as const,rule:nullTermRule,signature:'term ::= NULL|FLOAT|BLOB',children:Object.freeze([leaf])});
   return Object.freeze({kind:'reduction' as const,rule:exprTermRule,signature:'expr ::= term',children:Object.freeze([term])});
  }
  return Object.freeze({...node,children:Object.freeze(node.children.map(copy))});
 };
 const reduction=value.reduction?copy(value.reduction):undefined;
 return Object.freeze({kind:'tokens',tokens:Object.freeze(reduction?leaves(reduction):value.tokens.map(token=>Object.freeze({...token}))),...(reduction?.kind==='reduction'?{reduction}:{})});
}
function sameOrderTerm(parent:ReturnType<typeof effectiveOrderTerm>,producer:WindowRewriteSortTerm,resolved:ResolvedSelect):boolean{
 // expr.c:sqlite3ExprListCompare compares sort flags before sqlite3ExprCompare.
 // The generated sort is a deep copy, so parser-node identity is unavailable.
 return sameSortFlags(parent.term,producer)&&parent.override===undefined&&
  expressionStructurallyEqual(parent.expression,producer.copiedIntegerToNull?producer.expression:producer.sourceExpression,resolved.source.from.items,false,resolved.columnUses);
}
function windowArguments(owner:ExprNode):readonly ExprNode[]{
 const call=owner.reduction;
 if(!call||call.kind!=="reduction")return Object.freeze([]);
 const list=call.children.find((child):child is Reduction=>child.kind==="reduction"&&child.signature.startsWith("exprlist ::="));
 if(!list)return Object.freeze([]);
 const collect=(node:Reduction):ExprNode[]=>{
  if(node.signature==="exprlist ::=")return [];
  const nested=node.children.find((child):child is Reduction=>child.kind==="reduction"&&child.signature.startsWith("nexprlist ::="));
  if(node.signature.startsWith("exprlist ::="))return nested?collect(nested):[];
  const argument=node.children.find((child):child is Reduction=>child.kind==="reduction"&&child.signature.startsWith("expr ::="));
  return [...(nested?collect(nested):[]),...(argument?[expression(argument)]:[])];
 };
 return Object.freeze(collect(list));
}

/** selectWindowRewriteExprCb/selectWindowRewriteSelectCb over immutable nodes.
 * Scalar subqueries are traversed, but only qualified columns owned by the
 * original outer SrcList cross that boundary. Local columns/functions stay put. */
function liftExpressions(owners:readonly ExprNode[],select:ResolvedSelect,main:ResolvedWindow):{readonly lifted:WindowLiftedExpression[];readonly aggregateDepthRepairs:WindowAggregateDepthRepair[]}{
 const output:WindowLiftedExpression[]=[], repairs:WindowAggregateDepthRepair[]=[], outerCursors=new Set(select.sources.map(source=>source.cursorId));
 const uses=new Map<Reduction,{readonly cursorId:number;readonly selectDepth:number}>();
 const collectUses=(resolved:ResolvedSelect):void=>{for(const use of resolved.columnUses)uses.set(use.expression,{cursorId:use.source.cursorId,selectDepth:use.selectDepth});resolved.nested.forEach(collectUses);};
 const aggregates=new Map<Reduction,number>();
 const collectAggregates=(resolved:ResolvedSelect):void=>{for(const [node,depth] of resolved.aggregateUses??[])aggregates.set(node,depth);resolved.nested.forEach(collectAggregates);};
 collectAggregates(select);
 collectUses(select);
 const append=(node:Reduction,kind:WindowLiftedExpression["kind"],depth:number,correlated:boolean,aggDepth:number|null)=>{const expr=expression(node);output.push(Object.freeze({expression:expr,kind,bufferColumn:output.length,selectDepth:depth,aggregateDepthBefore:aggDepth,aggregateDepthAfter:aggDepth===null?null:aggDepth+1,correlatedFromScalarSubquery:correlated}));};
 const walk=(node:LemonValue<SqlToken>,depth:number,owner:ExprNode):void=>{
  if(node.kind!=="reduction")return;
  const nested=node.signature==="expr ::= LP select RP"||node.signature==="expr ::= EXISTS LP select RP"||node.signature==="expr ::= expr in_op LP select RP";
  if(nested){const selected=node.children.find(child=>child.kind==="reduction"&&child.signature.startsWith("select ::="));const semantic=selected?.kind==="reduction"?selected.semantic as SelectNode|undefined:undefined;if(semantic){for(const item of [...semantic.result,...semantic.orderBy.map(term=>term.expr),...(semantic.where?[semantic.where]:[])])if(item.reduction)walk(item.reduction,depth+1,item);}return;}
  const isWindow=node.children.some(child=>child.kind==="reduction"&&child.signature.startsWith("filter_over ::=")&&child.children.some(part=>part.kind==="reduction"&&part.signature.startsWith("over_clause ::=")));
  if(isWindow){if(!select.windows.some(window=>window.owner.reduction===node&&window.compatibleGroup===main.compatibleGroup))append(node,"window",depth,false,null);return;}
  if(aggregates.has(node)){
   if(depth===0)append(node,"aggregate",depth,false,aggregates.get(node)!);
   else {
    // Resolved TK_AGG_FUNCTION.op2 already owns lexical aggregate depth;
    // rewrite adds one only when that owner crosses the introduced SELECT.
    const aggregateDepth=aggregates.get(node)!;
    if(aggregateDepth>=depth)repairs.push(Object.freeze({expression:expression(node),selectDepth:depth,aggregateDepthBefore:aggregateDepth,aggregateDepthAfter:aggregateDepth+1}));
   }
   return;
  }
  if(node.signature==="expr ::= ID|INDEXED|JOIN_KW"||node.signature==="expr ::= nm DOT nm"||node.signature==="expr ::= nm DOT nm DOT nm"){
   const use=uses.get(node);
   if(depth===0)append(node,"column",depth,false,null);else if(use&&outerCursors.has(use.cursorId))append(node,"column",depth,true,null);
   return;
  }
  node.children.forEach(child=>walk(child,depth,owner));
 };
 for(const owner of owners)if(owner.reduction)walk(owner.reduction,0,owner);
 return {lifted:output,aggregateDepthRepairs:repairs};
}

function resolvedBinding(value:ExprNode,uses:ReadonlyMap<Reduction,ResolvedColumnUse>):WindowExpressionBinding|null{
 let node:Reduction|undefined=value.reduction?.kind==="reduction"?value.reduction:undefined;
 while(node){
  const use=uses.get(node);if(use)return Object.freeze({source:use.source,columnIndex:use.columnIndex});
  if(node.signature==="expr ::= LP expr RP"||node.signature.startsWith("expr ::= expr COLLATE")||node.signature==="expr ::= term"){
   const child=node.children.find((item):item is Reduction=>item.kind==="reduction"&&(item.signature.startsWith("expr ::=")||item.signature.startsWith("term ::=")));
   if(child){node=child;continue;}
  }
  return null;
 }
 return null;
}

/** Immutable port of window.c:sqlite3WindowRewrite/sqlite3WindowCodeInit. */
export function sqlite3WindowRewrite(resolved:ResolvedSelect,allocation?:{registers:number;cursors:number},ignoreOuterOrder=false):WindowRewriteGraph{
 // select.c drops ignorable ORDER before window.c walks the remaining EList
 // into the generated SELECT. The first pWin chain is already linked; only
 // later chains are formed by relinking reachable Window expression copies.
 const resultOwners=new Set<Reduction>();
 if(ignoreOuterOrder){
  const visit=(node:LemonValue<SqlToken>):void=>{
   if(node.kind!=='reduction'||node.signature.startsWith('select ::='))return;
   resultOwners.add(node);
   node.children.forEach(visit);
  };
  for(const result of resolved.result)if(result.expression.reduction)visit(result.expression.reduction);
 }
 const groups=new Map<number,ResolvedWindow[]>();const initialGroup=resolved.windows[0]?.compatibleGroup;
 for(const window of resolved.windows){
  const owner=window.owner.reduction;
  if(ignoreOuterOrder&&window.compatibleGroup!==initialGroup&&!(owner?.kind==='reduction'&&resultOwners.has(owner)))continue;
  const group=groups.get(window.compatibleGroup);if(group)group.push(window);else groups.set(window.compatibleGroup,[window]);
 }
 let nextCursor=Math.max(allocation?.cursors??0,Math.max(-1,...resolved.sources.map(source=>source.cursorId))+1),nextRegister=allocation?.registers??0;const layers:WindowRewriteLayerState[]=[];let parentOrder=ignoreOuterOrder?[]:resolved.source.orderBy.map((_,index)=>effectiveOrderTerm(resolved,index));let prefixElided=false;
 const uses=new Map<Reduction,ResolvedColumnUse>();const collectUses=(owner:ResolvedSelect):void=>{for(const use of owner.columnUses)uses.set(use.expression,use);owner.nested.forEach(collectUses);};collectUses(resolved);
 const groupEntries=[...groups.entries()];
 for(const [groupIndex,[compatibleGroup,windows]] of groupEntries.entries()){const main=windows[0]!;
  const sortTerm=(value:ExprNode,source:WindowRewriteSortTerm['source'],flags:Pick<OrderTermNode,'descending'|'nulls'>={descending:false,nulls:null}):WindowRewriteSortTerm=>{
   const target=integerSortTarget(value,resolved);
   return Object.freeze({expression:copySortExpression(value,target,resolved),sourceExpression:value,binding:target?null:resolvedBinding(value,uses),source,copiedIntegerToNull:!!target,descending:flags.descending,nulls:flags.nulls});
  };
  const producerOrderBy=Object.freeze([...main.partitionBy.map(value=>sortTerm(value,'partition')),...main.orderBy.map((value,index)=>sortTerm(value,'order',main.orderTerms[index]))]);
  // Only the last coroutine delivers rows to the root. Across layers, prove
  // delivery for the unpartitioned cumulative schedules: vdbe returns the
  // current ROWS input, or drains the completed peer in append order before
  // accepting the next peer. Keep the outer sorter for other schedules.
  const deliversOrdered=groupEntries.length===1||windows.every(win=>{
   const frame=win.frame;
   return win.partitionBy.length===0&&frame.start.kind==='unbounded'&&frame.end.kind==='current'&&frame.exclusion===null&&
    (frame.type==='rows'||['sum','total','avg','count'].includes(win.functionName));
  });
  if(!ignoreOuterOrder&&groupIndex===groupEntries.length-1&&(parentOrder.length===0||deliversOrdered)&&parentOrder.length<=producerOrderBy.length&&parentOrder.every((term,index)=>{
   const producer=producerOrderBy[index]!;
   return (groupEntries.length===1||producer.binding!==null)&&sameOrderTerm(term,producer,resolved);
  })){parentOrder=[];prefixElided=true;}
  const terminalRewrite=liftExpressions([...resolved.result.map(result=>result.expression),...parentOrder.map(term=>term.expression),...groupEntries.slice(groupIndex+1).flatMap(([,pending])=>pending.flatMap(window=>[...window.partitionBy,...window.orderBy,...windowArguments(window.owner)]))],resolved,main),lifted=terminalRewrite.lifted,buffer:ExprNode[]=lifted.map(item=>item.expression),bufferBindings:(WindowExpressionBinding|null)[]=buffer.map(value=>resolvedBinding(value,uses));
  for(const value of [...main.partitionBy,...main.orderBy]){buffer.push(value);bufferBindings.push(resolvedBinding(value,uses));}
  const functions=windows.map(window=>{const argumentColumn=buffer.length;for(const value of windowArguments(window.owner)){buffer.push(value);bufferBindings.push(resolvedBinding(value,uses));}const filterReduction=window.filter?.reduction;const filterExpr=filterReduction?.kind==='reduction'?filterReduction.children.find((child):child is Reduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::=')):undefined;const filterCarrier=filterExpr?resolvedExpressionCarrier(resolved,filterExpr):null;const filterValue=filterExpr?expression(filterExpr):null;const filterColumn=filterValue?(buffer.push(filterValue),bufferBindings.push(resolvedBinding(filterValue,uses)),buffer.length-1):null;return Object.freeze({window,argumentColumn,filterColumn,filterCarrier,regAccum:++nextRegister,regResult:++nextRegister});});
  if(buffer.length===0){buffer.push(Object.freeze({kind:"tokens",tokens:Object.freeze([])}));bufferBindings.push(null);}
  const iEphCsr=nextCursor;nextCursor+=4;const regGosub=++nextRegister,addrGosub=layers.length,handoff=Object.freeze([{code:"Gosub" as const,register:regGosub,address:addrGosub},{code:"Return" as const,register:regGosub}] as const);
  // The producer edge is attached after all layer-local state is complete. Only
  // the first rewrite owns the original clauses; later incompatible rewrites
  // consume the complete Select produced by the preceding recursive rewrite.
  layers.push(Object.freeze({compatibleGroup,windows:Object.freeze(functions),producerOrderBy,bufferExpressions:Object.freeze(buffer),bufferBindings:Object.freeze(bufferBindings),lifted:Object.freeze(lifted),aggregateDepthRepairs:Object.freeze(terminalRewrite.aggregateDepthRepairs),iEphCsr,duplicateCursors:Object.freeze([iEphCsr+1,iEphCsr+2,iEphCsr+3]) as readonly [number,number,number],regGosub,addrGosub,handoff}));
 }
 // Capture original predicate identities on the moved producer edge, not
 // rewritten parent expressions. ON predicates precede WHERE as before.
 const sourcePredicates:ResolvedExpressionCarrier[]=[];
 for(const item of resolved.source.from.items)if(item.on?.reduction?.kind==='reduction')sourcePredicates.push(resolvedExpressionCarrier(resolved,item.on.reduction));
 if(resolved.source.where?.reduction?.kind==='reduction')sourcePredicates.push(resolvedExpressionCarrier(resolved,resolved.source.where.reduction));
 let root:WindowRewrittenSelect|null=null;
 const linked:WindowRewriteLayer[]=[];
 for(const [index,unlinked] of layers.entries()){
  const producer:WindowRewriteProducer=index===0
   ?Object.freeze({kind:"original" as const,nonFlattenable:true as const,correlated:true as const,sourcePredicates:Object.freeze(sourcePredicates),from:resolved.source.from,where:resolved.source.where,groupBy:resolved.source.groupBy,having:resolved.source.having})
   :Object.freeze({kind:"rewritten-select" as const,nonFlattenable:true as const,correlated:true as const,parentCompatibleGroup:unlinked.compatibleGroup,select:root!});
  const layer:WindowRewriteLayer=Object.freeze({...unlinked,producer});
  linked.push(layer);
  root=Object.freeze({compatibleGroup:layer.compatibleGroup,subquery:producer});
 }
 return Object.freeze({source:resolved,layers:Object.freeze(linked),root,outer:Object.freeze({orderBy:Object.freeze(parentOrder.map(({term})=>term)),effectiveOrderBy:Object.freeze(parentOrder),originalOrderBy:resolved.source.orderBy,orderPrefixElided:prefixElided,limit:resolved.source.limit,offset:resolved.source.offset,result:resolved.result}),movedClauses:Object.freeze(["from","where","groupBy","having"] as const),retainedClauses:Object.freeze(["orderBy","limit","offset"] as const),multipleWindowPartitions:resolved.multipleWindowPartitions,frameExecution:"unsupported"});
}
