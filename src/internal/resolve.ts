import {castTypeAffinity} from './type-affinity.ts';
import {builtinFunction,builtinFunctionAccepts,builtinFunctionIsPure} from './functions.ts';
import {JSQLiteError} from '../index.ts';
import {METADATA_MODULE_COLUMNS,metadataHiddenColumns,metadataColumnDeclaredType} from './pragma.ts';
import {jsonTableDeclaration} from './json-table-plan.ts';
import {SchemaGraph,integerPrimaryKeyColumn,freezeTransientTable,findSchemaTable} from './schema.ts';
import {sortTermsForWindow,windowFrame,type OrderTermNode,type ExprNode,type SelectNode,type SourceItem,type WindowDefinitionNode,type WindowFrameNode} from './parse.ts';
import type {ColumnNode,TableNode,ViewNode} from './schema.ts';
import {sqliteAsciiFold,sqliteIdentifierEqual} from './sqlite-case.ts';
import type {LemonValue} from './lemon-runtime.ts';
import type {SqlToken} from './tokenize.ts';

// build.c:sqlite3FindTable and resolve.c:isValidSchemaTableName. An explicit
// alias hides both schema spellings, just as it hides ordinary table names.
function sourceNameMatches(source: ResolvedSource, name: string): boolean {
 return sqliteIdentifierEqual(source.alias??source.tableName,name)
  || (!source.alias && source.table.kind==='table' && source.table.rootPage===1 && sqliteIdentifierEqual(source.table.name,'sqlite_master')
      && (sqliteIdentifierEqual(name,'sqlite_schema') || sqliteIdentifierEqual(name,'sqlite_master')));
}
export class NameResolutionError extends Error {
 readonly extendedCode:number;
 constructor(message:string,extendedCode=1){super(message);this.extendedCode=extendedCode;}
}
// select.c:sqlite3ColumnsFromExprList installs unique names on the transient
// subquery Table before resolve.c:lookupName walks linked NameContexts.
export function transientColumnNames(names:readonly string[]):readonly string[]{
 const used=new Set<string>(),result:string[]=[];
 for(const original of names){
  let name=original,counter=0;
  while(used.has(sqliteAsciiFold(name))){
   counter=(counter+1)>>>0;
   name=`${name.replace(/:\d*$/, '')}:${counter}`;
   // select.c randomizes after constructing :4; only a subsequent
   // collision consumes the randomized seed. Uint32 preserves C wrap.
   if(counter>3)counter=globalThis.crypto.getRandomValues(new Uint32Array(1))[0]!;
  }
  used.add(sqliteAsciiFold(name));result.push(name);
 }
 return Object.freeze(result);
}

export interface ResolutionSchema {readonly tables:ReadonlyMap<string,TableNode>;readonly views?:ReadonlyMap<string,ViewNode>;readonly viewMetadata?:boolean;readonly check?:()=>void}
export interface JsonModuleSourceSchema {
 readonly kind:'json-module'|'metadata-module';
 readonly name:string;
 readonly tableName:string;
 readonly columns:readonly ColumnNode[];
 readonly noVisibleRowid?:boolean;
}
function moduleSourceSchema(name:string):JsonModuleSourceSchema|undefined {
 const folded=sqliteAsciiFold(name);
 const metadata=METADATA_MODULE_COLUMNS[folded];
 if(metadata)return Object.freeze({kind:'metadata-module',name:folded,tableName:folded,columns:Object.freeze([...metadata,...metadataHiddenColumns(folded)].map(name=>Object.freeze({name,hidden:name==='arg'||name==='schema',declaredType:metadataColumnDeclaredType(name),affinity:'blob' as const,szEst:1,defaultExpr:null,generatedExpr:null,defaultIndex:null,notNull:false,primaryKeyPosition:null,unique:false,collation:'BINARY',generatedStorage:null,checks:Object.freeze([])})))});
 const declaration=jsonTableDeclaration(name);if(!declaration)return undefined;
 return Object.freeze({kind:'json-module',name:declaration.name,tableName:declaration.name,columns:Object.freeze(declaration.columns.map(column=>Object.freeze({...column,szEst:1,defaultExpr:null,generatedExpr:null,defaultIndex:null,notNull:false,primaryKeyPosition:null,unique:false,collation:'BINARY',generatedStorage:null,checks:Object.freeze([])}))) });
}
export interface ResolvedSource extends Omit<SourceItem,'cursorId'|'table'>{readonly cursorId:number;readonly table:TableNode|JsonModuleSourceSchema}
export interface ResultColumnDescriptor {readonly name:string;readonly declaredType:string|null;readonly database:string|null;readonly table:string|null;readonly origin:string|null;readonly affinity:ColumnNode['affinity']|null;readonly collation:string}
export interface ResolvedColumnRef {readonly source:ResolvedSource;readonly columnIndex:number;readonly name:string}
export interface ResolvedResult {readonly name:string;readonly projectionLookupName:string;readonly expression:ExprNode;readonly source:ResolvedSource|null;readonly columnIndex:number|null;readonly mergedSources:readonly ResolvedColumnRef[]|null;readonly resolution:'direct'|'coalesce'|'expression';readonly descriptor:ResultColumnDescriptor}
export interface ResolvedWindow {readonly functionName:string;readonly argumentCount:number;readonly owner:ExprNode;readonly filter:ExprNode|null;readonly definitionName:string|null;readonly partitionBy:readonly ExprNode[];readonly orderBy:readonly ExprNode[];readonly orderTerms:readonly OrderTermNode[];readonly frame:WindowFrameNode;readonly compatibleGroup:number}
export interface ResolvedWindowDefinition {readonly name:string;readonly partitionBy:readonly ExprNode[];readonly orderBy:readonly ExprNode[];readonly orderTerms:readonly OrderTermNode[];readonly frame:WindowFrameNode}
export interface ResolvedColumnUse {readonly expression:ExprReduction;readonly source:ResolvedSource;readonly columnIndex:number;readonly selectDepth:number;readonly mergedSources?:readonly ResolvedColumnRef[]|null}
// resolve.c TK_AGG_FUNCTION.op2: lexical depth relative to this SELECT.
export interface ResolvedSelect {readonly valuesRowPlans?:readonly ResolvedSelect[];readonly metadataSchema?:SchemaGraph;readonly compoundArms?:readonly ResolvedSelect[];readonly aggregateUses?:ReadonlyMap<ExprReduction,number>;readonly aliasUses?:ReadonlyMap<ExprReduction,ExprReduction>;readonly orderResultColumns:readonly (number|null)[];readonly source:SelectNode;readonly sources:readonly ResolvedSource[];readonly result:readonly ResolvedResult[];readonly correlated:boolean;readonly nested:readonly ResolvedSelect[];readonly columnUses:readonly ResolvedColumnUse[];readonly windowDefinitions:readonly ResolvedWindowDefinition[];readonly windows:readonly ResolvedWindow[];readonly multipleWindowPartitions:boolean}
/** Transient resolve.c NameContext frame; never attached to immutable schema AST. */
interface NameContext {readonly aggregateUses?:Map<ExprReduction,number>;readonly aliasUses?:Map<ExprReduction,ExprReduction>;readonly sources:readonly ResolvedSource[];readonly pNext:NameContext|null;readonly columnUses:ResolvedColumnUse[];nRef:number}
type ExprReduction=LemonValue<SqlToken>&{readonly kind:'reduction'};
export function expressionStructurallyEqual(left:ExprNode,right:ExprNode,sources:SelectNode['arms'][number]['from']['items'],ignoreTopLevelCollate=true,columnUses?:readonly ResolvedColumnUse[]):boolean{
 if(!left.reduction||!right.reduction)return false;
 const unwrap=(node:ExprReduction,collate=false):ExprReduction=>{
  let current=node,grouped=false;
  while(current.signature==='expr ::= LP expr RP'||!grouped&&collate&&current.signature.startsWith('expr ::= expr COLLATE')){
   if(current.signature==='expr ::= LP expr RP')grouped=true;
   const child=current.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));
   if(!child)break;
   current=child;
  }
  return current;
 };
 const leaf=(node:ExprReduction):string|null=>{
  const current=unwrap(node);
  if(current.signature==='expr ::= ID|INDEXED|JOIN_KW'){
   const token=current.children.find(value=>value.kind==='terminal');
   return token&&token.kind==='terminal'?identifier(token.value.text):null;
  }
  if(current.signature==='expr ::= nm DOT nm'||current.signature==='expr ::= nm DOT nm DOT nm'){
   const names=current.children.filter((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('nm ::='));
   const token=names.at(-1)?.children.find(value=>value.kind==='terminal');
   return token&&token.kind==='terminal'?identifier(token.value.text):null;
  }
  return null;
 };
 const compare=(a0:ExprReduction,b0:ExprReduction):boolean=>{
  const a=unwrap(a0,ignoreTopLevelCollate),b=unwrap(b0,ignoreTopLevelCollate),aLeaf=leaf(a),bLeaf=leaf(b);
  if(aLeaf!==null||bLeaf!==null){
   // expr.c:sqlite3ExprCompare compares resolved iTable/iColumn, not spelling.
   if(columnUses){
    const au=columnUses.find(use=>use.expression===a),bu=columnUses.find(use=>use.expression===b);
    if(au||bu)return !!au&&!!bu&&au.source.cursorId===bu.source.cursorId&&au.columnIndex===bu.columnIndex&&au.selectDepth===bu.selectDepth;
   }
   const resolvedBoolean=a.signature==='expr ::= nm DOT nm'||a.signature==='expr ::= nm DOT nm DOT nm'||b.signature==='expr ::= nm DOT nm'||b.signature==='expr ::= nm DOT nm DOT nm';
   const valid=(node:ExprReduction):boolean=>{if(node.signature==='expr ::= nm DOT nm'){const first=node.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('nm ::='));const token=first?.children.find(value=>value.kind==='terminal');return !!token&&token.kind==='terminal'&&sources.some(source=>sqliteIdentifierEqual(identifier(token.value.text),source.alias??source.tableName));}if(node.signature==='expr ::= nm DOT nm DOT nm'){const names=node.children.filter((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('nm ::='));const values=names.map(name=>name.children.find(value=>value.kind==='terminal')).filter((value):value is Extract<LemonValue<SqlToken>,{kind:'terminal'}>=>value?.kind==='terminal').map(value=>identifier(value.value.text));return sources.some(source=>sqliteIdentifierEqual(values[0]??'',source.databaseName??'main')&&sqliteIdentifierEqual(values[1]??'',source.alias??source.tableName));}return true;};
   if(!valid(a)||!valid(b))return false;
   if(aLeaf!==null&&bLeaf!==null){const boolean=['true','false'];if(!resolvedBoolean&&(boolean.includes(sqliteAsciiFold(aLeaf))||boolean.includes(sqliteAsciiFold(bLeaf)))){const at=a.children.find(value=>value.kind==='terminal'),bt=b.children.find(value=>value.kind==='terminal');return at?.kind==='terminal'&&bt?.kind==='terminal'&&at.value.text===bt.value.text;}return sqliteIdentifierEqual(aLeaf,bLeaf);}
   const literal=(node:ExprReduction):string|null=>{const token=node.children.length===1&&node.children[0]?.kind==='reduction'&&node.children[0].children.length===1&&node.children[0].children[0]?.kind==='terminal'?node.children[0].children[0].value:null;return token?.kind==='string'?token.text.slice(1,-1).replaceAll("''","'"):null;};
   return aLeaf!==null?aLeaf===literal(b):bLeaf===literal(a);
  }
  // expr.c:sqlite3ExprCompare refuses EP_xIsSelect even for identical
  // subquery syntax. Do not merge independent SELECT execution identities.
  const ownsSelect=(node:ExprReduction)=>node.children.some(child=>child.kind==='reduction'&&child.signature.startsWith('select ::='));
  if(ownsSelect(a)||ownsSelect(b))return false;
  const nullTest=(node:ExprReduction):{operand:ExprReduction;negative:boolean}|null=>{
   if(node.signature==='expr ::= expr ISNULL|NOTNULL'||node.signature==='expr ::= expr NOT NULL'){const operand=node.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));const terminals=node.children.filter(value=>value.kind==='terminal');return operand&&terminals.length?{operand,negative:node.signature==='expr ::= expr NOT NULL'||terminals.some(value=>value.kind==='terminal'&&sqliteAsciiFold(value.value.text)==='notnull')}:null;}
   if(node.signature==='expr ::= expr IS expr'||node.signature==='expr ::= expr IS NOT expr'){const operands=node.children.filter((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));const rhs=operands[1];if(rhs&&rhs.children.some(value=>value.kind==='reduction'&&value.children.some(child=>child.kind==='terminal'&&sqliteAsciiFold(child.value.text)==='null')))return{operand:operands[0]!,negative:node.signature.includes(' IS NOT ')};}
   return null;
  };
  if((a.signature.startsWith('in_op ::=')&&b.signature.startsWith('in_op ::='))||(a.signature.startsWith('between_op ::=')&&b.signature.startsWith('between_op ::=')))return true;
  const an=nullTest(a),bn=nullTest(b);if(an||bn)return !!an&&!!bn&&an.negative===bn.negative&&compare(an.operand,bn.operand);
  const pattern=(node:ExprReduction):{negative:boolean;operator:string;operands:readonly ExprReduction[]}|null=>{let current=node,negative=false;if(current.signature==='expr ::= NOT expr'){negative=true;const child=current.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));if(!child)return null;current=unwrap(child);}if(!current.signature.startsWith('expr ::= expr likeop expr'))return null;const operands=current.children.filter((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::=')),like=current.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('likeop ::=')),words=like?.children.filter(value=>value.kind==='terminal').map(value=>value.kind==='terminal'?sqliteAsciiFold(value.value.text):'')??[];if(words[0]==='not'){negative=!negative;words.shift();}return operands.length>=2&&words[0]?{negative,operator:words[0],operands}:null;};
  const ap=pattern(a),bp=pattern(b);if(ap||bp)return !!ap&&!!bp&&ap.negative===bp.negative&&ap.operator===bp.operator&&ap.operands.length===bp.operands.length&&ap.operands.every((value,index)=>compare(value,bp.operands[index]!));
  const negated=(node:ExprReduction):{node:ExprReduction;negative:boolean}=>{if(node.signature==='expr ::= NOT expr'){const child=node.children.find((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));return child?{node:unwrap(child),negative:true}:{node,negative:false};}return{node,negative:false};};
  const aneg=negated(a),bneg=negated(b),predicate=(node:ExprReduction)=>node.children.some(value=>value.kind==='reduction'&&(value.signature==='in_op ::= NOT IN'||value.signature==='between_op ::= NOT BETWEEN'));
  const predicateSignature=(node:ExprReduction)=>node.signature;
  if(ownsSelect(aneg.node)||ownsSelect(bneg.node))return false;
  if(aneg.negative||bneg.negative||predicate(aneg.node)||predicate(bneg.node)){
   const av=aneg.negative!==predicate(aneg.node),bv=bneg.negative!==predicate(bneg.node),as=predicateSignature(aneg.node),bs=predicateSignature(bneg.node);
   if(as===bs&&av===bv){const ar=aneg.node.children.filter((value):value is ExprReduction=>value.kind==='reduction'),br=bneg.node.children.filter((value):value is ExprReduction=>value.kind==='reduction');return ar.length===br.length&&ar.every((value,index)=>compare(value,br[index]!));}
  }
  const equivalentIs=(node:ExprReduction):{operands:readonly ExprReduction[];operator:'is'|'isnot'}|null=>{const operands=node.children.filter((value):value is ExprReduction=>value.kind==='reduction'&&value.signature.startsWith('expr ::='));if(operands.length!==2)return null;if(node.signature==='expr ::= expr IS DISTINCT FROM expr'||node.signature==='expr ::= expr IS NOT expr')return{operands,operator:'isnot'};if(node.signature==='expr ::= expr IS NOT DISTINCT FROM expr'||node.signature==='expr ::= expr IS expr')return{operands,operator:'is'};return null;};
  const ai=equivalentIs(a),bi=equivalentIs(b);if(ai||bi)return !!ai&&!!bi&&ai.operator===bi.operator&&compare(ai.operands[0]!,bi.operands[0]!)&&compare(ai.operands[1]!,bi.operands[1]!);
  const signature=(value:string):string=>value;
  if(signature(a.signature)!==signature(b.signature)||a.children.length!==b.children.length)return false;
  return a.children.every((value,index)=>{
   const other=b.children[index]!;
   if(value.kind==='reduction'||other.kind==='reduction')return value.kind==='reduction'&&other.kind==='reduction'&&compare(value,other);
   if((a.signature.startsWith('typetoken ::=')||a.signature.startsWith('typename ::='))&&(b.signature.startsWith('typetoken ::=')||b.signature.startsWith('typename ::='))){const text=(node:ExprReduction)=>node.children.flatMap(value=>value.kind==='terminal'?[value.value.text]:value.kind==='reduction'?value.children.flatMap(child=>child.kind==='terminal'?[child.value.text]:[]):[]).join(' ');return text(a)===text(b);}
   const x=value.value,y=other.value;
   if(x.kind==='variable'||y.kind==='variable')return x.kind==='variable'&&y.kind==='variable'&&x.text!=='?'&&x.text===y.text;
   if(x.kind==='integer'&&y.kind==='integer'){
    // parse.y INTEGER uses GetInt32/EP_IntValue, not signed64 runtime equality.
    const xv=BigInt(x.text.replaceAll('_','')),yv=BigInt(y.text.replaceAll('_','')),max=2147483647n;
    return xv<=max&&yv<=max?xv===yv:x.text===y.text;
   }
   if(['true','false'].includes(sqliteAsciiFold(x.text))||['true','false'].includes(sqliteAsciiFold(y.text)))return x.kind===y.kind&&x.text===y.text;
   if(x.kind==='id'&&y.kind==='id')return sqliteIdentifierEqual(identifier(x.text),identifier(y.text));
   const stringValue=(token:SqlToken):string|null=>token.kind==='string'?token.text.slice(1,-1).replaceAll("''","'"):token.text.startsWith('"')&&token.text.endsWith('"')?identifier(token.text):null;
   const xs=stringValue(x),ys=stringValue(y);if(xs!==null&&ys!==null)return xs===ys;
   if(x.kind==='blob'||y.kind==='blob'||x.kind==='float'||y.kind==='float')return x.kind===y.kind&&x.text===y.text;
   const operator=(text:string)=>text==='!='||text==='<>'?'!=':text==='=='||text==='='?'=':sqliteAsciiFold(text);
   return x.kind===y.kind&&operator(x.text)===operator(y.text);
  });
 };
 return compare(left.reduction as ExprReduction,right.reduction as ExprReduction);
}
function groupByInteger(expression:ExprNode,skipCollate=true):bigint|null{
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):bigint|null=>{
  if(node.kind!=='reduction')return null;
  if(node.signature.startsWith('expr ::= LP expr RP')||skipCollate&&node.signature.startsWith('expr ::= expr COLLATE ')){
   const nested=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));return nested?visit(nested):null;
  }
  if(node.signature==='expr ::= term'){const term=node.children[0];return term?visit(term):null;}
  if(node.signature==='term ::= INTEGER'){const token=node.children.find(child=>child.kind==='terminal')?.value;if(token?.kind!=='integer')return null;const value=BigInt(skipCollate?token.text:token.text.replaceAll('_',''));return !skipCollate&&value>0x7fffffffn?null:value;}
  if(node.signature==='expr ::= PLUS|MINUS expr'){
   const sign=node.children.find(child=>child.kind==='terminal')?.value?.text,nested=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::=')),value=nested?visit(nested):null;return value===null?null:sign==='-'?-value:value;
  }
  return null;
 };
 return expression.reduction?visit(expression.reduction):null;
}
function bareName(expression:Pick<ExprNode,'reduction'>):string|null{
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):string|null=>{
  if(node.kind!=='reduction')return null;
  if(node.signature.startsWith('expr ::= LP expr RP')){const nested=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));return nested?visit(nested):null;}
  if(node.signature==='expr ::= ID|INDEXED|JOIN_KW'){const token=node.children.find(child=>child.kind==='terminal')?.value;return token?identifier(token.text):null;}
  return null;
 };
 return expression.reduction?visit(expression.reduction):null;
}
// Parentheses have no C Expr counterpart. For ORDER ownership strip only
// outer COLLATE nodes, never a value operator such as unary minus.
// resolveOrderGroupBy runs before this term has resolved and acquired EP_Unlikely.
function orderCore(expression:ExprNode,skipCollate:boolean):ExprReduction|undefined{
 let node=expression.reduction;
 while(node?.kind==='reduction'&&(node.signature==='expr ::= LP expr RP'||skipCollate&&node.signature.startsWith('expr ::= expr COLLATE ')))
  node=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 return node?.kind==='reduction'?node:undefined;
}
/** Immutable resolveAlias: use the resolved result tree without cloning away
 * its bindings; the original ORDER's outer COLLATE overrides that tree. */
