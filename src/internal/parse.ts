import { encodeSql, tokenize, type SqlToken } from "./tokenize.ts";
import { lemonTables, tokenIds, productions } from "../generated/parser-tables.ts";
import { sqliteIdentifierEqual } from "./sqlite-case.ts";
import { builtinFunction, builtinFunctionAccepts } from "./functions.ts";
import { keywordTable } from "../generated/keyword-table.ts";
import { lemonParse, type LemonTrace, type LemonValue } from "./lemon-runtime.ts";

export type ExprNode={readonly kind:"tokens";readonly tokens:readonly SqlToken[];readonly reduction?:LemonValue<SqlToken>;readonly alias?:string;readonly sourceText?:string;/** Pre-flatten result metadata, not a lexical alias. */readonly resultDisplayName?:string};
export type WindowFrameType="range"|"rows"|"groups";
export type WindowFrameBoundaryKind="unbounded"|"preceding"|"current"|"following";
export type WindowFrameExclusion="no-others"|"current-row"|"group"|"ties"|null;
export type WindowFrameBoundaryNode=Readonly<{kind:WindowFrameBoundaryKind;expr:ExprNode|null}>;
export type WindowFrameNode=Readonly<{type:WindowFrameType;start:WindowFrameBoundaryNode;end:WindowFrameBoundaryNode;exclusion:WindowFrameExclusion;implicit:boolean}>;
export type WindowDefinitionNode={readonly name:string;readonly baseName:string|null;readonly frame:WindowFrameNode;readonly partitionBy:readonly ExprNode[];readonly orderBy:readonly ExprNode[];readonly orderTerms:readonly OrderTermNode[]};
export type OrderTermNode={readonly expr:ExprNode;readonly descending:boolean;readonly nulls:"first"|"last"|null};
export type CompoundOperator="union-all"|"union"|"intersect"|"except";
export type CteMaterialization="any"|"materialized"|"not-materialized";
export type CteNode=Readonly<{name:string;columns:readonly string[]|null;select:SelectNode;materialization:CteMaterialization}>;
export type WithClause=Readonly<{recursive:boolean;ctes:readonly CteNode[]}>;
export type JoinFlags=Readonly<{inner:boolean;cross:boolean;natural:boolean;left:boolean;right:boolean;outer:boolean;error:boolean}>;
export type SourceItem=Readonly<{databaseName:string|null;tableName:string;arguments:readonly ExprNode[]|null;alias:string|null;indexedBy:string|null;notIndexed:boolean;on:ExprNode|null;using:readonly string[]|null;joinFromLeft:JoinFlags;leftOfRightJoin:boolean;cursorId:null;table:null}>;
type FlattenedDerived=Readonly<{select:SelectNode}>;
export type DerivedSource=Readonly<{index:number;select:SelectNode;alias:string|null;view?:import('./schema.ts').ViewNode}>;
export type CteUseCarrier={readonly nUse:number};
export type CteDerivedSource=Readonly<{index:number;select:SelectNode;alias:string;use:CteUseCarrier;materialization:CteMaterialization}>;
export type SourceList=readonly SqlToken[]&Readonly<{items:readonly SourceItem[];tokens:readonly SqlToken[];flattenedDerived?:FlattenedDerived;derived?:DerivedSource;derivedSources?:readonly DerivedSource[];cteDerived?:readonly CteDerivedSource[]}>;
// selectExpander chooses the producer per SrcItem, in FROM order. `derived`
// is also a compatibility shorthand and must not add another occurrence.
export function fromSourceProducers(from:SourceList):readonly (DerivedSource|CteDerivedSource)[]{
  const byIndex=new Map<number,DerivedSource|CteDerivedSource>();
  if(from.derived)byIndex.set(from.derived.index,from.derived);
  for(const source of from.derivedSources??[])byIndex.set(source.index,source);
  for(const source of from.cteDerived??[])byIndex.set(source.index,source);
  return [...byIndex.values()].sort((a,b)=>a.index-b.index);
}
export type SelectArm={readonly groupBy?:readonly ExprNode[];readonly having?:ExprNode|null;readonly result:readonly ExprNode[];readonly from:SourceList;readonly where:ExprNode|null;readonly hasDistinct:boolean;readonly hasGroupBy:boolean;readonly hasHaving:boolean;readonly origin:"select"|"values";readonly valuesSpans?:readonly ValuesSpan[];readonly valuesRhsDerived?:true;readonly valuesRows:readonly (readonly ExprNode[])[]|null;readonly operatorFromPrior:CompoundOperator|null;readonly prior:number|null;readonly next:number|null};
export type SelectNode={readonly kind:"select";readonly result:readonly ExprNode[];readonly from:SourceList;readonly where:ExprNode|null;readonly groupBy:readonly ExprNode[];readonly having:ExprNode|null;readonly orderBy:readonly OrderTermNode[];readonly windowNames:readonly string[];readonly windowDefinitions:readonly WindowDefinitionNode[];readonly limit:ExprNode|null;readonly offset:ExprNode|null;readonly hasDistinct:boolean;readonly hasGroupBy:boolean;readonly hasHaving:boolean;readonly hasOrderBy:boolean;readonly hasLimit:boolean;readonly hasCompound:boolean;readonly hasValues:boolean;readonly hasSubquery:boolean;readonly with:WithClause|null;readonly arms:readonly SelectArm[];readonly tokens:readonly SqlToken[]};
export interface SchemaColumnDeclaration {readonly name:string;readonly declaredType:string|null;readonly defaultExpr:ExprNode|null;readonly generatedExpr:ExprNode|null;readonly notNull:boolean;readonly primaryKey:boolean;readonly primaryKeyDescending:boolean;readonly unique:boolean;readonly collation:string|null;readonly generatedStorage:"stored"|"virtual"|null}
export interface SchemaIndexTermDeclaration {readonly expr:ExprNode;readonly descending:boolean;readonly collation:string|null;readonly nulls:"first"|"last"|null}
export type ForeignKeyAction="no-action"|"restrict"|"set-null"|"set-default"|"cascade";
export interface SchemaCheckDeclaration {readonly name:string|null;readonly columnName:string|null;readonly expr:ExprNode;readonly tokens:readonly SqlToken[]}
export interface SchemaForeignKeyDeclaration {readonly name:string|null;readonly columns:readonly string[];readonly referencedTable:string;readonly referencedColumns:readonly string[]|null;readonly onDelete:ForeignKeyAction;readonly onUpdate:ForeignKeyAction;readonly deferrable:boolean;readonly initiallyDeferred:boolean;readonly tokens:readonly SqlToken[]}
/** parse.y trigger_cmd -> trigger.c TriggerStep semantic ownership.
 * Reduced grammar values retain fields without rescanning SQL tokens. UPDATE
 * FROM is kept separately: trigger.c wraps it as a nested-from Select in pSrc. */
export interface SchemaTriggerUpsert {
 readonly target:LemonValue<SqlToken>|null;
 readonly targetWhere:LemonValue<SqlToken>|null;
 readonly expressions:LemonValue<SqlToken>|null;
 readonly where:LemonValue<SqlToken>|null;
 readonly next:SchemaTriggerUpsert|null;
}
function triggerUpsert(node:LemonValue<SqlToken>|null):SchemaTriggerUpsert|null {
 if(!node||node.kind!=="reduction"||node.children.length===0)return null;
 const field=(name:string)=>direct(node,`${name} ::=`)??null;
 const wheres=node.children.filter(child=>child.kind==="reduction"&&child.signature.startsWith("where_opt ::="));
 const target=field("sortlist"),expressions=field("setlist");
 return Object.freeze({target,targetWhere:target?wheres[0]??null:null,expressions,where:expressions?wheres[target?1:0]??null:null,next:triggerUpsert(field("upsert"))});
}
export interface SchemaTriggerStep {
 readonly operation:"select"|"insert"|"update"|"delete";
 readonly select:LemonValue<SqlToken>|null;
 readonly where:LemonValue<SqlToken>|null;
 readonly expressions:LemonValue<SqlToken>|null;
 readonly target:LemonValue<SqlToken>|null;
 readonly from:LemonValue<SqlToken>|null;
 readonly upsert:SchemaTriggerUpsert|null;
 readonly tokens:readonly SqlToken[];
 readonly reduction:LemonValue<SqlToken>;
}
function triggerStep(reduction:LemonValue<SqlToken>):SchemaTriggerStep {
 if(reduction.kind!=="reduction")throw new SqlParseError("generated trigger step is missing");
 const field=(name:string)=>direct(reduction,`${name} ::=`)??null;
 const select=field("select");
 const operation=select&&!field("xfullname")?"select":reduction.signature.includes("insert_cmd")?"insert":reduction.signature.startsWith("trigger_cmd ::= UPDATE")?"update":reduction.signature.startsWith("trigger_cmd ::= DELETE")?"delete":null;
 if(!operation)throw new SqlParseError("unsupported generated trigger step production");
 return Object.freeze({operation,select,where:field("where_opt"),expressions:field("setlist"),target:field("xfullname"),from:field("from"),upsert:triggerUpsert(field("upsert")),tokens:leaves(reduction),reduction:deepFreeze(reduction)});
}
export interface SchemaTriggerDeclaration {
 readonly name:string; readonly tableName:string; readonly databaseName:string|null; readonly temporary:boolean; readonly timing:"before"|"after"|"instead";
 readonly event:"insert"|"update"|"delete"; readonly updateColumns:readonly string[];
 readonly when:ExprNode|null; readonly steps:readonly SchemaTriggerStep[];
}
export type SchemaDdlNode={readonly trigger:SchemaTriggerDeclaration|null;readonly kind:"create-table"|"create-index"|"create-view"|"create-trigger";readonly name:string|null;readonly tokens:readonly SqlToken[];readonly columns:readonly SchemaColumnDeclaration[];readonly checks:readonly SchemaCheckDeclaration[];readonly foreignKeys:readonly SchemaForeignKeyDeclaration[];readonly viewColumns:readonly string[];readonly strict:boolean;readonly withoutRowid:boolean;readonly indexTerms:readonly SchemaIndexTermDeclaration[];readonly implicitConstraints:readonly {readonly primary:boolean;readonly onError:string;readonly terms:readonly SchemaIndexTermDeclaration[]}[];readonly tableUniqueTerms:readonly (readonly SchemaIndexTermDeclaration[])[];readonly tableName:string|null;readonly select:SelectNode|null;readonly indexWhere:ExprNode|null;readonly tableAsSelect:SelectNode|null;readonly primaryKey:readonly string[];readonly primaryKeyTerms:readonly SchemaIndexTermDeclaration[];readonly indexUnique:boolean};
export type PragmaNode=Readonly<{kind:"pragma";name:string;database:string|null;argument:string|null}>;
export type ParsedStatement=SelectNode|SchemaDdlNode|PragmaNode;
export interface ParseResult{readonly statement:ParsedStatement|null;readonly tailOffset:number;readonly tailCodeUnit:number;readonly lemon:LemonTrace<SqlToken>|null}
export class SqlParseError extends Error{}
export class SqlUnsupportedError extends Error{}
const tokenKindNames:Partial<Record<SqlToken["kind"],keyof typeof tokenIds>>={id:"ID",integer:"INTEGER",float:"FLOAT",string:"STRING",blob:"BLOB",variable:"VARIABLE"};
const punctuationNames:Readonly<Record<string,keyof typeof tokenIds>>={";":"SEMI","(":"LP",")":"RP",",":"COMMA","=":"EQ","==":"EQ","!=":"NE","<>":"NE",">":"GT","<=":"LE","<":"LT",">=":"GE","+":"PLUS","-":"MINUS","*":"STAR","/":"SLASH","%":"REM","||":"CONCAT","->":"PTR","->>":"PTR","&":"BITAND","|":"BITOR","~":"BITNOT","<<":"LSHIFT",">>":"RSHIFT",".":"DOT"};
function byteToCodeUnit(sql:string,byte:number){let b=0,i=0;for(const s of sql){if(b===byte)return i;b+=new TextEncoder().encode(s).length;i+=s.length;}if(b===byte)return i;throw Error("token ended inside UTF-8 scalar");}
function terminal(t:SqlToken):number|undefined{if((t.kind==="integer"||t.kind==="float")&&t.text.includes("_"))return tokenIds.QNUMBER;if(t.kind==="keyword"){const name=keywordTable.get(t.text.toUpperCase())as keyof typeof tokenIds|undefined;return name===undefined?undefined:tokenIds[name];}const name=tokenKindNames[t.kind]??punctuationNames[t.text];return name===undefined?undefined:tokenIds[name];}
/** Port of tokenize.c getToken()/analyze{Window,Over,Filter}Keyword(). */
function contextualTerminals(tokens:readonly SqlToken[]):readonly (number|undefined)[]{
 const raw=tokens.map(terminal),id=tokenIds.ID;
 const identifier=(token:number|undefined)=>token===id||token===tokenIds.STRING||token===tokenIds.JOIN_KW||token===tokenIds.WINDOW||token===tokenIds.OVER||(token!==undefined&&(lemonTables.fallback[token]??0)===id);
 const out:(number|undefined)[]=[];let previous=-1;
 for(let i=0;i<raw.length;i++){
  const token=raw[i],next=raw[i+1],afterNext=raw[i+2];let adapted=token;
  if(token===tokenIds.WINDOW)adapted=identifier(next)&&afterNext===tokenIds.AS?token:id;
  else if(token===tokenIds.OVER)adapted=previous===tokenIds.RP&&(next===tokenIds.LP||identifier(next))?token:id;
  else if(token===tokenIds.FILTER)adapted=previous===tokenIds.RP&&next===tokenIds.LP?token:id;
  out.push(adapted);previous=adapted??-1;
 }
 return out;
}
function leaves(v:LemonValue<SqlToken>|undefined):SqlToken[]{
 const out:SqlToken[]=[],stack=v?[v]:[];
 while(stack.length){const node=stack.pop()!;if(node.kind==="terminal"){if(node.value)out.push(node.value);}else {const children=node.syntaxChildren??node.children;for(let i=children.length-1;i>=0;i--)stack.push(children[i]!);}}
 return out;
}
function exactSource(tokens:readonly SqlToken[],sqlBytes:Uint8Array):string|undefined{const first=tokens[0],last=tokens.at(-1);return first&&last?new TextDecoder().decode(sqlBytes.subarray(first.startByte,last.endByte)):undefined;}
/** build.c sqlite3AddColumn dequotes the complete type span before storing
 * metadata or calling AffinityType. util.c sqlite3Dequote stops at the first
 * undoubled closing quote; it does not reconstruct or normalize type tokens. */
