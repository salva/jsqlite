import {JSQLiteError} from './sqlite-error.ts';
import {requireCollation, selectComparisonCollation} from './collation.ts';
import {KeyInfo, type BuiltinCollation} from './comparison.ts';
import {builtinFunction,builtinWritesSubtype} from './functions.ts';
import type {LemonValue} from './lemon-runtime.ts';
import type {Mem, MemAffinity} from './mem.ts';
import type {ExprNode, SelectNode} from './parse.ts';
import type {Op, ParameterBuilder} from './program.ts';
import {resolvedCollationFlag, resolvedExpressionCollation, resolvedResultColumn, resultAffinity, type resolvedDerivedField, type ResolvedSelect, type ResolvedSource} from './resolve.ts';
import type {TableNode} from './schema.ts';
import {sqliteAsciiFold} from './sqlite-case.ts';
import type {SqlToken} from './tokenize.ts';

export type SubqueryExpression=Extract<Expression,{kind:"scalar-subquery"}>|Extract<Expression,{kind:"in-subquery"}>;
export type AggregateOrderTerm={expression:Expression;descending:boolean;nullsLarge:boolean};
export type Expression = (
 | {kind:"variable";spelling:string;startByte?:number}
 | {kind:"mem";value:Mem;collation?:BuiltinCollation}
 | {kind:"literal";value:null|bigint|number|string|Uint8Array;integerTokenTruth?:boolean;booleanKeyword?:boolean; emptyListTruthFlag?:true}
 | {kind:"column";fixedRowid?:bigint;knownNotNull?:boolean;indexedVirtual?:{cursor:number;slot:number};defaultColumn?:TableNode['columns'][number]|null|undefined;resolvedSource?:ResolvedSource;identifierTokens?:readonly {text:string}[];generated?:Expression;strictGenerated?:{table:string;column:string;type:string};index:number;name:string;cursor?:number;payloadIndex?:number;physicalColumnIndex?:number|undefined;aggregateColumn?:{owner:import("./resolve.ts").AggregateColumnOwner;iAgg:number};collation?:BuiltinCollation;affinity?:MemAffinity}
 | {kind:"if-null-row";cursor:number;value:Expression}
 | {kind:"unary";op:string;value:Expression}
 | {kind:"binary";op:string;left:Expression;right:Expression;resolvedIsComparison?:true}
 | {kind:"vector";fields:Expression[]}
 | {kind:"collate";value:Expression;collation:string}
 | {kind:"cast";value:Expression;affinity:MemAffinity}
 | {kind:"call";name:string;args:Expression[];pureContext?:'generated';deferredAffinity?:true}
 | {kind:"aggregate";name:string;args:Expression[];collation:BuiltinCollation;distinct:boolean;filter:Expression|null;orderBy:AggregateOrderTerm[]}
 | {kind:"scalar-subquery";select:SelectNode;exists?:true;resolved?:import('./resolve.ts').ResolvedSelect|undefined}
 | {kind:"in-subquery";left:Expression;select:SelectNode;negated:boolean;resolved?:import('./resolve.ts').ResolvedSelect|undefined}
 | {kind:"in-list";left:Expression;values:Expression[];negated:boolean}
 | {kind:"between";value:Expression;lower:Expression;upper:Expression;negated:boolean}
 | {kind:"register";index:number;knownNotNull?:boolean;affinity?:MemAffinity;collation?:string;explicitCollation?:true}
 | {kind:"case";operand:Expression|null;pairs:[Expression,Expression][];otherwise:Expression|null}) & {
  indexedValue?: {cursor:number;slot:number;maybeNullRow:boolean;subtypeDemand:boolean};
 };

// expr.c sqlite3ExprVectorSize: scalar consumers remain width one.
export function expressionVectorWidth(value:Expression):number {
 return value.kind==='vector'?value.fields.length:value.kind==='scalar-subquery'&&!value.exists?(value.resolved?.result.length??value.select.result.length):1;
}

// expr.c CodeRunJustOnce queues function-free constants for FinishCoding.
// Track that phase for diagnostics only; executable operations are not moved.
function factorsIntoInit(value:Expression):boolean {
 switch(value.kind){
  case 'literal':case 'variable':return true;
  case 'collate':case 'cast':case 'unary':return factorsIntoInit(value.value);
  case 'binary':return factorsIntoInit(value.left)&&factorsIntoInit(value.right);
  case 'vector':return value.fields.every(factorsIntoInit);
  case 'between':return [value.value,value.lower,value.upper].every(factorsIntoInit);
  case 'in-list':return value.left.kind!=='vector'&&[value.left,...value.values].every(factorsIntoInit);
  case 'case':return (!value.operand||factorsIntoInit(value.operand))&&value.pairs.every(pair=>pair.every(factorsIntoInit))&&(!value.otherwise||factorsIntoInit(value.otherwise));
  default:return false;
 }
}
export type WidthDiagnostics={immediate?:string;init?:string};

// A projection owner supplies one state for all expressions it codes, not
// one per CASE. Callers without a list still get a single-expression boundary.
export function withWidthDiagnostics<T>(code:(diagnostics:WidthDiagnostics)=>T):T {
 const diagnostics:WidthDiagnostics={};
 const result=code(diagnostics);
 const message=diagnostics.immediate??diagnostics.init;
 if(message)throw new JSQLiteError('sqlite',message,{code:1});
 return result;
}

