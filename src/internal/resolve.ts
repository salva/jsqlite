import {isResolvedNullRow} from './select-substitute.ts';
import {lowerOrdinaryCtes} from './cte.ts';
import {castTypeAffinity,castTypeToken} from './type-affinity.ts';
import {builtinFunction,builtinFunctionAccepts,builtinFunctionIsPure,builtinReadsSubtype} from './functions.ts';
import {JSQLiteError} from './sqlite-error.ts';
import {builtinCollation} from './collation.ts';
import {METADATA_MODULE_COLUMNS,metadataHiddenColumns,metadataColumnDeclaredType} from './pragma.ts';
import {jsonTableDeclaration} from './json-table-plan.ts';
import {SchemaGraph,integerPrimaryKeyColumn,freezeTransientTable,findSchemaTable} from './schema.ts';
import {fromSourceProducers,type SourceList} from './parse.ts';
import {chainWindow,parsedTruthSignature,constructedTruthSignature,preparedValuesSpans,hasLinkedValuesRows,valuesHasLocalWindow,findWindowDefinition,sortTermsForWindow,windowFrame,type WindowDefinitionNode,type OrderTermNode,type ExprNode,type SelectNode,type SourceItem,type WindowFrameNode} from './parse.ts';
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
// select.c:sqlite3ColumnsFromExprList installs names on the transient Table
// before resolve.c:lookupName. It does not change the producer's result aliases.
export function transientColumnNames(names:readonly (string|null)[]):readonly string[]{
 const used=new Set<string>(),result:string[]=[];
 for(const [index,original] of names.entries()){
  // select.c:2287–2291 applies sqlite3IsTrueOrFalse before uniqueness,
  // including for explicit names supplied as an ExprList.
  const folded=original===null?null:sqliteAsciiFold(original);
  let name=original===null||folded==='true'||folded==='false'?`column${index+1}`:original;
  let counter=0;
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
export interface ResolvedSource extends Omit<SourceItem,'cursorId'|'table'>{readonly cursorId:number;readonly table:TableNode|JsonModuleSourceSchema;readonly usingComparisons?:readonly ResolvedUsingComparison[]}
export interface ResolvedUsingComparison {readonly left:readonly ResolvedColumnRef[];readonly right:ResolvedColumnRef}
export interface ResultColumnDescriptor {readonly name:string;readonly declaredType:string|null;readonly database:string|null;readonly table:string|null;readonly origin:string|null;readonly affinity:ColumnNode['affinity']|null;readonly collation:string}
export interface ResolvedColumnRef {readonly source:ResolvedSource;readonly columnIndex:number;readonly name:string}
export interface ResolvedResult {readonly name:string;readonly projectionLookupName:string;readonly expression:ExprNode;readonly source:ResolvedSource|null;readonly columnIndex:number|null;readonly mergedSources:readonly ResolvedColumnRef[]|null;readonly resolution:'direct'|'coalesce'|'expression';readonly descriptor:ResultColumnDescriptor}
export interface ResolvedWindow {readonly functionName:string;readonly argumentCount:number;readonly owner:ExprNode;readonly filter:ExprNode|null;readonly definitionName:string|null;readonly partitionBy:readonly ExprNode[];readonly orderBy:readonly ExprNode[];readonly orderTerms:readonly OrderTermNode[];readonly frame:WindowFrameNode;readonly compatibleGroup:number}
export interface ResolvedColumnUse {readonly expression:ExprReduction;readonly source:ResolvedSource;readonly columnIndex:number;readonly selectDepth:number;readonly mergedSources?:readonly ResolvedColumnRef[]|null}
// resolve.c TK_AGG_FUNCTION.op2: lexical depth relative to this SELECT.
export interface ResolvedSelect {readonly subtypeDemand?:ReadonlySet<ExprReduction>;readonly orderCollations?:readonly string[];readonly aggregateSelect?:boolean;readonly orderByRequired?:boolean;readonly valuesResultPlan?:ResolvedSelect;readonly valuesResultColumns?:readonly DerivedField[];readonly valuesRowPlans?:readonly ResolvedSelect[];readonly metadataSchema?:SchemaGraph;readonly compoundArms?:readonly ResolvedSelect[];readonly aggregateUses?:ReadonlyMap<ExprReduction,number>;readonly aliasUses?:ReadonlyMap<ExprReduction,ExprReduction>;readonly orderResultColumns:readonly (number|null)[];readonly source:SelectNode;readonly sources:readonly ResolvedSource[];readonly result:readonly ResolvedResult[];readonly correlated:boolean;readonly nested:readonly ResolvedSelect[];readonly columnUses:readonly ResolvedColumnUse[];readonly windowDefinitions:readonly WindowDefinitionNode[];readonly windows:readonly ResolvedWindow[];readonly multipleWindowPartitions:boolean}
/** Transient resolve.c NameContext frame; never attached to immutable schema AST. */
type ResolvedWindowOccurrence = Omit<ResolvedWindow,'compatibleGroup'>;
interface NameContext {readonly subtypeDemand?:Set<ExprReduction>;readonly compoundOrderProbe?:boolean;readonly deferredWidths?:NameResolutionError[];readonly deferSubqueryWidth?:boolean;readonly windowUses?:Map<ExprReduction,ResolvedWindowOccurrence>;readonly aggregateUses?:Map<ExprReduction,number>;readonly aliasUses?:Map<ExprReduction,ExprReduction>;readonly sources:readonly ResolvedSource[];readonly pNext:NameContext|null;readonly columnUses:ResolvedColumnUse[];hasAggregate?:boolean;orderByRequired?:boolean;nRef:number}
type ExprReduction=LemonValue<SqlToken>&{readonly kind:'reduction'};
export function expressionStructurallyEqual(left:ExprNode,right:ExprNode,sources:SelectNode['arms'][number]['from']['items'],ignoreTopLevelCollate=true,columnUses?:readonly ResolvedColumnUse[],probeAliases?:ReadonlyMap<ExprReduction,ExprReduction>):boolean{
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
  const a=unwrap(a0,ignoreTopLevelCollate),b=unwrap(b0,ignoreTopLevelCollate);
  const alias=probeAliases?.get(a);
  if(alias)return compare(alias,b);
  const aLeaf=leaf(a),bLeaf=leaf(b);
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
/** resolve.c strips root COLLATE before sqlite3ExprIsInteger(..., 0).
 * Use reduction identity (EP_IntValue or unary signs), never a Mem value. */
export function orderIntegerOrdinal(expression:ExprNode):bigint|null{
 const core=orderCore(expression,true);
 return core?groupByInteger({...expression,reduction:core},false):null;
}
/** Immutable resolveAlias: use the resolved result tree without cloning away
 * its bindings; the original ORDER's outer COLLATE overrides that tree. */
export function effectiveOrderTerm(plan:ResolvedSelect,index:number,resultIndex=plan.orderResultColumns[index]??null){
 const term=plan.source.orderBy[index]!;
 const expression=resultIndex===null?term.expr:plan.result[resultIndex]!.expression;
 const outer=orderCore(term.expr,false);
 const wrapper=(resultIndex!==null||transferredOrderTerms.get(term))&&outer?.signature.startsWith('expr ::= expr COLLATE ')?outer:undefined;
 const override=plan.orderCollations?.[index]??(wrapper?resolvedExpressionCollation(wrapper,plan):undefined);
 return Object.freeze({term,resultIndex,expression,wrapper,override,collation:override??(expression.reduction?resolvedExpressionCollation(expression.reduction,plan):undefined)});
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

// select.c substExpr: a copied TK_COLUMN already has its producer binding.
// These annotations belong to the SELECT rewrite, not to the Lemon grammar.
type TransferredColumn = Readonly<{sourceOrdinal:number; ref:ResolvedColumnRef}>;
const transferredColumns = new WeakMap<LemonValue<SqlToken>,TransferredColumn>();
const parsedSources = new WeakMap<ResolvedSource,SourceItem>();
const transferredOrderTerms = new WeakMap<OrderTermNode, TransferredColumn | null>();
export function transferredColumnName(node:LemonValue<SqlToken>):string|undefined {
 return transferredColumns.get(node)?.ref.name;
}
export function bindTransferredColumn(node:ExprReduction,plan:ResolvedSelect,ref:ResolvedColumnRef):ExprReduction {
 const copy=Object.freeze({...node});
 transferredColumns.set(copy,{sourceOrdinal:plan.sources.indexOf(ref.source),ref});
 return copy;
}
export function transferOrderTerm(term:OrderTermNode,plan:ResolvedSelect,slot:ResolvedResult|undefined):OrderTermNode {
 const copy=Object.freeze({...term});
 transferredOrderTerms.set(copy,slot?.source&&slot.columnIndex!==null&&!slot.mergedSources?{
  sourceOrdinal:plan.sources.indexOf(slot.source),ref:{source:slot.source,columnIndex:slot.columnIndex,name:slot.name}
 }:null);
 return copy;
}
export function transferredOrderColumn(term:OrderTermNode,plan:ResolvedSelect):ResolvedColumnRef|null {
 return rebaseTransfer(transferredOrderTerms.get(term),plan.sources);
}
export function transferredColumnForSources(node:ExprReduction,sources:readonly ResolvedSource[]):ResolvedColumnRef|null {
 return rebaseTransferredColumn(node,sources);
}
function rebaseTransferredColumn(node:LemonValue<SqlToken>|undefined,sources:readonly ResolvedSource[]):ResolvedColumnRef|null {
 return rebaseTransfer(node&&transferredColumns.get(node),sources);
}
function rebaseTransfer(bound:TransferredColumn|undefined|null,sources:readonly ResolvedSource[]):ResolvedColumnRef|null {
  if(!bound)return null;
 const source=sources[bound.sourceOrdinal];
 if(!source||source.table!==bound.ref.source.table||source.alias!==bound.ref.source.alias)throw new Error('transferred column lost its producer source');
 return {...bound.ref,source};
}

interface ColumnReference {readonly database:string|null;readonly qualifier:string|null;readonly name:string}

function columnReference(tokens:readonly Pick<SqlToken,'text'>[]):ColumnReference|null {
 const words=tokens.map(token=>token.text);
 if(words.length===1)return {database:null,qualifier:null,name:identifier(words[0]!)};
 if(words.length===3&&words[1]==='.')return {database:null,qualifier:identifier(words[0]!),name:identifier(words[2]!)};
 if(words.length===5&&words[1]==='.'&&words[3]==='.')return {database:identifier(words[0]!),qualifier:identifier(words[2]!),name:identifier(words[4]!)};
 return null;
}

function columnReferenceDisplay({database,qualifier,name}:ColumnReference):string {
 return database!==null?`${database}.${qualifier}.${name}`:qualifier===null?name:`${qualifier}.${name}`;
}

// The physical prefix admits only direct projections of the transient row.
// Keep the written qualifier separate from the source alias used to bind it.
export function bindCompoundDerivedProjection(references:readonly (readonly Pick<SqlToken,'text'>[]|undefined)[],alias:string|null,names:readonly string[]):number[]|undefined {
 const indices=references.map(tokens=>{
  const ref=tokens&&columnReference(tokens);
  if(!ref||ref.database!==null||ref.qualifier!==null&&(alias===null||!sqliteIdentifierEqual(alias,ref.qualifier)))return -1;
  const index=names.findIndex(name=>sqliteIdentifierEqual(name,ref.name));
  if(index<0)throw new NameResolutionError(`no such column: ${columnReferenceDisplay(ref)}`);
  return index;
 });
 return indices.includes(-1)?undefined:indices;
}

function direct(expression:ExprNode,sources:readonly ResolvedSource[]):{resolved:ResolvedColumnRef;mergedSources:readonly ResolvedColumnRef[]|null}|null{
 const bound=transferredColumns.get(orderCore(expression,true)??expression.reduction!);
 const source=bound&&sources.find(candidate=>candidate===bound.ref.source||parsedSources.get(candidate)===parsedSources.get(bound.ref.source)&&parsedSources.has(candidate));
 if(bound)return source?{resolved:{...bound.ref,source},mergedSources:null}:null;
 let expressionTokens=[...expression.tokens];
 let reduction=expression.reduction;
 while(reduction?.kind==='reduction'&&(reduction.signature.startsWith('expr ::= LP expr RP')||reduction.signature.startsWith('expr ::= expr COLLATE '))){const nested=reduction.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));if(!nested||nested.kind!=='reduction')break;reduction=nested;expressionTokens=[];const collect=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):void=>{if(node.kind==='terminal'){if(node.value)expressionTokens.push(node.value);return;}node.children.forEach(collect);};collect(nested);}
 // A parse-time TRUEFALSE keeps its original token for display, not lookup.
 if(reduction?.kind==='reduction'&&(reduction.signature===parsedTruthSignature||reduction.signature===constructedTruthSignature))return null;
 while(!expression.reduction&&expressionTokens.length>=3&&expressionTokens[0]!.text==='('&&expressionTokens.at(-1)!.text===')')expressionTokens=expressionTokens.slice(1,-1);
 if(expressionTokens.length===1&&['string','integer','float','blob','variable'].includes(expressionTokens[0]!.kind)||expressionTokens.length===1&&expressionTokens[0]!.kind==='keyword'&&sqliteAsciiFold(expressionTokens[0]!.text)==='null')return null;
 const reference=columnReference(expressionTokens);
 if(!reference)return null;
 const {database,qualifier,name}=reference;
 const eligible=qualifier===null?sources:sources.filter(s=>sourceNameMatches(s,qualifier!)&&(!database||(!s.alias&&!recursiveCurrentTables.has(s.table)&&sqliteIdentifierEqual(s.databaseName??'main',database))));let found:{source:ResolvedSource;columnIndex:number;name:string}[]=[];const rowidCandidates:{source:ResolvedSource;columnIndex:number;name:string}[]=[];
 for(const source of eligible){const at=source.table.columns.findIndex(c=>sqliteIdentifierEqual(c.name,name));if(at>=0)found.push({source,columnIndex:at===integerPrimaryKeyIndex(source.table)?-1:at,name:source.table.columns[at]!.name});else if((source.table.kind!=='table'||!source.table.withoutRowid)&&!source.table.noVisibleRowid&&['rowid','_rowid_','oid'].some(x=>sqliteIdentifierEqual(x,name))&&!source.table.columns.some(c=>sqliteIdentifierEqual(c.name,name)))rowidCandidates.push({source,columnIndex:-1,name});}
 // resolve.c:lookupName retains rowid candidates only when no real column
 // matched anywhere in the current NameContext.
 if(found.length===0)found=rowidCandidates;
 // lookupName/tableAndColumnIndex: an unqualified USING name denotes one
 // merged column. RIGHT selects the RHS; INNER/LEFT retain the left-most.
 let mergedSources:readonly ResolvedColumnRef[]|null=null;
 if(qualifier===null&&found.length>1){
  let count=0,last:ResolvedColumnRef|undefined,full:ResolvedColumnRef[]=[];
  for(const ref of found){
   if(count){
    const source=ref.source;
    if(!source.using?.some(key=>sqliteIdentifierEqual(key,name)))full=[];
    else if(!source.joinFromLeft.right)continue;
    else if(!source.joinFromLeft.left){count=0;full=[];}
    else full.push(last!);
   }
   count++;last=ref;
  }
  if(count===1)found=[last!];
  else if(full.length===count-1){mergedSources=Object.freeze([...full,last!]);found=[last!];}
 }
 const display=columnReferenceDisplay({database,qualifier,name});if(found.length>1)throw new NameResolutionError(`ambiguous column name: ${display}`);if(!found.length){if(qualifier===null&&expressionTokens.length===1&&['current_date','current_time','current_timestamp'].includes(sqliteAsciiFold(expressionTokens[0]!.text)))return null;if(qualifier===null&&expressionTokens.length===1&&(expressionTokens[0]!.text.startsWith('"')&&expressionTokens[0]!.text.endsWith('"')||['true','false'].includes(sqliteAsciiFold(expressionTokens[0]!.text))))return null;throw new NameResolutionError(`no such column: ${display}`);}return {resolved:found[0]!,mergedSources};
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
// expr.c:7126–7232 excludes cursors introduced inside nested SELECTs.
// Test resolved source identity against the enclosing SrcLists only: a
// nested-local binding cannot match any of those lists.
function aggregateNameContext(context:NameContext,uses:readonly ResolvedColumnUse[],children:readonly ResolvedSelect[]):{owner:NameContext;depth:number}{
 const referenced=new Set<ResolvedSource>();
 const record=(items:readonly ResolvedColumnUse[]):void=>{
  for(const use of items){referenced.add(use.source);for(const ref of use.mergedSources??[])referenced.add(ref.source);}
 };
 const seen=new Set<ResolvedSelect>();
 const visit=(plan:ResolvedSelect):void=>{
  if(seen.has(plan))return;
  seen.add(plan);
  record(plan.columnUses);
  for(const child of plan.nested)visit(child);
  for(const arm of plan.compoundArms??[])visit(arm);
 };
 record(uses);
 for(const child of children)visit(child);
 let depth=0;
 for(let owner:NameContext|null=context;owner;owner=owner.pNext,depth++){
  if(owner.sources.some(source=>referenced.has(source)))return {owner,depth};
 }
 // No outside reference (-1 in SQLite): stay in the current frame.
 return {owner:context,depth:0};
}
// resolve.c:resolveSetExprSubtypeArg follows only parentheses and TK_UPLUS
// here. The TK_SELECT edge is carried separately into its attached EList.
function markSubtypeArgument(node:ExprReduction, demand:Set<ExprReduction>):void {
 demand.add(node);
 if(node.signature==='expr ::= LP expr RP'||(node.signature==='expr ::= PLUS|MINUS expr'&&node.children[0]?.kind==='terminal'&&node.children[0].value.text==='+')){
  const child=node.children[1];if(child?.kind==='reduction')markSubtypeArgument(child,demand);
 }
}

function resolveAgainstSources(expression:ExprNode,sources:readonly ResolvedSource[],aliases:readonly ExprNode[]=[],rejectAliasAggregate=false,rejectAggregateFunctions=false,rejectWindowFunctions=false,windowDefinitions:readonly WindowDefinitionNode[]=[],context:NameContext={sources,pNext:null,columnUses:[],nRef:0},resolveNested?:(select:SelectNode,outerContext?:NameContext,toMem?:boolean,toExists?:boolean,subtypeResult?:boolean)=>ResolvedSelect|undefined):void{
 const linkedWidths=new Map<ExprReduction,number>();
 const linkedSelects:ResolvedSelect[]=[];
 // Record visits, not just newly resolved producers (aliases may reuse one).
 const linkSelect=resolveNested&&((select:SelectNode,outerContext?:NameContext,toMem=false,toExists=false,subtypeResult=false)=>{
  const plan=resolveNested(select,outerContext,toMem,toExists,subtypeResult);
  if(plan)linkedSelects.push(plan);
  return plan;
 });
 // Callback entry is unconditional; only its ordinary exit checks nErr.
 let pendingDiagnostic:NameResolutionError|undefined;
 const abortWalk=Symbol();
 const defaultExit=():void=>{if(pendingDiagnostic)throw abortWalk;};
 const isOperand=(part:LemonValue<SqlToken>):part is ExprReduction=>part.kind==='reduction'&&part.signature.startsWith('expr ::=');
 const unwrapOperand=(expr:ExprReduction,collate=false):ExprReduction=>{
  while(expr.signature==='expr ::= LP expr RP'||(collate&&expr.signature.startsWith('expr ::= expr COLLATE ')))expr=expr.children.find(isOperand)!;
  return expr;
 };
 let argumentWindowDepth=0;
 let argumentAggregateDepth=0;
 const tokens=(node:import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>):import('./tokenize.ts').SqlToken[]=>node.kind==='terminal'?(node.value?[node.value]:[]):node.children.flatMap(tokens);
 // Explicit sqlite3WalkExpr/List calls may ignore WRC_Abort. The enclosing
 // callback can then prune successfully or visit another independent list.
 const walkExplicitly=(body:()=>void):void=>{
  try{body();}catch(error){if(error!==abortWalk){if(!(error instanceof NameResolutionError))throw error;pendingDiagnostic=error;}}
 };
 const walk=(node:LemonValue<SqlToken>,boundLeaf?:ExprReduction):void=>{
  if(node.kind==='terminal'||node===boundLeaf)return;
  if(transferredColumns.has(node)){lookupName({kind:'tokens',tokens:[],reduction:node},context,context,node);return;}
  // A generated scalar SELECT owns a new NameContext. Never resolve its leaves
  // in the parent frame (resolveSelectStep descends with pNext instead).
  if(node.signature==='expr ::= LP select RP'||node.signature==='expr ::= EXISTS LP select RP'||node.signature==='expr ::= expr in_op LP select RP'){
   if(context.compoundOrderProbe)throw new NameResolutionError('subqueries prohibited in compound ORDER BY probes');
   // resolve.c resolves x.pSelect in the callback before walker.c pLeft.
   // Consumer width admission must wait until that LHS has been linked.
   const selectReduction=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='));
   const nested=selectReduction?.semantic;
   if(nested&&typeof nested==='object'&&'kind' in nested&&nested.kind==='select'){
    const left=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
    const isIn=node.signature==='expr ::= expr in_op LP select RP';
    const inOp=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('in_op ::='));
    // NOT IN (SELECT ...) has a TK_NOT wrapper. TK_IN itself walks
    // x.pSelect before the default exit can abort the pLeft traversal.
    if(inOp?.kind==='reduction'&&inOp.signature==='in_op ::= NOT IN')defaultExit();
    const toExists=node.signature==='expr ::= EXISTS LP select RP';
    const toMem=!isIn&&!toExists;
    // resolve.c links the child; expr.c consumes scalar width during target
    // coding on the EList's shared Parse, not during the name walk.
    const width=linkSelect?linkSelect(nested as SelectNode,undefined,toMem,toExists,toMem&&context.subtypeDemand?.has(node))?.result.length??1:undefined;
    defaultExit();
    if(isIn&&left){
     walk(left);
     const leftWidth=linkedWidths.get(left)??reductionWidth(left);
     if(!context.deferSubqueryWidth&&width!==undefined&&width!==leftWidth){
      const error=new NameResolutionError(`sub-select returns ${width} columns - expected ${leftWidth}`);
      if(!context.deferredWidths)throw error;
      context.deferredWidths.push(error);
     }
    }
    if(width!==undefined)linkedWidths.set(node,width);
   }
   return;
  }
  // resolve.c walks only Window.pPartition and Window.pOrderBy here. Frame
  // boundary expressions are validated later by window lowering, not NameContext.
  if(node.signature.startsWith('frame_bound'))return;
  // parse.y lowers LIKE-family and PTR syntax to TK_FUNCTION. Route the
  // lowered arguments through the same callback as explicit calls, with a
  // default-exit TK_NOT wrapper for the negated LIKE form.
  const like=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('likeop ::='));
  const pointer=node.signature==='expr ::= expr PTR expr';
  const infix=Boolean(like)||pointer;
  if(infix||node.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')){
   if(like?.kind==='reduction'&&like.signature==='likeop ::= NOT LIKE_KW|MATCH')defaultExit();
   const operands=infix?node.children.filter(isOperand):undefined;
   const args=operands&&like?[operands[1]!,operands[0]!,...operands.slice(2)]:operands;
   const filterOver=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_over ::='));
   const filter=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('filter_clause ::=')):undefined;
   const over=filterOver?.kind==='reduction'?filterOver.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('over_clause ::=')):undefined;
   const ownerChild=node.children.find(child=>child.kind==='terminal'&&child.value);
   const ownerToken=ownerChild?.kind==='terminal'?ownerChild.value:undefined;
   const ownerName=ownerToken?sqliteAsciiFold(identifier(ownerToken.text)):'';
   const ownerCount=functionArgumentCount(node);
   const ownerArityValid=ownerCount!==null?(['row_number','rank','dense_rank','percent_rank','cume_dist'].includes(ownerName)?ownerCount===0:ownerName==='ntile'?ownerCount===1:['lag','lead'].includes(ownerName)?ownerCount>=1&&ownerCount<=3:['first_value','last_value'].includes(ownerName)?ownerCount===1:ownerName==='nth_value'?ownerCount===2:true):true;
   // Function lookup diagnostics are recorded before argument traversal,
   // matching resolveExprStep; aborting argument names still supersede them.
   const functionToken=like?.kind==='reduction'?like.children.at(-1):pointer?node.children[1]:ownerChild;
   const token=functionToken?.kind==='terminal'?functionToken.value:undefined,count=args?.length??functionArgumentCount(node);
   // resolve.c / callback.c: descriptor-owned scalar lookup supplies name and
   // arity policy. min/max at one argument select the exact aggregate overload;
   // all other matching arities use the scalar descriptor. Keep child errors
   // ahead of deferred unknown-name/arity diagnostics and retain token spelling.
   const scalarDefinition=token?builtinFunction(sqliteAsciiFold(identifier(token.text))):undefined;
   const exactMinMaxAggregate=token&&count===1&&['min','max'].includes(sqliteAsciiFold(identifier(token.text)));
   let exactFunctionArity=true;
   if(token&&count!==null){const name=sqliteAsciiFold(identifier(token.text)),star=node.signature.includes(' STAR RP'),valid=scalarDefinition&&!exactMinMaxAggregate?builtinFunctionAccepts(scalarDefinition,count):name==='count'?count<=1:name==='group_concat'?count===1||count===2:name==='string_agg'?count===2:['avg','sum','total'].includes(name)?count===1:['min','max'].includes(name)?count>=1:name==='median'?count===1:['percentile','percentile_cont','percentile_disc'].includes(name)?count===2:['json_group_array','jsonb_group_array'].includes(name)?count===1:['json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name)?count===2:['row_number','rank','dense_rank','percent_rank','cume_dist'].includes(name)?count===0:name==='ntile'?count===1:['lag','lead'].includes(name)?count>=1&&count<=3:['first_value','last_value'].includes(name)?count===1:name==='nth_value'?count===2:['json_parse','sqlite_offset'].includes(name)?count===1:name==='load_extension'?count===1||count===2:true;exactFunctionArity=valid;if(!valid)pendingDiagnostic=new NameResolutionError(`wrong number of arguments to function ${identifier(token.text)}()`);}
   // window.c:sqlite3WindowFunctions registers these with SQLITE_FUNC_WINDOW.
   // Unlike ordinary aggregates, they have no scalar form when OVER is absent.
   if(!over&&ownerArityValid&&ownerToken&&ownerCount!==null&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(ownerName))pendingDiagnostic=new NameResolutionError(`misuse of window function ${identifier(ownerToken.text)}()`);
   if(ownerName==='likelihood'&&ownerCount===2){let argumentList=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('exprlist ::='));if(argumentList?.kind==='reduction'&&argumentList.signature==='exprlist ::= nexprlist')argumentList=argumentList.children[0];const allArguments:(typeof argumentList)[]=[];const collectArguments=(part:typeof argumentList):void=>{if(part?.kind!=='reduction')return;if(part.signature.includes('::= nexprlist COMMA')){collectArguments(part.children[0]);allArguments.push(part.children.at(-1));}else allArguments.push(part.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::=')));};collectArguments(argumentList);const second=allArguments[1];let probabilityNode=second;while(probabilityNode?.kind==='reduction'&&probabilityNode.signature==='expr ::= LP expr RP')probabilityNode=probabilityNode.children[1];const probabilityTokens=probabilityNode?tokens(probabilityNode):[],probabilityToken=probabilityTokens.length===1&&probabilityTokens[0]?.kind==='float'?probabilityTokens[0]:undefined,probability=probabilityToken?Number(probabilityToken.text.replaceAll('_','')):NaN;if(!Number.isFinite(probability)||probability<0||probability>1)pendingDiagnostic=new NameResolutionError(`second argument to ${identifier(ownerToken!.text)}() must be a constant between 0.0 and 1.0`);}
   const probabilityDiagnostic=ownerName==='likelihood'&&ownerCount===2?pendingDiagnostic:undefined;
   // func.c's per-connection MATCH placeholder and json.c's PTR functions
   // participate in this resolution; their runtime owners are unchanged.
   let functionKnown=false;
   if(token&&count!==null){const name=sqliteAsciiFold(identifier(token.text)),known=pointer||(infix&&name==='match'&&count===2)||['avg','count','group_concat','string_agg','sum','total','load_extension','json_parse','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc','sqlite_offset','row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value'].includes(name)||scalarDefinition!==undefined;functionKnown=known;if(!known)pendingDiagnostic=new NameResolutionError(`no such function: ${identifier(token.text)}`);}
   // resolve.c checks a found descriptor's xValue before descending arguments.
   if(over&&token&&count!==null&&functionKnown){const name=sqliteAsciiFold(identifier(token.text)),window=(!scalarDefinition||exactMinMaxAggregate)&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value','avg','count','group_concat','string_agg','sum','total','min','max','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(name);if(!window)pendingDiagnostic=new NameResolutionError(`${identifier(token.text)}() may not be used as a window function`);}
   const aggregateOwner=exactFunctionArity&&(!scalarDefinition||exactMinMaxAggregate)&&hasAggregate({kind:'tokens',tokens:[],reduction:node});
   const windowCapable=over&&functionKnown&&exactFunctionArity&&(!scalarDefinition||exactMinMaxAggregate)&&['row_number','rank','dense_rank','percent_rank','cume_dist','ntile','lag','lead','first_value','last_value','nth_value','avg','count','group_concat','string_agg','sum','total','min','max','json_group_array','jsonb_group_array','json_group_object','jsonb_group_object','median','percentile','percentile_cont','percentile_disc'].includes(ownerName);
   const windowMisuse=Boolean(windowCapable&&(rejectWindowFunctions||argumentWindowDepth>0));
   if(windowMisuse&&token)pendingDiagnostic=new NameResolutionError(`misuse of window function ${identifier(token.text)}()`);
   const aggregateMisuse=aggregateOwner&&!over&&(rejectAggregateFunctions||argumentAggregateDepth>0);
   if(aggregateMisuse&&token)pendingDiagnostic=new NameResolutionError(`misuse of aggregate function ${identifier(token.text)}()`);
   const restrictArgumentWindows=(aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse;
   const restrictArgumentAggregates=aggregateOwner&&!over&&!aggregateMisuse;
   const useStart=context.columnUses.length,childStart=linkedSelects.length;
   if(restrictArgumentWindows)argumentWindowDepth++;
   if(restrictArgumentAggregates)argumentAggregateDepth++;
   const argumentOrder=node.signature.includes(' ORDER BY ')?node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('sortlist ::=')):undefined;
   // resolve.c1313: only the surviving aggregate classification owns ORDER.
   // Record scalar misuse before arguments; aborting argument names supersede it.
   if(filter&&!over&&functionKnown&&exactFunctionArity&&!aggregateOwner&&(!pendingDiagnostic||pendingDiagnostic===probabilityDiagnostic)&&token)pendingDiagnostic=new NameResolutionError(`FILTER may not be used with non-aggregate ${identifier(token.text)}()`);
   if(argumentOrder&&functionKnown&&(exactFunctionArity||Boolean(over&&scalarDefinition))&&!aggregateOwner&&!windowCapable&&(!pendingDiagnostic||pendingDiagnostic===probabilityDiagnostic||Boolean(over&&scalarDefinition))&&token)pendingDiagnostic=new NameResolutionError(`ORDER BY may not be used with non-aggregate ${identifier(token.text)}()`);
   const argumentNodes=args??node.children.filter(child=>child!==filterOver&&child!==argumentOrder);
   const demand=context.subtypeDemand;
   if(demand&&(builtinReadsSubtype(ownerName)||demand.has(node))){
    const mark=(part:LemonValue<SqlToken>):void=>{
     if(part.kind!=='reduction')return;
     if(/^(?:n?exprlist) ::=/.test(part.signature))part.children.forEach(mark);
     else if(isOperand(part))markSubtypeArgument(part,demand);
    };
    argumentNodes.forEach(mark);
   }
   try{walkExplicitly(()=>{for(const child of argumentNodes)walk(child);});}finally{if(restrictArgumentWindows)argumentWindowDepth--;if(restrictArgumentAggregates)argumentAggregateDepth--;}
   // resolve.c1335-1338: aggregate ORDER has its own ignored abort return.
   if(argumentOrder&&(aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse){
    if(restrictArgumentWindows)argumentWindowDepth++;
    if(restrictArgumentAggregates)argumentAggregateDepth++;
    try{walkExplicitly(()=>walk(argumentOrder));}finally{if(restrictArgumentWindows)argumentWindowDepth--;if(restrictArgumentAggregates)argumentAggregateDepth--;}
   }
   // resolve.c:1340–1362. WindowUpdate runs only after successful arguments.
   // Its diagnostic does not abort any of the three subsequent clause walks.

   if((aggregateOwner||windowCapable)&&!aggregateMisuse&&!windowMisuse){
    if(restrictArgumentWindows)argumentWindowDepth++;
    if(restrictArgumentAggregates)argumentAggregateDepth++;
    try{
     let updated:ResolvedWindowOccurrence|undefined;
     if(over?.kind==='reduction'&&windowCapable&&!pendingDiagnostic){
      const update=updateWindow(node,over,filter?.kind==='reduction'?filter:undefined,ownerName,count!,windowDefinitions);
      updated=update.window;
      pendingDiagnostic=update.error;
      for(const list of [updated.partitionBy,updated.orderBy])walkExplicitly(()=>{
       for(const term of list)if(term.reduction)walk(term.reduction);
      });
     }
     // The aggregate/error branch still visits FILTER, but not PARTITION/ORDER.
     if(filter)walkExplicitly(()=>walk(filter));
     if(updated&&!pendingDiagnostic)context.windowUses?.set(node,updated);
    }finally{
     if(restrictArgumentWindows)argumentWindowDepth--;
     if(restrictArgumentAggregates)argumentAggregateDepth--;
    }
   }
   // expr.c:sqlite3ReferencesSrcList visits resolved args, ORDER and FILTER,
   // not sibling expressions or earlier SELECT results.
   if(aggregateOwner&&!over&&!aggregateMisuse&&!pendingDiagnostic){
    const {owner,depth}=aggregateNameContext(context,context.columnUses.slice(useStart),linkedSelects.slice(childStart));
    owner.hasAggregate=true;
    // resolve.c: NC_OrderAgg is set on the owning NameContext for
    // aggregates without SQLITE_FUNC_ANYORDER, after arity resolution.
    if(ownerName!=='count'&&ownerName!=='min'&&ownerName!=='max')owner.orderByRequired=true;
    // Depth belongs to the call, not to its independently bound columns.
    context.aggregateUses?.set(node,depth);
   }
   return;
  }
  if(node.signature.startsWith('expr ::= nm DOT nm DOT nm')){lookupName({kind:'tokens',tokens:tokens(node)},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);return;}
  if(node.signature.startsWith('expr ::= nm DOT nm')){lookupName({kind:'tokens',tokens:tokens(node)},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);return;}
  if(node.signature.startsWith('expr ::= ID')||node.signature.startsWith('expr ::= INDEXED')||node.signature.startsWith('expr ::= JOIN_KW')){const tokens=node.children.flatMap(child=>child.kind==='terminal'&&child.value?[child.value]:[]);if(tokens.length){try{const match=lookupName({kind:'tokens',tokens},{sources,pNext:context.pNext,columnUses:context.columnUses,nRef:0},context,node);
 // lookupName's literal fallback must follow result-alias lookup, as in
 // resolve.c. A null direct match has not produced any column provenance.
 if(!match&&aliases.some(item=>item.alias&&sqliteIdentifierEqual(item.alias,identifier(tokens[0]!.text))))throw new NameResolutionError(`no such column: ${identifier(tokens[0]!.text)}`);
 }catch(error){if(!(error instanceof NameResolutionError)||!error.message.startsWith('no such column: '))throw error;const name=identifier(tokens[0]!.text),matches=aliases.filter(item=>item.alias&&sqliteIdentifierEqual(item.alias,name));if(!matches[0])throw error;if(rejectAliasAggregate){const aggregate=firstAggregateName(matches[0]);if(aggregate)throw new NameResolutionError(`misuse of aggregate: ${aggregate}()`);}if(argumentAggregateDepth>0&&firstAggregateName(matches[0])){const error=new NameResolutionError(`misuse of aliased aggregate ${name}`);throw error;}if((rejectWindowFunctions||argumentWindowDepth>0)&&firstWindowName(matches[0])){const error=new NameResolutionError(`misuse of aliased window function ${name}`);throw error;}if(matches[0].reduction)context.aliasUses?.set(node,matches[0].reduction as ExprReduction);if(!context.compoundOrderProbe)resolveAgainstSources(matches[0],sources,[],rejectAliasAggregate,rejectAggregateFunctions,rejectWindowFunctions,windowDefinitions,context,linkSelect);}return;}}
  let resolvedIsRhs:ExprReduction|undefined;
  const isComparison=/^expr ::= expr IS(?: NOT)? expr$/.test(node.signature);
  const postfixNull=node.signature==='expr ::= expr ISNULL|NOTNULL'||node.signature==='expr ::= expr NOT NULL';
  if(isComparison||postfixNull){
   const [left,right]=node.children.filter(isOperand);
   // parse.y:sqlite3PExprIs folds IS [NOT] NULL to a unary callback.
   // resolve.c walks the unary child even with an existing parse error.
   if(postfixNull){walkExplicitly(()=>walk(left!));return;}
   if(right){
    // resolve.c:1429 resolves RHS ID/TRUEFALSE before the default exit,
    // irrespective of nErr. Parentheses are transparent, COLLATE is skipped;
    // EP_Unlikely is set by function resolution, not by a fresh RHS's syntax.
    const rhs=unwrapOperand(right,true);
    if(rhs.signature==='expr ::= ID|INDEXED|JOIN_KW'){
     const text=tokens(rhs)[0]!.text;
     const uses=context.columnUses.length;
     walk(rhs);
     // Native mutates the ID in place; preserve that identity/provenance
     // without rebinding the immutable reduction on ordinary descent.
     resolvedIsRhs=rhs;
     if(['true','false'].includes(sqliteAsciiFold(text))&&context.columnUses.length===uses&&!context.aliasUses?.has(rhs)){
      // TK_TRUTH bypasses the comparison's default exit and visits its LHS.
      walk(left!);
      return;
     }
    }
   }
  }
  // Ordinary semantic expressions take resolve.c's default exit. Grammar
  // parentheses and argument/list carriers introduce no callback of their own.
  if(isOperand(node)&&node.signature!=='expr ::= LP expr RP')defaultExit();
  for(const child of node.children)walk(child,resolvedIsRhs??boundLeaf);
 };
 if(expression.reduction)walkExplicitly(()=>walk(expression.reduction!));
 if(pendingDiagnostic)throw pendingDiagnostic;
}
const builtinWindowArity:Readonly<Record<string,readonly number[]>>=Object.freeze({row_number:[0],dense_rank:[0],rank:[0],percent_rank:[0],cume_dist:[0],ntile:[1],last_value:[1],nth_value:[2],first_value:[1],lead:[1,2,3],lag:[1,2,3]});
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
function updateWindow(node:ExprReduction,over:ExprReduction,filter:ExprReduction|undefined,functionName:string,argumentCount:number,definitions:readonly WindowDefinitionNode[]):{window:ResolvedWindowOccurrence;error:NameResolutionError|undefined}{
 const direct=(parent:ExprReduction,prefix:string)=>parent.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith(prefix));
 const leaves=(part:LemonValue<SqlToken>):SqlToken[]=>part.kind==='terminal'?(part.value?[part.value]:[]):part.children.flatMap(leaves);
 const expression=(part:ExprReduction):ExprNode=>Object.freeze({kind:'tokens',tokens:Object.freeze(leaves(part)),reduction:part});
 const named=over.signature==='over_clause ::= OVER nm';
 const spec=direct(over,'window ::=');
 const definitionName=named?leaves(over)[1]!.text:null;
 let partitionBy:readonly ExprNode[]=Object.freeze([]),orderTerms:readonly OrderTermNode[]=Object.freeze([]);
 let frame=windowFrame(spec),error:NameResolutionError|undefined;
 if(definitionName!==null){
  const definition=findWindowDefinition(definitions,definitionName);
  if(definition)({partitionBy,orderTerms,frame}=definition);
  else error=new NameResolutionError(`no such window: ${definitionName}`);
 }else if(spec){
  // Only the Window's direct Lemon lists, never descendant function arguments.
  const partition=direct(spec,'nexprlist ::='),sort=direct(direct(spec,'orderby_opt ::=')??spec,'sortlist ::=');
  if(partition)partitionBy=expressionListForResolve(partition);
  if(sort)orderTerms=sortTermsForWindow(sort);
  if(spec.signature.startsWith('window ::= nm')){
   const baseName=leaves(spec)[0]!.text;
   const chain=chainWindow(baseName,findWindowDefinition(definitions,baseName),partitionBy,orderTerms);
   if('error' in chain)error=new NameResolutionError(chain.error);
   else ({partitionBy,orderTerms}=chain);
  }
 }
 // window.c:665–719. Missing direct names return early; a chain diagnostic
 // instead leaves the occurrence's own lists for the remaining checks/walks.
 if(!named||!error){
  if(frame.type==='range'&&(frame.start.expr||frame.end.expr)&&orderTerms.length!==1)
   error=new NameResolutionError('RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression');
  else if(Object.hasOwn(builtinWindowArity,functionName)){
   if(filter)error=new NameResolutionError('FILTER clause may only be used with aggregate window functions');
   else frame=frameForBuiltin(functionName,frame);
  }
 }
 return{window:{functionName,argumentCount,owner:expression(node),filter:filter?expression(filter):null,definitionName,partitionBy,orderBy:Object.freeze(orderTerms.map(term=>term.expr)),orderTerms,frame},error};
}
// Finish sqlite3WindowLink's grouping after all containing SELECT names have
// been bound. No second WindowUpdate or independent graph validation pass.
function groupResolvedWindows(select:SelectNode,found:Iterable<ResolvedWindowOccurrence>,columnUses:readonly ResolvedColumnUse[]):{windows:readonly ResolvedWindow[];multiple:boolean}{
 const equalList=(a:readonly ExprNode[],b:readonly ExprNode[])=>a.length===b.length&&a.every((value,index)=>expressionStructurallyEqual(value,b[index]!,select.from.items,false,columnUses));
 const groups:ResolvedWindowOccurrence[]=[];let multiple=false;
 const windows=Array.from(found,value=>{let compatibleGroup=groups.findIndex(group=>group.frame.type===value.frame.type&&group.frame.start.kind===value.frame.start.kind&&group.frame.end.kind===value.frame.end.kind&&group.frame.exclusion===value.frame.exclusion&&((!group.frame.start.expr&&!value.frame.start.expr)||(!!group.frame.start.expr&&!!value.frame.start.expr&&expressionStructurallyEqual(group.frame.start.expr,value.frame.start.expr,select.from.items)))&&((!group.frame.end.expr&&!value.frame.end.expr)||(!!group.frame.end.expr&&!!value.frame.end.expr&&expressionStructurallyEqual(group.frame.end.expr,value.frame.end.expr,select.from.items)))&&equalList(group.partitionBy,value.partitionBy)&&equalList(group.orderBy,value.orderBy)&&group.orderTerms.every((term,i)=>sameSortFlags(term,value.orderTerms[i]!)));if(compatibleGroup<0){if(groups.length&& !equalList(groups[0]!.partitionBy,value.partitionBy))multiple=true;compatibleGroup=groups.length;groups.push(value);}return Object.freeze({...value,compatibleGroup});});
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
// selectAddSubqueryTypeInfo passes SQLITE_AFF_NONE for a FROM subquery.
// Keep that expression affinity separate from the no-coercion storage fallback.
export function transientSelectColumn(name:string,originalType:string|null,affinity:ColumnNode['affinity']|undefined,collation:string|null):ColumnNode{
 const column:ColumnNode={szEst:0,name,declaredType:affinity===undefined?null:transientDeclaredType(originalType,affinity),affinity:affinity??'blob',collation,defaultExpr:null,generatedExpr:null,defaultIndex:null,notNull:false,primaryKeyPosition:null,unique:false,generatedStorage:null,checks:[]};
 metadataAffinities.set(column,affinity);
 return column;
}
export function columnExpressionAffinity(column:ColumnNode|undefined):ColumnNode['affinity']|undefined{
 return column&&metadataAffinities.has(column)?metadataAffinities.get(column):column?.affinity;
}
function viewSelectWithLocalCtes(view:ViewNode):SelectNode{
 // select.c:5991–6000,5627: enter the stored SELECT's own WITH,
 // but stop lookup at the view boundary before the caller's WITH.
 return view.select.with ? lowerOrdinaryCtes(view.select)??view.select : view.select;
}
export function resolvedViewTable(view:ViewNode,schema:ResolutionSchema,omitProjectionTree=false,select?:SelectNode):TableNode{
 if(resolvingViews.has(view))throw new NameResolutionError(`view ${view.name} is circularly defined`);
 schema.check?.();
 resolvingViews.add(view);
 try{
  const producer=resolveSelect(select??viewSelectWithLocalCtes(view),schema,null,0,new Map(),undefined,undefined,undefined,omitProjectionTree,false,omitProjectionTree);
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
/** undefined for a non-star, null for an unqualified star. */
export function resultStarQualifier(expression:ExprNode):string|null|undefined {
 const tokens=expression.tokens;
 const star=tokens.length===1&&tokens[0]!.text==='*',qualifiedStar=tokens.length===3&&tokens[1]!.text==='.'&&tokens[2]!.text==='*';
 return qualifiedStar?identifier(tokens[0]!.text):star?null:undefined;
}
function expandStarSources<T extends Pick<ResolvedSource,'alias'|'table'>>(qualifier:string|null,sources:readonly T[]):readonly T[] {
 const selected=qualifier===null?sources:sources.filter(s=>sqliteIdentifierEqual(s.alias??s.table.name,qualifier));
 if(!selected.length)throw new NameResolutionError(`no such table: ${qualifier}`);
 return selected;
}

// select.c:selectExpander attaches the stored Select to each view SrcItem.
// This is an occurrence-local prepare copy, not a change to the catalog or
// a lexical substitution. Existing derived/CTE attachments take precedence.
export function attachViewSources(select:SelectNode,schema:ResolutionSchema):SelectNode {
 if(!schema.views?.size)return select;
 const lists=new Map<SourceList,SourceList>();
 const attach=(from:SourceList):SourceList=>{
  const prior=lists.get(from);if(prior)return prior;
  const existing=fromSourceProducers(from);
  const views=from.items.flatMap((item,index)=>{
   if(existing.some(source=>source.index===index)||findSchemaTable(schema,item.tableName))return [];
   const view=schema.views!.get(sqliteAsciiFold(item.tableName));
   if(!view||item.databaseName&&!sqliteIdentifierEqual(item.databaseName,'main'))return [];
   return [Object.freeze({index,select:viewSelectWithLocalCtes(view),alias:item.alias,view})];
  });
  const derivedSources=[...existing.filter(source=>!('use' in source)),...views].sort((a,b)=>a.index-b.index);
  const result=views.length?Object.freeze(Object.assign([...from],{...from,
   derived:from.derived??derivedSources[derivedSources.length-1]!,derivedSources:Object.freeze(derivedSources)
  })):from;
  lists.set(from,result);return result;
 };
 const from=attach(select.from),arms=select.arms.map(arm=>{
  const attached=attach(arm.from);return attached===arm.from?arm:Object.freeze({...arm,from:attached});
 });
 return from===select.from&&arms.every((arm,i)=>arm===select.arms[i])?select:Object.freeze({...select,from,arms:Object.freeze(arms)});
}

// select.c:selectExpander locates each FROM table and its INDEXED BY index
// before resolve.c starts resolving SELECT expressions.
function expandSourceTable(item:SourceItem,schema:ResolutionSchema,transientTable?:TableNode,view?:ViewNode,omitProjectionTree=false,viewSelect?:SelectNode):ResolvedSource['table'] {
 if(item.databaseName&&!sqliteIdentifierEqual(item.databaseName,'main'))throw new NameResolutionError(`no such table: ${item.databaseName}.${item.tableName}`);
 const catalogTable=transientTable||view?undefined:findSchemaTable(schema,item.tableName);
 if(item.arguments!==null&&(view||catalogTable&&!schemaSourceProvenance.has(catalogTable)))throw new NameResolutionError(`'${item.tableName}' is not a function`);
 const table=transientTable??catalogTable??(view?resolvedViewTable(view,schema,omitProjectionTree,viewSelect):moduleSourceSchema(item.tableName));
 if(!table)throw new NameResolutionError(`no such table: ${item.databaseName?`${item.databaseName}.`:''}${item.tableName}`);
 if(table.kind!=='table'&&(item.arguments?.length??0)>2)throw new NameResolutionError(`too many arguments on ${item.tableName}() - max 2`);
 if(item.indexedBy!==null&&(table.kind!=='table'||!table.indexes.some(index=>sqliteIdentifierEqual(index.name,item.indexedBy!))))throw new NameResolutionError(`no such index: ${item.indexedBy}`);
 return table;
}

/** selectExpander and sqlite3WalkSelect on the ordinary ALL preparation path.
 * Use the retained semantic child, not its grammar leaves in the parent frame.
 * The root bindings feed resolution; no cursor IDs or name contexts are made here. */
// selectExpander's source walk precedes the linked arm NameContexts.
export function expandPhysicalCompoundSources(select:SelectNode,schema:ResolutionSchema):readonly ResolvedSource['table'][] {
 const tables:ResolvedSource['table'][]=[];
 let wildcardError:NameResolutionError|undefined;
 const expression=(node:LemonValue<SqlToken>):void=>{
  if(node.kind==='terminal')return;
  if(node.signature.startsWith('select ::=')){
   const child=node.semantic as SelectNode|undefined;
   if(child?.kind==='select')expand(child);
   return;
  }
  for(const child of node.children)expression(child);
 };
 const walk=(expr:ExprNode|null|undefined)=>{if(expr?.reduction)expression(expr.reduction);};
 const expand=(input:SelectNode):void=>{
  const node=attachViewSources(input,schema);
  for(let i=node.arms.length-1;i>=0;i--){
   schema.check?.();
   const arm=node.arms[i]!,from=arm.from;
   // A derived SrcItem expands its child during source binding. Its transient
   // columns and all expression name resolution remain with the resolver.
   const producers=fromSourceProducers(from);
   if(from.flattenedDerived)expand(from.flattenedDerived.select);
   const sources=from.items.map((item,index)=>{
    const child=producers.find(source=>source.index===index);
    const view=child&&'view' in child?child.view:undefined;
    if(child&&!view){expand(child.select);return item.alias??item.tableName;}
    const table=expandSourceTable(item,schema,undefined,view,false,view?child?.select:undefined);
    if(input===select)tables[i]=table;
    return item.alias??table.name;
   });
   // selectExpander checks nErr after source binding. A missing wildcard
   // source reports an error but does not itself abort the current callback.
   if(wildcardError)throw wildcardError;
   for(const expr of arm.result){
    const qualifier=resultStarQualifier(expr);
    if(qualifier===undefined)continue;
    if(qualifier===null?!sources.length:!sources.some(name=>sqliteIdentifierEqual(name,qualifier)))
     wildcardError=new NameResolutionError(qualifier===null?'no tables specified':`no such table: ${qualifier}`);
   }
   for(const row of arm.valuesRows??[arm.result])for(const expr of row)walk(expr);
   walk(arm.where);
   for(const item of from.items)walk(item.on); // sqlite3ProcessJoin appends ON to WHERE.
   for(const expr of arm.groupBy??[])walk(expr);
   walk(arm.having);
   if(i===node.arms.length-1){
    for(const term of node.orderBy)walk(term.expr);
    walk(node.limit);walk(node.offset);
    for(const window of node.windowDefinitions){
     for(const expr of window.partitionBy)walk(expr);
     for(const expr of window.orderBy)walk(expr);
    }
   }
   for(const item of from.items)for(const argument of item.arguments??[])walk(argument);
  }
 };
 expand(select);
 if(wildcardError)throw wildcardError;
 return tables;
}

/** resolve.c:2096–2120. Compare each bound, expanded EList with pNext
 * before visiting pPrior. Index results by written position for codegen. */
export function resolveAdjacentCompoundArms(select:SelectNode,resolveArm:(index:number)=>ResolvedSelect):ResolvedSelect[] {
 const plans:ResolvedSelect[]=new Array(select.arms.length);
 for(let i=plans.length-1;i>=0;i--){
  const plan=resolveArm(i),next=plans[i+1];
  if(next&&plan.result.length!==next.result.length){
   const op=select.arms[i+1]!.operatorFromPrior;
   throw new NameResolutionError(`SELECTs to the left and right of ${op==='union-all'?'UNION ALL':op?.toUpperCase()} do not have the same number of result columns`);
  }
  plans[i]=plan;
 }
 return plans;
}

/** select.c:sqlite3SelectPrep expands sources before resolveSelectStep walks
 * the linked terms. The caller binds each expanded term with its own context. */
export function resolveExpandedPhysicalCompoundArms(select:SelectNode,schema:ResolutionSchema,resolveArm:(index:number)=>ResolvedSelect):ResolvedSelect[] {
 expandPhysicalCompoundSources(select,schema);
 return resolveAdjacentCompoundArms(select,resolveArm);
}

/** Resolve ordinary unordered UNION ALL, retaining textual execution order. */
export function resolveOrdinaryUnionAll(select:SelectNode,schema:ResolutionSchema):ResolvedSelect {
 const tables=expandPhysicalCompoundSources(select,schema);
 const widths:NameResolutionError[]=[];
 let cursor=0;
 const plans=resolveAdjacentCompoundArms(select,i=>{
  const arm=select.arms[i]!;
  const single:SelectNode={...select,result:arm.result,from:arm.from,where:arm.where,
   hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,groupBy:arm.groupBy??[],
   hasHaving:arm.hasHaving,having:arm.having??null,arms:Object.freeze([arm]),
   hasCompound:false,hasOrderBy:false,orderBy:[],
   ...(i+1<select.arms.length?{hasLimit:false,limit:null,offset:null}:{})};
  const plan=resolveSelect(single,schema,null,cursor,new Map(),undefined,[{...arm.from.items[0]!,cursorId:cursor,table:tables[i]!}],undefined,false,false,false,widths);
  const after=(p:ResolvedSelect):number=>Math.max(cursor,...p.sources.map(source=>source.cursorId+1),...p.nested.map(after));
  cursor=after(plan);
  return plan;
 });
 const plan=Object.freeze({...plans.at(-1)!,source:select,compoundArms:Object.freeze(plans)});
 return finishSelectResolution(plan,widths,schema);
}

// Physical derived FROM: expansion is a separate walk. Bind the terminal
// LIMIT in its empty context, then check each expanded adjacent EList. The
// returned plans retain written positions and are not an execution schedule.
export function resolvePhysicalCompoundDerived(select:SelectNode,arms:readonly SelectNode[],schema:ResolutionSchema,cursorBase:number) {
 expandPhysicalCompoundSources(select,schema);
 const widths:NameResolutionError[]=[];
 let nextCursor=cursorBase;
 const after=(p:ResolvedSelect):number=>Math.max(nextCursor,...p.sources.map(source=>source.cursorId+1),...p.nested.map(after));
 const boundArm=(i:number)=>{
  const arm=arms[i]!;
  return i+1===arms.length?{...arm,hasLimit:select.hasLimit,limit:select.limit,offset:select.offset}:arm;
 };
 const plans=Object.freeze(resolveAdjacentCompoundArms(select,i=>{
  const plan=resolveSelect(boundArm(i),schema,null,nextCursor,new Map(),undefined,undefined,undefined,false,false,false,widths);
  nextCursor=after(plan);
  return plan;
 }));
 const orderColumns=select.hasOrderBy?Object.freeze(resolveCompoundOrderColumns(select,plans)):Object.freeze([]);
 const plan=finishSelectResolution(Object.freeze({...plans.at(-1)!,source:select,compoundArms:plans}),widths,schema);
 return Object.freeze({plan,plans,nextCursor,orderColumns});
}

// resolve.c:1541–1580 binds only a copied term, using the arm's prepared
// sources and result aliases. The immutable parse tree is copied so probe
// provenance is separate even when a caller shares expression nodes.
function resolveCompoundOrderProbe(expression:ExprNode,plan:ResolvedSelect):{expression:ExprNode;uses:ResolvedColumnUse[];aliases:Map<ExprReduction,ExprReduction>}{
 const copy=(node:LemonValue<SqlToken>):LemonValue<SqlToken>=>{
  if(node.kind==='terminal')return node;
  const cloned={...node,children:node.children.map(copy)};
  const transferred=transferredColumns.get(node);
  if(transferred)transferredColumns.set(cloned,transferred);
  return cloned;
 };
 const probe=expression.reduction?{...expression,reduction:copy(expression.reduction)}:expression;
 const uses:ResolvedColumnUse[]=[],aliases=new Map<ExprReduction,ExprReduction>();
 const context:NameContext={sources:plan.sources,pNext:null,columnUses:uses,aliasUses:aliases,nRef:0,compoundOrderProbe:true};
 resolveAgainstSources(probe,plan.sources,plan.result.map(item=>item.expression),false,false,true,[],context);
 return {expression:probe,uses,aliases};
}

// resolve.c:1616ff tests outstanding ORDER terms against each resolved EList,
// left to right. Lowering consumes this mapping without matching again.
export function resolveCompoundOrderColumns(select:SelectNode,plans:readonly ResolvedSelect[],generatedValuesNames=false):number[]{
 const width=plans[0]!.result.length;
 const columns=select.orderBy.map(()=>-1);
 const ordinal=(index:number)=>`${index+1}${index===0?'st':index===1?'nd':index===2?'rd':'th'}`;
 for(const [armIndex,arm] of select.arms.entries()){
  const generated=generatedValuesNames&&arm.origin==='values'&&preparedValuesSpans(arm).some(span=>span.end-span.start>1);
  const plan=plans[armIndex]!;
  for(const [index,{expr}] of select.orderBy.entries()){
   if(columns[index]!>=0)continue;
   const integer=orderIntegerOrdinal(expr);
   if(integer!==null){
    if(integer<1n||integer>BigInt(width))throw new NameResolutionError(`${ordinal(index)} ORDER BY term out of range - should be between 1 and ${width}`);
    columns[index]=Number(integer-1n);
    continue;
   }
   const core=orderCore(expr,true);
   const token=core?.signature==='expr ::= ID|INDEXED|JOIN_KW'?core.children.find(child=>child.kind==='terminal'):undefined;
   if(token?.kind==='terminal'){
    const name=identifier(token.value.text);
    columns[index]=plan.result.findIndex((result,i)=>{
     const alias=result.expression.alias??(generated?`column${i+1}`:undefined);
     return alias!==undefined&&sqliteIdentifierEqual(alias,name);
    });
    if(columns[index]!>=0)continue;
   }
   // Resolve the probe in this arm only, discarding provisional name errors.
   try{
    const probe=resolveCompoundOrderProbe(expr,plan);
    const uses=[...plan.columnUses,...probe.uses];
    const leaf=orderCore(probe.expression,true);
    const ref=probe.uses.find(use=>use.expression===leaf);
    columns[index]=plan.result.findIndex(result=>
     result.resolution==='direct'&&ref&&!ref.mergedSources
      ?result.source?.cursorId===ref.source.cursorId&&result.columnIndex===ref.columnIndex
      :expressionStructurallyEqual(probe.expression,result.expression,arm.from.items,true,uses,probe.aliases));
   }catch(error){if(!(error instanceof NameResolutionError)&&!(error instanceof JSQLiteError&&error.kind==='sqlite'))throw error;}
  }
  if(columns.every(index=>index>=0))break;
 }
 const missing=columns.indexOf(-1);
 if(missing>=0)throw new NameResolutionError(`${ordinal(missing)} ORDER BY term does not match any column in the result set`);
 return columns;
}

// The retained source-free VALUES/UNION chain shares this diagnostic walk.
// This predicate does not admit a physical producer; codegen owns its fences.
export function hasRetainedValuesProducer(select:SelectNode):boolean {
 return select.hasValues&&!select.with&&select.arms.every((arm,i)=>
  !arm.from.items.length&&!arm.hasDistinct&&!arm.hasGroupBy&&!arm.hasHaving&&
  (!i||arm.operatorFromPrior==='union'||arm.operatorFromPrior==='union-all'));
}

// selectExpander -> sqlite3ExpandSubquery -> sqlite3ColumnsFromExprList.
// VALUES has no result-span names. Its leftmost prepared EList is either
// the generated packed-column EList or the raw row; TK_DOT exports its
// rightmost TK_ID without consulting a NameContext. These are FROM names,
// not public result labels or compound ORDER BY terms.
export function retainedValuesExportNames(select:SelectNode):readonly string[]|undefined {
 const first=select.arms[0];
 if(first?.origin!=='values')return undefined;
 const packed=preparedValuesSpans(first).some(({start,end})=>start===0&&end-start>1);
 return transientColumnNames(first.result.map(expression=>{
  if(expression.alias!==undefined)return expression.alias;
  if(packed)return null;
  const node=orderCore(expression,true);
  if(!node)return null;
  if(node.signature==='expr ::= ID|INDEXED|JOIN_KW'){
   const token=node.children.find(child=>child.kind==='terminal');
   return token?identifier(token.value.text):null;
  }
  if(node.signature==='expr ::= nm DOT nm'||node.signature==='expr ::= nm DOT nm DOT nm'){
   const names=node.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('nm ::='));
   const leaf=names.at(-1)?.children.find(child=>child.kind==='terminal');
   return leaf?identifier(leaf.value.text):null;
  }
  return null;
 }));
}

export function resolveRetainedValuesLinks(select:SelectNode,resolveLeaf:(source:SelectNode)=>ResolvedSelect){
 // insert.c:sqlite3MultiValues checks packed row arity while building its
 // coroutine. Raw fallback rows instead participate in the resolver walk.
 for(const arm of select.arms)for(const {start,end} of preparedValuesSpans(arm)){
  const rows=arm.valuesRows!;
  for(let j=start+1;j<end;j++)if(rows[j]!.length!==rows[start]!.length)
   throw new NameResolutionError('all VALUES must have the same number of terms');
 }
 const compoundWidthError=(next:SelectNode['arms'][number])=>new NameResolutionError(next.origin==='values'&&!next.valuesRhsDerived&&(next.valuesRows?.length??0)===1
  ?'all VALUES must have the same number of terms'
  :`SELECTs to the left and right of ${next.operatorFromPrior==='union-all'?'UNION ALL':'UNION'} do not have the same number of result columns`);
 const armPlans:ResolvedSelect[]=new Array(select.arms.length);
 const rowPlans:ResolvedSelect[][]=new Array(select.arms.length);
 // resolveSelectStep (resolve.c:1900ff, 2100ff): bound in an empty context
 // before the terminal EList, then follow pPrior, checking each pNext width.
 // Store plans in written order for the descriptor and affinity consumers.
 for(let i=select.arms.length-1;i>=0;i--){
  const arm=select.arms[i]!,next=select.arms[i+1];
  const rows=arm.valuesRows??[arm.result];
  const plans:ResolvedSelect[]=new Array(rows.length);
  for(let j=rows.length-1;j>=0;j--){
   const leaf=valuesRowSelect(select,arm,rows[j]!);
   plans[j]=resolveLeaf(!next&&j===rows.length-1?{...leaf,limit:select.limit,offset:select.offset,hasLimit:select.hasLimit}:leaf);
   // An unwrapped tail is linked directly to the next arm. A wrapped RHS
   // resolves its internal widths before comparing its exported EList.
   if(j===rows.length-1&&next&&!arm.valuesRhsDerived&&rows[j]!.length!==next.result.length)
    throw compoundWidthError(next);
   if(j+1<rows.length&&rows[j]!.length!==rows[j+1]!.length)
    throw new NameResolutionError('all VALUES must have the same number of terms');
  }
  if(next&&arm.valuesRhsDerived&&arm.result.length!==next.result.length)throw compoundWidthError(next);
  rowPlans[i]=plans;
  armPlans[i]=plans[0]!;
 }
 if(select.hasCompound)resolveCompoundOrderColumns(select,armPlans,true);
 const lastArm=select.arms.at(-1)!,lastRows=rowPlans.at(-1)!;
 // columnTypeImpl follows the terminal SELECT, not the syntactic arm's
 // first row. A packed span exposes its seed through a generated column;
 // a wrapped RHS follows that same relationship through its FROM child.
 const terminal=lastArm.valuesRows?terminalValuesSeed(lastArm,lastRows):lastRows[0]!;
 return {armPlans,rowPlans,terminal,correlated:rowPlans.some(rows=>rows.some(plan=>plan.correlated)),affinityPlans:select.arms.flatMap((arm,i)=>preparedValuesAffinityTerms(select,arm,armPlans[i]!,(_row,start)=>rowPlans[i]![start]!))};
}

const boundOperandWidths=new WeakMap<ResolvedSelect,readonly NameResolutionError[]>();
const retainedTypeInfo=new WeakMap<TableNode,{select:SelectNode;rows:readonly (readonly ResolvedSelect[])[];correlated:boolean}>();

// The terminal EList serves columnTypeImpl, not execution. A positioned
// non-compound VALUES SrcItem consumes every bound EList of this occurrence.
export function retainedValuesRowPlan(table:TableNode,select:SelectNode):ResolvedSelect|undefined {
 const info=retainedTypeInfo.get(table);
 if(info?.select!==select||select.hasCompound)return undefined;
 const rows=info.rows[0]!;
 return Object.freeze({...rows[0]!,source:select,valuesRowPlans:rows,correlated:info.correlated});
}

// resolve.c:814–833 records colUsed/rowidUsed on the matched SrcItem,
// independently of the NameContext walking the expression. Here the lexical
// carriers stay local; collect their physical demand by source occurrence
// before WHERE chooses a covering reader. Include the separately bound VALUES
// ELists, not just the terminal row used for metadata.
export function resolvedSourceColumnDemand(plan:ResolvedSelect):ReadonlyMap<ResolvedSource,ReadonlySet<number>> {
 const columns=new Map<ResolvedSource,Set<number>>();
 const seen=new Set<ResolvedSelect>();
 const record=(ref:{readonly source:ResolvedSource|null;readonly columnIndex:number|null}):void=>{
  if(ref.source===null||ref.columnIndex===null)return;
  let used=columns.get(ref.source);
  if(!used)columns.set(ref.source,used=new Set());
  used.add(ref.columnIndex);
 };
 const visit=(owner:ResolvedSelect):void=>{
  if(seen.has(owner))return;
  seen.add(owner);
  for(const entry of [...owner.columnUses,...owner.result]){
   record(entry);
   for(const ref of entry.mergedSources??[])record(ref);
  }
  const derived=owner.source.from.derived;
  const table=derived&&owner.sources[derived.index]?.table;
  const info=table?.kind==='table'?retainedTypeInfo.get(table):undefined;
  if(info&&info.select===derived?.select)for(const arm of info.rows)for(const row of arm)visit(row);
  for(const child of owner.nested)visit(child);
  for(const arm of owner.compoundArms??[])visit(arm);
  for(const row of owner.valuesRowPlans??[])visit(row);
 };
 visit(plan);
 return columns;
}

// Expansion names are available before the EList name walk. Type/provenance
// enrichment is a separate product of that walk, not an input to naming.
export function resolveRetainedValuesTable(select:SelectNode,name:string,resolveLeaf:(source:SelectNode)=>ResolvedSelect):TableNode {
 const expandedNames=retainedValuesExportNames(select);
 const {armPlans,rowPlans,terminal,affinityPlans,correlated}=resolveRetainedValuesLinks(select,resolveLeaf);
 const first=armPlans[0]!;
 const names=expandedNames??transientColumnNames(first.result.map(slot=>slot.name));
 const columns=first.result.map((slot,index)=>{
  const node=slot.expression.reduction;
  return transientSelectColumn(names[index]!,
   node?resolvedExpressionDeclaredType(node,first):slot.descriptor.declaredType,
   subqueryColumnAffinity(affinityPlans,index),resolvedDerivedField([first],index).collation);
 });
 const table:TableNode={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name,tableName:name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:''};
 bindTransientProducer(table,correlated&&!terminal.correlated?Object.freeze({...terminal,correlated}):terminal);
 retainedTypeInfo.set(table,{select,rows:rowPlans,correlated});
 return table;
}

// select.c:sqlite3SelectAddTypeInfo, after the enclosing name walk and
// before LIMIT, operand-width and producer capability decisions. Follow
// linked SELECT identities; do not bind names or validate arbitrary COLLATEs.
function finishSelectResolution(plan:ResolvedSelect,widths:readonly NameResolutionError[],schema:ResolutionSchema):ResolvedSelect {
 let diagnostic:NameResolutionError|undefined;
 const boundWidths:NameResolutionError[]=[];
 const visited=new Set<ResolvedSelect>(), visitedTables=new Set<TableNode>();
 const validate=(seed:ResolvedSelect)=>{
  for(const slot of seed.result){
   const node=slot.expression.reduction;
   const name=node&&expressionCollation(node,seed,true);
   if(name!==undefined&&!builtinCollation(sqliteAsciiFold(name)))
    diagnostic=new NameResolutionError(`no such collation sequence: ${name}`,257);
  }
 };
 const walk=(current:ResolvedSelect):void=>{
  if(visited.has(current))return;
  visited.add(current);
  schema.check?.();
  boundWidths.push(...(boundOperandWidths.get(current)??[]));
  if(current.compoundArms){for(let i=current.compoundArms.length-1;i>=0;i--)walk(current.compoundArms[i]!);return;}
  if(current.valuesRowPlans){for(let i=current.valuesRowPlans.length-1;i>=0;i--)walk(current.valuesRowPlans[i]!);return;}
  const nested=new Map(current.nested.map(child=>[child.source,child]));
  const expression=(node:LemonValue<SqlToken>):void=>{
   if(node.kind!=='reduction')return;
   if(node.signature.startsWith('select ::=')){
    const child=nested.get(node.semantic as SelectNode);
    if(child)walk(child);
    return;
   }
   for(const part of node.children)expression(part);
  };
  const source=current.source;
  for(const slot of [...source.result,source.where,...source.groupBy,source.having,...source.orderBy.map(term=>term.expr),source.limit,source.offset])
   if(slot?.reduction)expression(slot.reduction);
  for(const child of current.nested)walk(child);
  const retained:ResolvedSelect[]=[];
  for(const input of current.sources){
   const table=input.table;
   if(table.kind!=='table'||visitedTables.has(table))continue;
   visitedTables.add(table);
   const info=retainedTypeInfo.get(table);
   if(!info){const producer=transientProducerPlan(table);if(producer)walk(producer);continue;}
   const fromProjection=(i:number)=>{
    const firstSpan=preparedValuesSpans(info.select.arms[i]!)[0];
    // A packed first EList projects generated columns: its CollSeq was
    // acquired at the packed seed's own FROM boundary, not from its row text.
    return !firstSpan||firstSpan.end-firstSpan.start===1?info.rows[i]![0]!:undefined;
   };
   for(let i=info.select.arms.length-1;i>=0;i--){
    const arm=info.select.arms[i]!,rows=info.rows[i]!;
    if(!arm.valuesRows){walk(rows[0]!);continue;}
    const spans=preparedValuesSpans(arm);
    for(let j=spans.length-1;j>=0;j--){
     const {start,end}=spans[j]!,seed=rows[start]!;
     walk(seed);
     // insert.c:sqlite3MultiValues puts the seed behind a generated
     // FROM column; payload writes are not type-info ELists.
     if(end-start>1)validate(seed);
    }
    // parse.y wraps a RHS with pPrior in SELECT * FROM (RHS). The
    // wrapper's FROM callback follows its inner chain, before the next
    // outer pPrior arm (walker.c:sqlite3WalkSelect).
    if(arm.valuesRhsDerived){
     const projection=fromProjection(i);
     if(projection)validate(projection);
    }
   }
   const projection=fromProjection(0);
   if(projection)retained.push(projection);
  }
  // walker.c xSelectCallback2, after expression and FROM descendants.
  for(const seed of retained)validate(seed);
 };
 walk(plan);
 if(diagnostic)throw diagnostic;
 if(widths.length)throw widths[0];
 if(boundWidths.length)throw boundWidths[0];
 return plan;
}

export function resolveExpressionSelect(select:SelectNode,schema:ResolutionSchema,cursorBase:number,toMem=false):ResolvedSelect {
 // Enter through the same resolveSelectStep path as a linked expression.
 const shell:SelectNode={...select,result:[],from:Object.assign([],{items:[],tokens:[]}),where:null,limit:null,offset:null};
 const widths:NameResolutionError[]=[];
 return finishSelectResolution(resolveSelect(shell,schema,null,cursorBase,new Map(),select,undefined,undefined,false,toMem,false,widths),widths,schema);
}
// Descriptor construction must not finish the type-info walk while a
// containing SELECT still has unresolved names. The enclosing resolver
// reaches these bound plans through their transient FROM tables.
export function bindSelectNames(select:SelectNode,schema:ResolutionSchema,transientTables:ReadonlyMap<number,TableNode>):ResolvedSelect {
 const widths:NameResolutionError[]=[];
 const plan=resolveSelect(select,schema,null,0,transientTables,undefined,undefined,undefined,false,false,false,widths);
 if(widths.length)boundOperandWidths.set(plan,widths);
 return plan;
}

export function expandAndResolveSelect(select:SelectNode,schema:ResolutionSchema,outer:NameContext|null=null,cursorBase=0,transientTables:ReadonlyMap<number,TableNode>=new Map(),expressionSelect?:SelectNode):ResolvedSelect{
 const widths:NameResolutionError[]=[];
 return finishSelectResolution(resolveSelect(select,schema,outer,cursorBase,transientTables,expressionSelect,undefined,undefined,false,false,false,widths),widths,schema);
}
// Resolve a saved post-producer predicate in the producer's lexical scope,
// without installing it as the producer's scan filter. Keep SrcItem identity
// shared with the positioned row and subsequent sorter payload binding.
export function resolvePostProducerPredicate(plan:ResolvedSelect,predicate:ExprNode,schema:ResolutionSchema):ResolvedSelect{
 const select=plan.source;
 const result=Object.freeze([]);
 const shell={...select,result,where:predicate,limit:null,offset:null,hasLimit:false,orderBy:Object.freeze([]),hasOrderBy:false};
 return resolveSelect(shell,schema,null,0,new Map(),undefined,[...plan.sources]);
}
// Resolve the consumer while the outgoing transient occurrence still exists.
// select.c:substExpr uses that resolved cursor and column, not the name text.
export function resolveSubstitutionConsumer(select:SelectNode,schema:ResolutionSchema,producer:ResolvedSelect):ResolvedSelect{
 return resolveSelect(select,schema,null,0,new Map(),undefined,undefined,producer);
}
// select.c:tableAndColumnIndex/sqlite3ProcessJoin. Work from original
// exports, not the merged expression namespace (which also admits rowid).
function resolveJoinColumns(bound:readonly ResolvedSource[]):void {
 const hasRight=bound.some(source=>source.joinFromLeft.right);
 const exported=(source:ResolvedSource,name:string,visible:boolean):ResolvedColumnRef|undefined=>{
  const columnIndex=source.table.columns.findIndex(column=>(!visible||!column.hidden)&&sqliteIdentifierEqual(column.name,name));
  if(columnIndex>=0)return Object.freeze({source,columnIndex,name:source.table.columns[columnIndex]!.name});
 };
 for(let i=1;i<bound.length;i++){
  const source=bound[i]!,prefix=bound.slice(0,i),natural=source.joinFromLeft.natural;
  if(natural&&(source.on||source.using))throw new NameResolutionError('a NATURAL join may not have an ON or USING clause');
  const using=natural?Object.freeze(source.table.columns.filter(column=>!column.hidden&&prefix.some(candidate=>exported(candidate,column.name,true))).map(column=>column.name)):source.using;
  if(!using?.length)continue;
  const usingComparisons=using.map(name=>{
   const right=exported(source,name,natural);
   const left:ResolvedColumnRef[]=[];
   if(right)for(const candidate of prefix){
    const ref=exported(candidate,name,natural);
    if(!ref)continue;
    if(left.length&&!candidate.using?.some(key=>sqliteIdentifierEqual(key,name)))throw new NameResolutionError(`ambiguous reference to ${name} in USING()`);
    left.push(ref);
    if(!hasRight)break;
   }
   if(!right||!left.length)throw new NameResolutionError(`cannot join using column ${name} - column not present in both tables`);
   return Object.freeze({left:Object.freeze(left),right});
  });
  Object.assign(source,{using,usingComparisons:Object.freeze(usingComparisons)});
 }
}

function resolveSelect(select:SelectNode,schema:ResolutionSchema,outer:NameContext|null,cursorBase:number,transientTables:ReadonlyMap<number,TableNode>,expressionSelect?:SelectNode,preparedSources?:ResolvedSource[],preparedProducer?:ResolvedSelect,deferSubqueryWidth=false,expressionSelectToMem=false,omitProjectionTree=false,deferredWidths?:NameResolutionError[],subtypeResult=false):ResolvedSelect{
 schema.check?.();
 const semanticSource=select;
 select=attachViewSources(select,schema);
 // The parser can splice a SrcList before resolveSelectStep. Resolve its
 // original producer in its own frame before any consumer expression, even
 // when the consumer discards all projected values.
 const flattenedProducer=select.from.flattenedDerived&&resolveSelect(select.from.flattenedDerived.select,schema,outer,cursorBase,new Map(),undefined,undefined,undefined,false,false,false,deferredWidths);
 // selectExpander installs transient columns before each arm's NameContext.
 const primary=select.from.derived;
 const producers=fromSourceProducers(select.from);
 for(const derived of producers){
  if(transientTables.has(derived.index))continue;
  if('view' in derived&&derived.view){
   const item=select.from.items[derived.index]!;
   const table=expandSourceTable(item,schema,undefined,derived.view,omitProjectionTree,derived.select);
   if(table.kind!=='table')throw new Error('schema view did not resolve to a table descriptor');
   transientTables=new Map([...transientTables,[derived.index,table]]);
   continue;
  }
  const cte='use' in derived;
  const retained=hasRetainedValuesProducer(derived.select)&&!cte&&!derived.select.arms[0]?.result.some(item=>item.alias!==undefined);
  // resolve.c:1940–1964: skip the containing SrcList, not its enclosing frames.
  const producer=(primary?.index===derived.index?preparedProducer:undefined)??(!retained?resolveSelect(derived.select,schema,cte?null:outer,cursorBase,new Map(),undefined,undefined,undefined,omitProjectionTree,false,omitProjectionTree,deferredWidths):undefined);
  const name=select.from.items[derived.index]!.tableName;
  if(!producer){
   const leaf=(source:SelectNode,frame:NameContext|null)=>resolveSelect(source,schema,frame,cursorBase,new Map(),undefined,undefined,undefined,omitProjectionTree,false,omitProjectionTree,deferredWidths);
   const table=resolveRetainedValuesTable(derived.select,name,source=>leaf(source,outer));
   transientTables=new Map([...transientTables,[derived.index,table]]);
  }else{
   // select.c:sqlite3ExpandSubquery takes names from the leftmost EList.
   // Keep the terminal result and its source context for column descriptors.
   const exports=producer.compoundArms?.[0]?.result??producer.result;
   const names=(cte?undefined:retainedValuesExportNames(derived.select))??transientColumnNames(exports.map(item=>item.name));
   const columns=producer.result.map((item,index)=>transientSelectColumn(names[index]!,item.descriptor.declaredType,resultAffinity(item,producer),item.descriptor.collation));
   const table={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name,tableName:name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:''} as TableNode;
   bindTransientProducer(table,producer);
   transientTables=new Map([...transientTables,[derived.index,table]]);
  }
 }
 const limitContext:NameContext={sources:[],pNext:null,columnUses:[],nRef:0,deferSubqueryWidth:omitProjectionTree};
 // resolve.c resolveSelectStep resolves LIMIT/OFFSET with an empty context:
 // neither this SELECT's sources nor an outer correlated frame is visible.
 for(const expression of [select.limit,select.offset])if(expression)resolveAgainstSources(expression,[],[],false,true,true,[],limitContext);
 const bound=preparedSources??select.from.items.map((item,ordinal)=>{
  const source:ResolvedSource={...item,cursorId:cursorBase+ordinal,table:expandSourceTable(item,schema,transientTables.get(ordinal))};
  parsedSources.set(source,item);
  return source;
 });
 if(!preparedSources)resolveJoinColumns(bound);
 const sources=Object.freeze(bound.map(source=>Object.freeze(source)));
 const columnUses:ResolvedColumnUse[]=[];
 const windowUses=new Map<ExprReduction,ResolvedWindowOccurrence>();
 const subtypeDemand=new Set<ExprReduction>();
 if(subtypeResult)for(const item of select.result)if(item.reduction?.kind==='reduction')markSubtypeArgument(item.reduction,subtypeDemand);
 const context:NameContext={subtypeDemand,sources,pNext:outer,columnUses,windowUses,aliasUses:new Map(),aggregateUses:new Map(),nRef:0,deferSubqueryWidth,...(deferredWidths?{deferredWidths}:{})},nested:ResolvedSelect[]=[];
 let nextCursor=cursorBase+sources.length;
 const lastCursor=(resolved:ResolvedSelect):number=>Math.max(-1,...resolved.sources.map(source=>source.cursorId),...resolved.nested.map(lastCursor));
 const seenNested=new Set<SelectNode>();
 const resolveNested=(child:SelectNode,outerContext:NameContext=context,toMem=expressionSelectToMem&&expressionSelect===child,toExists=false,demandResult=false):ResolvedSelect|undefined=>{if(seenNested.has(child))return nested.find(plan=>plan.source===child);seenNested.add(child);
 const elidesLaterRows=toMem&&hasLinkedValuesRows(child);
 const windowRows=valuesHasLocalWindow(child);
 const rowWidths:NameResolutionError[]|undefined=deferredWidths??(windowRows?[]:undefined);
 // resolve.c walks all descendant SELECTs. For an omitted projection tree,
 // keep that walk intact but do not consume scalar or IN operand widths.
 // Do not infer this from pNext: derived sources have an independent scope.
 const resolveChildFrame=(source:SelectNode,outer:NameContext|null,bindings:ReadonlyMap<number,TableNode>=new Map(),omitted=omitProjectionTree,deferWidth=omitted,widths=rowWidths,demandResult=false)=>
  resolveSelect(source,schema,outer,nextCursor,bindings,undefined,undefined,undefined,deferWidth,false,omitted,widths,demandResult);
 // select.c:selectExpander installs a derived SrcItem's transient columns
 // before resolveSelectStep walks the linked child/parent NameContexts. The
 // storage cursor is supplied later by the derived producer, not schema lookup.
 const derived=child.from.derived;
 const childBindings=new Map<number,TableNode>();
 if(derived&&derived.index===0&&child.from.items.length===1&&(derived.select.hasCompound||derived.select.hasValues||child.from.cteDerived?.some(source=>source.index===derived.index))){
  // sqlite3ExpandSubquery creates this relationship for ordinary and
  // compound producers alike; pPrior only changes which output owns names.
  const arms=derived.select.hasCompound?derived.select.arms:[derived.select];
  const first=arms[0];
  const retained=hasRetainedValuesProducer(derived.select)&&!child.from.cteDerived?.some(source=>source.index===derived.index);
  if(retained)childBindings.set(derived.index,resolveRetainedValuesTable(derived.select,child.from.items[0]!.tableName,
   leaf=>resolveChildFrame(leaf,outerContext)));
  else if(first&&first.result.length&&arms.every(arm=>arm.result.length===first.result.length)){
   // select.c:sqlite3ColumnsFromExprList resolves TK_COLUMN before naming
   // a transient Table. Qualified token text is not its column name.
   const fromOuter=child.from.cteDerived?.some(source=>source.index===derived.index)?null:outerContext;
   const armPlans=arms.map(arm=>resolveChildFrame({...derived.select,result:arm.result,from:arm.from,where:arm.where,arms:Object.freeze([arm]),hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([])} as SelectNode,fromOuter));
   const firstResolved=armPlans[0]!;
   const affinityPlans=armPlans.flatMap((plan,i)=>{
    const arm=derived.select.arms[i];
    return arm?preparedValuesAffinityTerms(derived.select,arm,plan,row=>resolveChildFrame(row,fromOuter)):plan;
   });
   // VALUES nexprlist carries no SELECT result-span name (parse.y).
   const names=transientColumnNames(firstResolved.result.map((item,index)=>!child.from.cteDerived?.some(source=>source.index===derived.index)&&derived.select.arms[0]?.origin==='values'&&!item.expression.alias?`column${index+1}`:item.name));
   const columns=names.map((name,index)=>{
    const slot=firstResolved.result[index]!,node=slot.expression.reduction;
    const affinity=subqueryColumnAffinity(affinityPlans,index);
    // Expanded star slots already own their column metadata; they have no scalar reduction.
    const declaredType=node?resolvedExpressionDeclaredType(node,firstResolved):slot.descriptor.declaredType;
    const collation=node?resolvedExpressionCollation(node,firstResolved)??'binary':resolvedDerivedField([firstResolved],index).collation;
    return transientSelectColumn(name,declaredType,affinity,collation);
   });
   const name=child.from.items[0]!.tableName;
   const table={integerPrimaryKey:null,szTabRow:1,nRowLogEst:200,hasStat1:false,kind:'table',name,tableName:name,rootPage:0,columns,indexes:[],withoutRowid:false,noVisibleRowid:true,primaryKey:[],primaryKeyTerms:[],storageKey:[],checks:[],foreignKeys:[],referencedBy:[],sql:''} as TableNode;
   const terminal=armPlans.at(-1)!;
   const correlated=affinityPlans.some(plan=>plan.correlated);
   bindTransientProducer(table,correlated&&!terminal.correlated?Object.freeze({...terminal,correlated}):terminal);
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
 const resolveValuesRow=(source:SelectNode,bindings:ReadonlyMap<number,TableNode>,omitted=omitProjectionTree)=>
  // The direct checks in linked Mem rows already belong to lowering. Only
  // omitted rows pass that deferral on to their child SELECTs.
  resolveChildFrame(source,outerContext,bindings,omitted,elidesLaterRows||omitted,rowWidths,source===resolutionSource&&demandResult);
 const valuesRowPlans:ResolvedSelect[]=[];
 let resolved:ResolvedSelect;
 if(windowRows){
  // resolveSelectStep follows pPrior from the last EList. Consumer widths
  // belong to expression codegen, after the name walk has succeeded.
  const arm=child.arms[0]!,rows=arm.valuesRows!;
  const widths:NameResolutionError[][]=rows.map(()=>[]);
  for(let i=rows.length-1;i>=0;i--){
   // General multiSelect with SRT_Exists walks names, but selectInnerLoop
   // does not consume any arm's projection, so no scalar/IN width is used.
   const omitted=omitProjectionTree||toExists;
   const plan=resolveChildFrame(valuesRowSelect(child,arm,rows[i]!),outerContext,new Map(),omitted,omitted,widths[i]);
   valuesRowPlans[i]=plan;
   nextCursor=Math.max(nextCursor,lastCursor(plan)+1);
  }
  rowWidths!.push(...widths.flat());
  resolved=Object.freeze({...valuesRowPlans[0]!,columnUses:Object.freeze(valuesRowPlans.flatMap(plan=>plan.columnUses)),nested:Object.freeze(valuesRowPlans.flatMap(plan=>plan.nested)),correlated:valuesRowPlans.some(plan=>plan.correlated)});
 }else{
  resolved=resolveValuesRow(resolutionSource,finalArm?new Map():childBindings);
  // Retain every row's identities even if a scalar bound omits its work.
  for(const arm of child.arms)for(const row of arm.valuesRows??[]){
   const omitted=omitProjectionTree||(elidesLaterRows&&valuesRowPlans.length>0);
   const rowPlan=resolveValuesRow(valuesRowSelect(child,arm,row),new Map(),omitted);
   valuesRowPlans.push(rowPlan);
   nextCursor=Math.max(nextCursor,lastCursor(rowPlan)+1);
   resolved=Object.freeze({...resolved,columnUses:Object.freeze([...resolved.columnUses,...rowPlan.columnUses]),nested:Object.freeze([...resolved.nested,...rowPlan.nested]),correlated:resolved.correlated||rowPlan.correlated});
  }
 }
 // TK_SELECT columnType follows the rightmost SELECT's EList (select.c
 // 2035ff), while multiSelectValues executes row ELists from left to right.
 // Keep per-row descriptors separate from that enclosing metadata owner.
 // TK_EXISTS consumes presence, not projection fields (select.c SRT_Exists).
 // Still resolve the full expanded projection for name/error semantics.
 const lastArm=child.arms.at(-1);
 resolved=Object.freeze({...resolved,source:child,...(valuesRowPlans.length?{valuesRowPlans:Object.freeze(valuesRowPlans)}:{}),...(lastArm?.valuesRows?{result:valuesRowPlans.at(-1)!.result,...preparedValuesResult(lastArm,valuesRowPlans.slice(-lastArm.valuesRows.length))}:{})});
 if(child.hasCompound){
  let rowOffset=0;
  const compoundArms=child.arms.map((arm,ordinal)=>{const single:SelectNode={...child,result:arm.result,from:arm.from,where:arm.where,hasDistinct:arm.hasDistinct,hasGroupBy:arm.hasGroupBy,hasHaving:arm.hasHaving,groupBy:arm.groupBy??Object.freeze([]),having:arm.having??null,hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,offset:null,hasLimit:false,arms:Object.freeze([arm])};const plan=resolveChildFrame(single,outerContext,new Map(),omitProjectionTree,omitProjectionTree,rowWidths,demandResult&&ordinal===child.arms.length-1);nextCursor=Math.max(nextCursor,lastCursor(plan)+1);
   if(!arm.valuesRows)return plan;
   const rows=valuesRowPlans.slice(rowOffset,rowOffset+arm.valuesRows.length);
   rowOffset+=rows.length;
   return Object.freeze({...plan,valuesRowPlans:Object.freeze(rows),...preparedValuesResult(arm,rows),correlated:plan.correlated||rows.some(row=>row.correlated)});
  });
  for(let i=1;i<compoundArms.length;i++)if(compoundArms[i-1]!.result.length!==compoundArms[i]!.result.length){
   const arm=child.arms[i]!;
   throw new NameResolutionError(arm.origin==='values'?'all VALUES must have the same number of terms':`SELECTs to the left and right of ${({ 'union-all':'UNION ALL',union:'UNION',intersect:'INTERSECT',except:'EXCEPT'} as const)[arm.operatorFromPrior as 'union-all'|'union'|'intersect'|'except']} do not have the same number of result columns`);
  }
  resolved=Object.freeze({...resolved,compoundArms:Object.freeze(compoundArms),correlated:resolved.correlated||compoundArms.some(plan=>plan.correlated)});
 }
 if(!deferredWidths&&rowWidths?.length)throw rowWidths[0];
 nested.push(resolved);nextCursor=Math.max(nextCursor,lastCursor(resolved)+1);return resolved;};
 if(expressionSelect){resolveNested(expressionSelect);return nested[0]!;}
 const output:ResolvedResult[]=[];
 const {windowDefinitions}=select;
 for(const expression of select.result){const tokens=expression.tokens,qualifier=resultStarQualifier(expression);if(qualifier!==undefined){const selected=expandStarSources(qualifier,sources);for(const source of selected)source.table.columns.forEach((column,columnIndex)=>{if(column.hidden)return;if(qualifier===null&&source.using?.some(name=>sqliteIdentifierEqual(name,column.name)))return;const participates=source.leftOfRightJoin&&sources.slice(sources.indexOf(source)+1).some(rhs=>rhs.using?.some(name=>sqliteIdentifierEqual(name,column.name)));if(participates){const match=direct({kind:'tokens',tokens:Object.freeze([{...tokens[0]!,text:column.name,kind:'id' as const}])},sources);if(match){output.push(result(expression,match.resolved,column.name,match.mergedSources));return;}}output.push(result(expression,{source,columnIndex:columnIndex===integerPrimaryKeyIndex(source.table)?-1:columnIndex,name:column.name},column.name));});continue;}const match=lookupName(expression,context,context,expression.reduction as ExprReduction|undefined);if(!match)resolveAgainstSources(expression,sources,[],false,false,false,windowDefinitions,context,resolveNested);const resolved=match?.resolved??null,name=expression.alias??(resolved&&resultMetadataIsColumn(expression)?resolvedResultColumnName(resolved):null)??expression.sourceText??tokens.map(t=>t.text).join(' ');output.push(result(expression,resolved,name,match?.mergedSources??null));}
 const aggregateSelect=select.groupBy.length>0||context.hasAggregate===true;
 if(select.having){if(!aggregateSelect)throw new NameResolutionError('HAVING clause on a non-aggregate query');resolveAgainstSources(select.having,sources,select.result,false,false,true,windowDefinitions,context,resolveNested);}
 // resolve.c retains NC_AllowAgg after aggregate result/GROUP classification.
 // A WHERE aggregate without AggInfo then fails at expr.c codegen, not here.
 if(select.where)resolveAgainstSources(select.where,sources,select.result,false,!aggregateSelect,true,windowDefinitions,context,resolveNested);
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
  resolveAgainstSources(argument,sources,select.result,!aggregateSelect,!aggregateSelect,true,windowDefinitions,context,resolveNested);
  if(source.joinFromLeft.left||source.joinFromLeft.right||source.joinFromLeft.outer)checkJoinUses(ordinal,context.columnUses.slice(useStart),nested.slice(childStart),'table-function argument');
 }
 for(let i=1;i<sources.length;i++){
  const source=sources[i]!;if(!source.on)continue;
  const useStart=context.columnUses.length,childStart=nested.length;
  resolveAgainstSources(source.on,sources,select.result,true,true,true,windowDefinitions,context,resolveNested);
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
   // resolveAlias replaces the ordinal but reapplies the original root COLLATE.
   // Link the expression underneath it so all consumers keep that wrapper.
   const selected=select.result[ordinal-1]!.reduction;
   const root=orderCore(expression,false);
   const target=root?.signature.startsWith('expr ::= expr COLLATE ')
    ?root.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='))
    :root;
   if(target?.kind==='reduction'&&selected?.kind==='reduction')context.aliasUses!.set(target,selected);
   continue;
  }
  resolveAgainstSources(expression,sources,select.result,bareName(expression)===null&&collatedBareName(expression)===null,false,true,windowDefinitions,context,resolveNested);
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
 const resolveBoundChild:typeof resolveNested=(child,_context,toMem,toExists)=>resolveNested(child,limitContext,toMem,toExists);
 if(select.limit)resolveAgainstSources(select.limit,[],[],false,true,true,windowDefinitions,limitContext,resolveBoundChild);
 if(select.offset)resolveAgainstSources(select.offset,[],[],false,true,true,windowDefinitions,limitContext,resolveBoundChild);
 const orderResultColumns:(number|null)[]=[];
 for(let i=0;i<select.orderBy.length;i++){
  const expression=select.orderBy[i]!.expr,core=orderCore(expression,true);
  if(transferredOrderTerms.has(select.orderBy[i]!)){
   orderResultColumns.push(null);
   const ref=rebaseTransfer(transferredOrderTerms.get(select.orderBy[i]!),sources);
   if(!ref)resolveAgainstSources(expression,sources,[],false,false,false,windowDefinitions,context,resolveNested);
   continue;
  }
  const parsed=orderIntegerOrdinal(expression);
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
  // resolveSelectStep restores NC_AllowAgg for ORDER. Resolve the ordinary
  // expression first, then remember the last identical original EList slot
  // (resolveOrderGroupBy). A later producer may mask unused EList expressions.
  else {
   resolveAgainstSources(expression,sources,select.result,false,false,false,windowDefinitions,context,resolveNested);
   const links={columnUses,aliasUses:context.aliasUses!,nested};
   const order=resolvedExpressionCarrier(links,expression.reduction as ExprReduction);
   for(let j=output.length-1;j>=0;j--){
    const entry=output[j]!;
    const value=entry.expression.reduction?.kind==='reduction'?resolvedExpressionCarrier(links,entry.expression.reduction):
     entry.source&&!entry.mergedSources&&entry.columnIndex!==null?resolvedColumnCarrier(entry.source,entry.columnIndex):null;
    if(value&&sameLinkedAggregateExpr(order,value,undefined)){orderResultColumns[i]=j;break;}
   }
  }
 }
 const resolvedWindowGraph=groupResolvedWindows(select,windowUses.values(),columnUses);
 const correlated=!!flattenedProducer?.correlated||context.nRef>0||producers.some(producer=>{
  const table=sources[producer.index]?.table;
  return table?.kind==='table'&&transientProducerPlan(table)?.correlated===true;
 });
 const plan:ResolvedSelect=Object.freeze({...(schema instanceof SchemaGraph?{metadataSchema:schema}:{}),aggregateSelect,subtypeDemand,orderByRequired:context.orderByRequired===true,aggregateUses:context.aggregateUses!,aliasUses:context.aliasUses!,orderResultColumns:Object.freeze(orderResultColumns),source:semanticSource,sources,result:Object.freeze(output),correlated,nested:Object.freeze(nested),columnUses:Object.freeze(columnUses),windowDefinitions,windows:resolvedWindowGraph.windows,multipleWindowPartitions:resolvedWindowGraph.multiple});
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
function resolvedDeferredCoalesce(expression:LemonValue<SqlToken>,plan:Pick<ResolvedSelect,'columnUses'|'result'>):{readonly mergedSources?:readonly ResolvedColumnRef[]|null}|undefined{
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
export function resolvedExpressionAffinity(expression:LemonValue<SqlToken>,plan:Pick<ResolvedSelect,'aliasUses'|'nested'|'columnUses'|'result'>):ColumnNode['affinity']|undefined{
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
  if(isResolvedNullRow(node)||node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= expr COLLATE')){if(!child)return undefined;node=child;continue;}
  if(node.signature==='expr ::= LP nexprlist COMMA expr RP'){
   const first=vectorFirstExpression(node);
   return first?resolvedExpressionAffinity(first,plan):undefined;
  }
  if(node.signature==='expr ::= LP select RP'){
   const select=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='))?.semantic;
   const nested=plan.nested.find(nested=>nested.source===select);
   // Resolve owns this link; do not infer affinity from SQL text, sibling
   // position, or a newly independently resolved NameContext.
   const comparison=nested?.valuesResultPlan??nested;
   if(nested?.valuesResultColumns)return nested.valuesResultColumns[0]?.affinity;
   return comparison?.result[0]?resultAffinity(comparison.result[0],comparison):undefined;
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
export function resultAffinity(result:ResolvedResult,plan:ResolvedSelect):ColumnNode['affinity']|undefined {
 if(result.expression.reduction)return resolvedExpressionAffinity(result.expression.reduction,plan);
 return result.columnIndex===-1?'integer':columnExpressionAffinity(resolvedResultColumn(result));
}
// select.c compoundHasDifferentAffinities (flattenSubquery restriction 17h).
// Compare the expanded, bound ELists, not transient type propagation or values.
export function compoundHasDifferentAffinities(plans:readonly ResolvedSelect[]):boolean {
 const terminal=plans.at(-1)!;
 const prior=plans.slice(0,-1).reverse();
 return terminal.result.some((result,index)=>{
  const affinity=resultAffinity(result,terminal);
  return prior.some(plan=>resultAffinity(plan.result[index]!,plan)!==affinity);
 });
}
function resultDataType(result:ResolvedResult,plan:ResolvedSelect):number {
 if(result.expression.reduction)return resolvedExpressionDataType(result.expression.reduction,plan);
 const aff=resultAffinity(result,plan);return aff==='text'?6:aff&&aff!=='blob'?5:7;
}
function valuesRowSelect(select:SelectNode,arm:SelectNode['arms'][number],row:SelectNode['result']):SelectNode {
 return {...select,result:row,from:arm.from,where:arm.where,hasValues:false,hasCompound:false,hasOrderBy:false,orderBy:Object.freeze([]),limit:null,offset:null,hasLimit:false,arms:Object.freeze([{...arm,result:row,origin:'select',valuesRows:null}])};
}

type DerivedField=Readonly<{affinity:ColumnNode['affinity']|undefined;collation:string}>;

function preparedValuesTerms(arm:SelectNode['arms'][number],seedAt:(start:number)=>ResolvedSelect):ResolvedSelect[] {
 return preparedValuesSpans(arm).map(({start,end})=>{
  const plan=seedAt(start);
  if(end-start===1)return plan;
  // insert.c sqlite3MultiValues exposes a TK_COLUMN over the seed EList.
  // selectAddSubqueryTypeInfo uses SQLITE_AFF_NONE for a FROM subquery.
  // Keep the generated column's implicit CollSeq and column datatype mask,
  // but do not turn an unaffined seed into an affine BLOB operand.
  return {...plan,valuesResultColumns:Object.freeze(plan.result.map((_,i)=>resolvedDerivedField([plan],i)))};
 });
}

// select.c sqlite3SubqueryColumnTypes walks the linked prepared ELists,
// not just the raw first row of each syntactic arm. The RHS wrapper is
// one term; an unwrapped fallback contributes its linked spans separately.
export function preparedValuesAffinityTerms(select:SelectNode,arm:SelectNode['arms'][number],first:ResolvedSelect,resolveRow:(row:SelectNode,start:number)=>ResolvedSelect):readonly ResolvedSelect[] {
 const rows=arm.valuesRows;
 if(!rows)return [first];
 const terms=preparedValuesTerms(arm,start=>start===0?first:resolveRow(valuesRowSelect(select,arm,rows[start]!),start));
 return arm.valuesRhsDerived?[{...first,valuesResultColumns:Object.freeze(first.result.map((_,i)=>resolvedDerivedField(terms,i)))}]:terms;
}

function terminalValuesSeed(arm:SelectNode['arms'][number],rows:readonly ResolvedSelect[]):ResolvedSelect {
 return rows[preparedValuesSpans(arm).at(-1)!.start]!;
}

// Keep terminal expression metadata separate from transient column affinity.
function preparedValuesResult(arm:SelectNode['arms'][number],rows:readonly ResolvedSelect[]) {
 const seed=terminalValuesSeed(arm,rows);
 const terms=preparedValuesTerms(arm,start=>rows[start]!);
 if(arm.valuesRhsDerived)return {valuesResultPlan:seed,valuesResultColumns:Object.freeze(seed.result.map((_,i)=>resolvedDerivedField(terms,i)))};
 const fields=terms.at(-1)!.valuesResultColumns;
 return {valuesResultPlan:seed,...(fields?{valuesResultColumns:fields}:{})};
}

export function resolvedDerivedField(plans:readonly ResolvedSelect[],index:number):DerivedField {
 const collation=resolvedResultCollation(plans[0]!,index);
 // callback.c sqlite3FindCollSeq: a generated TK_COLUMN with no stored
 // CollSeq uses pDfltColl. Raw expressions still distinguish absence.
 return Object.freeze({affinity:subqueryColumnAffinity(plans,index),collation:collation??'binary'});
}

// select.c sqlite3SubqueryColumnTypes: earlier NONE arms and later arms both
// contribute datatype conflicts. BLOB is a real affinity, not NONE.
export function subqueryColumnAffinity(plans:readonly ResolvedSelect[],index:number):DerivedField['affinity'] {
 let arm=0,mask=0;
 const affinityAt=(plan:ResolvedSelect)=>plan.valuesResultColumns?plan.valuesResultColumns[index]!.affinity:resultAffinity(plan.result[index]!,plan);
 const datatypeAt=(plan:ResolvedSelect)=>{
  if(!plan.valuesResultColumns)return resultDataType(plan.result[index]!,plan);
  const aff=affinityAt(plan);return aff==='text'?6:aff&&aff!=='blob'?5:7;
 };
 let affinity=affinityAt(plans[arm]!);
 while(!affinity&&arm+1<plans.length){mask|=datatypeAt(plans[arm]!);affinity=affinityAt(plans[++arm]!);}
 if(affinity&&affinity!=='blob'&&plans.length>1){
  for(let tail=arm+1;tail<plans.length;tail++)mask|=datatypeAt(plans[tail]!);
  if(affinity==='text'&&(mask&1)||affinity!=='text'&&(mask&2))return 'blob';
  // select.c: numeric leftmost CAST preserves real/integer with FLEXNUM.
  let first=plans[0]!.valuesResultColumns?undefined:plans[0]!.result[index]!.expression.reduction;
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
 return expressionCollation(expression,plan,false);
}

function expressionCollation(expression:LemonValue<SqlToken>,plan:ResolvedSelect,explicitOnly:boolean):string|undefined{
 if(expression.kind!=='reduction')return undefined;
 const alias=plan.aliasUses?.get(expression);
 if(alias)return expressionCollation(alias,plan,explicitOnly);
 const likely=deferredLikelyArgument(expression);
 if(likely)return expressionCollation(likely,plan,explicitOnly);
 const merged=resolvedDeferredCoalesce(expression,plan)?.mergedSources?.[0];
 if(merged)return explicitOnly||merged.columnIndex<0?undefined:merged.source.table.columns[merged.columnIndex]?.collation??'binary';
 const children=expression.children.filter((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
 if(isResolvedNullRow(expression))return !explicitOnly&&children[0]?expressionCollation(children[0],plan,false):undefined;
 if(expression.signature==='expr ::= LP expr RP'||expression.signature.startsWith('expr ::= CAST')||expression.signature==='expr ::= PLUS|MINUS expr'&&expression.children.some(child=>child.kind==='terminal'&&child.value?.text==='+'))return children[0]?expressionCollation(children[0],plan,explicitOnly):undefined;
 if(expression.signature.startsWith('expr ::= expr COLLATE')){
  const token=expression.children.filter(child=>child.kind==='terminal'&&child.value).at(-1);
  return token?.kind==='terminal'?identifier(token.value.text):undefined;
 }
 if(expression.signature==='expr ::= LP nexprlist COMMA expr RP'){
  const first=vectorFirstExpression(expression);
  return first?expressionCollation(first,plan,explicitOnly):undefined;
 }
 const implicit=resolvedImplicitCollation(expression,plan);
 if(implicit)return explicitOnly?undefined:implicit;
 const selected=collationReductionChildren(expression).find(child=>resolvedCollationFlag(child,plan));
 return selected?expressionCollation(selected,plan,explicitOnly):undefined;
}

// Follow the attached Expr children/list entries, not arbitrary reductions
// such as SELECTs, FILTER, or the VALUES select produced for row IN.
function collationReductionChildren(node:ExprReduction):ExprReduction[]{
 const collect=(children:readonly LemonValue<SqlToken>[]):ExprReduction[]=>children.flatMap(child=>{
  if(child.kind!=='reduction')return [];
  if(child.signature.startsWith('expr ::='))return [child];
  if(/^(n?exprlist|case_operand|case_exprlist|case_else) ::=/.test(child.signature))return collect(child.children);
  return [];
 });
 if(isResolvedNullRow(node))return [];
 if(node.signature==='expr ::= expr in_op LP exprlist RP'){
  const left=node.children[0]!;
  let value=left;
  while(value.kind==='reduction'&&value.signature==='expr ::= LP expr RP')value=value.children[1]!;
  if(value.kind==='reduction'&&value.signature==='expr ::= LP nexprlist COMMA expr RP')return collect([left]);
 }
 const children=collect(node.children);
 // parse.y constructs infix LIKE/GLOB as function(pattern, value, escape).
 if(node.signature.startsWith('expr ::= expr likeop expr'))return [children[1]!,children[0]!,...children.slice(2)];
 return children;
}

export function resolvedCollationFlag(expression:LemonValue<SqlToken>,plan:ResolvedSelect):boolean{
 if(expression.kind!=='reduction')return false;
 const alias=plan.aliasUses?.get(expression);
 if(alias)return resolvedCollationFlag(alias,plan);
 if(resolvedDeferredCoalesce(expression,plan)?.mergedSources?.[0])return false;
 return expression.signature.startsWith('expr ::= expr COLLATE')||collationReductionChildren(expression).some(child=>resolvedCollationFlag(child,plan));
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

// CollSeq belongs to the prepared EList entry, including columns generated
// by star expansion (TK_COLUMN in SQLite). An unaffiliated literal has none.
function resolvedResultCollation(plan:ResolvedSelect,index:number):string|undefined {
 if(plan.valuesResultColumns)return plan.valuesResultColumns[index]?.collation;
 const result=plan.result[index];
 if(!result)return undefined;
 const expression=result.expression.reduction;
 if(expression)return resolvedExpressionCollation(expression,plan);
 const column=resolvedResultColumn(result);
 return column?column.collation??'binary':undefined;
}

// select.c multiSelectCollSeq: pPrior before current, first non-null wins.
// Do not default BINARY at each expression: literals have no collation.
export function resolvedCompoundCollation(plans:readonly ResolvedSelect[],index:number):string|undefined{
 for(const plan of plans){
  const collation=resolvedResultCollation(plan,index);
  if(collation!==undefined)return collation;
 }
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
  const nested=plan.nested.find(nested=>nested.source===select),first=nested?.result[0];
  return nested&&first?(first.expression.reduction?resolvedExpressionMetadata(first.expression.reduction,nested):first.descriptor):empty;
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
export function transientProducerPlan(table:TableNode):ResolvedSelect|undefined{return transientProducerPlans.get(table);}

// select.c tag-select-0230: prepare the child source for the flattening
// decision, using the resolved frames. Leave the original producer and its
// bindings intact for diagnostics, parameters and retained-input callers.
// Callers fence recursive, window-rewrite and UPDATE preparation. OmitOrderBy
// is enabled here; ORDER is redundant under an outer ORDER or a join.
// A compound descriptor owns the last arm's resolution flags; the caller
// supplies the complete root so omission does not substitute that arm for it.
export function prepareUnusedChildOrder(parent:ResolvedSelect,producer:ResolvedSelect,child=producer.source):SelectNode {
 if(!child.hasOrderBy||(!parent.source.hasOrderBy&&parent.source.from.items.length<2)||child.hasLimit||
    parent.orderByRequired||producer.orderByRequired||parent.windows.length||producer.windows.length||
    child.with||producer.aggregateSelect||parent.source.from.cteDerived?.some(source=>source.materialization==='materialized'))return child;
 return Object.freeze({...child,hasOrderBy:false,orderBy:Object.freeze([])});
}

/** resolve.c linked lookup results retained through expression code generation.
 * Reduction identity, not SQL spelling, owns the lexical source and depth.
 * Unsupported productions remain present so consumers reject before execution.
 */
export interface ResolvedExpressionCarrier {
 readonly indexAffinity?:ColumnNode['affinity'];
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
export function resolvedIndexExpressionCarrier(source:ResolvedSource,expression:ExprNode,retainCollate=false):ResolvedExpressionCarrier {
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
 resolveAgainstSources({...expression,reduction},[source],[],false,true,true,[],context);
 let carrier=resolvedExpressionCarrier({columnUses:context.columnUses},reduction);
 if(!retainCollate)while(carrier.reduction.signature.startsWith('expr ::= expr COLLATE ')&&carrier.children[0])carrier=carrier.children[0];
 if(retainCollate)return {...carrier,indexAffinity:resolvedExpressionAffinity(reduction,{columnUses:context.columnUses,result:[],nested:[]})??'blob'};
 return carrier;
}
export function resolvedGeneratedExpressionCarrier(source:ResolvedSource,columnIndex:number):ResolvedExpressionCarrier {
 const expression=source.table.columns[columnIndex]?.generatedExpr;
 if(!expression?.reduction||expression.reduction.kind!=='reduction')throw new NameResolutionError('generated column lost reduction');
 const context:NameContext={sources:[source],pNext:null,columnUses:[],nRef:0};
 resolveAgainstSources(expression,[source],[],false,true,true,[],context);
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

// select.c outer-join simplification runs after name resolution. Keep the
// original SrcItem identities for USING exports, cursor bindings and metadata.
// This tranche covers the prefix of a positioned, two-source JSON RIGHT/FULL
// consumer. A plain comparison operand must have an unmerged linked column.
const reducedJsonRight = new WeakMap<ResolvedSelect,ReadonlySet<ResolvedSource>|null>();
function jsonRightReduction(plan:ResolvedSelect):ReadonlySet<ResolvedSource>|null {
 const cached=reducedJsonRight.get(plan);
 if(cached!==undefined)return cached;
 const [prefix,rhs]=plan.sources;
 const where=plan.source.where?.reduction;
 let reduced:ReadonlySet<ResolvedSource>|null=null;
 if(plan.sources.length===2&&prefix?.table.kind==='table'&&rhs?.table.kind==='json-module'&&rhs.joinFromLeft.right&&where?.kind==='reduction'){
  const rejects=(node:ResolvedExpressionCarrier,topLevel:boolean):boolean=>{
   const signature=node.reduction.signature;
   if(signature==='expr ::= expr AND expr')return topLevel?node.children.some(child=>rejects(child,true)):node.children.length===2&&node.children.every(child=>rejects(child,false));
   if(signature==='expr ::= expr OR expr')return node.children.length===2&&node.children.every(child=>rejects(child,false));
   if(signature==='expr ::= expr COLLATE ID|STRING')return node.children.length===1&&rejects(node.children[0]!,false);
   if(!['expr ::= expr EQ|NE expr','expr ::= expr LT|GT|GE|LE expr'].includes(signature)||node.children.length!==2)return false;
   // expr.c does not infer non-null rows through a vtab comparison operand.
   if(node.children.some(({column})=>column&&column.source.table.kind!=='table'))return false;
   return node.children.some(({column})=>column?.source===prefix&&!column.mergedSources?.length);
  };
  if(rejects(resolvedExpressionCarrier(plan,where),true))reduced=new Set([prefix,rhs]);
 }
 reducedJsonRight.set(plan,reduced);
 return reduced;
}
export function effectiveSourceJoin(plan:ResolvedSelect,source:ResolvedSource):ResolvedSource['joinFromLeft'] {
 const join=source.joinFromLeft;
 return join.right&&jsonRightReduction(plan)?.has(source)?{...join,right:false,outer:false,inner:!join.left}:join;
}
export function effectiveLeftOfRightJoin(plan:ResolvedSelect,source:ResolvedSource):boolean {
 return !!source.leftOfRightJoin&&!jsonRightReduction(plan)?.has(source);
}

// expr.c sqlite3ExprCompare(...,-1)==0 after resolve.c, for ordinary
// AggInfo/ORDER only. Compare semantic reductions, never rederive IN rewrites.
export function sameLinkedAggregateExpr(a:ResolvedExpressionCarrier,b:ResolvedExpressionCarrier,slots:ReadonlyMap<number,number>|undefined):boolean {
 const links=new Map<ExprReduction,ResolvedExpressionCarrier>();
 const collect=(x:ResolvedExpressionCarrier)=>{links.set(x.reduction,x);if(x.sourceReduction)links.set(x.sourceReduction,x);x.children.forEach(collect);};
 collect(a);collect(b);
 const token=(n:ExprReduction)=>n.children.find(t=>t.kind==='terminal')?.value;
 const truth=(n:ExprReduction)=>n.signature===parsedTruthSignature||n.signature===constructedTruthSignature||
  n.signature==='expr ::= ID|INDEXED|JOIN_KW'&&/^(true|false)$/i.test(token(n)?.text??'');
 const equal=(l:ExprReduction,r:ExprReduction):boolean=>compare(l,r);
 // The reduction carrier retains grammar-only wrappers. Native's unary
 // parse action collapses an immediately nested UPLUS, but the synthesized
 // singleton-IN UPLUS is constructed directly, not by that action.
 const grammarPlus=(n:ExprReduction)=>n.signature==='expr ::= PLUS|MINUS expr'&&token(n)?.text==='+';
 const signOperand=(n:ExprReduction):ExprReduction=>{
  const child=n.children[1] as ExprReduction;
  const core=links.get(child)?.reduction??child;
  return (token(n)?.kind!=='keyword'&&grammarPlus(core))?signOperand(core):child;
 };
 const canonical=(n:ExprReduction)=>links.get(n)?.reduction??n;
 // Native wraps negative predicate forms in one TK_NOT. Preserve multiplicity.
 const polarity=(n:ExprReduction)=>{
  let not=0;
  while(n.signature==='expr ::= NOT expr'){not++;n=canonical(n.children[1] as ExprReduction);}
  const op=n.children[1];
  if(op?.kind==='reduction'&&(['in_op ::= NOT IN','between_op ::= NOT BETWEEN'].includes(op.signature)||op.signature.startsWith('likeop ::= NOT ')))not++;
  return {n,not};
 };
 const compare=(l:ExprReduction,r:ExprReduction):boolean=>{
  const lp=polarity(canonical(l)),rp=polarity(canonical(r));
  if(lp.not!==rp.not)return false;
  l=lp.n;r=rp.n;
  const ll=links.get(l),rr=links.get(r);
  if((l.signature.startsWith('in_op ::=')&&r.signature.startsWith('in_op ::='))||
     (l.signature.startsWith('between_op ::=')&&r.signature.startsWith('between_op ::=')))return true;
  // expr.c: TK_COLLATE is an operator even when resolution annotates
  // it with the operand's column binding. Compare its token and operand
  // before the TK_COLUMN-style binding shortcut.
  const lCollate=l.signature.startsWith('expr ::= expr COLLATE '),rCollate=r.signature.startsWith('expr ::= expr COLLATE ');
  if(lCollate||rCollate){
   const lt=l.children[2],rt=r.children[2];
   return lCollate&&rCollate&&lt?.kind==='terminal'&&rt?.kind==='terminal'&&
    sqliteIdentifierEqual(identifier(lt.value.text),identifier(rt.value.text))&&
    compare(l.children[0] as ExprReduction,r.children[0] as ExprReduction);
  }
  const lc=ll?.column,rc=rr?.column;
  // Cursor identity spans relative depths; the caller enrolls into one owner.
  if(lc||rc)return !!lc&&!!rc&&lc.source===rc.source&&lc.columnIndex===rc.columnIndex&&
   !lc.mergedSources&&!rc.mergedSources;
  if(truth(l)||truth(r))return truth(l)&&truth(r)&&token(l)?.text===token(r)?.text;
  if(l.signature==='expr ::= VARIABLE'||r.signature==='expr ::= VARIABLE'){
   if(l.signature!==r.signature)return false;
   const x=token(l)!,y=token(r)!;
   // TK_VARIABLE compares both token and assigned iColumn.
   // Named/numbered spellings identify their slot without a VDBE builder;
   // distinct bare '?' tokens do not, even when their spelling agrees.
   return x.text===y.text&&(slots?(slots.get(x.startByte)??x.startByte)===(slots.get(y.startByte)??y.startByte):x.text!=='?'||x.startByte===y.startByte);
  }
  if(l.signature==='expr ::= PLUS|MINUS expr'||r.signature==='expr ::= PLUS|MINUS expr')return l.signature===r.signature&&token(l)?.text===token(r)?.text&&equal(signOperand(l),signOperand(r));
  const int=(n:ExprReduction)=>{
   const term=n.signature==='expr ::= term'?n.children[0]:n;
   if(term?.kind!=='reduction'||term.signature!=='term ::= INTEGER')return;
   const text=token(term)?.text??'';
   if(!/^(?:0x[\da-f]+|\d+)$/i.test(text))return;
   const value=BigInt(text);return value<=2147483647n?value:undefined;
  };
  const li=int(l),ri=int(r);
  if(li!==undefined||ri!==undefined)return li!==undefined&&li===ri;
  // parse.y QNUMBER publishes the ordinary numeric opcode and dequoted
  // token value. The LR terminal id still records the original spelling class.
  const numericToken=(n:ExprReduction)=>{
   if(n.signature!=='term ::= INTEGER'&&n.signature!=='term ::= NULL|FLOAT|BLOB')return;
   const t=token(n);
   if(t?.kind==='integer'||t?.kind==='float')return t;
  };
  const ln=numericToken(l),rn=numericToken(r);
  if(ln||rn)return !!ln&&!!rn&&ln.kind===rn.kind&&ln.text===rn.text;
  if(l.signature.startsWith('expr ::= expr in_op nm ')||r.signature.startsWith('expr ::= expr in_op nm ')||
     l.children.some(c=>c.kind==='reduction'&&c.signature.startsWith('select ::='))||r.children.some(c=>c.kind==='reduction'&&c.signature.startsWith('select ::=')))return false;
  const text=(n:ExprReduction)=>{
   if(n.signature==='expr ::= term'&&n.children[0]?.kind==='reduction')n=n.children[0];
   const t=token(n);
   if(!t)return undefined;
   if(n.signature==='expr ::= ID|INDEXED|JOIN_KW'&&t.text.startsWith('"'))return identifier(t.text);
   if(n.signature==='term ::= STRING'&&t.kind==='string')return t.text.slice(1,-1).replaceAll("''", "'");
  };
  const lt=text(l),rt=text(r);
  if(lt!==undefined||rt!==undefined)return lt!==undefined&&lt===rt;
  const vectorIn=(n:ExprReduction)=>n.signature==='expr ::= expr in_op LP exprlist RP'&&
   canonical(n.children[0] as ExprReduction).signature==='expr ::= LP nexprlist COMMA expr RP';
  if(vectorIn(l)||vectorIn(r))return false; // Native synthesizes a VALUES SELECT.
  const infix=(n:ExprReduction)=>n.signature.startsWith('expr ::= expr likeop ');
  if(infix(l)||infix(r)){
   const call=(n:ExprReduction)=>{
    if(infix(n)){
     const op=n.children[1] as ExprReduction;
     const word=op.children.at(-1);
     if(word?.kind!=='terminal')return undefined;
     return {name:word.value.text,args:[n.children[2],n.children[0],...(n.children[4]?[n.children[4]]:[])] as ExprReduction[]};
    }
    if(n.signature!=='expr ::= ID|INDEXED|JOIN_KW LP distinct exprlist RP'||n.children.some(c=>c.kind==='reduction'&&c.signature==='distinct ::= DISTINCT'))return undefined;
    return {name:identifier(token(n)!.text),args:links.get(n)?.children.map(c=>c.reduction)??[]};
   };
   const a=call(l),b=call(r);
   return !!a&&!!b&&sqliteIdentifierEqual(a.name,b.name)&&a.args.length===b.args.length&&a.args.every((x,i)=>equal(x,b.args[i]!));
  }
  if(l.signature.startsWith('typetoken ::=')&&r.signature.startsWith('typetoken ::='))return castTypeToken(l.semantic)===castTypeToken(r.semantic);
  if(l.signature.startsWith('distinct ::=')&&r.signature.startsWith('distinct ::='))return (l.signature==='distinct ::= DISTINCT')===(r.signature==='distinct ::= DISTINCT');
  if(l.signature.startsWith('sortlist ::=')&&l.signature===r.signature){
   const flags=(n:ExprReduction)=>{
    const order=n.children.at(-2) as ExprReduction, nulls=n.children.at(-1) as ExprReduction;
    const desc=order.signature==='sortorder ::= DESC';
    return [desc,nulls.signature==='nulls ::= NULLS LAST'||(desc&&nulls.signature!=='nulls ::= NULLS FIRST')];
   };
   const lf=flags(l),rf=flags(r);
   return lf[0]===rf[0]&&lf[1]===rf[1]&&l.children.slice(0,-2).every((x,i)=>x.kind==='terminal'||compare(x,r.children[i] as ExprReduction));
  }
  // parse.y gives STAR and an empty ExprList the same null argument list.
  // FILTER is a separate attachment; leave real OVER to its existing path.
  const zeroArgumentCall=(n:ExprReduction)=>{
   const shape=/^expr ::= ID\|INDEXED\|JOIN_KW LP (STAR|distinct exprlist) RP( filter_over)?$/.exec(n.signature);
   if(!shape)return;
   if(shape[1]!=='STAR'&&(!n.children.some(c=>c.kind==='reduction'&&c.signature==='exprlist ::=')||
     n.children.some(c=>c.kind==='reduction'&&c.signature==='distinct ::= DISTINCT')))return;
   const name=identifier(token(n)!.text);
   if(!shape[2])return {name};
   const filter=n.children.at(-1);
   if(filter?.kind==='reduction'&&filter.signature==='filter_over ::= filter_clause')return {name,filter};
  };
  const lzero=zeroArgumentCall(l),rzero=zeroArgumentCall(r);
  if(lzero||rzero)return !!lzero&&!!rzero&&sqliteIdentifierEqual(lzero.name,rzero.name)&&
   (lzero.filter&&rzero.filter?equal(lzero.filter,rzero.filter):lzero.filter===rzero.filter);
  if(l.signature!==r.signature||l.children.length!==r.children.length)return false;
  return l.children.every((x,i)=>{
   const y=r.children[i]!;
   if(x.kind==='reduction'||y.kind==='reduction')return x.kind==='reduction'&&y.kind==='reduction'&&compare(x,y);
   const xt=x.value.text,yt=y.value.text;
   if(l.signature.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')&&i===0)return sqliteIdentifierEqual(identifier(xt),identifier(yt));
   if(l.signature==='expr ::= expr EQ|NE expr')return (xt==='=='?'=':xt==='<>'?'!=':xt)===(yt==='=='?'=':yt==='<>'?'!=':yt);
   return x.tokenId===y.tokenId&&(x.value.kind==='keyword'?sqliteIdentifierEqual(xt,yt):xt===yt);
  });
 };
 return compare(a.reduction,b.reduction);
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
 | {readonly kind:'cursor';readonly cursor:number;readonly payloadIndex?:number;readonly physicalColumnIndex?:number;readonly indexedVirtual?:{cursor:number;slot:number};readonly aggregateColumn?:{owner:AggregateColumnOwner;iAgg:number}}
 | {readonly kind:'register';readonly register:number;readonly phase:'producer-row'|'source-row'};
export interface ResolvedExpressionBinding {
 /** Positioned reader that owns a flattened LEFT source's NULL row. */
 readonly nullRowCursor?:(source:ResolvedSource)=>number|undefined;
 readonly indexedValue?:(value:import('./expression-compiler.ts').Expression,carrier:ResolvedExpressionCarrier)=>import('./expression-compiler.ts').Expression;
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