function declaredTypeSource(tokens:readonly SqlToken[],sqlBytes:Uint8Array):string|null{
 const source=exactSource(tokens,sqlBytes);if(source===undefined)return null;
 const canonical=(value:string)=>["ANY","BLOB","INT","INTEGER","REAL","TEXT"].find(type=>type.toLowerCase()===value.toLowerCase())??value;
 const first=source[0];if(!first||!['"',"'",'`','['].includes(first))return canonical(source);
 const quote=first==='['?']':first;let result='';
 for(let i=1;i<source.length;i++){
  if(source[i]===quote){if(source[i+1]!==quote)break;i++;}
  result+=source[i];
 }
 return canonical(result);
}
function find(v:LemonValue<SqlToken>|undefined,p:(s:string)=>boolean):LemonValue<SqlToken>|undefined{
 const stack=v?[v]:[];while(stack.length){const node=stack.pop()!;if(node.kind!=="reduction")continue;if(p(node.signature))return node;for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]!);}
}
function findAll(v:LemonValue<SqlToken>|undefined,p:(s:string)=>boolean,out:LemonValue<SqlToken>[]=[]):LemonValue<SqlToken>[] {
 const stack=v?[v]:[];while(stack.length){const node=stack.pop()!;if(node.kind!=="reduction")continue;if(p(node.signature))out.push(node);for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]!);}return out;
}
function direct(v:LemonValue<SqlToken>,prefix:string):LemonValue<SqlToken>|undefined{if(v.kind==="terminal")return;for(const child of v.children)if(child.kind==="reduction"&&child.signature.startsWith(prefix))return child;}
function sqlIdentifier(token:SqlToken|undefined):string{if(!token)throw new SqlParseError("generated schema name is missing");const value=token.text;if(value[0]==="["&&value.at(-1)==="]")return value.slice(1,-1);if((value[0]==='"'||value[0]==="`")&&value.at(-1)===value[0])return value.slice(1,-1).replaceAll(value[0]+value[0],value[0]);return value;}
// parse.y DEFAULT owns the TK_SPAN passed to build.c sqlite3AddDefaultValue.
// Parentheses delimit the span but interior whitespace/comments are preserved.
function defaultSpan(constraint:LemonValue<SqlToken>,bytes:Uint8Array):string{
 const tokens=leaves(constraint).slice(1),first=tokens[0]!,last=tokens.at(-1)!;
 const parenthesized=first.text==="("&&last.text===")";
 return new TextDecoder().decode(bytes.subarray(parenthesized?first.endByte:first.startByte,parenthesized?last.startByte:last.endByte)).replace(/^[ \t\r\n\f]+|[ \t\r\n\f]+$/g, "");
}
function ddlColumns(root:LemonValue<SqlToken>,sqlBytes:Uint8Array):readonly SchemaColumnDeclaration[]{
 const entries=findAll(root,s=>s.startsWith("columnlist ::=")&&s.includes("columnname carglist")).map(declaration=>{
  const column=direct(declaration,"columnname ::="),args=direct(declaration,"carglist ::=");if(!column||!args)throw new SqlParseError("generated column action is incomplete");
  const nameNode=direct(column,"nm ::="),typeNode=direct(column,"typetoken ::="),nameToken=leaves(nameNode)[0],rawTypeTokens=leaves(typeNode),generatedAt=rawTypeTokens.findIndex(token=>token.text.toUpperCase()==="GENERATED"),typeTokens=generatedAt<0?rawTypeTokens:rawTypeTokens.slice(0,generatedAt),constraints=findAll(args,s=>s.startsWith("ccons ::="));
  const expression=(prefix:string):ExprNode|null=>{const constraint=constraints.find(c=>c.kind==="reduction"&&c.signature.startsWith(prefix));if(!constraint)return null;const expr=find(constraint,s=>s.startsWith("expr ::="));if(expr){const tokens=leaves(expr);return{kind:"tokens",tokens,reduction:expr,sourceText:prefix==="ccons ::= DEFAULT"?defaultSpan(constraint,sqlBytes):exactSource(tokens,sqlBytes)!};}const tokens=leaves(constraint).slice(1);if(tokens[0]?.text==="("&&tokens.at(-1)?.text===")")tokens.splice(tokens.length-1,1),tokens.splice(0,1);if(!tokens.length)throw new SqlParseError("generated column expression is missing");return{kind:"tokens",tokens,sourceText:prefix==="ccons ::= DEFAULT"?defaultSpan(constraint,sqlBytes):exactSource(tokens,sqlBytes)!};};
  const has=(prefix:string)=>constraints.some(c=>c.kind==="reduction"&&c.signature.startsWith(prefix));
  const collate=constraints.find(c=>c.kind==="reduction"&&c.signature.startsWith("ccons ::= COLLATE"));
  const generated=constraints.find(c=>c.kind==="reduction"&&(c.signature.startsWith("ccons ::= GENERATED")||c.signature.startsWith("ccons ::= AS generated")));
  const generatedWords=generated?leaves(generated).map(t=>t.text.toUpperCase()):[];
  return{offset:nameToken?.startByte??0,value:Object.freeze({name:sqlIdentifier(nameToken),declaredType:declaredTypeSource(typeTokens,sqlBytes),defaultExpr:expression("ccons ::= DEFAULT"),generatedExpr:expression("ccons ::= GENERATED")??expression("ccons ::= AS generated"),notNull:has("ccons ::= NOT NULL"),primaryKey:has("ccons ::= PRIMARY KEY"),primaryKeyDescending:constraints.some(c=>c.kind==="reduction"&&c.signature.startsWith("ccons ::= PRIMARY KEY")&&leaves(c).some(t=>t.text.toUpperCase()==="DESC")),unique:has("ccons ::= UNIQUE"),collation:collate?sqlIdentifier(leaves(collate)[1]):null,generatedStorage:generated?(generatedWords.includes("STORED")?"stored":"virtual"):null})};
 });
 return Object.freeze(entries.sort((a,b)=>a.offset-b.offset).map(entry=>entry.value));
}
function selectListItems(root:LemonValue<SqlToken>):LemonValue<SqlToken>[] {
 const out:LemonValue<SqlToken>[]=[],stack=[root];
 while(stack.length){const node=stack.pop()!;if(node.kind!=="reduction")continue;
  if(node!==root&&node.signature.startsWith("oneselect ::="))continue;
  if(node.signature==="selcollist ::= sclp scanpt expr scanpt as"||node.signature==="selcollist ::= sclp scanpt STAR"||node.signature==="selcollist ::= sclp scanpt nm DOT STAR")out.push(node);
  for(let i=node.children.length-1;i>=0;i--)stack.push(node.children[i]!);
 }return out;
}
function expressionList(node:LemonValue<SqlToken>):readonly ExprNode[]{
 const out:ExprNode[]=[],stack=node.kind==="reduction"?[...node.children].reverse():[];
 while(stack.length){const child=stack.pop()!;if(child.kind!=="reduction")continue;
  if(child.signature.startsWith("nexprlist ::=")){for(let i=child.children.length-1;i>=0;i--)stack.push(child.children[i]!);}
  else if(child.signature.startsWith("expr ::=")||child.signature.startsWith("term ::="))out.push({kind:"tokens",tokens:leaves(child),reduction:child});
 }return Object.freeze(out);
}
const noJoin:JoinFlags=Object.freeze({inner:true,cross:false,natural:false,left:false,right:false,outer:false,error:false});
function joinFlags(node:LemonValue<SqlToken>|undefined):JoinFlags{const words=leaves(node).map(t=>t.text.toUpperCase()),names=words.filter(w=>w!=="JOIN"&&w!==",");return Object.freeze({inner:words.includes(",")||names.length===0||names.includes("INNER"),cross:names.includes("CROSS"),natural:names.includes("NATURAL"),left:names.includes("LEFT")||names.includes("FULL"),right:names.includes("RIGHT")||names.includes("FULL"),outer:names.includes("OUTER"),error:names.some(w=>!["INNER","CROSS","NATURAL","LEFT","RIGHT","FULL","OUTER"].includes(w))});}
function frozenSource(items:readonly SourceItem[],tokens:readonly SqlToken[],flattenedDerived?:FlattenedDerived,derived?:DerivedSource,derivedSources:readonly DerivedSource[]=[]):SourceList{const out=[...tokens] as SqlToken[]&{items:readonly SourceItem[];tokens:readonly SqlToken[];flattenedDerived?:FlattenedDerived;derived?:DerivedSource;derivedSources?:readonly DerivedSource[]};Object.defineProperties(out,{items:{value:Object.freeze([...items]),enumerable:true},tokens:{value:Object.freeze([...tokens]),enumerable:true},...(flattenedDerived?{flattenedDerived:{value:flattenedDerived,enumerable:true}}:{}),...(derived?{derived:{value:derived,enumerable:true}}:{}),...(derivedSources.length?{derivedSources:{value:Object.freeze([...derivedSources]),enumerable:true}}:{})});return Object.freeze(out);}
// Inspect this SrcList only, not joins in child SELECTs or ON expressions.
function hasJoinExportDomain(node:LemonValue<SqlToken>|undefined):boolean {
 if(!node)return false;
 const prefix=direct(node,'stl_prefix ::=');
 const join=prefix&&direct(prefix,'joinop ::=');
 const clause=direct(node,'on_using ::=');
 return !!(join&&joinFlags(join).natural||clause&&direct(clause,'idlist ::=')||prefix&&hasJoinExportDomain(direct(prefix,'seltablist ::=')));
}
function shiftSourceJoinFlags(items:readonly SourceItem[]):readonly SourceItem[]{
 const rightmost=items.reduce((n,item,i)=>item.joinFromLeft.right?i:n,-1);
 return rightmost<0?items:items.map((item,i)=>i<rightmost&&!item.leftOfRightJoin?Object.freeze({...item,leftOfRightJoin:true}):item);
}
/** Translation of parse.y stl_prefix/seltablist semantic actions and sqlite3SrcListShiftJoinType(). */
function sourceList(node:LemonValue<SqlToken>|undefined,preserveExports=hasJoinExportDomain(node)):SourceList{
 if(!node)return frozenSource([],[]);
 // select.c:flattenSubquery case 1. Admit only a deliberately small safe
 // single-source projection. Retaining the generated Select semantic avoids
 // reparsing SQL; every other shape continues to reject atomically.
 // parse.y gives a derived SrcItem only the Select that is an immediate
 // child of seltablist ::= stl_prefix LP select RP as on_using. A SELECT
 // inside ON, a table-function argument, or an earlier prefix belongs to
 // its expression/previous SrcItem, never to this source's pSelect.
 const nested=direct(node,"select ::=");
 if(nested){
  const select=nested.kind==="reduction"?nested.semantic as SelectNode|undefined:undefined;
  const ownAs=direct(node,"as ::="),aliases=leaves(ownAs);
  const projected=select?.result.map(expr=>expr.alias??(expr.tokens.length===1&&["id","keyword"].includes(expr.tokens[0]!.kind)?sqlIdentifier(expr.tokens[0]):null));
  // flattenSubquery restrictions represented by this parser permit a simple
  // projection over one or more ordinary FROM terms.  Do not require a single
  // inner term: that incorrectly rejects the pinned aggregate-over-derived-join
  // route even though flattening only splices the inner SrcList into the parent.
  // An expression or renamed projection is not an identity SrcList splice,
  // even without an outer alias or with several inner sources. Retain its
  // EList for select.c:substExpr lowering; otherwise outer WHERE reads the
  // underlying columns instead of the projected expression (join8-3030).
  const directProjection=!!select&&select.result.every(expr=>expr.tokens.length===1&&["id","keyword"].includes(expr.tokens[0]!.kind)&&(!expr.alias||expr.alias===sqlIdentifier(expr.tokens[0]!)));
  // select.c:flattenSubquery restriction (25): window SELECTs retain their
  // generated Select owner and are consumed through a subquery destination.
  const hasWindow=!!select&&select.result.some(expr=>{const visit=(part:LemonValue<SqlToken>):boolean=>part.kind==='reduction'&&(part.signature.startsWith('over_clause ::= OVER')||part.children.some(visit));return !!expr.reduction&&visit(expr.reduction)});
  // Upstream resolves the generated Select while its pWith frame is pushed,
  // before flattenSubquery can splice its SrcList. This parser otherwise
  // flattens eagerly, so retain WITH owners until lowerOrdinaryCtes() performs
  // the equivalent innermost-first searchWith resolution.
  const safe=!!select&&!select.with&&!hasWindow&&aliases.length<=1&&select.arms.length===1&&select.from.items.length>0&&!select.hasDistinct&&!select.hasGroupBy&&!select.hasHaving&&!select.hasOrderBy&&!select.hasLimit&&!select.hasCompound&&!select.hasValues&&!select.hasSubquery&&projected?.every((name):name is string=>name!==null)&&directProjection&&(!aliases.length||select.from.items.length===1&&directProjection);
  if(!safe||preserveExports){
   // parse.y's SrcItem owns the generated Select when flattenSubquery is
   // ineligible. Preserve it for sqlite3Select's materialization destination.
   const prefix=direct(node,"stl_prefix ::="),priorNode=prefix?direct(prefix,"seltablist ::="):undefined;
   if(!select)throw new SqlUnsupportedError("this FROM subquery shape is not implemented");
   const prior=priorNode?sourceList(priorNode,preserveExports):frozenSource([],[]),alias=aliases.length?sqlIdentifier(aliases.at(-1)):null,name=alias??"(subquery)",preceding=direct(prefix!,"joinop ::="),onUsing=direct(node,"on_using ::="),onExpr=onUsing?direct(onUsing,"expr ::="):undefined,idlist=onUsing?direct(onUsing,"idlist ::="):undefined,using=idlist?Object.freeze(leaves(idlist).filter(t=>t.text!==",").map(sqlIdentifier)):null;
   const item:SourceItem=Object.freeze({databaseName:null,tableName:name,arguments:null,alias,indexedBy:null,notIndexed:false,on:onExpr?Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(onExpr)),reduction:onExpr} as ExprNode):null,using,joinFromLeft:joinFlags(preceding),leftOfRightJoin:false,cursorId:null,table:null});
   const items=Object.freeze([...prior.items,item]);
   const derived=Object.freeze({index:items.length-1,select,alias});
   return frozenSource(shiftSourceJoinFlags(items),leaves(node),undefined,derived,[...(prior.derivedSources??(prior.derived?[prior.derived]:[])),derived]);
  }
  const flattenedItems=aliases.length===1?select.from.items.map((item,index)=>index===0?Object.freeze({...item,alias:sqlIdentifier(aliases[0])}):item):select.from.items;
  return frozenSource(flattenedItems,leaves(node),Object.freeze({select}));
 }
 const items:SourceItem[]=[];let retained:SourceList|undefined;
 const append=(list:LemonValue<SqlToken>):void=>{const prefix=direct(list,"stl_prefix ::=");if(prefix?.kind==="reduction"&&prefix.signature!=="stl_prefix ::="){const prior=direct(prefix,"seltablist ::=");if(prior){retained=sourceList(prior,preserveExports);items.push(...retained.items);}}const reductions=list.kind==="reduction"?list.children.filter((c):c is LemonValue<SqlToken>&{kind:"reduction"}=>c.kind==="reduction"):[];const names=reductions.filter(c=>c.signature.startsWith("nm ::="));if(!names.length)throw new SqlParseError("generated FROM source name is missing");const first=sqlIdentifier(leaves(names[0])[0]),dbnm=reductions.find(c=>c.signature.startsWith("dbnm ::=")),dbToken=leaves(dbnm).find(t=>t.text!=="."),as=reductions.find(c=>c.signature.startsWith("as ::=")),asToken=leaves(as).find(t=>t.text.toUpperCase()!=="AS"),indexed=reductions.find(c=>c.signature.startsWith("indexed_by ::=")),indexedTokens=leaves(indexed),notIndexed=indexedTokens.some(t=>t.text.toUpperCase()==="NOT"),onUsing=reductions.find(c=>c.signature.startsWith("on_using ::=")),onExpr=onUsing?direct(onUsing,"expr ::="):undefined,idlist=onUsing?direct(onUsing,"idlist ::="):undefined,preceding=prefix?direct(prefix,"joinop ::="):undefined;const using=idlist?Object.freeze(leaves(idlist).filter(t=>t.text!==",").map(sqlIdentifier)):null;const argumentsNode=reductions.find(c=>c.signature.startsWith("exprlist ::=")),argumentsList=argumentsNode?expressionList(argumentsNode):null;items.push(Object.freeze({databaseName:dbToken?first:null,tableName:dbToken?sqlIdentifier(dbToken):first,arguments:argumentsList,alias:asToken?sqlIdentifier(asToken):null,indexedBy:indexedTokens.length&&!notIndexed?sqlIdentifier(indexedTokens.at(-1)):null,notIndexed,on:onExpr?Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(onExpr)),reduction:onExpr} as ExprNode):null,using,joinFromLeft:items.length?joinFlags(preceding):noJoin,leftOfRightJoin:false,cursorId:null,table:null}));};append(node);const shifted=shiftSourceJoinFlags(items);return frozenSource(shifted,leaves(node),undefined,retained?.derived,retained?.derivedSources);
}
function armAction(one:LemonValue<SqlToken>,operatorFromPrior:CompoundOperator|null,sqlBytes:Uint8Array):Omit<SelectArm,"prior"|"next">{
 const from=direct(one,"from ::="),fromList=from?find(from,s=>s.startsWith("seltablist ::=")):undefined,where=direct(one,"where_opt ::=");
 const result=selectListItems(one).map(item=>{if(item.kind!=="reduction")throw new SqlParseError("generated result expression is missing");const expr=item.signature.endsWith("expr scanpt as")?item.children[2]:undefined;const tokens=expr?leaves(expr):item.children.slice(2).flatMap(leaves);if(!tokens.length)throw new SqlParseError("generated result expression is missing");const asNode=expr?item.children[4]:undefined,asTokens=leaves(asNode);const alias=asTokens.length?sqlIdentifier(asTokens.at(-1)):undefined;return Object.freeze({kind:"tokens",tokens,...(expr?{reduction:expr}:{}),...(exactSource(tokens,sqlBytes)!==undefined?{sourceText:exactSource(tokens,sqlBytes)}:{}),...(alias!==undefined?{alias}:{})} as ExprNode);}).sort((a,b)=>(a.tokens[0]?.startByte??0)-(b.tokens[0]?.startByte??0));
 const hasDistinct=(()=>{const node=direct(one,"distinct ::=");return node?.kind==="reduction"&&node.signature==="distinct ::= DISTINCT";})();
 const present=(prefix:string,empty:string)=>{const node=direct(one,prefix);return node?.kind==="reduction"&&node.signature!==empty;};
 const expr=where?find(where,s=>s.startsWith("expr ::=")):undefined;
 const havingNode=direct(one,"having_opt ::="),havingExpr=havingNode?direct(havingNode,"expr ::="):undefined;
 const groupNode=direct(one,"groupby_opt ::="),groupList=groupNode?direct(groupNode,"nexprlist ::="):undefined,groupBy=groupList?expressionList(groupList):Object.freeze([] as ExprNode[]);
 return{groupBy,having:havingExpr?Object.freeze({kind:"tokens",tokens:leaves(havingExpr),reduction:havingExpr} as ExprNode):null,result:Object.freeze(result),from:sourceList(fromList),where:expr?Object.freeze({kind:"tokens",tokens:leaves(expr),reduction:expr} as ExprNode):null,hasDistinct,hasGroupBy:present("groupby_opt ::=","groupby_opt ::="),hasHaving:present("having_opt ::=","having_opt ::="),origin:"select",valuesRows:null,operatorFromPrior};
}
type ArmDraft=Omit<SelectArm,"prior"|"next">;