function hasBooleanSubquery(node:Expression):boolean {
  switch(node.kind){
    case 'scalar-subquery':case 'in-subquery':return true;
    case 'binary':return hasBooleanSubquery(node.left)||hasBooleanSubquery(node.right);
    case 'unary':case 'cast':return hasBooleanSubquery(node.value);
    // sqlite3ExprAddCollateToken attaches the child without EP_Propagate.
    case 'collate':return false;
    case 'column':return !!node.generated&&hasBooleanSubquery(node.generated);
    case 'call':return node.args.some(hasBooleanSubquery);
    case 'aggregate':return node.args.some(hasBooleanSubquery)||!!node.filter&&hasBooleanSubquery(node.filter)||node.orderBy.some(term=>hasBooleanSubquery(term.expression));
    case 'vector':return node.fields.some(hasBooleanSubquery);
    case 'in-list':return hasBooleanSubquery(node.left)||node.values.some(hasBooleanSubquery);
    case 'between':return hasBooleanSubquery(node.value)||hasBooleanSubquery(node.lower)||hasBooleanSubquery(node.upper);
    case 'case':return !!node.operand&&hasBooleanSubquery(node.operand)||node.pairs.some(pair=>pair.some(hasBooleanSubquery))||!!node.otherwise&&hasBooleanSubquery(node.otherwise);
    default:return false;
  }
}
// expr.c sqlite3ExprCanBeNull strips unary +/- but not COLLATE.
function exprCanBeNull(node:Expression):boolean {
 while(node.kind==='unary'&&(node.op==='+'||node.op==='-'))node=node.value;
 // A schema NOT NULL declaration alone cannot rule out a NULL-extended row.
 if(node.kind==='register'&&node.knownNotNull)return false;
 if(node.kind==='column'&&!node.aggregateColumn){
   if(node.knownNotNull)return false;
   const source=node.resolvedSource;
   if(source?.table.kind==='table'&&!source.joinFromLeft.left&&!source.leftOfRightJoin)
     return node.index>=0&&!source.table.columns[node.index]?.notNull;
 }
 return node.kind!=='literal'||node.value===null||node.booleanKeyword===true;
}

export function booleanRhsFirst(node:Extract<Expression,{kind:'binary'}>):boolean {
  return hasBooleanSubquery(node.left)&&!hasBooleanSubquery(node.right);
}

// expr.c sqlite3ExprSimplifiedAndOr, for truth flags supplied by the
// EP_IsTrue/False provenance. Keep this out of binding and aggregate traversal.
export function simplifyBoolean(expression:Expression):Expression {
  if(expression.kind!=='binary'||(expression.op!=='AND'&&expression.op!=='OR'))return expression;
  const right=simplifyBoolean(expression.right),left=simplifyBoolean(expression.left);
  const truth=(operand:Expression,value:bigint)=>operand.kind==='literal'&&(operand.emptyListTruthFlag||operand.integerTokenTruth||operand.booleanKeyword)&&(value===0n?operand.value===0n:operand.value!==0n);
  if(truth(left,1n)||truth(right,0n))return expression.op==='AND'?right:left;
  if(truth(right,1n)||truth(left,0n))return expression.op==='AND'?left:right;
  return expression;
}

export function comparisonAffinity(a:MemAffinity|undefined,b:MemAffinity|undefined):MemAffinity{
 if(a&&b)return a==="integer"||a==="real"||a==="numeric"||a==="flexnum"||b==="integer"||b==="real"||b==="numeric"||b==="flexnum"?"numeric":"blob";
 return a??b??"blob";
}
// expr.c: EP_Collate propagates through Expr children and ExprLists, not
// SELECTs. Row IN values are an x.pSelect, not the scalar IN x.pList.
function collationChildren(x:Expression):readonly Expression[]{
 switch(x.kind){
  case 'unary':case 'cast':return [x.value];
  case 'binary':return [x.left,x.right];
  case 'call':case 'aggregate':return x.args;
  case 'vector':return x.fields;
  case 'between':return [x.value,x.lower,x.upper];
  case 'in-list':return x.left.kind==='vector'?[x.left]:[x.left,...x.values];
  case 'in-subquery':return [x.left];
  case 'case':return [...(x.operand?[x.operand]:[]),...x.pairs.flat(),...(x.otherwise?[x.otherwise]:[])];
  default:return [];
 }
}
function hasExplicitCollation(x:Expression):boolean{
 return x.kind==='collate'||x.kind==='register'&&x.explicitCollation===true||collationChildren(x).some(hasExplicitCollation);
}

// sqlite3ExprCollSeq follows one selected path, even if it ends without
// a sequence. The derived null-row adapter retains implicit column semantics.
export function expressionCollation(x:Expression):string|undefined{
 switch(x.kind){
  case 'collate':case 'mem':case 'register':return x.collation;
  case 'column':return x.index<0?undefined:x.collation;
  case 'if-null-row':case 'cast':return expressionCollation(x.value);
  case 'vector':return x.fields[0]?expressionCollation(x.fields[0]):undefined;
  case 'call':if(x.deferredAffinity&&x.args[0])return expressionCollation(x.args[0]);break;
  case 'unary':if(x.op==='+')return expressionCollation(x.value);break;
 }
 const selected=collationChildren(x).find(hasExplicitCollation);
 return selected?expressionCollation(selected):undefined;
}
export const collation=(x:Expression):BuiltinCollation=>requireCollation(expressionCollation(x)??'binary');
export const explicitCollation=(x:Expression):string|undefined=>hasExplicitCollation(x)?expressionCollation(x):undefined;

// sqlite3BinaryCompareCollSeq: only an unflagged left lookup can fall back
// to the right. Default BINARY is a consumer choice, not an Expr sequence.
export function binaryCollation(left:Expression,right:Expression):BuiltinCollation{
 const named=selectComparisonCollation(hasExplicitCollation(left),hasExplicitCollation(right),()=>expressionCollation(left),()=>expressionCollation(right));
 return requireCollation(named??'binary');
}
// expr.c TK_FUNCTION and select.c:updateAccumulator acquire only for
// SQLITE_FUNC_NEEDCOLL (the registry's need-collation flag). The first
// non-null argument collation wins, even over a later explicit COLLATE.
// Function result collation is a different contract (sqlite3ExprCollSeq).
export function functionArgumentCollation(name:string,args:readonly Expression[]):BuiltinCollation{
 if(!builtinFunction(name)?.flags.includes('need-collation'))return 'binary';
 for(const arg of args){const named=expressionCollation(arg);if(named!==undefined)return requireCollation(named);}
 return 'binary';
}