export function effectiveOrderTerm(plan:ResolvedSelect,index:number){
 const term=plan.source.orderBy[index]!,resultIndex=plan.orderResultColumns[index]??null;
 const expression=resultIndex===null?term.expr:plan.result[resultIndex]!.expression;
 const outer=orderCore(term.expr,false);
 const override=resultIndex!==null&&outer?.signature.startsWith('expr ::= expr COLLATE ')?resolvedExpressionCollation(outer,plan):undefined;
 return Object.freeze({term,resultIndex,expression,override,collation:override??(expression.reduction?resolvedExpressionCollation(expression.reduction,plan):undefined)});
}
function collatedBareName(expression:ExprNode):string|null{
 let collated=false;
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):string|null=>{
  if(node.kind!=='reduction')return null;
  if(node.signature.startsWith('expr ::= LP expr RP')||node.signature.startsWith('expr ::= expr COLLATE ')||node.signature==='expr ::= PLUS|MINUS expr'){if(node.signature.includes('COLLATE'))collated=true;const nested=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));return nested?visit(nested):null;}
  if(node.signature==='expr ::= ID|INDEXED|JOIN_KW'){const token=node.children.find(child=>child.kind==='terminal')?.value;return token?identifier(token.text):null;}
  return null;
 };
 const name=expression.reduction?visit(expression.reduction):null;return collated?name:null;
}
function firstAggregateName(expression:ExprNode):string|null{
 const aggregates=new Set(['avg','count','group_concat','max','min','sum','total','string_agg','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc']);
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):string|null=>{
  if(node.kind!=='reduction')return null;
  // resolve.c: aggregate argument checks belong to this NameContext; a SELECT
  // establishes its own aggregate ownership and resolves independently.
  if(node.signature.startsWith('select ::='))return null;
  // Match the arity-selected owner before naming an aggregate diagnostic.
  // Scalar min/max wrappers must not steal their argument aggregate's name.
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){
   const head=node.children[0];
   const name=head?.kind==='terminal'&&head.value?sqliteAsciiFold(identifier(head.value.text)):'';
   if((name==='min'||name==='max')&&functionArgumentCount(node)!==1){
    for(const child of node.children){const found=visit(child);if(found)return found;}
    return null;
   }
  }
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){const token=node.children.find(child=>child.kind==='terminal')?.value;if(token&&aggregates.has(sqliteAsciiFold(identifier(token.text))))return identifier(token.text);}
  for(const child of node.children){const found=visit(child);if(found)return found;}return null;
 };
 return expression.reduction?visit(expression.reduction):null;
}
function firstWindowName(expression:ExprNode):string|null{
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):string|null=>{
  if(node.kind!=='reduction')return null;
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')&&node.children.some(child=>child.kind==='reduction'&&child.signature.startsWith('filter_over ::=')&&child.children.some(part=>part.kind==='reduction'&&part.signature.startsWith('over_clause ::=')))){const token=node.children.find(child=>child.kind==='terminal'&&child.value);return token?.kind==='terminal'&&token.value?identifier(token.value.text):null;}
  for(const child of node.children){const found=visit(child);if(found)return found;}return null;
 };
 return expression.reduction?visit(expression.reduction):null;
}
function functionArgumentCount(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):number|null{
 if(node.kind!=='reduction'||!node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP'))return null;
 if(node.signature.includes(' STAR RP'))return 0;
 const list=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('exprlist ::='));
 if(!list)return null;
 const count=(part:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):number=>part.kind==='reduction'&&part.signature==='nexprlist ::= nexprlist COMMA expr'?count(part.children[0]!)+1:part.kind==='reduction'&&part.signature==='nexprlist ::= expr'?1:part.kind==='reduction'?Math.max(0,...part.children.map(count)):0;
 return count(list);
}
function hasAggregate(expression:ExprNode):boolean{
 const aggregates=new Set(['avg','count','group_concat','max','min','sum','total','string_agg','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc']);
 const visit=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):boolean=>{
  if(node.kind!=='reduction')return false;
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){
   const name=node.children.find(child=>child.kind==='terminal')?.value?.text;
   if(name&&aggregates.has(sqliteAsciiFold(identifier(name)))){
    // resolve.c does not classify the aggregate-function owner of a window
    // expression as an ordinary aggregate. Its arguments can still contain one.
    const filterOver=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_over ::='));
    if(filterOver?.kind==='reduction'&&filterOver.children.some(child=>child.kind==='reduction'&&child.signature.startsWith('over_clause ::=')))return node.children.filter(child=>child!==filterOver).some(visit);
    if((sqliteIdentifierEqual(name,'min')||sqliteIdentifierEqual(name,'max'))){
     const exprList=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('exprlist ::='));
     const count=(part:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):number=>part.kind==='reduction'&&part.signature==='nexprlist ::= nexprlist COMMA expr'?count(part.children[0]!)+1:part.kind==='reduction'&&part.signature==='nexprlist ::= expr'?1:part.kind==='reduction'?Math.max(0,...part.children.map(count)):0;
     // Scalar min/max still walk arguments: a nested aggregate retains its
     // own resolver classification (resolve.c resolveExprStep child walk).
     if(exprList&&count(exprList)!==1)return node.children.some(visit);
    }
    return true;
   }
  }
  return node.children.some(visit);
 };
 return expression.reduction?visit(expression.reduction):false;
}
function identifier(text:string):string{if(text[0]==='['&&text.at(-1)===']')return text.slice(1,-1);if((text[0]==='"'||text[0]==='`')&&text.at(-1)===text[0])return text.slice(1,-1).replaceAll(text[0]+text[0],text[0]);return text;}
function integerPrimaryKeyIndex(table:TableNode|JsonModuleSourceSchema):number{if(table.kind!=='table')return -1;const column=integerPrimaryKeyColumn(table);return column===null?-1:table.columns.indexOf(column);}

function direct(expression:ExprNode,sources:readonly ResolvedSource[]):{resolved:ResolvedColumnRef;mergedSources:readonly ResolvedColumnRef[]|null}|null{
 let expressionTokens=[...expression.tokens];
 let reduction=expression.reduction;
 while(reduction?.kind==='reduction'&&(reduction.signature.startsWith('expr ::= LP expr RP')||reduction.signature.startsWith('expr ::= expr COLLATE '))){const nested=reduction.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));if(!nested||nested.kind!=='reduction')break;reduction=nested;expressionTokens=[];const collect=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):void=>{if(node.kind==='terminal'){if(node.value)expressionTokens.push(node.value);return;}node.children.forEach(collect);};collect(nested);}
 while(!expression.reduction&&expressionTokens.length>=3&&expressionTokens[0]!.text==='('&&expressionTokens.at(-1)!.text===')')expressionTokens=expressionTokens.slice(1,-1);
 if(expressionTokens.length===1&&['string','integer','float','blob','variable'].includes(expressionTokens[0]!.kind)||expressionTokens.length===1&&expressionTokens[0]!.kind==='keyword'&&sqliteAsciiFold(expressionTokens[0]!.text)==='null')return null;
 const words=expressionTokens.map(t=>t.text);let database:string|null=null,qualifier:string|null=null,name:string;if(words.length===1)name=identifier(words[0]!);else if(words.length===3&&words[1]==='.') {qualifier=identifier(words[0]!);name=identifier(words[2]!);}else if(words.length===5&&words[1]==='.'&&words[3]==='.') {database=identifier(words[0]!);qualifier=identifier(words[2]!);name=identifier(words[4]!);}else return null;
 const eligible=qualifier===null?sources:sources.filter(s=>sourceNameMatches(s,qualifier!)&&(!database||(!s.alias&&!recursiveCurrentTables.has(s.table)&&sqliteIdentifierEqual(s.databaseName??'main',database))));let found:{source:ResolvedSource;columnIndex:number;name:string}[]=[];const rowidCandidates:{source:ResolvedSource;columnIndex:number;name:string}[]=[];
 for(const source of eligible){const at=source.table.columns.findIndex(c=>sqliteIdentifierEqual(c.name,name));if(at>=0)found.push({source,columnIndex:at===integerPrimaryKeyIndex(source.table)?-1:at,name:source.table.columns[at]!.name});else if((source.table.kind!=='table'||!source.table.withoutRowid)&&!source.table.noVisibleRowid&&['rowid','_rowid_','oid'].some(x=>sqliteIdentifierEqual(x,name))&&!source.table.columns.some(c=>sqliteIdentifierEqual(c.name,name)))rowidCandidates.push({source,columnIndex:-1,name});}
 // resolve.c:lookupName retains rowid candidates only when no real column
 // matched anywhere in the current NameContext.
 if(found.length===0)found=rowidCandidates;
 // lookupName/tableAndColumnIndex: an unqualified USING name denotes one
 // merged column. RIGHT selects the RHS; INNER/LEFT retain the left-most.
 let mergedSources:readonly ResolvedColumnRef[]|null=null;
 if(qualifier===null)for(let i=1;i<sources.length;i++){const rhs=sources[i]!;if(!rhs.using?.some(x=>sqliteIdentifierEqual(x,name)))continue;const members=found.filter(x=>sources.indexOf(x.source)<=i);if(members.length>1){if(rhs.joinFromLeft.left&&rhs.joinFromLeft.right){mergedSources=Object.freeze([...(mergedSources??members.slice(0,-1)),members.at(-1)!]);found=[members[0]!,...found.filter(x=>sources.indexOf(x.source)>i)];}else {if(rhs.joinFromLeft.right)mergedSources=null;found=[...(rhs.joinFromLeft.right?[members.at(-1)!]:[members[0]!]),...found.filter(x=>sources.indexOf(x.source)>i)];}}}
 const display=database?`${database}.${qualifier}.${name}`:qualifier===null?name:`${qualifier}.${name}`;if(found.length>1)throw new NameResolutionError(`ambiguous column name: ${display}`);if(!found.length){if(qualifier===null&&expressionTokens.length===1&&['current_date','current_time','current_timestamp'].includes(sqliteAsciiFold(expressionTokens[0]!.text)))return null;if(qualifier===null&&expressionTokens.length===1&&(expressionTokens[0]!.text.startsWith('"')&&expressionTokens[0]!.text.endsWith('"')||['true','false'].includes(sqliteAsciiFold(expressionTokens[0]!.text))))return null;throw new NameResolutionError(`no such column: ${display}`);}return {resolved:found[0]!,mergedSources};
}
/** resolve.c:lookupName: ambiguity at an inner level is final; only a true
 * miss advances through NameContext.pNext. The originating frame records an
 * outer reference so lowering can distinguish correlated nested SELECTs. */