// insert.c:sqlite3MultiValues. A span of length >1 is one coroutine
// SrcItem. Its seed EList survives; subsequent rows only write its payload.
type ValuesSpan=Readonly<{start:number;end:number}>;
type ValuesDraft=Readonly<{rows:readonly (readonly ExprNode[])[];spans:readonly ValuesSpan[]}>;
export function preparedValuesSpans(arm:SelectArm):readonly ValuesSpan[] {
 return arm.valuesSpans??arm.valuesRows?.map((_,start)=>({start,end:start+1}))??[];
}
// insert.c prepares longer spans at reduction time. A late destination
// decision can omit projections only if the entire VALUES chain is linked;
// select.c multiSelectValues also bails out on a local window before emitting.
// A packed VALUES carrier is not a single SELECT even when its first EList
// contains a window. multiSelectValues declines before sqlite3WindowRewrite.
export function valuesHasLocalWindow(select:SelectNode):boolean {
 const rows=select.arms[0]?.valuesRows;
 return select.hasValues&&!select.hasCompound&&!!rows&&rows.length>1&&rows.some(row=>row.some(expr=>expr.reduction&&hasLocalWindow(expr.reduction)));
}

export function hasLinkedValuesRows(select:SelectNode):boolean {
 const arm=select.arms[0];
 return select.hasValues&&!select.hasCompound&&!select.hasOrderBy&&!select.limit&&!select.offset&&
   select.arms.length===1&&arm?.origin==='values'&&!arm.from.items.length&&!!arm.valuesRows&&
   arm.valuesRows.length>1&&preparedValuesSpans(arm).every(({start,end})=>end===start+1)&&
   !arm.valuesRows.some(row=>row.some(expr=>expr.reduction&&hasLocalWindow(expr.reduction)));
}

// pWin belongs to the local SELECT, including an IN expression's left operand.
export function hasLocalWindow(node:LemonValue<SqlToken>):boolean {
 if(node.kind!=='reduction'||node.signature==='expr ::= LP select RP'||node.signature==='expr ::= EXISTS LP select RP')return false;
 if(node.signature==='expr ::= expr in_op LP select RP'){
  const left=node.children.find(child=>child.kind==='reduction'&&child.signature.startsWith('expr ::='));
  return left!==undefined&&hasLocalWindow(left);
 }
 return node.signature.startsWith('over_clause ::= OVER')||node.children.some(hasLocalWindow);
}

type ParseContext={hasWith:boolean;schemaInit:boolean};
function expressionReduction(child:LemonValue<SqlToken>):boolean {
 return child.kind==='reduction'&&/^(expr|term) ::=/.test(child.signature);
}
function constantFunction(spelling:string,argc:number):boolean {
 const name=spelling.toLowerCase();
 const def=builtinFunction(name==='glob'?'like':name);
 return !!def&&builtinFunctionAccepts(def,argc)&&def.flags.some(f=>f==='constant'||f==='slow-changing'||f==='unlikely'||f==='like');
}
// SQLite mode 1 permits parameters but aborts at SELECTs. Publish edits
// even when a later child aborts; only visited edges are converted.
type ParseConstant = {readonly node:LemonValue<SqlToken>;readonly constant:boolean};
function vectorReduction(node:LemonValue<SqlToken>):boolean {
 while(node.kind==='reduction'&&node.signature==='expr ::= LP expr RP')node=node.children[1]!;
 return node.kind==='reduction'&&node.signature==='expr ::= LP nexprlist COMMA expr RP';
}