// A generated TK_COLUMN carries affinity and implicit CollSeq, not EP_Collate.
export function derivedSemanticField({affinity,collation}:ReturnType<typeof resolvedDerivedField>):Expression {
 return {kind:'register',index:0,...(affinity?{affinity}:{}),collation:sqliteAsciiFold(collation)};
}
export function columnDefault(column:TableNode['columns'][number]|null|undefined):Pick<Extract<Op,{code:'Column'}>,'columnDefault'> {
 return column?.defaultExpr?{columnDefault:{expression:column.defaultExpr,affinity:column.affinity}}:{};
}

// The enclosing compiler owns reduction lowering (including aggregate lookup)
// and SELECT production. Consult it only at the existing operand syntax sites;
// allocate, parameter slots and any linked SELECT destination remain call-owned.
export function createExpressionCompiler(expressionFromReduction:(node:LemonValue<SqlToken>)=>Expression) {
 const expressionAffinity=(x:Expression):MemAffinity|undefined=>{
  if(x.kind==='if-null-row')return expressionAffinity(x.value);
  if(x.kind==='scalar-subquery'&&!x.exists){
   const item=x.resolved?.result[0],node=item?.expression.reduction??x.select.result[0]?.reduction;
   if(x.resolved?.valuesResultPlan&&item)return expressionAffinity(subquerySemanticField(item.expression,x.resolved,0));
   if(x.resolved&&item)return resultAffinity(item,x.resolved);
   return node?expressionAffinity(expressionFromReduction(node)):undefined;
  }
  return x.kind==="call"&&x.deferredAffinity?expressionAffinity(x.args[0]!):x.kind==="column"||x.kind==="register"?x.affinity:x.kind==="cast"?x.affinity:x.kind==="collate"?expressionAffinity(x.value):undefined;
 };
 const savedRegister=(field:Expression,index:number):Extract<Expression,{kind:'register'}>=>{
  const affinity=expressionAffinity(field),named=expressionCollation(field);
  return {kind:'register',index,...(!exprCanBeNull(field)?{knownNotNull:true}:{}),...(affinity?{affinity}:{}),...(named!==undefined?{collation:named}:{}),...(hasExplicitCollation(field)?{explicitCollation:true}:{})};
 };
 // expr.c:sqlite3CompareAffinity for IN(SELECT): two affine operands use
 // NUMERIC if either is numeric, otherwise NONE (Mem BLOB affinity).
 function inComparisonAffinity(left:Expression,right:Expression):MemAffinity{
  return comparisonAffinity(expressionAffinity(left),expressionAffinity(right));
 }
 function subquerySemanticField(item:ExprNode,linked:ResolvedSelect|undefined,index:number):Expression {
  const column=linked?.valuesResultColumns?.[index];
  if(column)return derivedSemanticField(column);
  const prepared=linked?.valuesResultPlan;
  if(prepared)return subquerySemanticField(prepared.result[index]!.expression,prepared,index);
  if(linked){
   const column=resolvedResultColumn(linked.result[index]!),node=item.reduction;
   const affinity=resultAffinity(linked.result[index]!,linked),named=node?resolvedExpressionCollation(node,linked):column?.collation;
   // Preserve the name (including unavailable names) until the chosen
   // comparison operand or key consumer acquires the sequence.
   return {kind:'register',index:0,...(affinity?{affinity}:{}),...(named!=null?{collation:sqliteAsciiFold(named)}:{}),...(node&&resolvedCollationFlag(node,linked)?{explicitCollation:true}:{})};
  }
  if(!item.reduction)throw new JSQLiteError('unsupported','SELECT field semantics require linked result',{unsupportedClassification:'temporary'});
  return expressionFromReduction(item.reduction);
 }

 function compileExpressionTree(expression:Expression,ops:Op[],allocate:()=>number,parameters?:ParameterBuilder,compileSubquery?:(expression:SubqueryExpression, diagnostics?:WidthDiagnostics)=>number,predicateContext:false|"false-or-null"|"true-or-null"|"false-only"|"true-only"=false,outerOn=false,diagnostics?:WidthDiagnostics):number {
   const code=(state:WidthDiagnostics)=>codeExpression(expression,ops,allocate,parameters,compileSubquery,predicateContext,outerOn,state);
   return diagnostics?code(diagnostics):withWidthDiagnostics(code);
 }
 let suppressIndexedValues=false;
 function codeExpression(expression:Expression,ops:Op[],allocate:()=>number,parameters:ParameterBuilder|undefined,compileSubquery:((expression:SubqueryExpression, diagnostics?:WidthDiagnostics)=>number)|undefined,predicateContext:false|"false-or-null"|"true-or-null"|"false-only"|"true-only",outerOn:boolean,
   diagnostics:WidthDiagnostics,atInit=false,synthetic?:'case-eq'|'between-and'|'between-compare',requestedTarget?:number):number {
   const destination=()=>requestedTarget??allocate();
   // expr.c indexed-expression lookup is a value path, not a comparison
   // rewrite. Keep the original tree for affinity, collation and NULL fallback.
   const indexed=expression.indexedValue;
   const canReturnSubtype=(value:Expression):boolean=>{
     switch(value.kind){
       case 'call':return builtinWritesSubtype(value.name)||value.args.some(canReturnSubtype);
       case 'cast':case 'collate':return canReturnSubtype(value.value);
       case 'unary':return value.op==='+'&&canReturnSubtype(value.value);
       case 'case':return !!value.operand&&canReturnSubtype(value.operand)||value.pairs.some(pair=>pair.some(canReturnSubtype))||!!value.otherwise&&canReturnSubtype(value.otherwise);
       default:return false;
     }
   };
   if(indexed&&!suppressIndexedValues&&!(indexed.subtypeDemand&&canReturnSubtype(expression))){
     const target=destination();
     const guard=indexed.maybeNullRow?ops.length:undefined;
     if(guard!==undefined)ops.push({code:'IfNullRow',p1:indexed.cursor,p2:0,p3:target});
     ops.push({code:'Column',p1:indexed.slot,p2:target,p3:indexed.cursor});
     if(guard!==undefined){
       const done=ops.length;
       ops.push({code:'Goto',p2:0});
       (ops[guard] as {p2:number}).p2=ops.length;
       suppressIndexedValues=true;
       try{
         const actual=codeExpression(expression,ops,allocate,parameters,compileSubquery,false,outerOn,diagnostics,atInit,synthetic,target);
         if(actual!==target)ops.push({code:'Copy',p1:actual,p2:target});
       }finally{suppressIndexedValues=false;}
       (ops[done] as {p2:number}).p2=ops.length;
     }
     return target;
   }
   // Scalar SELECT width errors only set an empty parse diagnostic; tuple
   // errors and vector comparison mismatches replace it. FinishCoding
   // does not enter the initialization list after a main-body error.
   const reportWidth=(width?:number):number=>{
     const message=width===undefined?'row value misused':`sub-select returns ${width} columns - expected 1`;
     const phase=atInit?'init':'immediate';
     if(width===undefined||!diagnostics[phase])diagnostics[phase]=message;
     // Failed prepare discards the program; provide a scratch destination
     // so native-style continued coding can visit the remaining arms.
     return allocate();
   };
   // expr.c ExprIfTrue/False: only boolean branch owners delegate this
   // contract. Arithmetic, comparisons, function args and CASE values code values.
   // Rejection consumers use false-or-null; a branch leaf must pass its actual
   // polarity/NULL policy. A boolean true here cannot describe that contract.
   const invertContext=(context:typeof predicateContext):typeof predicateContext=>context==='false-or-null'?'true-or-null':context==='true-or-null'?'false-or-null':context==='false-only'?'true-only':context==='true-only'?'false-only':context;
   // select.c sqlite3SetJoinExpr marks expression children, not attached SELECTs.
   const emit=(e:Expression,context:typeof predicateContext=false,target?:number,origin?:typeof synthetic):number=>codeExpression(e,ops,allocate,parameters,compileSubquery,context,outerOn,diagnostics,atInit,origin,target);
   const emitTo=(e:Expression,target:number):void=>{
     const actual=emit(e,false,target);
     if(actual!==target)ops.push({code:'Copy',p1:actual,p2:target});
   };
   const emitTemp=(e:Expression,origin?:typeof synthetic):number=>codeExpression(e,ops,allocate,parameters,compileSubquery,false,outerOn,diagnostics,atInit||!outerOn&&factorsIntoInit(e),origin);
   // Shared exprCodeVector carrier for comparisons and saved BETWEEN operands.
   const vectorOperand=(value:Expression):Expression=>{
     if(value.kind!=='scalar-subquery'||value.exists||expressionVectorWidth(value)<=1)return value;
     if(!compileSubquery)throw new JSQLiteError('unsupported','vector SELECT destination is not implemented',{unsupportedClassification:'temporary'});
     // exprCodeSubselect shares Parse with the enclosing vector comparison or
     // saved operand. After nErr, a second SELECT is not entered, but the
     // caller can still visit inline fields. Reserve only scratch registers.
     const width=expressionVectorWidth(value);
     let first:number;
     if(diagnostics.immediate||(atInit&&diagnostics.init)){
       first=allocate();for(let i=1;i<width;i++)allocate();
     }else first=compileSubquery(value,diagnostics);
     const fields=value.resolved?.result??value.select.result.map(expression=>({expression}));
     return {kind:'vector',fields:fields.map((item,i)=>{
       const field=subquerySemanticField(item.expression,value.resolved,i);
       return field.kind==='register'?{...field,index:first+i}:savedRegister(field,first+i);
     })};
   };
   // sqlite3ExprToRegister after exprCodeVector: save the value once and
   // retain its expression affinity and independent collation provenance.
   const saveField=(field:Expression)=>savedRegister(field,emitTemp(field));
   const saveOperand=(value:Expression):Expression=>{
     const operand=vectorOperand(value);
     return operand.kind==='vector'?{kind:'vector',fields:operand.fields.map(saveField)}:savedRegister(operand,emitTemp(operand));
   };
   if(expression.kind==="register") { const r=allocate();ops.push({code:"Copy",p1:expression.index,p2:r});return r; }
   if(expression.kind==="variable") { if(!parameters)throw new JSQLiteError("internal","missing parameter builder");const spelling=expression.spelling;let index:number;const retained=expression.startByte===undefined?undefined:parameters.positions?.get(expression.startByte);if(retained!==undefined)index=retained;else if(spelling==="?")index=parameters.maximum+1;else if(spelling[0]==="?")index=Number(spelling.slice(1));else index=parameters.named.get(spelling)??parameters.maximum+1;if(!Number.isSafeInteger(index)||index<1||index>32766)throw new JSQLiteError("sqlite","variable number must be between ?1 and ?32766",{code:1});if(spelling!=="?"&&!parameters.named.has(spelling))parameters.named.set(spelling,index);while(parameters.names.length<index)parameters.names.push(null);if(spelling!=="?"&&parameters.names[index-1]===null)parameters.names[index-1]=spelling;parameters.maximum=Math.max(parameters.maximum,index);const r=destination();ops.push({code:"Variable",p1:index,p2:r});return r; }
   if(expression.kind==="literal") { const r=destination(),v=expression.value;if(v===null)ops.push({code:"Null",p2:r});else if(typeof v==="bigint")ops.push({code:"Integer",p1:v,p2:r});else if(typeof v==="number")ops.push({code:"Real",p1:v,p2:r});else if(typeof v==="string")ops.push({code:"String8",p1:new TextEncoder().encode(v),p2:r});else ops.push({code:"Blob",p1:v,p2:r});return r; }
   if(expression.kind==="scalar-subquery") {
     const width=expressionVectorWidth(expression);
     if(!expression.exists&&width!==1)return reportWidth(width);
     // sqlite3CodeSubselect does not enter a child SELECT on pending nErr.
     if(diagnostics.immediate||(atInit&&diagnostics.init))return allocate();
     if(compileSubquery)return compileSubquery(expression,diagnostics);
     // expr.c:sqlite3CodeSubselect initializes SRT_Mem to NULL and replaces it
     // from only the first row. This initial route admits the finite no-FROM
     // producer; all source/correlation shapes remain atomic prepare failures.
     const select=expression.select;
     if(select.result.length!==1)throw new JSQLiteError("sqlite",`sub-select returns ${select.result.length} columns - expected 1`,{code:1});
     if(select.from.items.length||select.where||select.hasDistinct||select.hasGroupBy||select.hasHaving||select.hasOrderBy||select.hasCompound||select.hasValues||select.offset||select.hasLimit)
       throw new JSQLiteError("unsupported","this scalar subquery shape is not implemented",{unsupportedClassification:"temporary"});
     const result=allocate();ops.push({code:"Null",p2:result});
     const item=select.result[0]!;
     if(!item.reduction)throw new JSQLiteError("internal","generated scalar subquery result lost its expression");
     const value=compileExpressionTree(expressionFromReduction(item.reduction),ops,allocate,parameters);
     ops.push({code:"Copy",p1:value,p2:result});
     return result;
   }
   if(expression.kind==="in-subquery") {
     if(compileSubquery)return compileSubquery(expression);
     throw new JSQLiteError("unsupported","this IN subquery shape is not implemented",{unsupportedClassification:"temporary"});
   }
   if(expression.kind==="between") {
     // expr.c:exprCodeBetween saves exprCodeVector's entire left before either
     // comparison. Registers keep each field's affinity and EP_Collate carrier;
     // the ordinary binary/AND owners then handle width, NULL and branch order.
     const left=saveOperand(expression.value);
     const context=expression.negated?invertContext(predicateContext):predicateContext;
     // exprCodeBetween builds zero-flag AND and comparisons. A bound's
     // EP_Subquery does not propagate through these synthetic nodes.
     const result=emit({kind:'binary',op:'AND',left:{kind:'binary',op:'>=',left,right:expression.lower},right:{kind:'binary',op:'<=',left,right:expression.upper}},context,expression.negated?undefined:requestedTarget,'between-and');
     if(!expression.negated)return result;
     const negated=destination();ops.push({code:'Not',p1:result,p2:negated});return negated;
   }
   if(expression.kind==="in-list") {
     if(expression.left.kind==="vector") {
       // parse.y turns a literal row RHS into a VALUES producer. Materialize
       // its ordered fields in the shared ephemeral KeyInfo destination; do not
       // reuse scalar INDEX_NOOP (it cannot decide vector NULL fallbacks).
       const fields=expression.left.fields,width=fields.length,result=allocate(),cursor=-1000000-result;
       for(const row of expression.values)if(row.kind!=="vector"||row.fields.length!==width)
         throw new JSQLiteError("sqlite",`sub-select returns ${row.kind==="vector"?row.fields.length:1} columns - expected ${width}`,{code:1});
       const affinities=fields.map(field=>expressionAffinity(field)??"blob" as MemAffinity);
       const firstRow=expression.values[0];
       const info=new KeyInfo({encoding:"utf-8",totalFieldCount:width,keyFieldCount:width,terms:fields.map((field,i)=>({collation:binaryCollation(field,firstRow?.kind==="vector"?firstRow.fields[i]!:field)}))});
       ops.push({code:"OpenEphemeral",p1:cursor,statementEncoding:true,keyInfo:info,p4KeyInfo:info});
       const rowStart=allocate();for(let i=1;i<width;i++)allocate();
       const packed=allocate();
       for(const row of expression.values){if(row.kind!=="vector")continue;row.fields.forEach((field,i)=>{const value=emit(field);ops.push({code:"Copy",p1:value,p2:rowStart+i},{code:"Affinity",p1:rowStart+i,affinity:affinities[i]!});});ops.push({code:"MakeRecord",p1:rowStart,p2:width,p3:packed},{code:"IdxInsert",p1:cursor,p2:packed,keyStart:rowStart,keyCount:width,consumeRecord:true});}
       const key=allocate();for(let i=1;i<width;i++)allocate();
       fields.forEach((field,i)=>{const value=emit(field);ops.push({code:"Copy",p1:value,p2:key+i});});
       ops.push({code:"InSet",p1:cursor,key,output:result,affinity:"blob",affinities,count:width,negated:expression.negated},{code:"ClearEphemeral",p1:cursor});
       return result;
     }
     // sqlite3ExprCodeIN's INDEX_NOOP path compares from left to right.  Compile
     // the chain into registers so a hit jumps over later (possibly erroring)
     // RHS terms while misses retain SQL's false/NULL distinction.
     const left=emit(expression.left),result=allocate();
     if(expression.values.length===0)ops.push({code:"Integer",p1:0n,p2:result});
     else {
       const affinity=expressionAffinity(expression.left);
       for(let i=0;i<expression.values.length;i++){
         const value=expression.values[i]!,guard=i>0?ops.length:-1;
         if(i>0)ops.push({code:"ShortCircuit",kind:"or",p1:result,p2:result,jump:0});
         const right=emit(value),equal=i===0?result:allocate();
         ops.push({code:"Binary",op:"=",p1:left,p2:right,p3:equal,collation:collation(expression.left),...(affinity?{affinity}:{})});
         if(i>0){ops.push({code:"Boolean",kind:"or",p1:result,p2:equal,p3:result});(ops[guard] as {jump:number}).jump=ops.length;}
       }
     }
     if(!expression.negated)return result;
     const negated=allocate();ops.push({code:"Not",p1:result,p2:negated});return negated;
   }
   if(expression.kind==="column") {
     // expr.c TK_COLUMN + EP_FixedCol codes the value without a cursor read,
     // while comparison affinity/collation still come from the column node.
     if(expression.fixedRowid!==undefined){const target=destination();ops.push({code:"Integer",p1:expression.fixedRowid,p2:target},{code:"Affinity",p1:target,affinity:'integer'});return target;}
     const aggregate=expression.aggregateColumn;
     if(aggregate?.owner.directMode&&!aggregate.owner.useSortingIdx&&aggregate.owner.sourceRegisters!==undefined){
       const target=allocate();ops.push({code:"Copy",p1:aggregate.owner.sourceRegister?.(aggregate.iAgg)??aggregate.owner.sourceRegisters+aggregate.iAgg,p2:target});
       if(expression.index>=0&&expression.affinity==="real")ops.push({code:"RealAffinity",p1:target});
       return target;
     }
     if(aggregate&&(!aggregate.owner.directMode||aggregate.owner.useSortingIdx)){
       const column=aggregate.owner.columns.get(aggregate.iAgg);
       if(!column){const target=allocate();ops.push({code:"Null",p2:target});return target;}
       if(!aggregate.owner.directMode)return column.accumulatorRegister;
       if(expression.index>=0&&expression.affinity==="real"){const target=allocate();ops.push({code:"Copy",p1:aggregate.owner.sortingIndexRegister+column.iSorterColumn,p2:target},{code:"RealAffinity",p1:target});return target;}
       return aggregate.owner.sortingIndexRegister+column.iSorterColumn;
     }
     if(expression.generated){
       // expr.c sqlite3ExprCodeGeneratedColumn: initialize only on NullRow,
       // otherwise code shared expression then STRICT read TypeCheck or affinity.
       const target=allocate(),jump=ops.length;
       ops.push({code:"IfNullRow",p1:expression.cursor??0,p2:0,p3:target});
       const indexed=expression.indexedVirtual;
       let coveredDone:number|undefined;
       if(indexed){
         // where.c indexed expression with bMaybeNullRow: the matched
         // secondary can be absent on the RIGHT subroutine's fresh entry.
         const fallback=ops.length;
         ops.push({code:"IfNullRow",p1:indexed.cursor,p2:0,p3:target},
           {code:"Column",p1:indexed.slot,p2:target,p3:indexed.cursor});
         if(expression.affinity==='real')ops.push({code:'RealAffinity',p1:target});
         coveredDone=ops.length;ops.push({code:'Goto',p2:0});
         (ops[fallback] as {p2:number}).p2=ops.length;
       }
       const value=emit(expression.generated);ops.push({code:"Copy",p1:value,p2:target});
       if(expression.strictGenerated)ops.push({code:"TypeCheck",p1:target,affinity:expression.affinity!,...expression.strictGenerated});
       else if(expression.affinity&&expression.affinity!=="blob")ops.push({code:"Affinity",p1:target,affinity:expression.affinity});
       (ops[jump] as {p2:number}).p2=ops.length;
       if(coveredDone!==undefined)(ops[coveredDone] as {p2:number}).p2=ops.length;
       return target;
     }
     const r=destination();if(expression.index<0&&expression.physicalColumnIndex===undefined)ops.push({code:"Rowid",p1:expression.cursor??0,p2:r});else {ops.push({code:"Column",...columnDefault(expression.defaultColumn),p1:expression.physicalColumnIndex??expression.index,p2:r,...(expression.cursor===undefined?{}:{p3:expression.cursor})});if(expression.affinity==="real")ops.push({code:"RealAffinity",p1:r});}return r; }
   if(expression.kind==='if-null-row') {
     const target=allocate(),guard=ops.length;
     ops.push({code:'IfNullRow',p1:expression.cursor,p2:0,p3:target});
     const value=emit(expression.value);
     ops.push({code:'Copy',p1:value,p2:target});
     (ops[guard] as {p2:number}).p2=ops.length;
     return target;
   }
   // ExprIfTrue/False use their value fallback for TK_COLLATE. Only
   // WhereClause term construction skips this wrapper for predicate coding.
   if(expression.kind==="collate")return emit(expression.value,false,requestedTarget);
   if(expression.kind==="cast") {
     const r=destination();emitTo(expression.value,r);
     ops.push({code:"Cast",p1:r,affinity:expression.affinity});return r;
   }
   if(expression.kind==="unary") {
     if(expression.op==="-"&&expression.value.kind==="literal"&&typeof expression.value.value==="number"){
       const r=destination();ops.push({code:"Real",p1:-expression.value.value,p2:r});return r;
     }
     const a=expression.op==='+'||expression.op==='NOT'&&predicateContext?emit(expression.value,expression.op==='NOT'?invertContext(predicateContext):false,expression.op==='+'?requestedTarget:undefined):emitTemp(expression.value);
     if(expression.op==="+")return a;
     const r=destination();
     if(expression.op==="-"){const z=allocate();ops.push({code:"Integer",p1:0n,p2:z},{code:"Subtract",p1:z,p2:a,p3:r})}
     else ops.push({code:expression.op==="~"?"BitNot":"Not",p1:a,p2:r});
     return r;
   }
   if(expression.kind==="vector")return reportWidth();
   if(expression.kind==="binary") {
     // Only comparison dispatch consumes vector widths here. Arithmetic codes
     // each operand via CodeTemp, even when it is a bare tuple or a wide SELECT.
     if(['=','==','!=','<>','<','>','<=','>=','IS','IS NOT'].includes(expression.op)&&
        (expressionVectorWidth(expression.left)>1||synthetic!=='case-eq'&&expressionVectorWidth(expression.right)>1)) {
       // expr.c codeVectorCompare: fields are scalar Mem values, not a new
       // storage class. Compare in order, retaining NULL until a later definite
       // mismatch. Ordering continues only on equal non-NULL fields (ElseEq).
       // codeVectorCompare returns on a pending parse error before checking
       // widths or coding either operand. A queued init-only error does not
       // prevent main-body coding; the other CASE arms still get visited.
       if(diagnostics?.immediate||(atInit&&diagnostics?.init))return allocate();
       if(expressionVectorWidth(expression.left)!==expressionVectorWidth(expression.right))
         return reportWidth();
       const left=vectorOperand(expression.left),right=vectorOperand(expression.right);
       if(left.kind!=="vector"||right.kind!=="vector"||left.fields.length!==right.fields.length||
          !["=","==","!=","<>","<",">","<=",">=","IS","IS NOT"].includes(expression.op))
         throw new JSQLiteError("sqlite","row value misused",{code:1});
       const result=allocate(),done:number[]=[],equality=["=","==","!=","<>","IS","IS NOT"].includes(expression.op),
         negated=["!=","<>","IS NOT"].includes(expression.op),nullEqual=expression.op==="IS"||expression.op==="IS NOT";
       ops.push({code:"Integer",p1:1n,p2:result});
       for(let i=0;i<left.fields.length;i++) {
         const l=left.fields[i]!,r=right.fields[i]!,a=emitTemp(l),b=emitTemp(r),field=allocate(),
           affinity=comparisonAffinity(expressionAffinity(l),expressionAffinity(r)),collation=binaryCollation(l,r);
         const compare=(op:string,target:number)=>ops.push({code:"Binary",op,p1:a,p2:b,p3:target,collation,...(affinity?{affinity}:{})});
         if(equality) {
           compare(nullEqual?"IS":"=",field);
           ops.push({code:"Boolean",kind:"and",p1:result,p2:field,p3:result});
           done.push(ops.length);ops.push({code:"ShortCircuit",kind:"and",p1:result,p2:result,jump:0});
         } else {
           compare(i===left.fields.length-1?expression.op:expression.op.startsWith("<")?"<":">",result);
           if(i<left.fields.length-1) {
             compare("=",field);
             ops.push({code:"ElseEq",p1:field,jump:ops.length+2});
             done.push(ops.length);ops.push({code:"Goto",p2:0});
           }
         }
       }
       for(const address of done){const op=ops[address]!;if(op.code==="Goto")(op as {p2:number}).p2=ops.length;else (op as {jump:number}).jump=ops.length;}
       if(negated)ops.push({code:"Not",p1:result,p2:result});
       return result;
     }
     const boolean=expression.op==='AND'||expression.op==='OR';
     if(boolean&&!outerOn){
       const simplified=simplifyBoolean(expression);
       if(simplified!==expression){
         const result=destination(),value=emit(simplified,predicateContext,requestedTarget);
         // Returning the selected operand raw would leak its storage class
         // and value (e.g. 2 AND true). OP_And(r,r) converts it, including NULL.
         ops.push({code:'Boolean',kind:'and',p1:value,p2:value,p3:result});return result;
       }
     }
     const skipNull=expression.op==='AND'?(predicateContext==='false-or-null'||predicateContext==='true-only'):(predicateContext==='true-or-null'||predicateContext==='false-only');
     const leftContext=expression.op==='AND'?(skipNull?'false-or-null':'false-only'):(skipNull?'true-or-null':'true-only');
     // resolve.c TK_TRUTH: COLLATE is transparent only when classifying the RHS.
     let truthOperand=expression.right;
     while(truthOperand.kind==='collate')truthOperand=truthOperand.value;
     if(!expression.resolvedIsComparison&&(expression.op==='IS'||expression.op==='IS NOT')&&truthOperand.kind==='literal'&&truthOperand.booleanKeyword){
       // ExprIfTrue/False branch through TK_TRUTH with its own NULL policy.
       const context=truthOperand.value===1n?'true-only':'false-only';
       const left=emit(expression.left,predicateContext?context:false);
       const inverted=allocate(),booleanValue=allocate();
       ops.push({code:'Not',p1:left,p2:inverted},{code:'Not',p1:inverted,p2:booleanValue});
       const right=emit(truthOperand),r=allocate();
       ops.push({code:'Binary',op:expression.op,p1:booleanValue,p2:right,p3:r,collation:'binary',affinity:'blob'});return r;
     }
     if(boolean){
       // exprCodeTargetAndOr / ExprIfTrue/False: avoid the subquery-bearing operand
       // when the first operand decides the result. Ordinary value operands
       // remain eager; predicate branches have their own polarity/NULL policy.
       const reverse=!synthetic&&booleanRhsFirst(expression);
       const first=reverse?expression.right:expression.left,second=reverse?expression.left:expression.right;
       const origin=synthetic==='between-and'?'between-compare':undefined;
       const p1=emit(first,predicateContext?leftContext:false,predicateContext?undefined:requestedTarget,origin);
       if(predicateContext||!synthetic&&hasBooleanSubquery(second)){
         const r=destination(),guard=ops.length,kind=expression.op==='AND'?'and':'or';
         ops.push({code:'ShortCircuit',kind,p1,p2:r,jump:0,jumpIfNull:!!predicateContext&&skipNull});
         const p2=predicateContext?emit(second,predicateContext,undefined,origin):emitTemp(second,origin);
         ops.push({code:'Boolean',kind,p1,p2,p3:r});
         (ops[guard] as {jump:number}).jump=ops.length;return r;
       }
       const p2=emitTemp(second,origin),r=destination();
       ops.push({code:'Boolean',kind:expression.op==='AND'?'and':'or',p1,p2,p3:r});return r;
     }
     const nullEqual=expression.op==='IS'||expression.op==='IS NOT';
     // exprComputeOperands: compute a nullable non-subquery RHS first when
     // only the LHS has a subquery. Otherwise guard a subquery RHS on LHS NULL.
     // The value produced at the guard is also NULL for ExprIfTrue/False;
     // their consuming branch still owns whether NULL is taken or rejected.
     const scheduleNullSkip=!synthetic&&!nullEqual;
     const rightFirst=scheduleNullSkip&&booleanRhsFirst(expression)&&exprCanBeNull(expression.right);
     let left:number,right:number,guard:number|undefined;
     const skipOnNull=(p1:number)=>{guard=ops.length;ops.push({code:'IsNull',p1,p2:0});};
     if(rightFirst){right=emitTemp(expression.right);skipOnNull(right);left=emitTemp(expression.left);}
     else{
       left=emitTemp(expression.left);
       if(scheduleNullSkip&&hasBooleanSubquery(expression.right)&&exprCanBeNull(expression.left))skipOnNull(left);
       right=emitTemp(expression.right);
     }
     const r=destination(),affinity=comparisonAffinity(expressionAffinity(expression.left),expressionAffinity(expression.right));
     ops.push({code:'Binary',op:expression.op,p1:left,p2:right,p3:r,collation:['=','==','!=','<>','<','>','<=','>=','IS','IS NOT'].includes(expression.op)?binaryCollation(expression.left,expression.right):'binary',affinity});
     if(guard!==undefined){
       ops.push({code:'Goto',p2:ops.length+2});
       (ops[guard] as {p2:number}).p2=ops.length;
       ops.push({code:'Null',p2:r});
     }
     return r;
   }
   if(expression.kind==="call") {
     if(expression.name==="coalesce"||expression.name==="ifnull") {
       // expr.c4592 INLINEFUNC_coalesce: first expression into target, then
       // test that target before each subsequent argument. No final test/null.
       const r=destination(),jumps:number[]=[];
       expression.args.forEach((arg,index)=>{
         if(index){const at=ops.length;ops.push({code:"NotNull",p1:r,p2:0});jumps.push(at);}
         emitTo(arg,r);
       });
       for(const at of jumps)(ops[at] as {p2:number}).p2=ops.length;
       return r;
     }
     if(expression.name==="iif"||expression.name==="if") {
       // exprCodeInlineFunction constructs a searched CASE over the same list.
       const pairs:[Expression,Expression][]=[];
       let i=0;
       for(;i+1<expression.args.length;i+=2)pairs.push([expression.args[i]!,expression.args[i+1]!]);
       return emit({kind:'case',operand:null,pairs,otherwise:expression.args[i]??null},false,requestedTarget);
     }
     // expr.c function coding: slow-changing calls with constant arguments
     // execute inside OP_Once. The clock itself is only stable within one entry.
     const isConstantArgument=(value:Expression):boolean=>{
       if(value.kind==="literal"||value.kind==="variable")return true;
       if(value.kind==="unary"||value.kind==="cast"||value.kind==="collate")return isConstantArgument(value.value);
       if(value.kind==="binary")return isConstantArgument(value.left)&&isConstantArgument(value.right);
       // expr.c:exprNodeIsConstant defaults to walking CASE/BETWEEN/IN/vector
       // children. Column/register/subquery owners below remain nonconstant.
       if(value.kind==="case")return (value.operand===null||isConstantArgument(value.operand))&&value.pairs.every(pair=>pair.every(isConstantArgument))&&(value.otherwise===null||isConstantArgument(value.otherwise));
       if(value.kind==="between")return [value.value,value.lower,value.upper].every(isConstantArgument);
       if(value.kind==="in-list")return isConstantArgument(value.left)&&value.values.every(isConstantArgument);
       if(value.kind==="vector")return value.fields.every(isConstantArgument);
       if(value.kind==="call"){const flags=builtinFunction(value.name)?.flags;return !!flags&&(flags.includes("constant")||flags.includes("slow-changing"))&&value.args.every(isConstantArgument);}
       return false;
     };
     const flags=builtinFunction(expression.name)?.flags;
     const once=flags&&(flags.includes("slow-changing")||flags.includes("constant"))&&expression.args.every(isConstantArgument)?allocate():undefined;
     const onceAt=ops.length;if(once!==undefined)ops.push({code:"Once",p1:once,p2:0});
     // Once reuses its result across rows; a shared caller destination may
     // have been overwritten by an earlier argument on re-entry.
     const args=expression.args.map(arg=>emit(arg)),r=once===undefined?destination():allocate();
     if(flags?.includes('need-collation'))ops.push({code:'CollSeq',collation:functionArgumentCollation(expression.name,expression.args)});
     ops.push({code:expression.pureContext?"PureFunc":"Function",...(expression.pureContext?{p5:expression.pureContext}:{}),name:expression.name,args,p2:r});
     if(once!==undefined)(ops[onceAt] as {p2:number}).p2=ops.length;
     return r;
   }
   // expr.c TK_AGG_FUNCTION: enrolled calls arrive as result registers.
   // A resolved call without that binding (e.g. in WHERE) is a SQL error.
   if(expression.kind==="aggregate")throw new JSQLiteError("sqlite",`misuse of aggregate: ${expression.name}()`,{code:1});
   if(expression.kind==="mem")throw new JSQLiteError("internal","execution-only expression reached scalar lowering");
   const result=destination(),endJumps:number[]=[],base=expression.operand?saveOperand(expression.operand):null;
   // This synthesized EQ did not undergo resolve.c's width check. Native
   // ExprIfFalse selects vector comparison by saved LEFT width only.
   for(const [when,then] of expression.pairs){
     const test=base===null?emit(when,'false-or-null'):
       emit({kind:'binary',op:'=',left:base,right:when},'false-or-null',undefined,'case-eq');
     const skip=ops.length;ops.push({code:"IfNot",p1:test,p2:0});
     emitTo(then,result);
     endJumps.push(ops.length);ops.push({code:"Goto",p2:0});
     (ops[skip] as {p2:number}).p2=ops.length;
   }
   if(expression.otherwise)emitTo(expression.otherwise,result);else ops.push({code:"Null",p2:result});for(const at of endJumps)(ops[at] as {p2:number}).p2=ops.length;
   return result;
 }

 return {compileExpressionTree, expressionAffinity, inComparisonAffinity, subquerySemanticField};
}