function lookupName(expression:ExprNode,context:NameContext,owner:NameContext=context,reduction?:ExprReduction):{resolved:ResolvedColumnRef;mergedSources:readonly ResolvedColumnRef[]|null}|null{
 let frame:NameContext|null=context,depth=0;
 while(frame){
  try{const match=direct(expression,frame.sources);if(match){// resolve.c lookupName848: every intermediate NameContext records
    // the reference so its SELECT cannot cache a transitive correlation.
    if(depth>0)for(let linked:NameContext|null=owner;linked&&linked!==frame;linked=linked.pNext)linked.nRef++;if(reduction){
    // resolveExprStep resolves TK_ID below TK_COLLATE/parentheses. direct()
    // unwraps these for lookup, so publish that same leaf identity for linked
    // lowering as well as the wrapper used by result metadata consumers.
    let leaf=reduction;
    while(leaf.signature==='expr ::= LP expr RP'||leaf.signature.startsWith('expr ::= expr COLLATE ')){
     const child=leaf.children.find((part):part is ExprReduction=>part.kind==='reduction'&&part.signature.startsWith('expr ::='));
     if(!child)break;leaf=child;
    }
    const use={source:match.resolved.source,columnIndex:match.resolved.columnIndex,selectDepth:depth,mergedSources:match.mergedSources};
    owner.columnUses.push(Object.freeze({expression:reduction,...use}));
    if(leaf!==reduction)owner.columnUses.push(Object.freeze({expression:leaf,...use}));
   }return match;}}
  catch(error){if(!(error instanceof NameResolutionError)||!error.message.startsWith('no such column: '))throw error;}
  frame=frame.pNext;depth++;
 }
 // Re-run the innermost lookup to retain its exact missing-name spelling.
 return direct(expression,context.sources);
}
function descriptor(name:string,resolved:ResolvedColumnRef|null):ResultColumnDescriptor{if(!resolved)return Object.freeze({name,declaredType:null,database:null,table:null,origin:null,affinity:null,collation:'BINARY'});const producer=transientProducerPlans.get(resolved.source.table);
 if(producer){const child=producer.result[resolved.columnIndex]?.descriptor;return Object.freeze({name,declaredType:child?.declaredType??null,database:child?.database??null,table:child?.table??null,origin:child?.origin??null,affinity:resolved.source.table.columns[resolved.columnIndex]?.affinity??null,collation:resolved.source.table.columns[resolved.columnIndex]?.collation??'BINARY'});}
 // select.c:columnTypeImpl on the Current self-reference has no pSelect:
 // it names the CTE table/column but has no schema database.
 if(recursiveCurrentTables.has(resolved.source.table))return Object.freeze({name,declaredType:null,database:null,table:resolved.source.table.name,origin:resolved.columnIndex<0?'rowid':resolved.source.table.columns[resolved.columnIndex]?.name??null,affinity:resolved.source.table.columns[resolved.columnIndex]?.affinity??null,collation:resolved.source.table.columns[resolved.columnIndex]?.collation??'BINARY'});
 // Other unlinked transient tables have no origin.
 if(resolved.source.table.kind==='table'&&resolved.source.table.rootPage===0&&!schemaSourceProvenance.has(resolved.source.table))return Object.freeze({name,declaredType:null,database:null,table:null,origin:null,affinity:resolved.source.table.columns[resolved.columnIndex]?.affinity??null,collation:resolved.source.table.columns[resolved.columnIndex]?.collation??'BINARY'});
 // select.c:columnTypeImpl uses iPKey for negative TK_COLUMN addressing,
 // not the spelling used to reach that rowid (rowid/_rowid_/oid).
 const columnIndex=resolved.columnIndex<0?integerPrimaryKeyIndex(resolved.source.table):resolved.columnIndex;
 const c=resolved.source.table.columns[columnIndex];if(!c){
 // select.c:columnTypeImpl maps a real table's implicit TK_COLUMN rowid
 // (iColumn<0 and no INTEGER PRIMARY KEY alias) to INTEGER metadata whose
 // physical origin is the canonical "rowid", regardless of the SQL alias
 // spelling (_rowid_ or oid). Keep database/table provenance as for columns.
 return Object.freeze({name,declaredType:'INTEGER',database:schemaSourceProvenance.get(resolved.source.table)?.database??'main',table:schemaSourceProvenance.get(resolved.source.table)?.table??resolved.source.table.name,origin:'rowid',affinity:'integer',collation:'BINARY'});
}return Object.freeze({name,declaredType:c.declaredType,database:schemaSourceProvenance.get(resolved.source.table)?.database??'main',table:schemaSourceProvenance.get(resolved.source.table)?.table??resolved.source.table.name,origin:c.name,affinity:c.affinity,collation:c.collation??'BINARY'});}
function mergedDescriptor(name:string,sources:readonly ResolvedColumnRef[]):ResultColumnDescriptor{const first=sources[0],column=first&&first.columnIndex>=0?first.source.table.columns[first.columnIndex]:null;return Object.freeze({name,declaredType:null,database:null,table:null,origin:null,affinity:column?.affinity??(first?'integer':null),collation:column?.collation??'BINARY'});}
/** select.c:sqlite3GenerateColumnNames maps a negative TK_COLUMN to iPKey
 * (or canonical rowid). Keep lookup spelling and physical addressing unchanged:
 * display metadata is a consumer, not a new name-resolution identity. */