// expr.c mode 1: abort stops the walk without undoing conversions. Follow
// semantic children, not the original syntax of rewritten operands.
function walkParseConstant(node:LemonValue<SqlToken>):ParseConstant {
 if(node.kind==='terminal')return {node,constant:true};
 const sig=node.signature;
 if(sig.startsWith('select ::=')||sig.startsWith('expr ::= nm DOT')||sig.startsWith('expr ::= RAISE'))return {node,constant:false};
 if(sig==='expr ::= ID|INDEXED|JOIN_KW'||sig==='term ::= CTIME_KW'){
  const spelling=leaves(node)[0]!.text.toLowerCase();
  if(spelling==='true'||spelling==='false')return {node:{...node,signature:parsedTruthSignature},constant:true};
  return {node,constant:/^current_(time|date|timestamp)$/.test(spelling)&&constantFunction(spelling,0)};
 }
 // Table-IN and vector-list IN visit the left edge before the SELECT abort.
 const selectRhs=sig.startsWith('expr ::= expr in_op nm ')||sig==='expr ::= expr in_op LP exprlist RP'&&vectorReduction(node.children[0]!);
 const children=node.children,like=sig.startsWith('expr ::= expr likeop ');
 const order=selectRhs?[0]:like?[2,0,4].filter(i=>i<children.length):children.keys();
 const call=sig.startsWith('expr ::= ID|INDEXED|JOIN_KW LP ');
 let changed:LemonValue<SqlToken>[]|undefined;
 const result=(constant:boolean):ParseConstant=>({node:changed?{...node,children:changed}:node,constant});
 for(const i of order){
  const child=children[i]!;
  if(child.kind!=='reduction')continue;
  if(call&&!child.signature.startsWith('exprlist ::='))continue;
  if(!/^(expr|term|select|exprlist|nexprlist|case_operand|case_exprlist|case_else) ::=/.test(child.signature))continue;
  const walked=walkParseConstant(child);
  if(walked.node!==child)(changed??=[...children])[i]=walked.node;
  if(!walked.constant)return result(false);
 }
 if(selectRhs)return result(false);
 // exprNodeIsConstantFunction walks arguments before checking registration.
 if(call){
  const args=direct(node,'exprlist ::='),list=args&&direct(args,'nexprlist ::=');
  const name=sqlIdentifier(leaves(children[0])[0]).toLowerCase(),arity=list?expressionList(list).length:0;
  return result(!sig.endsWith(' filter_over')&&!sig.includes(' ORDER BY ')&&
   !(arity===1&&(name==='min'||name==='max'))&&constantFunction(name,arity));
 }
 if(like)return result(constantFunction(leaves(direct(node,'likeop ::=')).at(-1)!.text,children.filter(expressionReduction).length));
 if(sig==='expr ::= expr PTR expr')return result(constantFunction('json_arrow_sql',2));
 return result(true);
}

function walkValuesRow(row:readonly ExprNode[]):{row:readonly ExprNode[];constant:boolean} {
 let updated:ExprNode[]|undefined;
 for(let i=0;i<row.length;i++){
  const expr=row[i]!,walked=walkParseConstant(expr.reduction!);
  if(walked.node!==expr.reduction)(updated??=[...row])[i]={...expr,reduction:walked.node};
  if(!walked.constant)return {row:updated?Object.freeze(updated):row,constant:false};
 }
 return {row:updated?Object.freeze(updated):row,constant:true};
}
function valuesHasAffinity(n:LemonValue<SqlToken>|undefined):boolean {
 while(n?.kind==='reduction'){
  const sig=n.signature;
  if(sig.startsWith('expr ::= CAST '))return true;
  if(sig==='expr ::= LP expr RP'||sig.startsWith('expr ::= expr COLLATE')){n=n.children.find(expressionReduction);continue;}
  const list=sig==='expr ::= LP nexprlist COMMA expr RP'?direct(n,'nexprlist ::='):undefined;
  if(list){n=expressionList(list)[0]?.reduction;continue;}
  return false;
 }
 return false;
}
type SelectSemantic={readonly arms:readonly ArmDraft[];readonly rightmost:LemonValue<SqlToken>};
function semanticOf<T>(child:LemonValue<SqlToken>|undefined,owner:string):T {if(child?.kind!=="reduction"||child.semantic===undefined)throw new SqlParseError(`generated ${owner} child semantic is missing`);return child.semantic as T;}
function linkedArms(drafts:readonly ArmDraft[]):readonly SelectArm[]{return Object.freeze(drafts.map((arm,i)=>Object.freeze({...arm,prior:i?i-1:null,next:i+1<drafts.length?i+1:null})));}
/** select.c:flattenSubquery moves the inner WHERE into the parent with AND. */
function andFlattenedPredicates(inner:ExprNode|null,outer:ExprNode|null):ExprNode|null{
 if(!inner)return outer;if(!outer)return inner;
 if(!inner.reduction||!outer.reduction)throw new SqlParseError("generated flattened predicate lost its reduction");
 const at=inner.tokens.at(-1)?.endByte??0,and:SqlToken=Object.freeze({kind:"keyword",text:"AND",startByte:at,endByte:at});
 const reduction:LemonValue<SqlToken>=Object.freeze({kind:"reduction",rule:-1,signature:"expr ::= expr AND expr",children:Object.freeze([inner.reduction,Object.freeze({kind:"terminal",tokenId:tokenIds.AND,value:and}),outer.reduction])});
 return Object.freeze({kind:"tokens",tokens:Object.freeze([...inner.tokens,and,...outer.tokens]),reduction});
}
/** Translation of parse.y frame_opt actions and window.c:sqlite3WindowAlloc(). */
export function windowFrame(window:LemonValue<SqlToken>|undefined):WindowFrameNode{
 const frame=window?direct(window,"frame_opt ::="):undefined;
 if(frame?.kind!=="reduction"||frame.signature==="frame_opt ::=")return Object.freeze({type:"range",start:Object.freeze({kind:"unbounded",expr:null}),end:Object.freeze({kind:"current",expr:null}),exclusion:null,implicit:true});
 const words=leaves(frame).map(token=>token.text.toUpperCase());
 const boundary=(prefix:string):WindowFrameBoundaryNode=>{
 const wrappers:{node:Extract<LemonValue<SqlToken>,{kind:"reduction"}>;words:string[]}[]=[];
 const collect=(node:LemonValue<SqlToken>):void=>{if(node.kind!=="reduction")return;if(node.signature.startsWith("frame_bound ::="))wrappers.push({node,words:leaves(node).map(token=>token.text.toUpperCase())});node.children.forEach(collect)};
 collect(frame);
 let bound:Extract<LemonValue<SqlToken>,{kind:"reduction"}>|undefined;
 const wrapper=find(frame,signature=>signature.startsWith(prefix));
 const candidate=wrapper?find(wrapper,signature=>signature.startsWith("frame_bound ::=")):undefined;
 if(candidate?.kind==="reduction")bound=candidate;
 else if(wrapper?.kind==="reduction")bound=wrapper;
 // Some generated reductions inline one/both wrappers. Positional fallback is
 // only valid after the source-specific frame_bound_s/e subtree was searched.
 if(!bound)bound=prefix.startsWith("frame_bound_e")?wrappers[1]?.node:wrappers[0]?.node;
 if(!bound)throw new SqlParseError("generated window frame boundary is missing");
  const boundWords=leaves(bound).map(token=>token.text.toUpperCase());
  const kind:WindowFrameBoundaryKind=boundWords.includes("UNBOUNDED")?"unbounded":boundWords.includes("PRECEDING")?"preceding":boundWords.includes("FOLLOWING")?"following":"current";
  const expression=bound.kind==="reduction"?bound.children.find(child=>child.kind==="reduction"&&(child.signature.startsWith("expr ::=")||child.signature.startsWith("term ::="))):undefined;
  const expr=expression&&expression.kind==="reduction"?Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(expression)),reduction:expression} as ExprNode):null;
  // window.c sqlite3WindowAlloc preserves offset kind/expression even for 0:
  // ROWS/GROUPS may yield equal frames, but countdown/delete ownership differs
  // from CURRENT and RANGE numeric affinity distinguishes nonnumeric keys.
  return Object.freeze({kind,expr});
 };
 const exclusion:WindowFrameExclusion=words.includes("TIES")?"ties":words.includes("GROUP")?"group":words.includes("OTHERS")?"no-others":words.includes("CURRENT")&&words.includes("EXCLUDE")?"current-row":null;
 const start=boundary("frame_bound_s ::=");
 const between=words.includes("BETWEEN");
 const end=between?boundary("frame_bound_e ::="):Object.freeze({kind:"current",expr:null} as WindowFrameBoundaryNode);
 // sqlite3WindowAlloc rejects boundary-type order before allocating Window;
 // zero offsets do not erase the type or bypass this diagnostic.
 if((start.kind==='current'&&end.kind==='preceding')||
    (start.kind==='following'&&(end.kind==='preceding'||end.kind==='current')))
   throw new SqlParseError('unsupported frame specification');
 return Object.freeze({type:words.includes("ROWS")?"rows":words.includes("GROUPS")?"groups":"range",start,end,exclusion,implicit:false});
}
/** parse.y sortlist / expr.c sqlite3ExprListSetSortOrder: flags belong to
 * the appended ExprList item, not to an aggregate-function owner subtree. */
export function sortTermsForWindow(node:LemonValue<SqlToken>):readonly OrderTermNode[]{
 const terms:OrderTermNode[]=[];
 const visit=(item:LemonValue<SqlToken>):void=>{
  if(item.kind!=="reduction")return;
  const prior=item.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("sortlist ::="));if(prior)visit(prior);
  const expr=item.children.find(c=>c.kind==="reduction"&&!c.signature.startsWith("sortlist ::=")&&!c.signature.startsWith("sortorder ::=")&&!c.signature.startsWith("nulls ::="));
  if(!expr||expr.kind!=="reduction")throw new SqlParseError("generated window ORDER BY expression is missing");
  const nullWords=leaves(direct(item,"nulls ::=")).map(t=>t.text.toUpperCase());
  terms.push(Object.freeze({expr:Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(expr)),reduction:expr}),descending:leaves(direct(item,"sortorder ::=")).some(t=>t.text.toUpperCase()==="DESC"),nulls:nullWords.includes("FIRST")?"first":nullWords.includes("LAST")?"last":null}));
 };visit(node);return Object.freeze(terms);
}
function selectAction(semantic:SelectSemantic,all:readonly SqlToken[],sqlBytes:Uint8Array,withModel:WithClause|null=null):SelectNode{
 const one=semantic.rightmost,arms=linkedArms(semantic.arms),hasValues=arms.some(arm=>arm.origin==="values");
 // parse.y accepts this only through error recovery. ORDER/LIMIT tokens before a
 // later compound arm are never owned by the rightmost oneselect and must not be
 // silently dropped into a partial-arm program.
 if(arms.length>1){
  const rightmost=arms.at(-1)!.result[0]!.tokens[0]!.startByte;
  // An ORDER/LIMIT owned by a parenthesized expression subquery in an earlier
  // result or a FROM SrcItem is not an arm-local compound clause. parse.y
  // retains those Select owners; only otherwise-unowned tokens recover.
  // parse.y WITH owns each CTE Select independently of the outer pPrior
  // chain. Their ORDER/LIMIT clauses cannot become misplaced outer clauses.
  const cteTokenStarts=(withModel?.ctes??[]).flatMap(cte=>cte.select.tokens.map(token=>token.startByte));
  const expressionTokenStarts=new Set([...cteTokenStarts,...arms.flatMap(arm=>[
    ...arm.result.flatMap(result=>result.tokens.map(token=>token.startByte)),
    ...(arm.from.derivedSources??(arm.from.derived?[arm.from.derived]:[])).flatMap(source=>source.select.tokens.map(token=>token.startByte)),
  ])]);
  const misplaced=all.find(t=>t.startByte<rightmost&&!expressionTokenStarts.has(t.startByte)&&(t.text.toUpperCase()==="ORDER"||t.text.toUpperCase()==="LIMIT"));
  if(misplaced)throw new SqlParseError(`${misplaced.text.toUpperCase()} BY clause should come after ${arms.at(-1)!.operatorFromPrior!.toUpperCase().replace("-"," ")} not before`);
 }
 const from=direct(one,"from ::="),fromList=from?find(from,s=>s.startsWith("seltablist ::=")):undefined,where=direct(one,"where_opt ::=");
 const result=selectListItems(one).map(item=>{if(item.kind!=="reduction")throw new SqlParseError("generated result expression is missing");const expr=item.signature.endsWith("expr scanpt as")?item.children[2]:undefined;const tokens=expr?leaves(expr):item.children.slice(2).flatMap(leaves);if(!tokens.length)throw new SqlParseError("generated result expression is missing");const asNode=expr?item.children[4]:undefined,asTokens=leaves(asNode);const alias=asTokens.length?sqlIdentifier(asTokens.at(-1)):undefined;return{kind:"tokens",tokens,...(expr?{reduction:expr}:{}),...(exactSource(tokens,sqlBytes)!==undefined?{sourceText:exactSource(tokens,sqlBytes)}:{}),...(alias===undefined?{}:{alias})} as ExprNode;}).sort((a,b)=>(a.tokens[0]?.startByte??0)-(b.tokens[0]?.startByte??0));
 const hasDistinct=(()=>{const node=direct(one,"distinct ::=");return node?.kind==="reduction"&&node.signature==="distinct ::= DISTINCT";})();
 const present=(prefix:string,empty:string)=>{const node=direct(one,prefix);return node?.kind==="reduction"&&node.signature!==empty;};
 const groupNode=direct(one,"groupby_opt ::="),groupList=groupNode?direct(groupNode,"nexprlist ::="):undefined,groupBy=groupList?expressionList(groupList):Object.freeze([] as ExprNode[]),havingNode=direct(one,"having_opt ::="),havingExpr=havingNode?direct(havingNode,"expr ::="):undefined;
 const windowClause=direct(one,"window_clause ::="),windowList=windowClause&&direct(windowClause,"windowdefn_list ::=");
 const windowDefinitions:WindowDefinitionNode[]=[];
 for(let link=windowList?semanticOf<WindowDefinitionLink>(windowList,"WINDOW list"):null;link;link=link.previous)windowDefinitions.push(link.definition);
 windowDefinitions.reverse();
 const windowNames=windowDefinitions.map(definition=>definition.name);
 const orderNode=direct(one,"orderby_opt ::="),sortList=orderNode?direct(orderNode,"sortlist ::="):undefined;
 // parse.y appends only this sortlist's direct items. Descendant SELECT
 // sortlists belong to their own NameContext, not the enclosing ORDER BY.
 const orderBy=sortList?sortTermsForWindow(sortList):[];
 const limitNode=direct(one,"limit_opt ::="),limitExprs=limitNode?.kind==="reduction"?limitNode.children.filter(c=>c.kind==="reduction"):[];
 let limit:ExprNode|null=null,offset:ExprNode|null=null;if(limitExprs.length){const comma=limitNode?.kind==="reduction"&&limitNode.signature==="limit_opt ::= LIMIT expr COMMA expr";const first={kind:"tokens",tokens:leaves(limitExprs[0]!),reduction:limitExprs[0]!} as ExprNode,second=limitExprs[1]?{kind:"tokens",tokens:leaves(limitExprs[1]),reduction:limitExprs[1]} as ExprNode:null;if(comma){offset=first;limit=second}else{limit=first;offset=second}}
 const left=arms[0]!;
 const outerWhere:(ExprNode|null)=(()=>{const expr=where?find(where,s=>s.startsWith("expr ::=")):undefined;return expr?{kind:"tokens",tokens:leaves(expr),reduction:expr}:null;})();
 const flattened=left.from.flattenedDerived;
 // flattenSubquery case 1 splices the inner SrcList and combines predicates;
 // preserving both reductions keeps ordinary expression lowering as the owner.
 const effectiveFrom=flattened?frozenSource(flattened.select.from.items,left.from.tokens,flattened):left.from,effectiveWhere=flattened?andFlattenedPredicates(flattened.select.where,outerWhere):outerWhere;
 // flattenSubquery substitutes the subquery result expressions for a parent
 // wildcard. Keeping the underlying table wildcard would expose source order
 // instead of the derived table's ordered projection (for example c,b).
 const parentStar=left.result.length===1&&left.result[0]!.tokens.length===1&&left.result[0]!.tokens[0]!.text==="*";
 const effectiveResult=flattened&&parentStar?flattened.select.result:left.result;
 return{kind:"select",result:effectiveResult,from:effectiveFrom,where:effectiveWhere,groupBy,having:havingExpr?{kind:"tokens",tokens:leaves(havingExpr),reduction:havingExpr}:null,orderBy:Object.freeze(orderBy),windowNames:Object.freeze(windowNames),windowDefinitions:Object.freeze(windowDefinitions),limit,offset,hasDistinct,hasGroupBy:present("groupby_opt ::=","groupby_opt ::="),hasHaving:present("having_opt ::=","having_opt ::="),hasOrderBy:present("orderby_opt ::=","orderby_opt ::="),hasLimit:present("limit_opt ::=","limit_opt ::="),hasCompound:arms.length>1,hasValues,hasSubquery:!flattened&&findAll(one,s=>s==="seltablist ::= stl_prefix LP select RP as on_using"||s==="expr ::= LP select RP"||s==="expr ::= expr in_op LP select RP"||s==="expr ::= EXISTS LP select RP").length>0,with:withModel,arms,tokens:all};
}
function schemaName(node:LemonValue<SqlToken>|undefined):string|null{const token=leaves(node)[0];return token?sqlIdentifier(token):null;}
function ddlAction(root:LemonValue<SqlToken>,all:readonly SqlToken[],sqlBytes:Uint8Array):SchemaDdlNode|undefined{
 const candidates=[["TABLE","create_table ::="],["INDEX","cmd ::= createkw uniqueflag INDEX"],["VIEW","cmd ::= createkw temp VIEW"],["TRIGGER","cmd ::= createkw trigger_decl"]] as const;const matched=candidates.map(([kind,prefix])=>({kind,ddl:find(root,s=>s.startsWith(prefix))})).find(x=>x.ddl);if(!matched)return;const kindWord=matched.kind,ddl=matched.ddl!;
 const words=all.map(t=>t.text.toUpperCase()),options=findAll(root,s=>s.startsWith("table_option ::="));
 const sortlist=kindWord==="INDEX"?find(ddl,s=>s.startsWith("sortlist ::=")):undefined;
 const indexTerms=sortlist?findAll(sortlist,s=>s.startsWith("sortlist ::=")).map(item=>{const expr=direct(item,"expr ::=");if(!expr)throw new SqlParseError("generated index expression is missing");const exprTokens=leaves(expr),collateAt=exprTokens.findIndex(t=>t.text.toUpperCase()==="COLLATE"),nullWords=leaves(direct(item,"nulls ::=")).map(t=>t.text.toUpperCase());return Object.freeze({expr:{kind:"tokens",tokens:collateAt<0?exprTokens:exprTokens.slice(0,collateAt),reduction:expr} as ExprNode,descending:leaves(direct(item,"sortorder ::=")).some(t=>t.text.toUpperCase()==="DESC"),collation:collateAt<0?null:sqlIdentifier(exprTokens[collateAt+1]),nulls:nullWords.includes("FIRST")?"first":nullWords.includes("LAST")?"last":null});}).sort((a,b)=>(a.expr.tokens[0]?.startByte??0)-(b.expr.tokens[0]?.startByte??0)):[];
 const names=ddl.kind==="reduction"?ddl.children.filter(c=>c.kind==="reduction"&&c.signature.startsWith("nm ::=")):[];
 const viewList=kindWord==="VIEW"?find(ddl,s=>s.startsWith("eidlist_opt ::= LP eidlist RP")):undefined;
 const viewColumns=viewList?findAll(viewList,s=>s.startsWith("eidlist ::=")).flatMap(item=>{const own=direct(item,"nm ::=");return own?[sqlIdentifier(leaves(own)[0])]:[]}).reverse():[];
 const selected=kindWord==="VIEW"?find(ddl,s=>s.startsWith("select ::=")):undefined,tableArgs=kindWord==="TABLE"?find(root,s=>s.startsWith("create_table_args ::= AS select")):undefined,tableSelected=tableArgs?find(tableArgs,s=>s.startsWith("select ::=")):undefined;
 const where=kindWord==="INDEX"?find(ddl,s=>s.startsWith("where_opt ::= WHERE")):undefined,whereExpr=where?find(where,s=>s.startsWith("expr ::=")):undefined;
 const tablePrimary=find(root,s=>s.startsWith("tcons ::= PRIMARY KEY")),primaryKey=tablePrimary?findAll(tablePrimary,s=>s.startsWith("sortlist ::=")).map(x=>direct(x,"expr ::=")).filter((x):x is LemonValue<SqlToken>=>!!x).map(x=>sqlIdentifier(leaves(x)[0])).reverse():[];
 const primaryKeyTerms=tablePrimary?findAll(find(tablePrimary,s=>s.startsWith("sortlist ::="))!,s=>s.startsWith("sortlist ::=")).map(item=>{const expr=direct(item,"expr ::=");if(!expr)throw new SqlParseError("generated PRIMARY KEY term is missing");const exprTokens=leaves(expr),collateAt=exprTokens.findIndex(t=>t.text.toUpperCase()==="COLLATE"),nullWords=leaves(direct(item,"nulls ::=")).map(t=>t.text.toUpperCase());return Object.freeze({expr:{kind:"tokens",tokens:collateAt<0?exprTokens:exprTokens.slice(0,collateAt),reduction:expr} as ExprNode,descending:leaves(direct(item,"sortorder ::=")).some(t=>t.text.toUpperCase()==="DESC"),collation:collateAt<0?null:sqlIdentifier(exprTokens[collateAt+1]),nulls:nullWords.includes("FIRST")?"first":nullWords.includes("LAST")?"last":null});}).sort((a,b)=>(a.expr.tokens[0]?.startByte??0)-(b.expr.tokens[0]?.startByte??0)):[];
 const tableUniqueTerms=findAll(root,s=>s.startsWith("tcons ::= UNIQUE")).map(constraint=>{const list=find(constraint,s=>s.startsWith("sortlist ::="));if(!list)return Object.freeze([] as SchemaIndexTermDeclaration[]);return Object.freeze(findAll(list,s=>s.startsWith("sortlist ::=")).map(item=>{const expr=direct(item,"expr ::=");if(!expr)throw new SqlParseError("generated UNIQUE term is missing");const exprTokens=leaves(expr),collateAt=exprTokens.findIndex(t=>t.text.toUpperCase()==="COLLATE"),nullWords=leaves(direct(item,"nulls ::=")).map(t=>t.text.toUpperCase());return Object.freeze({expr:{kind:"tokens",tokens:collateAt<0?exprTokens:exprTokens.slice(0,collateAt),reduction:expr} as ExprNode,descending:leaves(direct(item,"sortorder ::=")).some(t=>t.text.toUpperCase()==="DESC"),collation:collateAt<0?null:sqlIdentifier(exprTokens[collateAt+1]),nulls:nullWords.includes("FIRST")?"first":nullWords.includes("LAST")?"last":null});}).sort((a,b)=>(a.expr.tokens[0]?.startByte??0)-(b.expr.tokens[0]?.startByte??0)));});
 const implicitConstraints=findAll(root,s=>s.startsWith("ccons ::= PRIMARY KEY")||s.startsWith("ccons ::= UNIQUE")||s.startsWith("tcons ::= PRIMARY KEY")||s.startsWith("tcons ::= UNIQUE")).map(constraint=>{
  const tokens=leaves(constraint),primary=constraint.kind==="reduction"&&constraint.signature.includes("PRIMARY KEY");
  const inline=constraint.kind==="reduction"&&constraint.signature.startsWith("ccons");
  let terms:readonly SchemaIndexTermDeclaration[];
  if(inline){const declaration=findAll(root,s=>s.startsWith("columnlist ::=")&&s.includes("columnname carglist")).find(node=>leaves(direct(node,"carglist ::=")).some(token=>token===tokens[0]));const name=declaration?leaves(direct(direct(declaration,"columnname ::=")!,"nm ::="))[0]:undefined;if(!name)throw new SqlParseError("implicit constraint column missing");terms=Object.freeze([{expr:{kind:"tokens",tokens:[name]} as ExprNode,descending:primary&&tokens.some(t=>t.text.toUpperCase()==="DESC"),collation:null,nulls:null}]);}
  else {terms=primary?primaryKeyTerms:tableUniqueTerms.find(group=>group.every(term=>tokens.includes(term.expr.tokens[0]!)))??[];}
  const onError=leaves(find(constraint,s=>s.startsWith("onconf ::="))).map(token=>token.text.toLowerCase()).find(word=>["rollback","abort","fail","ignore","replace"].includes(word))??"default";
  return {onError,position:tokens[0]?.startByte??0,primary,terms};
 }).sort((a,b)=>a.position-b.position).map(({primary,terms,onError})=>Object.freeze({primary,terms,onError}));

 const columnDeclarations=findAll(root,s=>s.startsWith("columnlist ::=")&&s.includes("columnname carglist")).map(node=>{const column=direct(node,"columnname ::="),name=column?sqlIdentifier(leaves(direct(column,"nm ::="))[0]):null,tokens=leaves(node);return{name,start:tokens[0]?.startByte??0,end:tokens.at(-1)?.endByte??0};}).filter((x):x is {name:string;start:number;end:number}=>x.name!==null);
 const containingColumn=(node:LemonValue<SqlToken>)=>{if(node.kind!=="reduction")return null;for(const declaration of findAll(root,s=>s.startsWith("columnlist ::=")&&s.includes("columnname carglist"))){const args=direct(declaration,"carglist ::=");if(args&&find(args,s=>s===node.signature)===node){const column=direct(declaration,"columnname ::=");return column?sqlIdentifier(leaves(direct(column,"nm ::="))[0]):null;}}return null;};
 const listNames=(node:LemonValue<SqlToken>|undefined):readonly string[]=>node?Object.freeze(findAll(node,s=>s.startsWith("eidlist ::=")).flatMap(item=>{const own=direct(item,"nm ::=");return own?[{name:sqlIdentifier(leaves(own)[0]),at:leaves(own)[0]?.startByte??0}]:[]}).sort((a,b)=>a.at-b.at).map(item=>item.name)):Object.freeze([]);
 const constraintName=(node:LemonValue<SqlToken>):string|null=>{const start=leaves(node)[0]?.startByte??0;const declarations=findAll(root,s=>s==="ccons ::= CONSTRAINT nm"||s==="tcons ::= CONSTRAINT nm").map(item=>({item,end:leaves(item).at(-1)?.endByte??0})).filter(item=>item.end<=start).sort((a,b)=>b.end-a.end);const prior=declarations[0];if(!prior)return null;const between=all.filter(token=>token.startByte>=prior.end&&token.endByte<=start);if(between.some(token=>token.text===","))return null;const name=direct(prior.item,"nm ::=");return name?sqlIdentifier(leaves(name)[0]):null;};
 const checks=kindWord==="TABLE"?findAll(root,s=>s.startsWith("ccons ::= CHECK")||s.startsWith("tcons ::= CHECK")).map(node=>{const expr=find(node,s=>s.startsWith("expr ::="));if(!expr)throw new SqlParseError("generated CHECK expression is missing");return Object.freeze({name:constraintName(node),columnName:containingColumn(node),expr:Object.freeze({kind:"tokens",tokens:Object.freeze(leaves(expr)),reduction:expr} as ExprNode),tokens:Object.freeze(leaves(node))});}).sort((a,b)=>(a.tokens[0]?.startByte??0)-(b.tokens[0]?.startByte??0)):[];
 const foreignKeyNodes=kindWord==="TABLE"?findAll(root,s=>s.startsWith("ccons ::= REFERENCES")||s.startsWith("tcons ::= FOREIGN KEY")):[];
 const columnForeignKeyDeferral=(node:LemonValue<SqlToken>):readonly SqlToken[]=>{const column=containingColumn(node),end=leaves(node).at(-1)?.endByte??0;if(!column)return Object.freeze([]);const prior=foreignKeyNodes.filter(candidate=>containingColumn(candidate)===column&&(leaves(candidate).at(-1)?.endByte??0)<end).sort((a,b)=>(leaves(b).at(-1)?.endByte??0)-(leaves(a).at(-1)?.endByte??0))[0];if(prior)return Object.freeze([]);const clause=findAll(root,s=>s.startsWith("ccons ::= defer_subclause")).filter(candidate=>containingColumn(candidate)===column&&(leaves(candidate)[0]?.startByte??-1)>=end).sort((a,b)=>(leaves(a)[0]?.startByte??0)-(leaves(b)[0]?.startByte??0))[0];if(!clause)return Object.freeze([]);const intervening=foreignKeyNodes.some(candidate=>containingColumn(candidate)===column&&(leaves(candidate)[0]?.startByte??0)>end&&(leaves(candidate)[0]?.startByte??0)<(leaves(clause)[0]?.startByte??0));return intervening?Object.freeze([]):Object.freeze(leaves(clause));};
 const foreignKeys=foreignKeyNodes.map(node=>{const ownTokens=leaves(node),tableForm=node.kind==="reduction"&&node.signature.startsWith("tcons ::=");const tokens=tableForm?ownTokens:Object.freeze([...ownTokens,...columnForeignKeyDeferral(node)]);const names=findAll(node,s=>s.startsWith("nm ::="));const tableNode=tableForm?names.find(n=>(leaves(n)[0]?.startByte??0)>(tokens.find(t=>t.text.toUpperCase()==="REFERENCES")?.startByte??-1)):names[0];if(!tableNode)throw new SqlParseError("generated REFERENCES table is missing");const lists=findAll(node,s=>s.startsWith("eidlist ::=")).sort((a,b)=>(leaves(a)[0]?.startByte??0)-(leaves(b)[0]?.startByte??0));const referencesAt=tokens.find(t=>t.text.toUpperCase()==="REFERENCES")?.startByte??-1;const localList=lists.filter(list=>(leaves(list)[0]?.startByte??0)<referencesAt).sort((a,b)=>leaves(b).length-leaves(a).length)[0];const local=tableForm?listNames(localList):Object.freeze([containingColumn(node)!]);const referencedList=find(node,s=>s.startsWith("eidlist_opt ::= LP eidlist RP"));const words=tokens.map(t=>t.text.toUpperCase());const action=(kind:"DELETE"|"UPDATE"):ForeignKeyAction=>{const at=words.findIndex((word,index)=>word==="ON"&&words[index+1]===kind);if(at<0)return "no-action";const pair=words.slice(at+2,at+4).join(" ");if(pair==="SET NULL")return "set-null";if(pair==="SET DEFAULT")return "set-default";if(words[at+2]==="CASCADE")return "cascade";if(words[at+2]==="RESTRICT")return "restrict";return "no-action";};return Object.freeze({name:constraintName(node),columns:local,referencedTable:sqlIdentifier(leaves(tableNode)[0]),referencedColumns:referencedList?listNames(find(referencedList,s=>s.startsWith("eidlist ::="))):null,onDelete:action("DELETE"),onUpdate:action("UPDATE"),deferrable:words.some((word,index)=>word==="DEFERRABLE"&&words[index-1]!=="NOT"),initiallyDeferred:words.some((word,index)=>word==="DEFERRABLE"&&words[index-1]!=="NOT")&&words.some((word,index)=>word==="INITIALLY"&&words[index+1]==="DEFERRED"),tokens:Object.freeze(tokens)});}).sort((a,b)=>(a.tokens[0]?.startByte??0)-(b.tokens[0]?.startByte??0));
 const triggerDecl=kindWord==="TRIGGER"?find(ddl,s=>s.startsWith("trigger_decl ::=")):undefined;
 let trigger:SchemaTriggerDeclaration|null=null;
 if(triggerDecl){
  const nameNode=direct(triggerDecl,"nm ::="),target=direct(triggerDecl,"fullname ::="),event=direct(triggerDecl,"trigger_event ::="),time=direct(triggerDecl,"trigger_time ::="),whenNode=direct(triggerDecl,"when_clause ::="),whenExpr=whenNode?direct(whenNode,"expr ::="):undefined;
  const ids=event?find(event,s=>s.startsWith("idlist ::=")):undefined;
  const steps=findAll(ddl,s=>s.startsWith("trigger_cmd ::=")).sort((a,b)=>(leaves(a)[0]?.startByte??0)-(leaves(b)[0]?.startByte??0));
  const eventWord=leaves(event)[0]?.text.toLowerCase();
  if(!nameNode||!target||!eventWord||!["insert","update","delete"].includes(eventWord))throw new SqlParseError("generated trigger declaration is missing");
  const database=direct(triggerDecl,"dbnm ::="),databaseTokens=leaves(database),temporary=leaves(direct(triggerDecl,"temp ::=")).length!==0;
  trigger=Object.freeze({databaseName:databaseTokens.length?sqlIdentifier(leaves(nameNode)[0]!):null,temporary,name:databaseTokens.length?sqlIdentifier(databaseTokens.at(-1)!):sqlIdentifier(leaves(nameNode)[0]!),tableName:sqlIdentifier(leaves(target).at(-1)!),timing:leaves(time).some(t=>t.text.toUpperCase()==="AFTER")?"after":leaves(time).some(t=>t.text.toUpperCase()==="INSTEAD")?"instead":"before",event:eventWord as SchemaTriggerDeclaration["event"],updateColumns:Object.freeze(ids?findAll(ids,s=>s.startsWith("idlist ::=")).flatMap(n=>{const nm=direct(n,"nm ::=");return nm?[sqlIdentifier(leaves(nm)[0]!)]:[]}).reverse():[]),when:whenExpr?Object.freeze({kind:"tokens",tokens:leaves(whenExpr),reduction:deepFreeze(whenExpr)} as ExprNode):null,steps:Object.freeze(steps.map(triggerStep))});
 }
 return{trigger,kind:`create-${kindWord.toLowerCase()}` as SchemaDdlNode["kind"],name:trigger?.name??schemaName(names[0]??find(ddl,s=>s.startsWith("nm ::="))),tokens:all,columns:kindWord==="TABLE"?ddlColumns(root,sqlBytes):Object.freeze([]),checks:Object.freeze(checks),foreignKeys:Object.freeze(foreignKeys),viewColumns:Object.freeze(viewColumns),strict:options.some(option=>leaves(option).some(token=>token.text.toUpperCase()==="STRICT")),withoutRowid:options.some(option=>option.kind==="reduction"&&option.signature.startsWith("table_option ::= WITHOUT")&&leaves(option).some(token=>token.text.toUpperCase()==="ROWID")),indexTerms:Object.freeze(indexTerms),implicitConstraints:Object.freeze(implicitConstraints),tableUniqueTerms:Object.freeze(tableUniqueTerms),tableName:kindWord==="INDEX"?schemaName(names.at(-1)):null,select:selected?semanticOf<SelectNode>(selected,"view select"):null,indexWhere:whereExpr?{kind:"tokens",tokens:leaves(whereExpr),reduction:whereExpr}:null,tableAsSelect:tableSelected?semanticOf<SelectNode>(tableSelected,"table AS select"):null,primaryKey:Object.freeze(primaryKey),primaryKeyTerms:Object.freeze(primaryKeyTerms),indexUnique:kindWord==="INDEX"&&leaves(direct(ddl,"uniqueflag ::=")).some(t=>t.text.toUpperCase()==="UNIQUE")};
}
function deepFreeze<T>(value:T):T {
 const stack:unknown[]=[value],seen=new Set<object>();
 while(stack.length){const node=stack.pop();if(!node||typeof node!=="object"||seen.has(node))continue;seen.add(node);stack.push(...Object.values(node));Object.freeze(node);}
 return value;
}
const numericProductions=new Map(productions.filter(p=>p.signature==='term ::= INTEGER'||p.signature==='term ::= NULL|FLOAT|BLOB').map(p=>[p.signature,p]));
function canonicalNumericReduction(node:Extract<LemonValue<SqlToken>,{kind:'reduction'}>):Extract<LemonValue<SqlToken>,{kind:'reduction'}>{
 if(node.signature!=='term ::= QNUMBER')return node;
 const child=node.children[0];
 if(child?.kind!=='terminal')throw new SqlParseError('missing numeric token');
 // util.c sqlite3DequoteNumber changes Expr.op as well as the token. Publish
 // the generated ordinary numeric production, keeping the actual LR trace raw.
 const signature=child.value.kind==='integer'?'term ::= INTEGER':'term ::= NULL|FLOAT|BLOB';
 const production=numericProductions.get(signature)!;
 return {...node,rule:production.id,signature};
}
type SqlReduction=Extract<LemonValue<SqlToken>,{kind:'reduction'}>;