function resolvedResultColumnName(resolved:ResolvedColumnRef):string{
 const index=resolved.columnIndex<0?integerPrimaryKeyIndex(resolved.source.table):resolved.columnIndex;
 return resolved.source.table.columns[index]?.name??'rowid';
}
function resultMetadataIsColumn(expression:ExprNode):boolean{
 // select.c columnTypeImpl does not unwrap TK_COLLATE for type/origin.
 // Parentheses do not survive as an Expr operator in SQLite.
 let node=expression.reduction;
 while(node?.kind==='reduction'&&node.signature==='expr ::= LP expr RP')node=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 return !(node?.kind==='reduction'&&node.signature.startsWith('expr ::= expr COLLATE '));
}
function result(expression:ExprNode,resolved:ResolvedColumnRef|null,projectionLookupName:string,mergedSources:readonly ResolvedColumnRef[]|null=null):ResolvedResult{const name=expression.resultDisplayName??projectionLookupName;let resultDescriptor=mergedSources?mergedDescriptor(name,mergedSources):descriptor(name,resolved);if(!resultMetadataIsColumn(expression))resultDescriptor=Object.freeze({...resultDescriptor,declaredType:null,database:null,table:null,origin:null});if(resolved){const collateAt=expression.tokens.map(token=>token.text.toUpperCase()).lastIndexOf('COLLATE');if(collateAt>=0&&expression.tokens[collateAt+1]){const explicit=identifier(expression.tokens[collateAt+1]!.text);resultDescriptor=Object.freeze({...resultDescriptor,collation:sqliteAsciiFold(explicit)});}}return Object.freeze({name,projectionLookupName,expression,source:mergedSources?null:resolved?.source??null,columnIndex:mergedSources?null:resolved?.columnIndex??null,mergedSources:mergedSources?Object.freeze([...mergedSources]):null,resolution:mergedSources?'coalesce':resolved?'direct':'expression',descriptor:resultDescriptor});}
// window.c selectWindowRewriteExprCb changes the producer projection, not
// just pEList's spellings. Retain lexical bindings but rebuild each generated
// result carrier from its expression identity (including lifted correlations).
export function resolvedProducerProjection(plan:ResolvedSelect,select:SelectNode,selectedFields?:readonly number[]):ResolvedSelect {
 const projection=select.result.map(expression=>{
  const use=plan.columnUses.find(use=>use.expression===expression.reduction&&use.selectDepth===0);
  const existing=plan.result.find(item=>item.expression.reduction===expression.reduction);
  const ref=use?{source:use.source,columnIndex:use.columnIndex,name:use.source.table.columns[use.columnIndex]?.name??'rowid'}:null;
  const name=expression.alias??(ref?resolvedResultColumnName(ref):null)??expression.sourceText??expression.tokens.map(token=>token.text).join(' ');
  if(existing)return Object.freeze({...existing,name,expression,descriptor:Object.freeze({...existing.descriptor,name})});
  const generated=result(expression,ref,name,use?.mergedSources??null);
  if(ref||!expression.reduction)return generated;
  return Object.freeze({...generated,descriptor:Object.freeze({...generated.descriptor,...resolvedExpressionMetadata(expression.reduction,plan),affinity:resolvedExpressionAffinity(expression.reduction,plan)??null,collation:resolvedExpressionCollation(expression.reduction,plan)??'binary'})});
 });
 // wherecode.c adjustOrderByCol/removeUnindexableInClauseTerms: references
 // belong to the original resolved tuple, not the reduced width. Retained
 // references use the first projected slot; removed ones retain their resolved
 // expression. GROUP ordinals/aliases already use aliasUses, not result slots.
 if(selectedFields){
  const aliasUses=new Map(plan.aliasUses);
  const orderResultColumns=plan.orderResultColumns.map((original,index)=>{
   if(original===null)return null;
   let expression=plan.source.orderBy[index]!.expr.reduction;
   const selected=plan.result[original]!.expression.reduction;
   // COLLATE is owned by the clause, not by the result reference underneath.
   while(expression?.kind==='reduction'&&(expression.signature==='expr ::= LP expr RP'||expression.signature.startsWith('expr ::= expr COLLATE ')))expression=expression.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
   if(expression?.kind==='reduction'&&selected?.kind==='reduction'&&expression!==selected)aliasUses.set(expression,selected);
   const projected=selectedFields.indexOf(original);
   return projected<0?null:projected;
  });
  return Object.freeze({...plan,source:select,result:Object.freeze(projection),aliasUses,orderResultColumns:Object.freeze(orderResultColumns)});
 }
 return Object.freeze({...plan,source:select,result:Object.freeze(projection)});
}
// expr.c sqlite3ExprVectorSize: SELECT width or ordered TK_VECTOR fields.
function reductionWidth(node:ExprReduction):number {
 if(node.signature==='expr ::= LP select RP'){const child=node.children.find(c=>c.kind==='reduction'&&c.signature.startsWith('select ::='));const select=child?.kind==='reduction'?child.semantic:undefined;return select&&typeof select==='object'&&'result' in select?(select as SelectNode).result.length:1;}
 if(node.signature==='expr ::= LP nexprlist COMMA expr RP'){
  const count=(n:ExprReduction):number=>n.signature.startsWith('expr ::=')?1:n.children.reduce((sum,c)=>sum+(c.kind==='reduction'?count(c):0),0);
  return node.children.reduce((sum,c)=>sum+(c.kind==='reduction'?count(c):0),0);
 }
 return 1;
}
function resolveAgainstSources(expression:ExprNode,sources:readonly ResolvedSource[],aliases:readonly ExprNode[]=[],rejectAliasAggregate=false,rejectAggregateFunctions=false,rejectWindowFunctions=false,selectWindowNames:readonly string[]=[],windowDefinitions:readonly WindowDefinitionNode[]=[],context:NameContext={sources,pNext:null,columnUses:[],nRef:0},resolveNested?:(select:SelectNode,expectedWidth?:number|null)=>number):void{
 const linkedWidths=new Map<ExprReduction,number>();
 // resolveExprStep records window misuse in nNcErr but continues the walk.
 // A later aborting name error owns the diagnostic; never publish this carrier
 // if traversal completed with a recorded error.
 let recordedFunctionError:NameResolutionError|undefined;
 let argumentWindowDepth=0;
 let argumentAggregateDepth=0;
 const tokens=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):import('./tokenize.ts').SqlToken[]=>node.kind==='terminal'?(node.value?[node.value]:[]):node.children.flatMap(tokens);
 const walk=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>,consumerWidth:number|null=1):void=>{
  if(node.kind==='terminal')return;
  // A generated scalar SELECT owns a new NameContext. Never resolve its leaves
  // in the parent frame (resolveSelectStep descends with pNext instead).
  if(node.signature==='expr ::= LP select RP'||node.signature==='expr ::= EXISTS LP select RP'||node.signature==='expr ::= expr in_op LP select RP'){
   // resolve.c resolves x.pSelect in the callback before walker.c pLeft.
   // Consumer width admission must wait until that LHS has been linked.
   const selectReduction=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='));
   const nested=selectReduction?.semantic;
   if(nested&&typeof nested==='object'&&'kind' in nested&&nested.kind==='select'){
    const left=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
    const isIn=node.signature==='expr ::= expr in_op LP select RP';
    const expected=isIn||node.signature==='expr ::= EXISTS LP select RP'?null:consumerWidth;
    const width=resolveNested?.(nested as SelectNode,expected);
    if(isIn&&left){
     walk(left,null);
     const leftWidth=linkedWidths.get(left)??reductionWidth(left);
     if(width!==undefined&&width!==leftWidth)throw new NameResolutionError(`sub-select returns ${width} columns - expected ${leftWidth}`);
    }
    if(width!==undefined)linkedWidths.set(node,width);
   }
   return;
  }
  // resolve.c walks only Window.pPartition and Window.pOrderBy here. Frame
  // boundary expressions are validated later by window lowering, not NameContext.
  if(node.signature.startsWith('frame_bound'))return;
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){
   const filterOver=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_over ::='));
   const filter=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_clause ::=')):undefined;
   const over=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('over_clause ::=')):undefined;
   const ownerChild=node.children.find(child=>child.kind==='terminal'&&child.value);
   const ownerToken=ownerChild?.kind==='terminal'?ownerChild.value:undefined;
   const ownerName=ownerToken?sqliteAsciiFold(identifier(ownerToken.text)):'';
   const ownerCount=functionArgumentCount(node);
   const ownerDistinct=node.children.some(child=>child.kind==='reduction'&&child.signature==='distinct ::= DISTINCT');
   if(over?.kind==='reduction'&&over.signature==='over_clause ::= OVER LP window RP'){
    const findReduction=(part:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>,prefix:string):import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>|undefined=>part.kind==='reduction'&&part.signature.startsWith(prefix)?part:part.kind==='reduction'?part.children.map(child=>findReduction(child,prefix)).find(Boolean):undefined;
    const window=findReduction(over,'window ::='),baseToken=window?.kind==='reduction'&&window.signature.startsWith('window ::= nm')?tokens(window)[0]:undefined;
    if(baseToken){const baseName=identifier(baseToken.text),base=[...windowDefinitions].reverse().find(candidate=>sqliteIdentifierEqual(candidate.name,baseName));if(!base)throw new NameResolutionError(`no such window: ${baseName}`);const hasPartition=window?.kind==='reduction'&&window.signature.includes(' PARTITION BY '),hasOrder=window?.kind==='reduction'&&window.signature.includes(' ORDER BY ');if(hasPartition)throw new NameResolutionError(`cannot override PARTITION clause of window: ${baseName}`);if(base.orderBy.length&&hasOrder)throw new NameResolutionError(`cannot override ORDER BY clause of window: ${baseName}`);if(base.hasFrame)throw new NameResolutionError(`cannot override frame specification of window: ${baseName}`);}
    const frame=findReduction(over,'frame_opt ::=');
    if(frame?.kind==='reduction'&&frame.signature.startsWith('frame_opt ::= range_or_rows BETWEEN')){const bounds=frame.children.filter(child=>child.kind==='reduction'&&(child.signature.startsWith('frame_bound_s ::=')||child.signature.startsWith('frame_bound_e ::='))),words=bounds.map(bound=>tokens(bound).map(item=>item.text.toUpperCase()));const start=words[0]??[],end=words[1]??[];if((start.includes('CURRENT')&&end.includes('PRECEDING'))||(start.includes('FOLLOWING')&&(end.includes('PRECEDING')||end.includes('CURRENT'))))throw new NameResolutionError('unsupported frame specification');}
    const range=frame&&tokens(frame).some(item=>item.text.toUpperCase()==='RANGE'),offset=frame&&findReduction(frame,'frame_bound ::= expr PRECEDING|FOLLOWING');
    if(range&&offset){const sort=findReduction(over,'sortlist ::='),countSort=(part:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):number=>part.kind==='reduction'&&part.signature.startsWith('sortlist ::= sortlist COMMA')?countSort(part.children[0]!)+1:1;if(!sort||countSort(sort)!==1)throw new NameResolutionError('RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');}
   }
   if(over?.kind==='reduction'&&over.signature==='over_clause ::= OVER nm'){const nameToken=tokens(over).at(-1),name=nameToken?identifier(nameToken.text):'';if(!selectWindowNames.some(candidate=>sqliteIdentifierEqual(candidate,name)))throw new NameResolutionError(`no such window: ${name}`);}
   if(over&&ownerDistinct)throw new NameResolutionError('DISTINCT is not supported for window functions');
   const ownerArityValid=ownerCount!==null?(['row_number','rank','dense_rank','percent_rank','cume_dist'].includes(ownerName)?ownerCount===0:ownerName==='ntile'?ownerCount===1:['lag','lead'].includes(ownerName)?ownerCount>=1&&ownerCount<=3:['first_value','last_value'].includes(ownerName)?ownerCount===1:ownerName==='nth_value'?ownerCount===2:true):true;
   // Function lookup diagnostics are recorded before argument traversal,
   // matching resolveExprStep; aborting argument names still supersede them.
   const token=node.children.find(child=>child.kind==='terminal')?.value,count=functionArgumentCount(node);
   // resolve.c / callback.c: descriptor-owned scalar lookup supplies name and
   // arity policy. min/max at one argument select the exact aggregate overload;
   // all other matching arities use the scalar descriptor. Keep child errors
   // ahead of deferred unknown-name/arity diagnostics and retain token spelling.
   const scalarDefinition=token?builtinFunction(sqliteAsciiFold(identifier(token.text))):undefined;
   const exactMinMaxAggregate=token&&count===1&&['min','max'].includes(sqliteAsciiFold(identifier(token.text)));
   let exactFunctionArity=true;
   if(token&&count!==null){const name=sqliteAsciiFold(identifier(token.text)),star=node.signature.includes(' STAR RP'),valid=scalarDefinition&&!exactMinMaxAggregate?builtinFunctionAccepts(scalarDefinition,count):name==='count'?count<=1:name==='group_concat'?count===1||count===2:name==='string_agg'?count===2:['avg','sum','total'].includes(name)?count===1:['min','max'].includes(name)?count>=1:name==='median'?count===1:['percentile','percentile_cont','percentile_disc'].includes(name)?count===2:['json_group_array','jsonb_group_array'].includes(name)?count===1:['json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name)?count===2:['row_number','rank','dense_rank','percent_rank','cume_dist'].includes(name)?count===0:name==='ntile'?count===1:['lag','lead'].includes(name)?count>=1&&count<=3:['first_value','last_value'].includes(name)?count===1:name==='nth_value'?count===2:['json_parse','sqlite_offset'].includes(name)?count===1:name==='load_extension'?count===1||count===2:true;exactFunctionArity=valid;if(!valid)recordedFunctionError=new NameResolutionError(`wrong number of arguments to function ${identifier(token.text)}()`);}
   // window.c:sqlite3WindowFunctions registers these with SQLITE_FUNC_WINDOW.
   // Unlike ordinary aggregates, they have no scalar form when OVER is absent.
   if(!over&&ownerArityValid&&ownerToken&&ownerCount!==null&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(ownerName))recordedFunctionError=new NameResolutionError(`misuse of window function ${identifier(ownerToken.text)}()`);
   if(ownerName==='likelihood'&&ownerCount===2){let argumentList=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('exprlist ::='));if(argumentList?.kind==='reduction'&&argumentList.signature==='exprlist ::= nexprlist')argumentList=argumentList.children[0];const allArguments:(typeof argumentList)[]=[];const collectArguments=(part:typeof argumentList):void=>{if(part?.kind!=='reduction')return;if(part.signature.includes('::= nexprlist COMMA')){collectArguments(part.children[0]);allArguments.push(part.children.at(-1));}else allArguments.push(part.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::=')));};collectArguments(argumentList);const second=allArguments[1];let probabilityNode=second;while(probabilityNode?.kind==='reduction'&&probabilityNode.signature==='expr ::= LP expr RP')probabilityNode=probabilityNode.children[1];const probabilityTokens=probabilityNode?tokens(probabilityNode):[],probabilityToken=probabilityTokens.length===1&&probabilityTokens[0]?.kind==='float'?probabilityTokens[0]:undefined,probability=probabilityToken?Number(probabilityToken.text.replaceAll('_','')):NaN;if(!Number.isFinite(probability)||probability<0||probability>1)recordedFunctionError=new NameResolutionError(`second argument to ${identifier(ownerToken!.text)}() must be a constant between 0.0 and 1.0`);}
   const probabilityDiagnostic=ownerName==='likelihood'&&ownerCount===2?recordedFunctionError:undefined;
   let functionKnown=false;
   if(token&&count!==null){const name=sqliteAsciiFold(identifier(token.text)),known=['avg','count','group_concat','string_agg','sum','total','load_extension','json_parse','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc','sqlite_offset','row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(name)||scalarDefinition!==undefined;functionKnown=known;if(!known)recordedFunctionError=new NameResolutionError(`no such function: ${identifier(token.text)}`);}
   // resolve.c checks a found descriptor's xValue before descending arguments.
   if(over&&token&&count!==null&&functionKnown){const name=sqliteAsciiFold(identifier(token.text)),window=(!scalarDefinition||exactMinMaxAggregate)&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value','avg','count','group_concat','string_agg','sum','total','min','max','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name);if(!window)recordedFunctionError=new NameResolutionError(`${identifier(token.text)}() may not be used as a window function`);}
   const aggregateOwner=exactFunctionArity&&(!scalarDefinition||exactMinMaxAggregate)&&hasAggregate({kind:'tokens',tokens:[],reduction:node});
   const windowCapable=over&&functionKnown&&exactFunctionArity&&(!scalarDefinition||exactMinMaxAggregate)&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value','avg','count','group_concat','string_agg','sum','total','min','max','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(ownerName);
   const windowMisuse=Boolean(windowCapable&&(rejectWindowFunctions||argumentWindowDepth>0));
   if(windowMisuse&&token)recordedFunctionError=new NameResolutionError(`misuse of window function ${identifier(token.text)}()`);
   const aggregateMisuse=aggregateOwner&&!over&&(rejectAggregateFunctions||argumentAggregateDepth>0);
   if(aggregateMisuse&&token)recordedFunctionError=new NameResolutionError(`misuse of aggregate function ${identifier(token.text)}()`);
   const restrictArgumentWindows=(aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse;
   const restrictArgumentAggregates=aggregateOwner&&!over&&!aggregateMisuse;
   if(restrictArgumentWindows)argumentWindowDepth++;
   if(restrictArgumentAggregates)argumentAggregateDepth++;
   const argumentOrder=node.signature.includes(' ORDER BY ')?node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('sortlist ::=')):undefined;
   // resolve.c1313: only the surviving aggregate classification owns ORDER.
   // Record scalar misuse before arguments; aborting argument names supersede it.
   if(filter&&!over&&functionKnown&&exactFunctionArity&&!aggregateOwner&&(!recordedFunctionError||recordedFunctionError===probabilityDiagnostic)&&token)recordedFunctionError=new NameResolutionError(`FILTER may not be used with non-aggregate ${identifier(token.text)}()`);
   if(argumentOrder&&functionKnown&&(exactFunctionArity||Boolean(over&&scalarDefinition))&&!aggregateOwner&&!windowCapable&&(!recordedFunctionError||recordedFunctionError===probabilityDiagnostic||Boolean(over&&scalarDefinition))&&token)recordedFunctionError=new NameResolutionError(`ORDER BY may not be used with non-aggregate ${identifier(token.text)}()`);
   try{node.children.filter(child=>child!==filterOver&&child!==argumentOrder).forEach(child=>walk(child));}catch(error){if(!(error instanceof NameResolutionError))throw error;recordedFunctionError=error;}finally{if(restrictArgumentWindows)argumentWindowDepth--;if(restrictArgumentAggregates)argumentAggregateDepth--;}
   // resolve.c1335-1338: aggregate ORDER has its own ignored abort return.
   if(argumentOrder&&(aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse){
    if(restrictArgumentWindows)argumentWindowDepth++;
    if(restrictArgumentAggregates)argumentAggregateDepth++;
    try{walk(argumentOrder);}catch(error){if(!(error instanceof NameResolutionError))throw error;recordedFunctionError=error;}finally{if(restrictArgumentWindows)argumentWindowDepth--;if(restrictArgumentAggregates)argumentAggregateDepth--;}
   }
   // resolve.c1340: prior argument errors skip partition/order, but FILTER
   // still walks on the error path (1359). Keep the same diagnostic carrier.
   if(over&&!recordedFunctionError){argumentWindowDepth++;try{walk(over);}catch(error){if(!(error instanceof NameResolutionError))throw error;recordedFunctionError=error;}finally{argumentWindowDepth--;}}
   const builtinFilterError=filter&&over&&!recordedFunctionError&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(ownerName)?new NameResolutionError('FILTER clause may only be used with aggregate window functions'):undefined;
   const specialWindow=['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(ownerName);
   let filterAborted=false;
   if(filter&&(aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse&&!(specialWindow&&recordedFunctionError)){
    argumentWindowDepth++;
    if(restrictArgumentAggregates)argumentAggregateDepth++;
    try{walk(filter);}catch(error){if(!(error instanceof NameResolutionError))throw error;recordedFunctionError=error;filterAborted=true;}finally{argumentWindowDepth--;if(restrictArgumentAggregates)argumentAggregateDepth--;}
   }
   if(builtinFilterError&&!filterAborted)recordedFunctionError=builtinFilterError;
   // resolve.c1356: arguments determine the nearest referenced SrcList.
   // Publish depth on the function, not on its independently bound columns.
   if(!over&&token&&count!==null){
    const name=sqliteAsciiFold(identifier(token.text));
    const aggregate=['avg','count','group_concat','string_agg','sum','total','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name)||(['min','max'].includes(name)&&count===1);
    if(aggregate){
     const contains=(part:ExprReduction,target:ExprReduction):boolean=>part===target||part.children.some(child=>child.kind==='reduction'&&contains(child,target));
     const references=context.columnUses.filter(use=>contains(node,use.expression));
     let owner:NameContext|null=context,depth=0;
     while(owner&&!references.some(use=>owner!.sources.includes(use.source))){owner=owner.pNext;depth++;}
     context.aggregateUses?.set(node,owner?depth:0);
    }
   }
   if(filter&&!recordedFunctionError&&token&&count!==null){const name=sqliteAsciiFold(identifier(token.text)),aggregate=['avg','count','group_concat','string_agg','sum','total','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name)||(['min','max'].includes(name)&&count===1);if(over&&!aggregate)throw new NameResolutionError('FILTER clause may only be used with aggregate window functions');if(!over&&!aggregate)throw new NameResolutionError(`FILTER may not be used with non-aggregate ${identifier(token.text)}()`);}
   return;
  }
  // resolve.c1348-1350 walks partition and order lists separately, ignoring
  // each abort return. Do not let a partition abort suppress the order list.
  if(node.signature.startsWith('window ::=')){
   for(const child of node.children){
    try{walk(child);}catch(error){if(!(error instanceof NameResolutionError))throw error;recordedFunctionError=error;}
   }
   return;
  }
  // expr.c AddCollateToken annotates; comparator consumers validate availability.
  if(node.signature.startsWith('expr ::= expr COLLATE ')){node.children.forEach(child=>walk(child));return;}
  if(node.signature.startsWith('expr ::= nm DOT nm DOT nm')){lookupName({kind:'tokens',tokens:tokens(node)},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);return;}
  if(node.signature.startsWith('expr ::= nm DOT nm')){lookupName({kind:'tokens',tokens:tokens(node)},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);return;}
  if(node.signature.startsWith('expr ::= ID')||node.signature.startsWith('expr ::= INDEXED')||node.signature.startsWith('expr ::= JOIN_KW')){const tokens=node.children.flatMap(child=>child.kind==='terminal'&&child.value?[child.value]:[]);if(tokens.length){try{const match=lookupName({kind:'tokens',tokens},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);
 // lookupName's literal fallback must follow result-alias lookup, as in
 // resolve.c. A null direct match has not produced any column provenance.
 if(!match&&aliases.some(item=>item.alias&&sqliteIdentifierEqual(item.alias,identifier(tokens[0]!.text))))throw new NameResolutionError(`no such column: ${identifier(tokens[0]!.text)}`);
 }catch(error){if(!(error instanceof NameResolutionError)||!error.message.startsWith('no such column: '))throw error;const name=identifier(tokens[0]!.text),matches=aliases.filter(item=>item.alias&&sqliteIdentifierEqual(item.alias,name));if(!matches[0])throw error;if(rejectAliasAggregate){const aggregate=firstAggregateName(matches[0]);if(aggregate)throw new NameResolutionError(`misuse of aggregate: ${aggregate}()`);}if(argumentAggregateDepth>0&&firstAggregateName(matches[0])){const error=new NameResolutionError(`misuse of aliased aggregate ${name}`);throw error;}if((rejectWindowFunctions||argumentWindowDepth>0)&&firstWindowName(matches[0])){const error=new NameResolutionError(`misuse of aliased window function ${name}`);throw error;}if(matches[0].reduction)context.aliasUses?.set(node,matches[0].reduction as ExprReduction);resolveAgainstSources(matches[0],sources,[],rejectAliasAggregate,rejectAggregateFunctions,rejectWindowFunctions,selectWindowNames,windowDefinitions,context,resolveNested);}return;}}
  // expr.c codeVectorCompare consumes all fields of a SELECT operand;
  // scalar callers retain expected1 and EXISTS ignores its unused EList.
  const vectorComparison=/^expr ::= expr (?:EQ|NE|LT|LE|GT|GE|IS|IS NOT|LT\|GT\|GE\|LE|EQ\|NE) expr$/.test(node.signature);
  const vectorBetween=node.signature==='expr ::= expr between_op expr AND expr';
  for(const child of node.children)walk(child,node.signature==='expr ::= LP expr RP'?consumerWidth:vectorComparison||vectorBetween?null:1);
 };
 if(expression.reduction)walk(expression.reduction);
 if(recordedFunctionError)throw recordedFunctionError;
}
const builtinWindowArity:Readonly<Record<string,readonly number[]>>=Object.freeze({row_number:[0],dense_rank:[0],rank:[0],percent_rank:[0],cume_dist:[0],ntile:[1],last_value:[1],nth_value:[2],first_value:[1],lead:[1,2,3],lag:[1,2,3]});
const aggregateWindowNames=new Set(['avg','count','group_concat','string_agg','sum','total','min','max','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc']);
function resolvedWindowDefinitions(select:SelectNode):readonly ResolvedWindowDefinition[]{
 const out:ResolvedWindowDefinition[]=[];
 for(const definition of select.windowDefinitions){
  if(definition.frameError)throw new NameResolutionError(definition.frameError);
  let partitionBy=definition.partitionBy,orderBy=definition.orderBy,orderTerms=definition.orderTerms;
  if(definition.baseName){
   const base=[...out].reverse().find(candidate=>sqliteIdentifierEqual(candidate.name,definition.baseName!));
   if(!base)throw new NameResolutionError(`no such window: ${definition.baseName}`);
   if(definition.partitionBy.length)throw new NameResolutionError(`cannot override PARTITION clause of window: ${definition.baseName}`);
   if(base.orderBy.length&&definition.orderBy.length)throw new NameResolutionError(`cannot override ORDER BY clause of window: ${definition.baseName}`);
   if(!base.frame.implicit)throw new NameResolutionError(`cannot override frame specification of window: ${definition.baseName}`);
   partitionBy=base.partitionBy;if(base.orderBy.length){orderBy=base.orderBy;orderTerms=base.orderTerms;}
  }
  out.push(Object.freeze({name:definition.name,partitionBy:Object.freeze([...partitionBy]),orderBy:Object.freeze([...orderBy]),orderTerms,frame:definition.frame}));
 }
 return Object.freeze(out);
}
function frameForBuiltin(name:string,frame:WindowFrameNode):WindowFrameNode{
 const shape:Readonly<Record<string,readonly [WindowFrameNode['type'],WindowFrameNode['start']['kind'],WindowFrameNode['end']['kind']]>>={row_number:['rows','unbounded','current'],dense_rank:['range','unbounded','current'],rank:['range','unbounded','current'],percent_rank:['groups','current','unbounded'],cume_dist:['groups','following','unbounded'],ntile:['rows','current','unbounded'],lead:['rows','unbounded','unbounded'],lag:['rows','unbounded','current']};
 const coerced=shape[name];if(!coerced)return frame;
 return Object.freeze({type:coerced[0],start:Object.freeze({kind:coerced[1],expr:name==='cume_dist'?Object.freeze({kind:'tokens',tokens:Object.freeze([{kind:'integer',text:'1',startByte:0,endByte:1}])} as ExprNode):null}),end:Object.freeze({kind:coerced[2],expr:null}),exclusion:null,implicit:frame.implicit});
}
/** expr.c:ExprListCompare compares DESC/BIGNULL, not syntactic bNulls. */
export function sameSortFlags(a:Pick<OrderTermNode,'descending'|'nulls'>,b:Pick<OrderTermNode,'descending'|'nulls'>):boolean {
 const bigNull=(term:typeof a)=>term.nulls==='last'?!term.descending:term.nulls==='first'?term.descending:false;
 return a.descending===b.descending&&bigNull(a)===bigNull(b);
}
function collectResolvedWindows(select:SelectNode,definitions:readonly ResolvedWindowDefinition[],columnUses:readonly ResolvedColumnUse[]):{windows:readonly ResolvedWindow[];multiple:boolean}{
 const found:Omit<ResolvedWindow,'compatibleGroup'>[]=[];
 const reductions=(node:ExprReduction,prefix:string):ExprReduction|undefined=>{if(node.signature.startsWith(prefix))return node;for(const child of node.children)if(child.kind==='reduction'){const value=reductions(child,prefix);if(value)return value;}};
 const nodeTokens=(node:LemonValue<SqlToken>):SqlToken[]=>node.kind==='terminal'?(node.value?[node.value]:[]):node.children.flatMap(nodeTokens);
 const scan=(owner:ExprNode,node:LemonValue<SqlToken>):void=>{
  if(node.kind==='terminal')return;
  if(node.signature==='expr ::= LP select RP'||node.signature==='expr ::= EXISTS LP select RP'||node.signature==='expr ::= expr in_op LP select RP')return;
  if(node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){
   const filterOver=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_over ::='));
   const over=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('over_clause ::=')):undefined;
   if(over?.kind==='reduction'){
    const terminal=node.children.find((child):child is Extract<LemonValue<SqlToken>,{kind:'terminal'}>=>child.kind==='terminal'&&!!child.value);const token=terminal?.value;if(!token)return;
    const functionName=sqliteAsciiFold(identifier(token.text)),argumentCount=functionArgumentCount(node)??0;
    const allowed=builtinWindowArity[functionName];if(allowed&&!allowed.includes(argumentCount))throw new NameResolutionError(`wrong number of arguments to function ${identifier(token.text)}()`);
    const filterReduction=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_clause ::=')):undefined;
    let definitionName:string|null=null,partitionBy:readonly ExprNode[]=Object.freeze([]),orderBy:readonly ExprNode[]=Object.freeze([]),orderTerms:readonly OrderTermNode[]=Object.freeze([]),frame:WindowFrameNode;
    if(over.signature==='over_clause ::= OVER nm'){
     const nameToken=nodeTokens(over).at(-1)!;definitionName=identifier(nameToken.text);const definition=[...definitions].reverse().find(value=>sqliteIdentifierEqual(value.name,definitionName!));if(!definition)throw new NameResolutionError(`no such window: ${definitionName}`);({partitionBy,orderBy,orderTerms,frame}=definition);
    }else{
     const window=reductions(over,'window ::=');if(!window)throw new NameResolutionError('generated window semantic is missing');
     const base=window.signature.startsWith('window ::= nm')?identifier(nodeTokens(window)[0]!.text):null;
     const definition=base?[...definitions].reverse().find(value=>sqliteIdentifierEqual(value.name,base)):undefined;if(base&&!definition)throw new NameResolutionError(`no such window: ${base}`);
     // parse.y passes the window's own lists to sqlite3WindowAssemble.
     // Descendant function argument lists are not PARTITION BY terms.
     const directList=(node:ExprReduction,prefix:string)=>node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith(prefix));
     const part=directList(window,'nexprlist ::='),orderOpt=directList(window,'orderby_opt ::=');
     const order=directList(orderOpt??window,'sortlist ::=');
     const ownPart=part?expressionListForResolve(part):Object.freeze([]),ownTerms=order?sortTermsForWindow(order):Object.freeze([]),ownOrder=ownTerms.map(term=>term.expr);
     if(definition){if(ownPart.length)throw new NameResolutionError(`cannot override PARTITION clause of window: ${base}`);if(definition.orderBy.length&&ownOrder.length)throw new NameResolutionError(`cannot override ORDER BY clause of window: ${base}`);if(!definition.frame.implicit)throw new NameResolutionError(`cannot override frame specification of window: ${base}`);partitionBy=definition.partitionBy;orderBy=definition.orderBy.length?definition.orderBy:ownOrder;orderTerms=definition.orderBy.length?definition.orderTerms:ownTerms;}else{partitionBy=ownPart;orderBy=ownOrder;orderTerms=ownTerms;}
     frame=windowFrame(window);
    }
    if(frame!.type==='range'&&(frame!.start.expr||frame!.end.expr)&&orderBy.length!==1)throw new NameResolutionError('RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
    if(filterReduction&&allowed)throw new NameResolutionError('FILTER clause may only be used with aggregate window functions');
    frame=frameForBuiltin(functionName,frame!);
    found.push({functionName,argumentCount,owner:Object.freeze({kind:'tokens' as const,tokens:Object.freeze(nodeTokens(node)),reduction:node}),filter:filterReduction?Object.freeze({kind:'tokens',tokens:Object.freeze(nodeTokens(filterReduction)),reduction:filterReduction}):null,definitionName,partitionBy,orderBy,orderTerms,frame});
   }
  }
  node.children.forEach(child=>scan(owner,child));
 };
 for(const owner of [...select.result,...select.orderBy.map(term=>term.expr),...(select.having?[select.having]:[])])if(owner.reduction)scan(owner,owner.reduction);
 const equalList=(a:readonly ExprNode[],b:readonly ExprNode[])=>a.length===b.length&&a.every((value,index)=>expressionStructurallyEqual(value,b[index]!,select.from.items,false,columnUses));
 const groups:typeof found=[];let multiple=false;
 const windows=found.map(value=>{let compatibleGroup=groups.findIndex(group=>group.frame.type===value.frame.type&&group.frame.start.kind===value.frame.start.kind&&group.frame.end.kind===value.frame.end.kind&&group.frame.exclusion===value.frame.exclusion&&((!group.frame.start.expr&&!value.frame.start.expr)||(!!group.frame.start.expr&&!!value.frame.start.expr&&expressionStructurallyEqual(group.frame.start.expr,value.frame.start.expr,select.from.items)))&&((!group.frame.end.expr&&!value.frame.end.expr)||(!!group.frame.end.expr&&!!value.frame.end.expr&&expressionStructurallyEqual(group.frame.end.expr,value.frame.end.expr,select.from.items)))&&equalList(group.partitionBy,value.partitionBy)&&equalList(group.orderBy,value.orderBy)&&group.orderTerms.every((term,i)=>sameSortFlags(term,value.orderTerms[i]!)));if(compatibleGroup<0){if(groups.length&& !equalList(groups[0]!.partitionBy,value.partitionBy))multiple=true;compatibleGroup=groups.length;groups.push(value);}return Object.freeze({...value,compatibleGroup});});
 return{windows:Object.freeze(windows),multiple};
}
function expressionListForResolve(node:LemonValue<SqlToken>):readonly ExprNode[]{const out:ExprNode[]=[];const walk=(part:LemonValue<SqlToken>):void=>{if(part.kind!=='reduction')return;for(const child of part.children)if(child.kind==='reduction'){if(child.signature.startsWith('nexprlist ::='))walk(child);else if(child.signature.startsWith('expr ::=')||child.signature.startsWith('term ::='))out.push(Object.freeze({kind:'tokens',tokens:Object.freeze(child.children.flatMap(function leaves(n):SqlToken[]{return n.kind==='terminal'?(n.value?[n.value]:[]):n.children.flatMap(leaves);})),reduction:child}));}};walk(node);return Object.freeze(out);}


/** Bounded ports of select.c:selectExpander and resolve.c:lookupName for ordinary tables. */
// build.c:sqlite3ViewGetColumnNames and select.c:selectExpander populate the
// transient source before resolve.c walks its consumers. Keep stored view output
// names separate from the linked producer's underlying column provenance.
const resolvingViews=new Set<ViewNode>();
// SQLITE_AFF_NONE is distinct from BLOB although both need no coercion.
// Keep the source value alongside browser-safe Column affinity for metadata
// producers; consumers must not infer NONE from absent declaredType.
const metadataAffinities=new WeakMap<ColumnNode,ColumnNode['affinity']|undefined>();
function columnExpressionAffinity(column:ColumnNode|undefined):ColumnNode['affinity']|undefined{
 return column&&metadataAffinities.has(column)?metadataAffinities.get(column):column?.affinity;
}
export function resolvedViewTable(view:ViewNode,schema:ResolutionSchema):TableNode{
 if(resolvingViews.has(view))throw new NameResolutionError(`view ${view.name} is circularly defined`);
 schema.check?.();
 resolvingViews.add(view);
 try{
  const producer=expandAndResolveSelect(view.select,schema);
  if(!schema.viewMetadata&&view.columns.length&&view.columns.length!==producer.result.length)throw new NameResolutionError(`expected ${view.columns.length} columns for '${view.name}' but got ${producer.result.length}`);
  const names=transientColumnNames(view.columns.length?view.columns:producer.result.map(item=>item.name));
  // build.c viewGetColumnNames uses SQLITE_AFF_NONE for metadata, not the
  // BLOB default used by materialized SELECT sources. Explicit arity mismatch
  // retains names without assigning types (SELECT consumption still errors).
  const columns=names.map((name,index)=>{
   schema.check?.();
   const item=producer.result[index],descriptor=item?.descriptor;
   const affinity=item?.expression.reduction?resolvedExpressionAffinity(item.expression.reduction,producer):item?.source&&item.columnIndex!==null?item.columnIndex<0?'integer':columnExpressionAffinity(item.source.table.columns[item.columnIndex]):descriptor?.affinity;
   const hasTypes=!view.columns.length||view.columns.length===producer.result.length;
   const declaredType=schema.viewMetadata
    ?(!hasTypes?null:affinity===undefined||affinity===null?descriptor?.declaredType??null:transientDeclaredType(descriptor?.declaredType??null,affinity))
    :transientDeclaredType(descriptor!.declaredType,descriptor!.affinity??'blob');
   const column={szEst:0,name,declaredType,affinity:affinity??'blob',collation:descriptor?.collation??'BINARY',primaryKeyPosition:null} as ColumnNode;
   if(schema.viewMetadata)metadataAffinities.set(column,hasTypes?affinity??undefined:undefined);
   return column;
  });
  const table={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name:view.name,tableName:view.name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:view.sql} as TableNode;
  bindTransientProducer(table,producer);
  return table;
 }finally{resolvingViews.delete(view)}
}
export function expandAndResolveSelect(select:SelectNode,schema:ResolutionSchema,outer:NameContext|null=null,cursorBase=0,transientTables:ReadonlyMap<number,TableNode>=new Map()):ResolvedSelect{
 schema.check?.();
 // selectExpander installs transient columns before each arm's NameContext.
 const derived=select.from.derived;
 if(derived&&!transientTables.has(derived.index)){
  const producer=expandAndResolveSelect(derived.select,schema,null,cursorBase);
  const names=transientColumnNames(producer.result.map(item=>item.name));
  const columns=producer.result.map((item,index)=>({szEst:0,name:names[index]!,declaredType:transientDeclaredType(item.descriptor.declaredType,item.descriptor.affinity??'blob'),affinity:item.descriptor.affinity??'blob',collation:item.descriptor.collation,primaryKeyPosition:null} as ColumnNode));
  const name=select.from.items[derived.index]!.tableName;
  const table={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name,tableName:name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:''} as TableNode;
  bindTransientProducer(table,producer);
  transientTables=new Map([...transientTables,[derived.index,table]]);
 }
 const limitContext:NameContext={sources:[],pNext:null,columnUses:[],nRef:0};
 // resolve.c resolveSelectStep resolves LIMIT/OFFSET with an empty context:
 // neither this SELECT's sources nor an outer correlated frame is visible.
 for(const expression of [select.limit,select.offset])if(expression)resolveAgainstSources(expression,[],[],false,true,true,[],[],limitContext);
 const bound=select.from.items.map((item,cursorOffset)=>{const cursorId=cursorBase+cursorOffset;if(item.databaseName&&!sqliteIdentifierEqual(item.databaseName,'main'))throw new NameResolutionError(`no such table: ${item.databaseName}.${item.tableName}`);const view=schema.views?.get(sqliteAsciiFold(item.tableName));const catalogTable=findSchemaTable(schema,item.tableName);if(item.arguments!==null&&!transientTables.has(cursorOffset)&&(catalogTable&&!schemaSourceProvenance.has(catalogTable)||view))throw new NameResolutionError(`'${item.tableName}' is not a function`);const table=transientTables.get(cursorOffset)??catalogTable??(view?resolvedViewTable(view,schema):moduleSourceSchema(item.tableName));if(!table)throw new NameResolutionError(`no such table: ${item.databaseName?`${item.databaseName}.`:''}${item.tableName}`);if(table.kind!=='table'&&(item.arguments?.length??0)>2)throw new NameResolutionError(`too many arguments on ${item.tableName}() - max 2`);if(item.indexedBy!==null&&(table.kind!=='table'||!table.indexes.some(index=>sqliteIdentifierEqual(index.name,item.indexedBy!))))throw new NameResolutionError(`no such index: ${item.indexedBy}`);return {...item,cursorId,table} as ResolvedSource;});
 for(let i=1;i<bound.length;i++){const source=bound[i]!,left=bound.slice(0,i);if(source.joinFromLeft.natural){if(source.on||source.using)throw new NameResolutionError('a NATURAL join may not have an ON or USING clause');(source as unknown as {using:readonly string[]}).using=Object.freeze(source.table.columns.filter(column=>!column.hidden&&left.some(candidate=>candidate.table.columns.some(c=>!c.hidden&&sqliteIdentifierEqual(c.name,column.name)))).map(column=>column.name));}if(source.using)for(const name of source.using){if(!source.table.columns.some(c=>sqliteIdentifierEqual(c.name,name))||!left.some(candidate=>candidate.table.columns.some(c=>sqliteIdentifierEqual(c.name,name))))throw new NameResolutionError(`cannot join using column ${name} - column not present in both tables`);try{direct({kind:'tokens',tokens:Object.freeze([{kind:'id',text:name,startByte:0,endByte:name.length}])},left);}catch(error){if(error instanceof NameResolutionError&&error.message.startsWith('ambiguous column name:'))throw new NameResolutionError(`ambiguous reference to ${name} in USING()`);throw error;}}}
 const sources=Object.freeze(bound.map(source=>Object.freeze(source)));
 const columnUses:ResolvedColumnUse[]=[];
 const context:NameContext={sources,pNext:outer,columnUses,aliasUses:new Map(),aggregateUses:new Map(),nRef:0},nested:ResolvedSelect[]=[];
 let nextCursor=cursorBase+sources.length;
 const lastCursor=(resolved:ResolvedSelect):number=>Math.max(-1,...resolved.sources.map(source=>source.cursorId),...resolved.nested.map(lastCursor));
 const seenNested=new Set<SelectNode>();
 const resolveNested=(child:SelectNode,expectedWidth:number|null=1,outerContext:NameContext=context):number=>{if(seenNested.has(child))return nested.find(plan=>plan.source===child)?.result.length??1;seenNested.add(child);// select.c:selectExpander installs a derived SrcItem's transient columns
 // before resolveSelectStep walks the linked child/parent NameContexts. The
 // storage cursor is supplied later by the derived producer, not schema lookup.
 const derived=child.from.derived;
 const childBindings=new Map<number,TableNode>();
 if(derived&&derived.index===0&&child.from.items.length===1){
  // sqlite3ExpandSubquery creates this relationship for ordinary and
  // compound producers alike; pPrior only changes which output owns names.
  const arms=derived.select.hasCompound?derived.select.arms:[derived.select];
  const first=arms[0];
  if(first&&first.result.length&&arms.every(arm=>arm.result.length===first.result.length)){
   // select.c:sqlite3ColumnsFromExprList resolves TK_COLUMN before naming
   // a transient Table. Qualified token text is not its column name.
   const armPlans=arms.map(arm=>expandAndResolveSelect({...derived.select,result:arm.result,from:arm.from,where:arm.where,arms:Object.freeze([arm]),hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([])} as SelectNode,schema,null,nextCursor));
   const firstResolved=armPlans[0]!;
   const names=transientColumnNames(firstResolved.result.map(item=>item.name));
   const columns=names.map((name,index)=>({szEst:0,name,declaredType:transientDeclaredType(resolvedExpressionDeclaredType(firstResolved.result[index]!.expression.reduction!,firstResolved),resolvedCompoundAffinity(armPlans,index)),affinity:resolvedCompoundAffinity(armPlans,index),collation:resolvedExpressionCollation(firstResolved.result[index]!.expression.reduction!,firstResolved)??'binary',primaryKeyPosition:null} as ColumnNode));
   const name=child.from.items[0]!.tableName;
   const table={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name,tableName:name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:''} as TableNode;
   bindTransientProducer(table,armPlans.at(-1)!);
   childBindings.set(derived.index,table);
  }
 }
 // resolve.c resolves each compound arm in its own SrcList. The parser's
 // compound result carrier is not necessarily the final arm's EList.
 const finalArm=child.hasCompound?child.arms.at(-1):undefined;
 // parse.y/sqlite3MultiValues packs constant rows in a coroutine or falls
 // back to SF_Values SELECTs. TS valuesRows retains those row ELists;
 // both upstream routes validate their widths before consumer admission.
 for(const arm of child.arms)if(arm.valuesRows?.some(row=>row.length!==arm.result.length))throw new NameResolutionError('all VALUES must have the same number of terms');
 const resolutionSource=finalArm?{...child,result:finalArm.result,from:finalArm.from,where:finalArm.where}:child;
 let resolved=expandAndResolveSelect(resolutionSource,schema,outerContext,nextCursor,finalArm?new Map():childBindings);
 // Nonconstant VALUES rows fall back to independently resolved SF_Values
 // ELists upstream. Retain every row's column/nested identity in the packed
 // carrier even when EXISTS or scalar LIMIT1 will not evaluate that row.
 const valuesRowPlans:ResolvedSelect[]=[];
 for(const arm of child.arms)for(const row of arm.valuesRows??[]){
  const single:SelectNode={...child,result:row,from:arm.from,where:arm.where,hasValues:false,hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,offset:null,hasLimit:false,arms:Object.freeze([{...arm,result:row,origin:'select',valuesRows:null}])};
  const rowPlan=expandAndResolveSelect(single,schema,outerContext,nextCursor);
  valuesRowPlans.push(rowPlan);
  nextCursor=Math.max(nextCursor,lastCursor(rowPlan)+1);
  resolved=Object.freeze({...resolved,columnUses:Object.freeze([...resolved.columnUses,...rowPlan.columnUses]),nested:Object.freeze([...resolved.nested,...rowPlan.nested]),correlated:resolved.correlated||rowPlan.correlated});
 }
 // TK_SELECT columnType follows the rightmost SELECT's EList (select.c
 // 2035ff), while multiSelectValues executes row ELists from left to right.
 // Keep per-row descriptors separate from that enclosing metadata owner.
 // TK_EXISTS consumes presence, not projection fields (select.c SRT_Exists).
 // Still resolve the full expanded projection for name/error semantics.
 resolved=Object.freeze({...resolved,source:child,...(valuesRowPlans.length?{valuesRowPlans:Object.freeze(valuesRowPlans),result:valuesRowPlans.at(-1)!.result}:{})});
 if(child.hasCompound){
  const compoundArms=child.arms.map(arm=>{const single:SelectNode={...child,result:arm.result,from:arm.from,where:arm.where,hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,hasHaving:arm.hasHaving,groupBy:arm.groupBy??Object.freeze([]),having:arm.having??null,hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,offset:null,hasLimit:false,arms:Object.freeze([arm])};const plan=expandAndResolveSelect(single,schema,outerContext,nextCursor);nextCursor=Math.max(nextCursor,lastCursor(plan)+1);return plan;});
  for(let i=1;i<compoundArms.length;i++)if(compoundArms[i-1]!.result.length!==compoundArms[i]!.result.length){
   const arm=child.arms[i]!;
   throw new NameResolutionError(arm.origin==='values'?'all VALUES must have the same number of terms':`SELECTs to the left and right of ${({ 'union-all':'UNION ALL',union:'UNION',intersect:'INTERSECT',except:'EXCEPT'} as const)[arm.operatorFromPrior as 'union-all'|'union'|'intersect'|'except']} do not have the same number of result columns`);
  }
  resolved=Object.freeze({...resolved,compoundArms:Object.freeze(compoundArms),correlated:resolved.correlated||compoundArms.some(plan=>plan.correlated)});
 }
 // resolveSelectStep validates compound structure before expression consumers
 // apply expr.c scalar/vector arity. Keep producer errors ahead of admission.
 if(expectedWidth!==null&&resolved.result.length!==expectedWidth)throw new NameResolutionError(`sub-select returns ${resolved.result.length} columns - expected ${expectedWidth}`);
 nested.push(resolved);nextCursor=Math.max(nextCursor,lastCursor(resolved)+1);return resolved.result.length;};
 const output:ResolvedResult[]=[];
 const windowDefinitions=resolvedWindowDefinitions(select);
 for(let i=0;i<select.windowDefinitions.length;i++){const definition=select.windowDefinitions[i]!;if(definition.frameError)throw new NameResolutionError(definition.frameError);if(definition.baseName){let base:typeof definition|undefined;for(let j=i-1;j>=0;j--){const candidate=select.windowDefinitions[j]!;if(sqliteIdentifierEqual(candidate.name,definition.baseName)){base=candidate;break;}}if(base){if(base.hasFrame)throw new NameResolutionError(`cannot override frame specification of window: ${definition.baseName}`);if(base.partitionBy.length&&definition.partitionBy.length)throw new NameResolutionError(`cannot override PARTITION clause of window: ${definition.baseName}`);if(base.orderBy.length&&definition.orderBy.length)throw new NameResolutionError(`cannot override ORDER BY clause of window: ${definition.baseName}`);}}}
 const activeWindowDefinitions=new Set<WindowDefinitionNode>();
 const activateWindow=(name:string):void=>{const definition=[...select.windowDefinitions].reverse().find(candidate=>sqliteIdentifierEqual(candidate.name,name));if(!definition||activeWindowDefinitions.has(definition))return;activeWindowDefinitions.add(definition);if(definition.baseName)activateWindow(definition.baseName);};
 const scanWindowReferences=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):void=>{if(node.kind==='terminal')return;if(node.signature==='over_clause ::= OVER nm'){const token=node.children.flatMap(child=>child.kind==='reduction'?child.children:[]).find(child=>child.kind==='terminal'&&child.value);if(token?.kind==='terminal'&&token.value)activateWindow(identifier(token.value.text));}else if(node.signature==='over_clause ::= OVER LP window RP'){const window=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('window ::='));if(window?.kind==='reduction'&&window.signature.startsWith('window ::= nm')){const token=window.children.flatMap(child=>child.kind==='reduction'?child.children:[]).find(child=>child.kind==='terminal'&&child.value);if(token?.kind==='terminal'&&token.value)activateWindow(identifier(token.value.text));}}node.children.forEach(scanWindowReferences);};
 for(const expression of [...select.result,...select.groupBy,...select.orderBy.map(term=>term.expr),...(select.where?[select.where]:[]),...(select.having?[select.having]:[])])if(expression.reduction)scanWindowReferences(expression.reduction);
 for(const definition of activeWindowDefinitions){for(const expression of definition.partitionBy){const nested=firstWindowName(expression);if(nested)throw new NameResolutionError(`misuse of window function ${nested}()`);resolveAgainstSources(expression,sources,[],false,false,false,select.windowNames,select.windowDefinitions,context,resolveNested);}for(const expression of definition.orderBy){const nested=firstWindowName(expression);if(nested)throw new NameResolutionError(`misuse of window function ${nested}()`);resolveAgainstSources(expression,sources,[],false,false,false,select.windowNames,select.windowDefinitions,context,resolveNested);}}
 for(const expression of select.result){const tokens=expression.tokens,star=tokens.length===1&&tokens[0]!.text==='*',qualifiedStar=tokens.length===3&&tokens[1]!.text==='.'&&tokens[2]!.text==='*';if(star||qualifiedStar){const qualifier=qualifiedStar?identifier(tokens[0]!.text):null,selected=qualifier===null?sources:sources.filter(s=>sqliteIdentifierEqual(s.alias??s.table.name,qualifier));if(!selected.length)throw new NameResolutionError(`no such table: ${qualifier}`);for(const source of selected)source.table.columns.forEach((column,columnIndex)=>{if(column.hidden)return;if(qualifier===null&&source.using?.some(name=>sqliteIdentifierEqual(name,column.name)))return;const participates=sources.slice(1).some(rhs=>rhs.joinFromLeft.right&&rhs.using?.some(name=>sqliteIdentifierEqual(name,column.name)));if(participates){const match=direct({kind:'tokens',tokens:Object.freeze([{...tokens[0]!,text:column.name,kind:'id' as const}])},sources);if(match){output.push(result(expression,match.resolved,column.name,match.mergedSources));return;}}output.push(result(expression,{source,columnIndex:columnIndex===integerPrimaryKeyIndex(source.table)?-1:columnIndex,name:column.name},column.name));});continue;}const match=lookupName(expression,context,context,expression.reduction as ExprReduction|undefined);if(!match)resolveAgainstSources(expression,sources,[],false,false,false,select.windowNames,select.windowDefinitions,context,resolveNested);const resolved=match?.resolved??null,name=expression.alias??(resolved&&resultMetadataIsColumn(expression)?resolvedResultColumnName(resolved):null)??expression.sourceText??tokens.map(t=>t.text).join(' ');output.push(result(expression,resolved,name,match?.mergedSources??null));}
 if(select.having){if(!select.groupBy.length&&!select.result.some(hasAggregate))throw new NameResolutionError('HAVING clause on a non-aggregate query');resolveAgainstSources(select.having,sources,select.result,false,false,true,select.windowNames,select.windowDefinitions,context,resolveNested);}
 // resolve.c retains NC_AllowAgg after aggregate result/GROUP classification.
 // A WHERE aggregate without AggInfo then fails at expr.c codegen, not here.
 if(select.where)resolveAgainstSources(select.where,sources,select.result,true,!select.groupBy.length&&!select.result.some(hasAggregate),true,select.windowNames,select.windowDefinitions,context,resolveNested);
 // resolve.c:resolveSelectStep resolves pFuncArg in this SELECT's linked
 // NameContext after WHERE. Argument-only outer references must mark the
 // child correlated before expr.c chooses Once versus per-row execution.
 // select.c:selectCheckOnClauses/checkOnExpr checks linked cursor identity,
 // including nested SELECTs, without rebinding against a truncated scope.
 const checkJoinUses=(ordinal:number,uses:readonly ResolvedColumnUse[],children:readonly ResolvedSelect[],label:string):void=>{
  const later=new Set(sources.slice(ordinal+1));
  const check=(items:readonly ResolvedColumnUse[]):void=>{for(const use of items)if(later.has(use.source)||use.mergedSources?.some(ref=>later.has(ref.source)))throw new NameResolutionError(`${label} references tables to its right`);};
  const visit=(plan:ResolvedSelect):void=>{check(plan.columnUses);for(const child of plan.nested)visit(child);for(const arm of plan.compoundArms??[])visit(arm);};
  check(uses);for(const child of children)visit(child);
 };
 for(const [ordinal,source] of sources.entries())for(const argument of source.arguments??[]){
  const useStart=context.columnUses.length,childStart=nested.length;
  resolveAgainstSources(argument,sources,select.result,!select.groupBy.length&&!select.result.some(hasAggregate),!select.groupBy.length&&!select.result.some(hasAggregate),true,select.windowNames,select.windowDefinitions,context,resolveNested);
  if(source.joinFromLeft.left||source.joinFromLeft.right||source.joinFromLeft.outer)checkJoinUses(ordinal,context.columnUses.slice(useStart),nested.slice(childStart),'table-function argument');
 }
 for(let i=1;i<sources.length;i++){
  const source=sources[i]!;if(!source.on)continue;
  const useStart=context.columnUses.length,childStart=nested.length;
  resolveAgainstSources(source.on,sources,select.result,true,true,true,select.windowNames,select.windowDefinitions,context,resolveNested);
  if(source.joinFromLeft.left||source.joinFromLeft.right||source.joinFromLeft.outer||sources.some(item=>item.joinFromLeft.right))checkJoinUses(i,context.columnUses.slice(useStart),nested.slice(childStart),'ON clause');
 }
 for(let i=0;i<select.groupBy.length;i++){
  const expression=select.groupBy[i]!,parsed=groupByInteger(expression);
  if(parsed!==null){
   const isOrdinal=parsed>=-2147483647n&&parsed<=2147483647n;
   if(!isOrdinal)continue;
   const ordinal=Number(parsed);
   if(ordinal<1||ordinal>output.length){const n=i+1,suffix=n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th';throw new NameResolutionError(`${n}${suffix} GROUP BY term out of range - should be between 1 and ${output.length}`);}
   if(firstWindowName(select.result[ordinal-1]!))throw new NameResolutionError(`misuse of window function ${firstWindowName(select.result[ordinal-1]!)}()`);
   if(hasAggregate(select.result[ordinal-1]!))throw new NameResolutionError('aggregate functions are not allowed in the GROUP BY clause');
   // resolve.c:sqlite3ResolveOrderGroupBy substitutes the selected expression,
   // retaining its already-resolved lexical identity for all lowering callers.
   const selected=select.result[ordinal-1]!.reduction;
   if(expression.reduction?.kind==='reduction'&&selected?.kind==='reduction')context.aliasUses!.set(expression.reduction,selected);
   continue;
  }
  resolveAgainstSources(expression,sources,select.result,bareName(expression)===null&&collatedBareName(expression)===null,false,true,select.windowNames,select.windowDefinitions,context,resolveNested);
  const collatedAlias=collatedBareName(expression);
  if(collatedAlias){const alias=select.result.find(item=>item.alias&&sqliteIdentifierEqual(item.alias,collatedAlias));if(alias&&firstWindowName(alias))throw new NameResolutionError(`misuse of aliased window function ${collatedAlias}`);const aggregate=alias?firstAggregateName(alias):null;if(aggregate)throw new NameResolutionError(`misuse of aggregate: ${aggregate}()`);}
  let groupHasAggregate=hasAggregate(expression);
  if(!groupHasAggregate){
   const name=bareName(expression);
   if(name)try{direct(expression,sources);}
   catch(error){if(error instanceof NameResolutionError&&error.message.startsWith('no such column: ')){const alias=select.result.find(item=>item.alias&&sqliteIdentifierEqual(item.alias,name));groupHasAggregate=alias?hasAggregate(alias):false;}}
  }
  if(groupHasAggregate)throw new NameResolutionError('aggregate functions are not allowed in the GROUP BY clause');
 }
 if(select.limit)resolveAgainstSources(select.limit,[],[],false,true,true,select.windowNames,select.windowDefinitions,limitContext,(child,width)=>resolveNested(child,width,limitContext));
 if(select.offset)resolveAgainstSources(select.offset,[],[],false,true,true,select.windowNames,select.windowDefinitions,limitContext,(child,width)=>resolveNested(child,width,limitContext));
 const orderResultColumns:(number|null)[]=[];
 for(let i=0;i<select.orderBy.length;i++){
  const expression=select.orderBy[i]!.expr,core=orderCore(expression,true);
  const parsed=select.hasCompound?groupByInteger(expression):core?groupByInteger({...expression,reduction:core},false):null;
  // resolve.c:resolveOrderGroupBy marks AS-name matches before ordinals and
  // source lookup. Keep the result ownership for immutable window rewrite.
  const name=select.hasCompound?bareName(expression)??collatedBareName(expression):core?bareName({reduction:core}):null;
  const aliasIndex=name===null?-1:select.hasCompound
   ?select.result.findIndex(item=>item.alias&&sqliteIdentifierEqual(item.alias,name))
   :output.findIndex(({expression:item})=>item.alias&&sqliteIdentifierEqual(item.alias,name));
  orderResultColumns.push(aliasIndex>=0?aliasIndex:parsed!==null&&parsed>=1n&&parsed<=BigInt(output.length)?Number(parsed)-1:null);
  if(!select.hasCompound&&aliasIndex>=0)continue;
  if(parsed!==null&&parsed>=-2147483647n&&parsed<=2147483647n){const ordinal=Number(parsed);if(ordinal<1||ordinal>output.length){const n=i+1,suffix=n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th';throw new NameResolutionError(`${n}${suffix} ORDER BY term out of range - should be between 1 and ${output.length}`);}continue;}
  if(select.hasCompound){const collationAt=expression.tokens.map(token=>sqliteAsciiFold(token.text)).lastIndexOf('collate');if(collationAt>=0&&expression.tokens[collationAt+1]){const value=identifier(expression.tokens[collationAt+1]!.text);if(!['binary','nocase','rtrim'].some(item=>sqliteIdentifierEqual(item,value)))throw new NameResolutionError(`no such collation sequence: ${value}`,257);}const name=bareName(expression)??collatedBareName(expression),matchesAlias=name!==null&&select.arms.some(arm=>arm.result.some(item=>item.alias&&sqliteIdentifierEqual(item.alias,name))),matchesExpression=select.arms.some(arm=>arm.result.some(item=>expressionStructurallyEqual(item,expression,arm.from.items)));if(!matchesAlias&&!matchesExpression){const n=i+1,suffix=n%100>=11&&n%100<=13?'th':n%10===1?'st':n%10===2?'nd':n%10===3?'rd':'th';throw new NameResolutionError(`${n}${suffix} ORDER BY term does not match any column in the result set`);}}
  else resolveAgainstSources(expression,sources,select.result,false,false,false,select.windowNames,select.windowDefinitions,context,resolveNested);
  const aggregate=hasAggregate(expression)?firstAggregateName(expression):null;
  // expr.c reports unbound AggInfo only when SELECT demands a sort key.
  // where.c:6945 satisfies all ORDER terms for a zero-source constant row;
  // select.c:8310 drops that demand (compileScalarSelect likewise emits none).
  if(aggregate&&sources.length>0&&!select.groupBy.length&&!select.result.some(hasAggregate))throw new NameResolutionError(`misuse of aggregate: ${aggregate}()`);
 }
 const resolvedWindowGraph=collectResolvedWindows(select,windowDefinitions,columnUses);
 const plan:ResolvedSelect=Object.freeze({...(schema instanceof SchemaGraph?{metadataSchema:schema}:{}),aggregateUses:context.aggregateUses!,aliasUses:context.aliasUses!,orderResultColumns:Object.freeze(orderResultColumns),source:select,sources,result:Object.freeze(output),correlated:context.nRef>0,nested:Object.freeze(nested),columnUses:Object.freeze(columnUses),windowDefinitions,windows:resolvedWindowGraph.windows,multipleWindowPartitions:resolvedWindowGraph.multiple});
 const metadataResults=plan.result.map(item=>{
  const expression=item.expression.reduction;
  if(!expression||!linkedScalarMetadataExpression(expression))return item;
  const descriptor=resolvedExpressionMetadata(expression,plan);

  // select.c columnTypeImpl TK_SELECT inherits type/origin, not affinity or
  // collation. Keep the parent's result name and semantic expression binding.
  return Object.freeze({...item,descriptor:Object.freeze({...item.descriptor,declaredType:descriptor.declaredType,database:descriptor.database,table:descriptor.table,origin:descriptor.origin})});
 });
 return Object.freeze({...plan,result:Object.freeze(metadataResults)});
}

// resolve.c lookupName preserves a deferred coalesce argument list. Lemon
// parentheses are representation wrappers, not new semantic expression owners.
function resolvedDeferredCoalesce(expression:LemonValue<SqlToken>,plan:ResolvedSelect):{readonly mergedSources?:readonly ResolvedColumnRef[]|null}|undefined{
 const identity=(value:LemonValue<SqlToken>):LemonValue<SqlToken>=>{
  while(value.kind==='reduction'&&value.signature==='expr ::= LP expr RP'){
   const child=value.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));if(!child)break;value=child;
  }
  return value;
 };
 const node=identity(expression);
 return plan.columnUses.find(use=>use.mergedSources&&identity(use.expression)===node)??plan.result.find(result=>result.resolution==='coalesce'&&result.expression.reduction&&identity(result.expression.reduction)===node);
}

/** expr.c:sqlite3ExprCollSeq implicit column path. CAST and UPLUS preserve
 * column collation; other operators do not inherit it without EP_Collate.
 * Explicit COLLATE is handled by the expression generator's flagged walk. */
export function resolvedImplicitCollation(expression:LemonValue<SqlToken>,plan:ResolvedSelect):string|undefined{
 if(expression.kind!=='reduction')return undefined;
 let node=expression;
 for(;;){
  const merged=resolvedDeferredCoalesce(node,plan)?.mergedSources?.[0];
  if(merged)return merged.columnIndex<0?undefined:merged.source.table.columns[merged.columnIndex]?.collation??'binary';

  const children=node.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
  const terminals=node.children.flatMap(child=>child.kind==='terminal'&&child.value?[child.value.text]:[]);
  if(node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= CAST')||(children.length===1&&terminals.length===1&&terminals[0]==='+')){
   if(!children[0])return undefined;
   node=children[0];continue;
  }
  const use=plan.columnUses.find(use=>use.expression===node);
  if(use)return use.columnIndex<0?undefined:use.source.table.columns[use.columnIndex]?.collation??'binary';
  const result=plan.result.find(result=>result.expression.reduction===node||result.expression.reduction===expression);
  if(!result?.source||result.columnIndex===null||result.columnIndex<0)return undefined;
  return result.source.table.columns[result.columnIndex]?.collation??'binary';
 }
}

// expr.c sqlite3ExprAffinity: affinity belongs to the resolved column, CAST,
// or COLLATE operand. Unlike collation, unary plus removes affinity. Parentheses
// are absent in C Expr and are peeled here only as a Lemon representation step.
// expr.c SQLITE_AFF_DEFER: resolved likelihood builtins inherit their first
// argument, unlike ordinary functions. Function registration here is fixed.
export function deferredLikelyArgument(node:ExprReduction):ExprReduction|undefined{
 if(!node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP'))return undefined;
 const token=node.children.find(child=>child.kind==='terminal');
 const name=token?.kind==='terminal'&&token.value?identifier(token.value.text).toLowerCase():'';
 if(!['likely','unlikely','likelihood'].includes(name))return undefined;
 const list=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('exprlist ::='));
 const args:ExprReduction[]=[];
 const collect=(part:ExprReduction):void=>{for(const child of part.children)if(child.kind==='reduction'){if(child.signature.startsWith('expr ::='))args.push(child);else collect(child);}};
 if(list)collect(list);
 return args.length===(name==='likelihood'?2:1)?args[0]:undefined;
}
export function resolvedExpressionAffinity(expression:LemonValue<SqlToken>,plan:ResolvedSelect):ColumnNode['affinity']|undefined{
 if(expression.kind!=='reduction')return undefined;
 let node=expression;
 for(;;){
  // resolveAlias copies operands before sqlite3ExprAffinity visits them.
  const alias=plan.aliasUses?.get(node);
  if(alias){node=alias;continue;}
  const likely=deferredLikelyArgument(node);
  if(likely){node=likely;continue;}
  const merged=resolvedDeferredCoalesce(node,plan)?.mergedSources?.[0];
  if(merged)return merged.columnIndex<0?'integer':columnExpressionAffinity(merged.source.table.columns[merged.columnIndex]);

  const child=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
  if(node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= expr COLLATE')){if(!child)return undefined;node=child;continue;}
  if(node.signature==='expr ::= LP nexprlist COMMA expr RP'){
   const first=vectorFirstExpression(node);
   return first?resolvedExpressionAffinity(first,plan):undefined;
  }
  if(node.signature==='expr ::= LP select RP'){
   const select=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='))?.semantic;
   const nested=plan.nested.find(nested=>nested.source===select);
   // Resolve owns this link; do not infer affinity from SQL text, sibling
   // position, or a newly independently resolved NameContext.
   if(!nested?.result[0]?.expression.reduction)return undefined;
   return resolvedExpressionAffinity(nested.result[0].expression.reduction,nested);
  }
  if(node.signature.startsWith('expr ::= CAST')){
   // The parser's typetoken semantic owns raw source, including comments.
   const type=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('typetoken ::='));
   if(type?.kind!=='reduction')return undefined;return castTypeAffinity(type.semantic);
  }
  const use=plan.columnUses.find(use=>use.expression===node);
  if(!use){
   const result=plan.result.find(result=>(result.expression.reduction===node||result.expression.reduction===expression));
   if(result?.source&&result.columnIndex!==null)return result.columnIndex<0?'integer':columnExpressionAffinity(result.source.table.columns[result.columnIndex]);
   return undefined;
  }
  return use.columnIndex<0?'integer':columnExpressionAffinity(use.source.table.columns[use.columnIndex]);
 }
}

// expr.c sqlite3ExprDataType, numeric/text/blob bits (NULL contributes zero).
// This is static producer metadata, not an evaluator of CASE conditions.
export function resolvedExpressionDataType(expression:LemonValue<SqlToken>,plan:ResolvedSelect):number{
 if(expression.kind!=='reduction')return 0;
 let node=expression;
 for(;;){
  if(resolvedDeferredCoalesce(node,plan))return 7;
  const exprs=node.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
  if(node.signature==='expr ::= term') {const term=node.children.find((child):child is ExprReduction=>child.kind==='reduction');if(!term)return 0;node=term;continue;}
  const terminals=node.children.flatMap(child=>child.kind==='terminal'&&child.value?[child.value.text]:[]);
  if(node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= expr COLLATE')||node.signature==='expr ::= PLUS|MINUS expr'&&terminals[0]==='+'){if(!exprs[0])return 0;node=exprs[0];continue;}
  if(node.signature==='term ::= NULL|FLOAT|BLOB'){const token=node.children.find(child=>child.kind==='terminal'&&child.value);if(token?.kind==='terminal')return token.value?.text.toUpperCase()==='NULL'?0:token.value?.text.match(/^[xX]'/)?4:1;}
  if(node.signature==='term ::= NULL')return 0;
  if(node.signature==='term ::= STRING')return 2;
  if(node.signature==='term ::= BLOB')return 4;
  if(node.signature.includes('CONCAT'))return 6;
  if(node.signature.includes('VARIABLE')||/^expr ::= ID(?:\|INDEXED\|JOIN_KW)? LP /.test(node.signature))return 7;
  if(node.signature.startsWith('expr ::= CASE')){
   let mask=0;
   const branches=(value:LemonValue<SqlToken>):void=>{
    if(value.kind!=='reduction')return;
    if(value.signature.startsWith('case_exprlist ::=')){
     const outputs=value.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
     if(outputs[1])mask|=resolvedExpressionDataType(outputs[1],plan);
     value.children.filter(child=>child.kind==='reduction'&&child.signature.startsWith('case_exprlist ::=')).forEach(branches);
    }else if(value.signature.startsWith('case_else ::='))for(const child of value.children)if(child.kind==='reduction'&&child.signature.startsWith('expr ::='))mask|=resolvedExpressionDataType(child,plan);
   };node.children.forEach(branches);return mask;
  }
  if(node.signature.startsWith('expr ::= CAST')||node.signature==='expr ::= LP select RP'||node.signature==='expr ::= LP nexprlist COMMA expr RP'||node.signature.startsWith('expr ::= ID|')||node.signature==='expr ::= nm DOT nm'||node.signature==='expr ::= nm DOT nm DOT nm'){
   const affinity=resolvedExpressionAffinity(node,plan);
   return affinity==='integer'||affinity==='real'||affinity==='numeric'||affinity==='flexnum'?5:affinity==='text'?6:7;
  }
  return 1;
 }
}

// selectExpander turns star entries into TK_COLUMN before type propagation.
// Our expanded ResolvedResult retains its column owner without a Lemon Expr.
export function resolvedResultColumn(result:ResolvedResult):ColumnNode|undefined {
 const ref=result.mergedSources?.[0];
 const source=ref?.source??result.source,index=ref?.columnIndex??result.columnIndex;
 return source&&index!==null&&index!==undefined&&index>=0?source.table.columns[index]:undefined;
}
function resultAffinity(result:ResolvedResult,plan:ResolvedSelect):ColumnNode['affinity']|undefined {
 if(result.expression.reduction)return resolvedExpressionAffinity(result.expression.reduction,plan);
 return result.columnIndex===-1?'integer':resolvedResultColumn(result)?.affinity;
}
function resultDataType(result:ResolvedResult,plan:ResolvedSelect):number {
 if(result.expression.reduction)return resolvedExpressionDataType(result.expression.reduction,plan);
 const aff=resultAffinity(result,plan);return aff==='text'?6:aff&&aff!=='blob'?5:7;
}
// select.c sqlite3SubqueryColumnTypes: earlier NONE arms and later arms both
// contribute datatype conflicts. BLOB is a real affinity, not NONE.
export function resolvedCompoundAffinity(plans:readonly ResolvedSelect[],index:number):ColumnNode['affinity']{
 let arm=0,mask=0;
 const expr=(at:number)=>plans[at]!.result[index]!.expression.reduction!;
 let affinity=resultAffinity(plans[arm]!.result[index]!,plans[arm]!);
 while(!affinity&&arm+1<plans.length){mask|=resultDataType(plans[arm]!.result[index]!,plans[arm]!);affinity=resultAffinity(plans[++arm]!.result[index]!,plans[arm]!);}
 affinity??='blob';
 if(affinity!=='blob'&&plans.length>1){
  for(let tail=arm+1;tail<plans.length;tail++)mask|=resultDataType(plans[tail]!.result[index]!,plans[tail]!);
  if(affinity==='text'&&(mask&1)||affinity!=='text'&&(mask&2))return 'blob';
  // select.c: numeric leftmost CAST preserves real/integer with FLEXNUM.
  let first=expr(0);
  // parse.y parentheses return the same Expr pointer; only TS retains a
  // Lemon wrapper. COLLATE is a real C Expr and must not be stripped here.
  while(first?.kind==='reduction'&&first.signature==='expr ::= LP expr RP'){
   const child=first.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
   if(!child)break;first=child;
  }
  if(affinity!=='text'&&first?.kind==='reduction'&&first.signature.startsWith('expr ::= CAST'))return 'flexnum';
 }
 return affinity;
}

/** expr.c sqlite3ExprCollSeq: implicit column/CAST/UPLUS ownership precedes
 * EP_Collate child selection. SELECT contents do not propagate Expr flags. */
export function resolvedExpressionCollation(expression:LemonValue<SqlToken>,plan:ResolvedSelect):string|undefined{
 if(expression.kind!=='reduction')return undefined;
 const alias=plan.aliasUses?.get(expression);
 if(alias)return resolvedExpressionCollation(alias,plan);
 const likely=deferredLikelyArgument(expression);
 if(likely)return resolvedExpressionCollation(likely,plan);
 const merged=resolvedDeferredCoalesce(expression,plan)?.mergedSources?.[0];
 if(merged)return merged.columnIndex<0?undefined:merged.source.table.columns[merged.columnIndex]?.collation??'binary';
 const children=expression.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 if(expression.signature==='expr ::= LP expr RP'||expression.signature.startsWith('expr ::= CAST')||expression.signature==='expr ::= PLUS|MINUS expr'&&expression.children.some(child=>child.kind==='terminal'&&child.value?.text==='+'))return children[0]?resolvedExpressionCollation(children[0],plan):undefined;
 if(expression.signature.startsWith('expr ::= expr COLLATE')){
  const token=expression.children.filter(child=>child.kind==='terminal'&&child.value).at(-1);
  return token?.kind==='terminal'?identifier(token.value.text):undefined;
 }
 if(expression.signature==='expr ::= LP nexprlist COMMA expr RP'){
  const first=vectorFirstExpression(expression);
  return first?resolvedExpressionCollation(first,plan):undefined;
 }
 const implicit=resolvedImplicitCollation(expression,plan);
 if(implicit)return implicit;
 const flagged=(value:LemonValue<SqlToken>):string|undefined=>{
  if(value.kind!=='reduction'||value.signature.startsWith('select ::=')||value.signature==='expr ::= LP select RP')return undefined;
  if(value.signature.startsWith('expr ::= expr COLLATE'))return resolvedExpressionCollation(value,plan);
  for(const child of value.children){const found=flagged(child);if(found)return found;}
  return undefined;
 };
 return flagged(expression);
}

// Parser representation of Expr.x.pList->a[0], shared by affinity/collation.
function vectorFirstExpression(node:ExprReduction):ExprReduction|undefined{
 let list=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('nexprlist ::='));
 while(list){
  const prior=list.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('nexprlist ::='));
  if(prior){list=prior;continue;}
  return list.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 }
 return undefined;
}

// select.c multiSelectCollSeq: pPrior before current, first non-null wins.
// Do not default BINARY at each expression: literals have no collation.
export function resolvedCompoundCollation(plans:readonly ResolvedSelect[],index:number):string|undefined{
 for(const plan of plans){const expression=plan.result[index]?.expression.reduction;if(!expression)continue;const collation=resolvedExpressionCollation(expression,plan);if(collation!==undefined)return collation;}
 return undefined;
}

// select.c2399 sqlite3SubqueryColumnTypes type normalization. Original type
// is columnType's result, not inferred from affinity or runtime values.
export function transientDeclaredType(original:string|null,affinity:ColumnNode['affinity']):string{
 if(original){const type=original.toUpperCase();const mapped=type.includes('INT')?'integer':/CHAR|CLOB|TEXT/.test(type)?'text':!type||type.includes('BLOB')?'blob':/REAL|FLOA|DOUB/.test(type)?'real':'numeric';if(mapped===affinity)return original;}
 return affinity==='numeric'||affinity==='flexnum'?'NUM':affinity==='integer'?'INT':affinity==='real'?'REAL':affinity==='text'?'TEXT':'BLOB';
}

/** select.c columnTypeImpl: only TK_COLUMN and linked TK_SELECT own types.
 * Parentheses are the same Expr pointer in C; do not peel CAST or UPLUS. */
function linkedScalarMetadataExpression(expression:LemonValue<SqlToken>):boolean{
 if(expression.kind!=='reduction')return false;
 if(expression.signature==='expr ::= LP expr RP'){
  const child=expression.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));return !!child&&linkedScalarMetadataExpression(child);
 }
 return expression.signature==='expr ::= LP select RP';
}
export function resolvedExpressionMetadata(expression:LemonValue<SqlToken>,plan:ResolvedSelect):Pick<ResolvedResult['descriptor'],'declaredType'|'database'|'table'|'origin'>{
 const empty={declaredType:null,database:null,table:null,origin:null};
 if(expression.kind!=='reduction')return empty;
 // resolve.c lookupName rewrites FULL USING matches to TK_FUNCTION coalesce.
 // TS retains original Lemon expression and records the rewrite on ResolvedResult.
 // Its child columnUses are not the metadata owner (columnTypeImpl default).
 if(resolvedDeferredCoalesce(expression,plan))return empty;
 if(expression.signature==='expr ::= LP expr RP'){
  const child=expression.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));const direct=plan.result.find(result=>result.expression.reduction===expression&&result.resolution==='direct');return direct?.descriptor??(child?resolvedExpressionMetadata(child,plan):empty);
 }
 if(expression.signature==='expr ::= LP select RP'){
  const select=expression.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='))?.semantic;
  const nested=plan.nested.find(nested=>nested.source===select),first=nested?.result[0]?.expression.reduction;
  return nested&&first?resolvedExpressionMetadata(first,nested):empty;
 }
 if(expression.signature!=='expr ::= ID|INDEXED|JOIN_KW'&&!expression.signature.startsWith('expr ::= nm DOT'))return empty;
 const result=plan.result.find(result=>result.expression.reduction===expression&&result.resolution==='direct');
 if(result)return result.descriptor;
 const use=plan.columnUses.find(use=>use.expression===expression);
 if(use)return descriptor('',{source:use.source,columnIndex:use.columnIndex,name:use.columnIndex<0?'rowid':use.source.table.columns[use.columnIndex]!.name});
 const direct=plan.result.find(result=>result.expression.reduction===expression);
 return direct?.resolution==='direct'?direct.descriptor:empty;
}

export function resolvedExpressionDeclaredType(expression:LemonValue<SqlToken>,plan:ResolvedSelect):string|null{
 return resolvedExpressionMetadata(expression,plan).declaredType;
}

// SrcItem.u4.pSubq metadata relationship: WeakMap preserves shared TableNode
// representation without pretending rootPage=0 is a physical origin.
// select.c:columnTypeImpl distinguishes schema-owned virtual tables from
// ephemeral producer tables even though neither has a physical btree root.
// Bind provenance to the SELECT-private table identity, not SQL spellings or
// output expressions. Producer-derived origins still use their linked plan.
const schemaSourceProvenance=new WeakMap<TableNode|JsonModuleSourceSchema,{readonly database:string;readonly table:string}>();
export function bindSchemaSourceProvenance(table:TableNode,database:string,name:string):void{
 freezeTransientTable(table);schemaSourceProvenance.set(table,Object.freeze({database,table:name}));
}
const recursiveCurrentTables=new WeakSet<TableNode|JsonModuleSourceSchema>();
export function bindRecursiveCurrent(table:TableNode):void{freezeTransientTable(table);recursiveCurrentTables.add(table);}
const transientProducerPlans=new WeakMap<TableNode|JsonModuleSourceSchema,ResolvedSelect>();
export function bindTransientProducer(table:TableNode,producer:ResolvedSelect):void{freezeTransientTable(table);transientProducerPlans.set(table,producer);}

/** resolve.c linked lookup results retained through expression code generation.
 * Reduction identity, not SQL spelling, owns the lexical source and depth.
 * Unsupported productions remain present so consumers reject before execution.
 */
export interface ResolvedExpressionCarrier {
 readonly selfReference?:'generated';
 readonly reduction:ExprReduction;
 /** Original lexical edge before resolveAlias/parenthesis substitution. */
 readonly sourceReduction?:ExprReduction;
 readonly column:ResolvedColumnUse|null;
 readonly select?:ResolvedSelect;
 readonly children:readonly ResolvedExpressionCarrier[];
}
/** Synthetic TK_COLUMN retains logical identity without fabricating SQL text. */
export function resolvedColumnCarrier(source:ResolvedSource,columnIndex:number):ResolvedExpressionCarrier {
 const reduction={kind:'reduction' as const,signature:'expr ::= ID',rule:-1,children:[]} as ExprReduction;
 return {reduction,column:{source,columnIndex,selectDepth:0,expression:reduction},children:[]};
}
/** resolve.c sqlite3ResolveSelfReference: transient SELF TABLE context.
 * Keep the caller's source identity (including alias) for physical binding. */
export function resolvedIndexExpressionCarrier(source:ResolvedSource,expression:ExprNode):ResolvedExpressionCarrier {
 // parse.y elides parentheses, but retains every COLLATE node. build.c
 // StringToId converts only a root STRING or an immediate COLLATE's STRING.
 const unparenthesize=(node:ExprReduction):ExprReduction=>{
  while(node.signature==='expr ::= LP expr RP'){
   const child=node.children.find((part):part is ExprReduction=>part.kind==='reduction'&&part.signature.startsWith('expr ::='));
   if(!child)throw new NameResolutionError('parenthesized index expression lost identity');
   node=child;
  }
  return node;
 };
 const stringToId=(node:ExprReduction):ExprReduction=>{
  node=unparenthesize(node);
  if(node.signature==='expr ::= term'){
   const term=node.children[0];
   if(term?.kind==='reduction'&&term.signature==='term ::= STRING'){
    const token=term.children[0];
    if(token?.kind==='terminal')return {...node,signature:'expr ::= ID|INDEXED|JOIN_KW',children:[{...token,value:{...token.value,kind:'id',text:'"'+token.value.text.slice(1,-1).replaceAll("''", "'").replaceAll('"','""')+'"'}}]};
   }
  }
  return node;
 };
 if(expression.reduction?.kind!=='reduction')throw new NameResolutionError('index expression lost reduction');
 const root=unparenthesize(expression.reduction);
 const reduction=root.signature.startsWith('expr ::= expr COLLATE ')
  ? {...root,children:root.children.map(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::=')?stringToId(child):child)}
  : stringToId(root);
 // Stored-index SELF TABLE resolution annotates COLLATE without acquiring a
 // comparator, as do query annotations. Index/ordering/comparison consumers
 // own availability (expr.c AddCollateToken/ExprCollSeq, build.c CreateIndex).
 const context:NameContext={sources:[source],pNext:null,columnUses:[],nRef:0};
 resolveAgainstSources({...expression,reduction},[source],[],false,true,true,[],[],context);
 let carrier=resolvedExpressionCarrier({columnUses:context.columnUses},reduction);
 while(carrier.reduction.signature.startsWith('expr ::= expr COLLATE ')&&carrier.children[0])carrier=carrier.children[0];
 return carrier;
}
export function resolvedGeneratedExpressionCarrier(source:ResolvedSource,columnIndex:number):ResolvedExpressionCarrier {
 const expression=source.table.columns[columnIndex]?.generatedExpr;
 if(!expression?.reduction||expression.reduction.kind!=='reduction')throw new NameResolutionError('generated column lost reduction');
 const context:NameContext={sources:[source],pNext:null,columnUses:[],nRef:0};
 resolveAgainstSources(expression,[source],[],false,true,true,[],[],context);
 const mark=(carrier:ResolvedExpressionCarrier):ResolvedExpressionCarrier=>{
  // resolve.c:resolveExprStep checks registrations even in unreached branches.
  // Conditional date purity is instead checked at the reached PureFunc call.
  const node=carrier.reduction;
  const first=node.children.find(child=>child.kind==='terminal');
  const name=first?.kind==='terminal'?sqliteAsciiFold(identifier(first.value.text)):'';
  const isCall=node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')||['current_time','current_date','current_timestamp'].includes(name);
  const definition=isCall?builtinFunction(name):undefined;
  if(definition&&!builtinFunctionIsPure(definition))throw new NameResolutionError('non-deterministic functions prohibited in generated columns');
  return {...carrier,selfReference:'generated',children:carrier.children.map(mark)};
 };
 return mark(resolvedExpressionCarrier({columnUses:context.columnUses},expression.reduction));
}
export function resolvedExpressionCarrier(plan:Pick<ResolvedSelect,'columnUses'|'aliasUses'> & Partial<Pick<ResolvedSelect,'nested'>>,reduction:ExprReduction):ResolvedExpressionCarrier {
 const uses=new Map(plan.columnUses.map(use=>[use.expression,use]));
 const expressionChildren=(node:LemonValue<SqlToken>):ExprReduction[]=>{
  if(node.kind!=='reduction')return [];
  return node.children.flatMap(child=>child.kind==='reduction'&&(child.signature.startsWith('expr ::=')||child.signature.startsWith('term ::='))?[child]:expressionChildren(child));
 };
 const build=(node:ExprReduction):ResolvedExpressionCarrier=>{
  // resolve.c resolveAlias substitutes the result expression after lexical
  // source lookup fails; retain its identity rather than rebind its spelling.
  const sourceReduction=node;
  const alias=plan.aliasUses?.get(node);if(alias)return Object.freeze({...build(alias),sourceReduction});
  while(node.signature==='expr ::= LP expr RP'){
   const child=expressionChildren(node)[0];if(!child)throw new NameResolutionError('parenthesized expression lost identity');node=child;
  }
  // Lemon retains parentheses that the native Expr already elides. Resolve
  // the exposed alias as well, retaining the original modifier/argument edge.
  const unwrappedAlias=plan.aliasUses?.get(node);if(unwrappedAlias)return Object.freeze({...build(unwrappedAlias),sourceReduction});
  const selectNode=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('select ::='));
  const linked=selectNode?.kind==='reduction'?plan.nested?.find(child=>child.source===selectNode.semantic):undefined;
  return Object.freeze({reduction:node,sourceReduction,column:uses.get(node)??null,...(linked?{select:linked}:{}),children:Object.freeze(expressionChildren(node).map(build))});
 };
 return build(reduction);
}

/** Physical location is selected after linked resolution, never by name lookup.
 * Producer-row registers are distinct from aggregate finalized-row registers.
 * The latter phase has no consumer here and must not be inferred from a number.
 */
/** expr.c TK_AGG_COLUMN: shared compile-time state, consumed during emission. */
export interface AggregateColumnOwner {
 directMode:boolean;useSortingIdx:boolean;sortingIndexRegister:number;sourceRegisters?:number;sourceRegister?:(index:number)=>number;
 readonly columns:Map<number,{iSorterColumn:number;accumulatorRegister:number}>;
}
export type ResolvedExpressionLocation =
 | {readonly kind:'cursor';readonly cursor:number;readonly payloadIndex?:number;readonly physicalColumnIndex?:number;readonly aggregateColumn?:{owner:AggregateColumnOwner;iAgg:number}}
 | {readonly kind:'register';readonly register:number;readonly phase:'producer-row'|'source-row'};
export interface ResolvedExpressionBinding {
 /** Sources positioned at this emission site, not merely lexically visible. */
 readonly positionedSources?:ReadonlySet<ResolvedSource>;
 /** Already-enrolled AggInfo output; absent for source argument binding. */
 readonly aggregateOutput?:(reduction:ExprReduction)=>number|undefined;
 readonly location:(reference:ResolvedColumnRef,selectDepth:number)=>ResolvedExpressionLocation;
 readonly policy:'joined-aggregate'|'scalar'|'derived-predicate'|'window-filter'|'window-source'|'aggregate-source'|'ordinary-aggregate';
}

/** select.c AggInfo functions own one accumulator until AggFinal publishes it.
 * Argument and ORDER expressions retain their resolved source-row identities;
 * output location is only consumed after the owning finalization operation.
 */
export interface ResolvedAggregatePhaseCarrier {
 readonly expression:ResolvedExpressionCarrier;
 readonly arguments:readonly ResolvedExpressionCarrier[];
 readonly orderBy:readonly ResolvedExpressionCarrier[];
 readonly accumulator:Readonly<{phase:'accumulator';register:number}>;
 readonly output:Readonly<{phase:'finalized-output';register:number}>;
}