// expr.c attaches EP_HasFunc along Expr children and ExprLists, not through
// x.pSelect. AddCollateToken also attaches its child without propagating it.
export function expressionHasFunction(node:LemonValue<SqlToken>):boolean {
 if(node.kind!=='reduction')return false;
 const sig=node.signature;
 if(sig==='expr ::= expr COLLATE ID|STRING')return false;
 if(sig.startsWith('expr ::= ID|INDEXED|JOIN_KW LP ')||sig==='term ::= CTIME_KW'||sig.startsWith('expr ::= expr likeop ')||sig==='expr ::= expr PTR expr')return true;
 if(sig==='expr ::= ID|INDEXED|JOIN_KW')return /^current_(time|date|timestamp)$/i.test(leaves(node)[0]!.text);
 if(sig.startsWith('expr ::= expr in_op nm '))return expressionHasFunction(node.children[0]!);
 // In parse.y, a vector LHS with a nonempty ExprList builds a SELECT RHS.
 if(sig==='expr ::= expr in_op LP exprlist RP'){
  let left=node.children[0]!;
  while(left.kind==='reduction'&&left.signature==='expr ::= LP expr RP')left=left.children[1]!;
  if(left.kind==='reduction'&&left.signature==='expr ::= LP nexprlist COMMA expr RP')return expressionHasFunction(left);
 }
 if(!/^(expr|term|exprlist|nexprlist|case_operand|case_exprlist|case_else) ::=/.test(sig))return false;
 return node.children.some(expressionHasFunction);
}

// expr.c:sqlite3PExprAddSelect sets EP_Subquery (also for table-IN
// and the VALUES SELECT constructed for vector IN). Propagate through
// Expr/ExprList edges, not through a COLLATE wrapper.
export function expressionHasSubquery(node:LemonValue<SqlToken>):boolean {
 if(node.kind!=='reduction')return false;
 const sig=node.signature;
 if(sig==='expr ::= expr COLLATE ID|STRING')return false;
 if(sig==='expr ::= LP select RP'||sig==='expr ::= EXISTS LP select RP'||
    sig==='expr ::= expr in_op LP select RP'||sig.startsWith('expr ::= expr in_op nm '))return true;
 if(sig==='expr ::= expr in_op LP exprlist RP'&&vectorReduction(node.children[0]!)&&
    !!direct(node.children[3]!,'nexprlist ::='))return true;
 if(!/^(expr|term|exprlist|nexprlist|case_operand|case_exprlist|case_else) ::=/.test(sig))return false;
 return node.children.some(expressionHasSubquery);
}

/** parse.y already constructs TK_TRUEFALSE, independent of name lookup. */
export const constructedTruthSignature='expr ::= semantic TRUEFALSE';
export const parsedTruthSignature='expr ::= semantic parsed TRUEFALSE';
// parse.y INTEGER uses sqlite3GetInt32 on the unsigned token. QNUMBER
// dequoting sets EP_IntValue but not EP_IsTrue/False (util.c).
export function integerReductionTruth(node:LemonValue<SqlToken>):boolean|undefined {
 if(node.kind!=='reduction')return;
 if(node.signature==='expr ::= term'||node.signature==='expr ::= LP expr RP')return integerReductionTruth(node.children[node.signature==='expr ::= term'?0:1]!);
 const child=node.children[0];
 if(node.signature!=='term ::= INTEGER'||child?.kind!=='terminal'||child.tokenId!==tokenIds.INTEGER)return;
 const hex=/^0x/i.test(child.value.text);
 const significant=child.value.text.replace(/^0x0*|^0+/i,'');
 if(significant.length>(hex?8:10))return;
 const value=BigInt((hex?'0x':'')+(significant||'0'));
 return value<=0x7fffffffn?value!==0n:undefined;
}
function reductionAlwaysFalse(node:LemonValue<SqlToken>):boolean {
 if(node.kind!=='reduction')return false;
 if(node.signature==='expr ::= LP expr RP')return reductionAlwaysFalse(node.children[1]!);
 return integerReductionTruth(node)===false||node.signature===constructedTruthSignature&&node.children[0]?.kind==='terminal'&&node.children[0].value.text==='false';
}
/** parse.y:1432–1446 maps long-form IS operators before NULL specialization. */
function canonicalIsReduction(node:SqlReduction):SqlReduction {
 const equivalent=node.signature==='expr ::= expr IS NOT DISTINCT FROM expr';
 if(!equivalent&&node.signature!=='expr ::= expr IS DISTINCT FROM expr')return node;
 const [left,is]=node.children;
 if(!left||is?.kind!=='terminal')throw new SqlParseError('missing IS operand');
 const right=node.children.at(-1)!;
 return {...node,signature:equivalent?'expr ::= expr IS expr':'expr ::= expr IS NOT expr',
  children:equivalent?[left,is,right]:[left,is,{...is,tokenId:tokenIds.NOT,value:{...is.value,text:'NOT'}},right],
  syntaxChildren:node.syntaxChildren??node.children};
}

/** parse.y sqlite3PExprIs/IsNull inspects produced opcodes, not storage values. */
function constructLiteralNullTest(node:SqlReduction):SqlReduction {
 const unparen=(v:LemonValue<SqlToken>):LemonValue<SqlToken>=>{
  while(v.kind==='reduction'&&v.signature==='expr ::= LP expr RP')v=v.children[1]!;
  return v;
 };
 const term=(v:LemonValue<SqlToken>):LemonValue<SqlToken>=>{
  v=unparen(v);
  return v.kind==='reduction'&&v.signature==='expr ::= term'?v.children[0]!:v;
 };
 const [left,op]=node.children;
 if(!left||op?.kind!=='terminal')return node;
 let notNull:boolean;
 switch(node.signature){
  case 'expr ::= expr ISNULL|NOTNULL':notNull=op.tokenId===tokenIds.NOTNULL;break;
  case 'expr ::= expr NOT NULL':notNull=true;break;
  case 'expr ::= expr IS expr':case 'expr ::= expr IS NOT expr':{
   const rhs=term(node.children.at(-1)!);
   if(rhs.kind!=='reduction'||rhs.signature!=='term ::= NULL|FLOAT|BLOB'||rhs.children[0]?.kind!=='terminal'||rhs.children[0].tokenId!==tokenIds.NULL)return node;
   notNull=node.signature==='expr ::= expr IS NOT expr';break;
  }
  default:return node;
 }
 let lhs=unparen(left);
 while(lhs.kind==='reduction'&&lhs.signature==='expr ::= PLUS|MINUS expr')lhs=unparen(lhs.children[1]!);
 lhs=term(lhs);
 if(lhs.kind!=='reduction'||!(lhs.signature==='term ::= INTEGER'||lhs.signature==='term ::= STRING'||lhs.signature==='term ::= NULL|FLOAT|BLOB'&&lhs.children[0]?.kind==='terminal'&&lhs.children[0].tokenId!==tokenIds.NULL)){
  if(node.signature!=='expr ::= expr IS expr'&&node.signature!=='expr ::= expr IS NOT expr')return node;
  return {...node,signature:'expr ::= expr ISNULL|NOTNULL',children:[left,{...op,tokenId:notNull?tokenIds.NOTNULL:tokenIds.ISNULL,
   value:{...op.value,text:notNull?'NOTNULL':'ISNULL'}}],syntaxChildren:node.syntaxChildren??node.children};
 }
 return {...node,signature:'expr ::= term',children:[{kind:'reduction',rule:node.rule,signature:'term ::= INTEGER',children:[{...op,tokenId:tokenIds.INTEGER,value:{...op.value,kind:'integer',text:notNull?'1':'0'}}]}],syntaxChildren:node.syntaxChildren??node.children};
}
function canonicalExpressionReduction(input:SqlReduction):SqlReduction {
 const node=constructLiteralNullTest(canonicalIsReduction(canonicalNumericReduction(input)));
 if(node.signature==='expr ::= expr in_op LP exprlist RP'&&node.children[3]?.kind==='reduction'&&node.children[3].signature==='exprlist ::='){
  const [left,op,lp]=node.children;
  const negated=op?.kind==='reduction'&&op.signature==='in_op ::= NOT IN';
  if(!left||lp?.kind!=='terminal')throw new SqlParseError('missing empty IN operand');
  const constant:SqlReduction={kind:'reduction',rule:node.rule,signature:constructedTruthSignature,children:[{...lp,value:{...lp.value,kind:'id',text:negated?'true':'false'}}]};
  if(!expressionHasFunction(left))return {...constant,syntaxChildren:node.children};
  const operator=negated?'OR':'AND';
  return {...node,signature:`expr ::= expr ${operator} expr`,children:[constant,{...lp,value:{...lp.value,kind:'keyword',text:operator}},left],syntaxChildren:node.children};
 }
 if(node.signature==='expr ::= expr in_op LP exprlist RP'){
  const [left,op,lp,list]=node.children;
  const terms=list&&direct(list,'nexprlist ::=');
  if(left&&lp?.kind==='terminal'&&list?.kind==='reduction'&&terms?.kind==='reduction'&&terms.signature==='nexprlist ::= expr'){
   const rhs=terms.children[0]!,walked=walkParseConstant(rhs);
   if(walked.constant&&!vectorReduction(left)){
    const plus:SqlReduction={kind:'reduction',rule:node.rule,signature:'expr ::= PLUS|MINUS expr',children:[
     {...lp,tokenId:tokenIds.PLUS,value:{...lp.value,kind:'keyword',text:'+'}},walked.node]};
    const equal:SqlReduction={...node,signature:'expr ::= expr EQ|NE expr',children:[left,
     {...lp,tokenId:tokenIds.EQ,value:{...lp.value,text:'='}},plus],syntaxChildren:node.children};
    return op?.kind==='reduction'&&op.signature==='in_op ::= NOT IN'
     ?{...node,signature:'expr ::= NOT expr',children:[{...lp,tokenId:tokenIds.NOT,value:{...lp.value,text:'NOT'}},equal],syntaxChildren:node.children}
     :equal;
   }
   // parse.y:1514–1526: after the constant/nonvector branch, move a
   // surviving singleton TK_SELECT into the ordinary SELECT membership RHS.
   // Plain parentheses do not change the Expr opcode; COLLATE and other
   // semantic wrappers do. Keep the original syntax for result names.
   let selectExpr=walked.node;
   while(selectExpr.kind==='reduction'&&selectExpr.signature==='expr ::= LP expr RP')selectExpr=selectExpr.children[1]!;
   if(selectExpr.kind==='reduction'&&selectExpr.signature==='expr ::= LP select RP'){
    return {...node,signature:'expr ::= expr in_op LP select RP',children:[left,op!,lp,selectExpr.children[1]!,node.children[4]!],syntaxChildren:node.syntaxChildren??node.children};
   }
   if(walked.node!==rhs)return {...node,children:[left,op!,lp,{...list,children:[{...terms,children:[walked.node]}]},node.children[4]!]};
  }
 }
 // sqlite3ExprAnd consumes EP_IsFalse before name resolution. Parentheses pass it through; COLLATE does not. Retain either
 // child that carries EP_HasFunc. The AND result is INTEGER, not TRUEFALSE.
 if(node.signature==='expr ::= expr AND expr'){
  const [left,op,right]=node.children;
  if(left&&right&&op?.kind==='terminal'&&(reductionAlwaysFalse(left)||reductionAlwaysFalse(right))&&!expressionHasFunction(left)&&!expressionHasFunction(right)){
   return {...node,signature:'expr ::= term',children:[{kind:'reduction',rule:node.rule,signature:'term ::= INTEGER',children:[{...op,tokenId:tokenIds.INTEGER,value:{...op.value,kind:'integer',text:'0'}}]}],syntaxChildren:node.children};
  }
 }
 return node;
}
type WindowDefinitionLink={readonly definition:WindowDefinitionNode;readonly previous:WindowDefinitionLink|null};

// window.c windowFind: the most recently linked declaration wins.
export function findWindowDefinition(definitions:readonly WindowDefinitionNode[],name:string):WindowDefinitionNode|undefined{
 for(let i=definitions.length-1;i>=0;i--)if(sqliteIdentifierEqual(definitions[i]!.name,name))return definitions[i];
}

// sqlite3WindowChain, shared by declaration append and inline OVER update.
// Successful inheritance borrows immutable expression lists; the caller keeps
// its own frame. Failure leaves the original lists untouched.
export function chainWindow(baseName:string,base:WindowDefinitionNode|undefined,partitionBy:readonly ExprNode[],orderTerms:readonly OrderTermNode[]):
 {error:string}|{partitionBy:readonly ExprNode[];orderTerms:readonly OrderTermNode[]}{
 if(!base)return {error:`no such window: ${baseName}`};
 const clause=partitionBy.length?"PARTITION clause":base.orderTerms.length&&orderTerms.length?"ORDER BY clause":!base.frame.implicit?"frame specification":null;
 if(clause)return {error:`cannot override ${clause} of window: ${baseName}`};
 return {partitionBy:base.partitionBy,orderTerms:base.orderTerms.length?base.orderTerms:orderTerms};
}

function productionAction(signature:string,children:readonly LemonValue<SqlToken>[],sqlBytes:Uint8Array,context:ParseContext):unknown{
 if(signature==='withnm ::= nm')context.hasWith=true;
 // parse.y -> expr.c sqlite3ExprFunction: construction precedes resolution.
 // ORDER BY and FILTER/OVER are not ExprList arguments. No internal nested
 // parse mode or mutable SQLite function-argument limit is exposed here.
 if(signature.startsWith("expr ::= ID|INDEXED|JOIN_KW LP distinct exprlist ")){
  let count=0;const stack=[children[3]!];
  while(stack.length){const item=stack.pop()!;if(item.kind!=="reduction")continue;
   if(item.signature.startsWith("expr ::=")||item.signature.startsWith("term ::="))count++;
   else if(item.signature.startsWith("exprlist ::=")||item.signature.startsWith("nexprlist ::="))stack.push(...item.children);
  }
  const name=leaves(children[0])[0]!.text;
  const filterOver=children.find(child=>child.kind==="reduction"&&child.signature.startsWith("filter_over ::="));
  const over=filterOver&&direct(filterOver,"over_clause ::=");
  // parse.y:1306–1314 attaches the window after constructing the function.
  // expr.c:sqlite3ExprAddFunctionOrderBy runs next and replaces an attachment
  // error if this window call has both arguments and an argument ORDER BY.
  if(over&&count&&signature.includes(" ORDER BY "))
   throw new SqlParseError(`ORDER BY may not be used with non-aggregate ${sqlIdentifier(leaves(children[0])[0])}()`);
  if(over&&children[2]?.kind==="reduction"&&children[2].signature==="distinct ::= DISTINCT")
   throw new SqlParseError("DISTINCT is not supported for window functions");
  if(count>1000)throw new SqlParseError(`too many arguments on function ${name}`);
 }
 // parse.y term ::= QNUMBER / util.c sqlite3DequoteNumber. Replace the
 // popped semantic terminal, not the lexical token; byte spans remain raw.
 if(signature==="term ::= QNUMBER"){
  const child=children[0];
  if(child?.kind!=="terminal")throw new SqlParseError("missing numeric token");
  const token=child.value,hex=/^0x/i.test(token.text);
  const digit=hex?/^[0-9a-f]$/i:/^[0-9]$/;
  for(let i=0;i<token.text.length;i++)if(token.text[i]==="_"&&(!digit.test(token.text[i-1]??"")||!digit.test(token.text[i+1]??"")))throw new SqlParseError(`unrecognized token: "${token.text}"`);
  const text=token.text.replaceAll("_","");
  (children as LemonValue<SqlToken>[])[0]={...child,value:Object.freeze({...token,text,kind:!hex&&/[.eE]/.test(text)?"float":"integer"})};
 }
 const root:LemonValue<SqlToken>={kind:"reduction",rule:-1,signature,children};
 // parse.y allocates Window while reducing frame_opt/window, before resolver
 // callbacks or containing SELECT/DDL construction. Validate inline and named
 // definitions alike; preserve offset types even when the expression is zero.
 if(signature.startsWith("window ::="))windowFrame(root);
 // parse.y:1985–1998. Carry the first definition through unchanged; only
 // a comma append chains against the predecessor list before linking it.
 if(signature==="windowdefn ::= nm AS LP window RP"){
  const window=children[3]!;
  const partList=direct(window,"nexprlist ::="),order=direct(window,"orderby_opt ::=");
  const sort=direct(order??window,"sortlist ::=");
  const orderTerms=sort?sortTermsForWindow(sort):Object.freeze([]);
  const baseToken=window.kind==="reduction"&&window.signature.startsWith("window ::= nm")?leaves(window.children[0])[0]:undefined;
  // Window names use sqlite3DbStrNDup of the token, not identifier dequoting.
  return Object.freeze({name:leaves(children[0])[0]!.text,baseName:baseToken?.text??null,
   frame:windowFrame(window),partitionBy:partList?expressionList(partList):Object.freeze([]),
   orderBy:Object.freeze(orderTerms.map(term=>term.expr)),orderTerms} satisfies WindowDefinitionNode);
 }
 if(signature==="windowdefn_list ::= windowdefn")return Object.freeze({definition:semanticOf<WindowDefinitionNode>(children[0],"WINDOW definition"),previous:null} satisfies WindowDefinitionLink);
 if(signature==="windowdefn_list ::= windowdefn_list COMMA windowdefn"){
  const previous=semanticOf<WindowDefinitionLink>(children[0],"WINDOW list");
  let definition=semanticOf<WindowDefinitionNode>(children[2],"WINDOW definition");
  const {baseName}=definition;
  if(baseName!==null){
   let base:WindowDefinitionNode|undefined;
   for(let link:WindowDefinitionLink|null=previous;link;link=link.previous){
    if(sqliteIdentifierEqual(link.definition.name,baseName)){base=link.definition;break;}
   }
   const chain=chainWindow(baseName,base,definition.partitionBy,definition.orderTerms);
   if("error" in chain)throw new SqlParseError(chain.error);
   definition=Object.freeze({...definition,...chain,baseName:null,orderBy:Object.freeze(chain.orderTerms.map(term=>term.expr))});
  }
  return Object.freeze({definition,previous} satisfies WindowDefinitionLink);
 }
 // parse.y typetoken/typename lengths span raw SQL, not joined tokens.
 if(signature.startsWith("typetoken ::="))return exactSource(leaves(root),sqlBytes)??"";
 if(signature==="wqas ::= AS")return "any" satisfies CteMaterialization;
 if(signature==="wqas ::= AS MATERIALIZED")return "materialized" satisfies CteMaterialization;
 if(signature==="wqas ::= AS NOT MATERIALIZED")return "not-materialized" satisfies CteMaterialization;
 if(signature==="wqitem ::= withnm eidlist_opt wqas LP select RP"){
  const name=sqlIdentifier(leaves(children[0])[0]),aliases=leaves(children[1]).filter(token=>token.text!==","&&token.text!=="("&&token.text!==")").map(sqlIdentifier);
  return Object.freeze({name,columns:aliases.length?Object.freeze(aliases):null,select:semanticOf<SelectNode>(children[4],"CTE select"),materialization:semanticOf<CteMaterialization>(children[2],"CTE materialization")} as CteNode);
 }
 if(signature==="wqlist ::= wqitem")return Object.freeze([semanticOf<CteNode>(children[0],"WITH item")]);
 if(signature==="wqlist ::= wqlist COMMA wqitem")return Object.freeze([...semanticOf<readonly CteNode[]>(children[0],"WITH list"),semanticOf<CteNode>(children[2],"WITH item")]);
 if(signature==="values ::= VALUES LP nexprlist RP"){
  const list=direct(root,"nexprlist ::=");if(!list)throw new SqlParseError("generated VALUES row is missing");
  return {rows:Object.freeze([expressionList(list)]),spans:Object.freeze([{start:0,end:1}])} satisfies ValuesDraft;
 }
 if(signature==="mvalues ::= values COMMA LP nexprlist RP"||signature==="mvalues ::= mvalues COMMA LP nexprlist RP"){
  const prior=semanticOf<ValuesDraft>(children[0],"mvalues"),list=children[3];
  if(list?.kind!=="reduction")throw new SqlParseError("generated VALUES row is missing");
  let row=expressionList(list),extend=false;
  const rows=[...prior.rows],last=prior.spans.at(-1)!,end=rows.length+1;
  if(!context.hasWith&&!context.schemaInit){
   const next=walkValuesRow(row);row=next.row;
   if(next.constant){
    if(last.end-last.start>1)extend=true;
    else {
     const previous=walkValuesRow(rows[last.start]!);rows[last.start]=previous.row;
     extend=previous.constant&&!previous.row.some(e=>valuesHasAffinity(e.reduction));
    }
   }
  }
  return {rows:Object.freeze([...rows,row]),spans:Object.freeze(extend?[...prior.spans.slice(0,-1),{start:last.start,end}]:[...prior.spans,{start:end-1,end}])} satisfies ValuesDraft;
 }
 if(signature==="oneselect ::= values"||signature==="oneselect ::= mvalues"){
  const {rows,spans}=semanticOf<ValuesDraft>(children[0],"oneselect VALUES");const arm:ArmDraft=Object.freeze({valuesSpans:spans,result:rows[0]!,from:sourceList(undefined),where:null,having:null,groupBy:Object.freeze([]),hasDistinct:false,hasGroupBy:false,hasHaving:false,origin:"values",valuesRows:rows,operatorFromPrior:null});return Object.freeze({arms:Object.freeze([arm]),rightmost:root} as SelectSemantic);
 }
 if(signature.startsWith("oneselect ::= SELECT "))return Object.freeze({arms:Object.freeze([Object.freeze(armAction(root,null,sqlBytes))]),rightmost:root} as SelectSemantic);
 if(signature==="selectnowith ::= oneselect")return semanticOf<SelectSemantic>(children[0],"selectnowith");
 if(signature==="selectnowith ::= selectnowith multiselect_op oneselect"){
  const left=semanticOf<SelectSemantic>(children[0],"compound left"),right=semanticOf<SelectSemantic>(children[2],"compound right");
  const words=leaves(children[1]).map(t=>t.text.toUpperCase()).join(" "),operator:CompoundOperator=words==="UNION ALL"?"union-all":words==="UNION"?"union":words==="INTERSECT"?"intersect":"except";
  if(right.arms.length!==1)throw new SqlParseError("generated compound right arm is incomplete");const rhs=right.arms[0]!;
  // parse.y wraps the RHS before linking pPrior. Each prepared VALUES span
  // represents one Select after sqlite3MultiValues (a coroutine or raw row).
  const arm=Object.freeze({...rhs,operatorFromPrior:operator,...((rhs.valuesSpans?.length??0)>1?{valuesRhsDerived:true as const}:{})});return Object.freeze({arms:Object.freeze([...left.arms,arm]),rightmost:right.rightmost} as SelectSemantic);
 }
 if(signature==="select ::= selectnowith")return deepFreeze(selectAction(semanticOf<SelectSemantic>(children[0],"select"),leaves(root),sqlBytes));
 if(signature==="select ::= WITH wqlist selectnowith"||signature==="select ::= WITH RECURSIVE wqlist selectnowith"){
  const recursive=signature.includes(" RECURSIVE "),listIndex=recursive?2:1,selectIndex=recursive?3:2,ctes=semanticOf<readonly CteNode[]>(children[listIndex],"WITH list"),seen=new Set<string>();
  for(const cte of ctes){const key=cte.name.replace(/[A-Z]/g,c=>c.toLowerCase());if(seen.has(key))throw new SqlParseError(`duplicate WITH table name: ${cte.name}`);seen.add(key);}
  return deepFreeze(selectAction(semanticOf<SelectSemantic>(children[selectIndex],"select"),leaves(root),sqlBytes,Object.freeze({recursive,ctes})));
 }
 // parse.y cmd PRAGMA owns names/argument, not an Expr or parameter.
 if(signature.startsWith("cmd ::= PRAGMA ")){
  const dequote=(token:SqlToken):string=>token.text[0]==="'"?token.text.slice(1,-1).replaceAll("''","'"):sqlIdentifier(token);
  const first=leaves(children[1])[0]!,second=leaves(children[2]).at(-1);
  // parse.y plus_num returns the number terminal, not the PLUS leaf.
  const value=children[4]?leaves(children[4]):[];
  return Object.freeze({kind:"pragma",name:dequote(second??first),database:second?dequote(first):null,
   argument:value.length?(signature.includes("minus_num")?"-"+value.filter(t=>t.text!=="-").map(t=>t.text).join(""):dequote(value.find(t=>t.text!=="+")!)):null} satisfies PragmaNode);
 }
 if(signature.startsWith("cmd ::= select"))return semanticOf<SelectNode>(children[0],"cmd select");
 if(signature.startsWith("cmd ::= create_table")||signature.startsWith("cmd ::= createkw uniqueflag INDEX")||signature.startsWith("cmd ::= createkw temp VIEW")||signature.startsWith("cmd ::= createkw trigger_decl")){
  // Stored-DDL adaptation alone consumes descendant tokens. In particular,
  // parse.y nexprlist appends ExprList; do not flatten every growing prefix.
  const tokens=leaves(root);
  const ddl=ddlAction(root,tokens,sqlBytes);if(ddl)return deepFreeze(ddl);
 }
}
function action(root:LemonValue<SqlToken>,tokens:readonly SqlToken[]):ParsedStatement{const cmd=find(root,s=>s.startsWith("cmd ::="));if(cmd?.kind==="reduction"&&cmd.semantic)return cmd.semantic as ParsedStatement;throw new SqlParseError(`near "${tokens[0]!.text}": syntax error`);}
export interface ParseLimits{readonly maxSqlBytes?:number;readonly maxWorkUnits?:number;readonly maxParserDepth?:number;readonly maxExpressionDepth?:number;readonly schemaInit?:boolean}
export function parseSql(sql:string,limits:number|ParseLimits=16*1024*1024):ParseResult{const options=typeof limits==="number"?{maxSqlBytes:limits}:limits;const maxSqlBytes=options.maxSqlBytes??16*1024*1024,maxWorkUnits=options.maxWorkUnits??10_000_000,maxParserDepth=options.maxParserDepth??2500,maxExpressionDepth=options.maxExpressionDepth??1000;let bytes:Uint8Array;try{bytes=encodeSql(sql);}catch(e){throw new SqlParseError((e as Error).message);}if(bytes.length>maxSqlBytes)throw new RangeError("SQL exceeds maxSqlBytes");const sig=tokenize(bytes).filter(t=>t.kind!=="space"&&t.kind!=="comment"&&t.kind!=="eof");if(!sig.length)return{statement:null,tailOffset:bytes.length,tailCodeUnit:sql.length,lemon:null};const illegal=sig.find(t=>t.kind==="illegal");if(illegal)throw new SqlParseError(`unrecognized token: "${illegal.text}"`);const tokens=sig,ids=contextualTerminals(tokens);if(ids.some(x=>x===undefined))throw new SqlParseError(`unrecognized token: "${tokens[ids.findIndex(x=>x===undefined)]!.text}"`);const sentinel:SqlToken={kind:"punct",startByte:bytes.length,endByte:bytes.length,text:";"},context:ParseContext={hasWith:false,schemaInit:options.schemaInit??false},lemon=lemonParse([...ids as number[],tokenIds.SEMI,0],[...tokens,sentinel],{maxWorkUnits,maxParserDepth,maxExpressionDepth},(signature,children)=>productionAction(signature,children,bytes,context),true,canonicalExpressionReduction);const semi=tokens[lemon.statementEndInput??tokens.length];if(!lemon.accepted||!lemon.value){const at=lemon.errorInput??tokens.length,token=tokens[at];throw new SqlParseError(token?`near "${token.text}": syntax error`:"incomplete input");}const statement=action(lemon.value,tokens);const tailOffset=semi?.endByte??bytes.length;return{statement,tailOffset,tailCodeUnit:byteToCodeUnit(sql,tailOffset),lemon};}
