import {requireCollation,selectComparisonCollation} from './collation.ts';
import {metadataWhereLoops,type MetadataWhereLoop} from './where-metadata-loops.ts';
import {jsonWhereLoops,type JsonWhereLoop} from './where-json-loops.ts';
import type {ReprepareContext} from './reprepare.ts';
// Immutable WHERE candidate and path foundation.
// Directly shaped by SQLite 3.53.4 whereInt.h and where.c whereScanNext,
// whereLoopInsert/whereLoopAddBtree[Index]/wherePathSolver. It deliberately
// publishes no opcodes: lowering consumes the retained admissions unchanged.
import {whereOrCollect,whereOrInsert,whereOrAccumulate,type WhereOrSet} from "./where-or-cost.ts";
import {SqlParseError,constructedTruthSignature,type ExprNode,type SelectNode} from "./parse.ts";
import {effectiveSourceJoin,effectiveLeftOfRightJoin,effectiveOrderTerm,retainedValuesRowPlan,resolvedCollationFlag,resolvedExpressionAffinity,resolvedExpressionCollation,type ResolvedSelect,type ResolvedSource} from "./resolve.ts";
import type {LemonValue} from "./lemon-runtime.ts";
import type {SqlToken} from "./tokenize.ts";
import {sqliteAsciiFold} from "./sqlite-case.ts";
import type {ColumnNode,IndexNode,PhysicalIndexField,PhysicalIndex} from "./schema.ts";
import {statisticsForIndex,sqliteLogEst,integerPrimaryKeyColumn,missingIndexCollation,indexUniqueNotNull} from "./schema.ts";
import {Stat4Probe} from "./stat4-probe.ts";
import {whereKeyStats} from "./stat4-estimate.ts";
import {stat4SkipScanRange} from "./stat4-skipscan.ts";
import {KeyInfo,type BuiltinCollation,type KeyTerm} from "./comparison.ts";
import type {DatabaseEncoding} from "./record.ts";
import {likePrefixRange,type LikePrefixRange} from './like-prefix.ts';
import {builtinFunction} from "./functions.ts";

export type SourceMask=bigint;
export type LogicalEstimate=bigint;
export type WhereOperator="eq"|"is"|"is-null"|"in"|"lt"|"le"|"gt"|"ge";
export type TermOrigin={readonly kind:"where"}|{readonly kind:"join-on";readonly rightSource:number;readonly join:"inner"|"left"|"right"|"full"}|{readonly kind:"using";readonly rightSource:number;readonly name:string}|{readonly kind:"derived";readonly parentTerm:number;readonly reason:"commuted"|"transitive"|"range"};
export interface ColumnBinding {readonly source:ResolvedSource;readonly sourceOrdinal:number;readonly column:ColumnNode|null;readonly columnIndex:number;readonly rowid:boolean}
export interface SelectInLoopRhs {
 readonly kind:"select";
 readonly demand:"loop";
 readonly select:SelectNode;
 readonly resolved:ResolvedSelect;
 readonly expression:ExprNode;
 // Parse/ParameterBuilder owns slot assignment. Preserve original occurrences,
 // including startByte, instead of assigning fresh slots during WHERE lowering.
 readonly parameterOccurrences:readonly SqlToken[];
 readonly prereq:SourceMask;
 readonly scalar:boolean;
 readonly correlated:boolean;
 readonly unique:true;
 readonly skipNull:true;
}
// Identity between analyses of the same resolved WHERE input. The original
// conjunct anchors the occurrence; a reconstructed scalar slice adds its field
// ordinal. Neither printed expression shape nor an appended term ID is stable.
export function sameWherePredicate(a:WhereTerm,b:WhereTerm):boolean {
 const x=a.predicate,y=b.predicate;
 return !!x&&!!y&&x.conjunct===y.conjunct&&x.field===y.field&&a.origin.kind===b.origin.kind&&
  (a.origin.kind!=='join-on'||(b.origin.kind==='join-on'&&a.origin.rightSource===b.origin.rightSource&&a.origin.join===b.origin.join));
}
export interface WhereTerm {readonly predicate?:{readonly conjunct:ExprReduction;readonly field:number|null};readonly rowValueRole?:'whole'|'slice';readonly likePrefix?:{readonly range:LikePrefixRange;readonly edge:'lower'|'upper'};readonly variableSelect?:boolean;readonly inField?:number|undefined;readonly inSelectRhs?:SelectInLoopRhs|undefined;readonly id:number;readonly expression:ExprNode;readonly origin:TermOrigin;readonly operator:WhereOperator|null;readonly equivalence?:boolean;readonly virtualNull?:boolean;readonly outerOn?:boolean;readonly joinOwner?:number|null;readonly info?:WhereTermInfo;readonly left:ColumnBinding|null;readonly rightAffinity:ColumnNode["affinity"]|null;readonly effectiveCollation:BuiltinCollation|null;readonly indexedIdentity?:string|undefined;readonly originalIndexedOperand:"left"|"right";readonly prereqRight:SourceMask;readonly prereqAll:SourceMask;readonly parentId:number|null;readonly childIds:readonly number[];readonly virtual:boolean;readonly outerJoinSafe:{readonly mayDrive:boolean;readonly mayOmitResidual:boolean}}
export type WhereTermInfo={readonly kind:"or";readonly parentTerm:WhereTerm;readonly clause:WhereClause;readonly indexable:SourceMask}|{readonly kind:"and";readonly clause:WhereClause};
export interface WhereClause {readonly split:"and"|"or";readonly terms:readonly WhereTerm[];readonly outer:WhereClause|null}
export type SeekComparisonMode={readonly kind:"comparison";readonly affinity:ColumnNode["affinity"];readonly collation:BuiltinCollation}|{readonly kind:"is-null"};
export interface IndexConstraintAdmission {readonly inSeekScan?:boolean;readonly term:WhereTerm;readonly physicalIndex:PhysicalIndex;readonly fieldOrdinal:number;readonly field:PhysicalIndexField;readonly keyInfoTerm:Readonly<KeyTerm>;readonly operator:WhereOperator;readonly originalIndexedOperand:"left"|"right";readonly comparison:SeekComparisonMode;readonly bound:"equality"|"lower-inclusive"|"lower-exclusive"|"upper-inclusive"|"upper-exclusive"}
export interface RowidConstraint {readonly term:WhereTerm;readonly operator:WhereOperator;readonly originalIndexedOperand:"left"|"right";readonly bound:IndexConstraintAdmission["bound"]}
export interface IndexNullPartition {readonly field:number;readonly nullFirst:boolean;readonly reverse:boolean}
export interface BtreeCapability {readonly nullPartition?:IndexNullPartition;readonly inSeekScan?:boolean;readonly index:IndexNode|null;readonly physicalIndex:PhysicalIndex|null;readonly nEq:number;readonly nSkip:number;readonly equalitySlots:readonly (IndexConstraintAdmission|null)[];readonly lower:IndexConstraintAdmission|null;readonly upper:IndexConstraintAdmission|null;readonly constrainedFields:number;readonly orderTermsSatisfied:number;readonly reverse:boolean;readonly covering:boolean;readonly needsTableLookup:boolean;readonly rowidEquality:RowidConstraint|null;readonly rowidLower:RowidConstraint|null;readonly rowidUpper:RowidConstraint|null}
export type WhereLoop = BtreeWhereLoop | JsonWhereLoop | MetadataWhereLoop;
export interface BtreeWhereLoop {readonly source:ResolvedSource;readonly sourceOrdinal:number;readonly prereq:SourceMask;readonly capability:BtreeCapability|null;readonly kind:"table-scan"|"rowid"|"index"|"multi-or"|"automatic-index";readonly plannerIndexOnly?:boolean;readonly selfCulling?:boolean;readonly automatic?:AutomaticIndexCandidate;readonly orInfo?:Extract<WhereTermInfo,{kind:"or"}>;readonly sortIdentity?:number;readonly indexRowSize?:LogicalEstimate;readonly setupCost:LogicalEstimate;readonly runCost:LogicalEstimate;readonly outputRows:LogicalEstimate;readonly terms:readonly WhereTerm[]}
export interface WherePath {readonly loops:readonly WhereLoop[];readonly ready:SourceMask;readonly reverse:SourceMask;readonly rows:LogicalEstimate;readonly cost:LogicalEstimate;readonly unsortedCost:LogicalEstimate;readonly orderTermsSatisfied:number|null}
export type OrderRequirement = {readonly sourceOrdinal:number;readonly descending:boolean;readonly collation:BuiltinCollation;readonly partitionEmission?:true;readonly nulls?:"first"|"last"|null}&({readonly column:ColumnNode|null;readonly expressionIdentity?:never}|{readonly column:null;readonly expressionIdentity:string});
export const ROWID_NEEDED=Object.freeze({kind:"rowid" as const});
export type NeededColumn=ColumnNode|typeof ROWID_NEEDED;
export interface CandidateOptions {/** Live row estimate for this materialized source occurrence. */readonly rowLogEst?:LogicalEstimate;/** Singleton WHERE_RIGHT_JOIN re-entry, not the matched join. */readonly rightJoinDrain?:true;/** Internal opt-in only after the caller can lower automatic loops. No SQL caller currently supplies it. */readonly automaticIndex?:AutomaticIndexContext;readonly sampleProbe?:Stat4Probe|undefined;readonly sampleCounts?:readonly (bigint|null)[]|undefined;readonly forcedIndex:IndexNode|null;readonly notIndexed?:boolean;readonly sourcePrereq?:SourceMask;readonly neededColumns:ReadonlySet<NeededColumn>;readonly orderBy:readonly OrderRequirement[];readonly resolved?:ResolvedSelect;readonly planBudget?:WherePlanBudget;readonly orSet?:WhereOrSet;readonly ordinaryLoops?:readonly WhereLoop[];readonly completion?:{done:boolean};/** Internal optimization control; source default enabled. */readonly skipScan?:boolean;/** Internal optimization control; source default enabled. */readonly inSeekScan?:boolean}
export class WherePlanningUnsupportedError extends Error {readonly classification="temporary" as const;constructor(message:string){super(message);this.name="WherePlanningUnsupportedError"}}
export interface WhereTruthState {readonly high:Set<WhereTerm>;readonly heuristic:Set<WhereTerm>;secondPass:boolean}
export interface WherePlanBudget {reprepare?:ReprepareContext;remaining:bigint;/** Internal source planner-limit control, independent of prior invocation consumption. */constructionLimit?:bigint;reserveProbe?:((bytes:number)=>()=>void)|undefined;truth?:WhereTruthState;/** where.c sqlite3ProgressCheck: throws control errors, never insertion DONE. */readonly progressCheck?:(()=>void)|undefined}
const freeze=<T>(value:T):Readonly<T>=>Object.freeze(value);
export function sourceBit(ordinal:number):SourceMask {if(!Number.isSafeInteger(ordinal)||ordinal<0)throw new RangeError("invalid source ordinal");return 1n<<BigInt(ordinal)}
export function whereClause(terms:readonly WhereTerm[],outer:WhereClause|null=null):WhereClause{return freeze({split:"and",terms:Object.freeze([...terms]),outer})}
function numericAffinity(affinity:ColumnNode["affinity"]):boolean{return affinity==="integer"||affinity==="real"||affinity==="numeric";}
/** expr.c sqlite3CompareAffinity: literals have no expression affinity. If
 * both operands have affinity, only same-class TEXT/TEXT or numeric/numeric
 * comparisons retain it; mixed classes compare with BLOB (none). */
function comparisonAffinity(column:ColumnNode,rhs:ColumnNode["affinity"]|null):ColumnNode["affinity"] {if(rhs===null)return column.affinity;if(numericAffinity(column.affinity)||numericAffinity(rhs))return "numeric";return "blob";}
/** sqlite3IndexAffinityOk. BLOB comparison affinity is index-compatible;
 * otherwise the index must belong to the same TEXT or numeric class. */
function affinityOk(field:ColumnNode,affinity:ColumnNode["affinity"]):boolean {return affinity==="blob"||(affinity==="text"?field.affinity==="text":numericAffinity(field.affinity))}
/** where.c:columnIsGoodIndexCandidate: inspect declared keys, not payload
 * or implicit rowid/PK suffixes. This primitive does not enroll SQL loops. */
export function columnIsGoodAutomaticIndexCandidate(table:IndexNode["table"],column:ColumnNode):boolean {
 for(const index of table.indexes){
  const position=index.terms.findIndex(term=>term.column===column);
  if(position===0)return false;
  if(position>0&&index.hasStat1&&(index.rowLogEst[position+1]??0)>20)return false;
 }
 return true;
}
/** where.c:termCanDriveIndex. Candidate enumeration uses notReady=0 and
 * separately excludes self-dependent RHS; construction uses its real frontier. */
export function termCanDriveAutomaticIndex(term:WhereTerm,source:ResolvedSource,ordinal:number,notReady:SourceMask,resolved?:ResolvedSelect):boolean {
 const left=term.left;
 const join=resolved?effectiveSourceJoin(resolved,source):source.joinFromLeft;
 if(source.table.kind!=="table"||left?.source!==source||left.sourceOrdinal!==ordinal)return false;
 if(term.operator!=="eq"&&term.operator!=="is")return false;
 if(join.right)return false;
 if(join.left||(resolved?effectiveLeftOfRightJoin(resolved,source):source.leftOfRightJoin)){
  const on=term.outerOn===true||term.origin.kind==="join-on"||term.origin.kind==="using";
  if(!on||term.joinOwner!==ordinal)return false;
  if(join.left&&!term.outerOn)return false;
 }
 if(!term.outerJoinSafe.mayDrive||(term.prereqRight&notReady)!==0n)return false;
 if(left.columnIndex<0||left.rowid||left.column===null||source.table.columns[left.columnIndex]!==left.column)return false;
 if(!affinityOk(left.column,comparisonAffinity(left.column,term.rightAffinity)))return false;
 return columnIsGoodAutomaticIndexCandidate(source.table,left.column);
}
/** whereLoopAddBtree estimates. estLog takes a LogEst population. Multiplier
 * is in LogEst units as in ApplyCostMultiplier. No planner enrollment occurs. */
export function automaticIndexCosts(size:LogicalEstimate,ephemeral=false,costMultiplier=0n):Readonly<{setupCost:LogicalEstimate;runCost:LogicalEstimate;outputRows:LogicalEstimate}> {
 const logSize=size<=10n?0n:BigInt(sqliteLogEst(size)-33);
 const setup=logSize+size+(ephemeral?-25n:28n)+costMultiplier;
 return freeze({setupCost:setup<0n?0n:setup,runCost:logEstAdd(logSize,43n),outputRows:43n});
}
export interface AutomaticIndexCandidate {
 readonly kind:"automatic-index-candidate";
 readonly source:ResolvedSource;
 readonly sourceOrdinal:number;
 readonly seed:WhereTerm;
 readonly prereq:SourceMask;
 readonly setupCost:LogicalEstimate;
 readonly runCost:LogicalEstimate;
 readonly outputRows:LogicalEstimate;
}
/** Caller-owned source flags absent from the physical TableNode. All are
 * explicit so omission cannot silently admit an OR/correlated/recursive build. */
export interface AutomaticIndexContext {
 readonly enabled:boolean;readonly orOptimization:boolean;readonly rightJoinDrain:boolean;
 readonly orSubclause:boolean;readonly correlated:boolean;readonly recursive:boolean;
 readonly ephemeral:boolean;readonly costMultiplier:bigint;readonly sourcePrereq:SourceMask;
}
/** whereLoopAddBtree automatic proposals precede ordinary Btree proposals.
 * This returns immutable cost templates, not executable WhereLoops: until the
 * lowering owner opts in they cannot displace an executable scan. */
export function automaticIndexCandidates(source:ResolvedSource,ordinal:number,clause:WhereClause,context:AutomaticIndexContext,resolved?:ResolvedSelect,rowLogEst?:LogicalEstimate):readonly AutomaticIndexCandidate[] {
 if(!context.enabled||context.orOptimization||context.rightJoinDrain||context.orSubclause||context.correlated||context.recursive||source.indexedBy!==null||source.notIndexed||(resolved?effectiveSourceJoin(resolved,source):source.joinFromLeft).right||source.table.kind!=="table")return Object.freeze([]);
 const result:AutomaticIndexCandidate[]=[],self=sourceBit(ordinal);
 const costs=automaticIndexCosts(rowLogEst??BigInt(source.table.nRowLogEst),context.ephemeral,context.costMultiplier);
 for(const term of clause.terms){
  if((term.prereqRight&self)!==0n||!termCanDriveAutomaticIndex(term,source,ordinal,0n,resolved))continue;
  result.push(freeze({kind:"automatic-index-candidate",source,sourceOrdinal:ordinal,seed:term,prereq:context.sourcePrereq|term.prereqRight,...costs}));
 }
 return Object.freeze(result);
}
/** wherePathSolver's smallouter admission, in LogEst units (<1.25 runs).
 * Used before descriptor publication, not a proxy for a lowering capability. */
export function automaticIndexPathEligible(candidate:AutomaticIndexCandidate,ready:SourceMask,outerRows:LogicalEstimate):boolean {
 return outerRows>=3n&&(candidate.prereq&~ready)===0n&&(ready&sourceBit(candidate.sourceOrdinal))===0n;
}
export interface AutomaticIndexKey {
 readonly column:ColumnNode;readonly columnIndex:number;readonly term:WhereTerm;
 readonly affinity:ColumnNode["affinity"];readonly collation:BuiltinCollation;
}
export interface AutomaticIndexDescriptor {
 readonly kind:"automatic-index";readonly candidate:AutomaticIndexCandidate;
 readonly keys:readonly AutomaticIndexKey[];
 /** Record fields: driving keys, covering columns in table order, then rowid.
  * null is the rowid tail; WITHOUT ROWID tables instead retain PK columns. */
 readonly fields:readonly (ColumnNode|null)[];
 readonly keyInfo:KeyInfo;readonly prereq:SourceMask;readonly bloom:boolean;
 readonly buildPredicates:readonly WhereTerm[];
}
/** expr.c sqlite3ExprIsSingleTableConstraint(bAllowSubq=0), including its
 * eCode=3 table-constant walker. Masks alone cannot exclude SELECT/random(). */
export function automaticIndexBuildPredicate(term:WhereTerm,resolved:ResolvedSelect,ordinal:number):boolean {
 const source=resolved.sources[ordinal];
 if(!source||term.virtual||effectiveLeftOfRightJoin(resolved,source))return false;
 if(effectiveSourceJoin(resolved,source).left){if(!term.outerOn||term.joinOwner!==ordinal)return false;}
 else if(term.outerOn)return false;
 const on=term.outerOn||term.origin.kind==="join-on"||term.origin.kind==="using";
 const joinOwner=term.joinOwner;
 if(on&&joinOwner!=null&&joinOwner<ordinal){
  const onSource=resolved.sources[joinOwner];
  if(onSource&&effectiveLeftOfRightJoin(resolved,onSource))return false;
 }
 const visit=(tree:ExprReduction):boolean=>{
  const alias=resolved.aliasUses?.get(tree);if(alias)return visit(alias);
  if(tree.signature.startsWith("select ::=")||resolved.aggregateUses?.has(tree)||resolved.windows.some(window=>window.owner.reduction===tree))return false;
  for(const use of resolved.columnUses)if(use.expression===tree){
   if(use.selectDepth!==0||(use.mergedSources??[use]).some(ref=>ref.source!==source))return false;
  }
  if(tree.signature.startsWith("expr ::= ID|INDEXED|JOIN_KW LP")||tree.signature==="expr ::= CTIME_KW"){
   const token=tree.children.find(child=>child.kind==="terminal");
   const definition=token?.kind==="terminal"?builtinFunction(dequotedName(token.value.text)):undefined;
   if(!definition||!definition.flags.some(flag=>flag==="constant"||flag==="slow-changing"))return false;
  }
  if(tree.signature.includes("RAISE")||((tree.signature==="expr ::= ID|INDEXED|JOIN_KW"||tree.signature.includes(" DOT "))&&!columnUse(resolved,tree)))return false;
  return tree.children.every(child=>child.kind!=="reduction"||visit(child));
 };
 return term.expression.reduction?.kind==="reduction"&&visit(term.expression.reduction as ExprReduction);
}
// where.c's pre-loop check and wherecode.c's two residual passes are
// independent of WhereSplit. Retained producers use the same expression
// usage facts, but own their positioning and continuation targets.
export function predicateTermUsage(resolved:ResolvedSelect,node:ExprReduction) {
 const sources=prereq(resolved,node);
 return {sources,preLoop:sources===0n&&whereExpressionIsDeterministic(node,resolved),variableSelect:termHasCorrelatedSelect(resolved,node)};
}

/** Base WHERE conjuncts for consumers that receive rows from a separate producer. */
export function partitionWhereConjuncts(resolved:ResolvedSelect):{preLoop:ExprReduction[];perRow:ExprReduction[]} {
 const preLoop:ExprReduction[]=[],perRow:ExprReduction[]=[],deferred:ExprReduction[]=[];
 for(const term of whereConjuncts(resolved)){
  const usage=predicateTermUsage(resolved,term);
  (usage.preLoop?preLoop:usage.variableSelect?deferred:perRow).push(term);
 }
 return {preLoop,perRow:perRow.concat(deferred)};
}

/** where.c: pre-loop base terms. The usage mask already includes correlated
 * SELECT references; exprIsDeterministic also rejects attached SELECTs at
 * sqlite3SelectWalkFail without visiting their contents. */
function whereExpressionIsDeterministic(tree:ExprReduction,resolved:ResolvedSelect):boolean {
 const deterministic=(tree:ExprReduction):boolean=>{
  const alias=resolved.aliasUses?.get(tree);if(alias)return deterministic(alias);
  const sig=tree.signature;
  if(sig.startsWith("select ::=")||sig.startsWith("expr ::= expr in_op nm "))return false;
  // parse.y turns a vector/list IN into a SELECT even without a select rule.
  if(sig==="expr ::= expr in_op LP exprlist RP"){
   let left=tree.children[0];
   while(left?.kind==="reduction"&&left.signature==="expr ::= LP expr RP")left=left.children[1];
   if(left?.kind==="reduction"&&left.signature==="expr ::= LP nexprlist COMMA expr RP")return false;
  }
  if(sig.startsWith("expr ::= ID|INDEXED|JOIN_KW LP")||sig==="term ::= CTIME_KW"){
   const token=tree.children[0];
   const definition=token?.kind==="terminal"?builtinFunction(dequotedName(token.value.text)):undefined;
   if(!definition?.flags.some(flag=>flag==="constant"||flag==="slow-changing"))return false;
  }
  // Infix LIKE/GLOB use LIKEFUNC (CONSTANT); JSON arrows use JFUNCTION (CONSTANT).
  return tree.children.every(child=>child.kind!=="reduction"||deterministic(child));
 };
 return deterministic(tree);
}
/** select.c propagateConstants, bounded to ordinary rowid = integer-literal
 * facts and direct comparison operands in the physical WHERE caller. Collect
 * from raw AND (not WhereSplit), right-first. A fact's own column occurrence
 * stays live for the seek/residual; other occurrences keep column affinity.
 * Do not infer this from the chosen access path or rewrite projected columns. */
export function physicalFixedRowidOperands(terms:readonly WhereTerm[],resolved:ResolvedSelect,includeDeterministicTerms=false):ReadonlyMap<ExprReduction,bigint> {
 const fixed=new Map<ExprReduction,bigint>();
 const root=resolved.source.where?.reduction,source=resolved.sources[0];
 if(root?.kind!=='reduction'||stripExprParens(root).signature!=='expr ::= expr AND expr'||
    resolved.sources.length!==1||source?.table.kind!=='table'||source.table.withoutRowid||source.table.rootPage<=0)return fixed;
 const rowidUses=new Set(resolved.columnUses.filter(use=>
  use.selectDepth===0&&use.source===source&&use.columnIndex<0&&!use.mergedSources).map(use=>use.expression));
 if(!rowidUses.size)return fixed;
 let fact:{column:ExprReduction;value:bigint}|undefined;
 const collect=(node:ExprReduction):void=>{
  if(fact)return;
  const plain=stripExprParens(node),children=exprChildren(plain);
  if(plain.signature==='expr ::= expr AND expr'){collect(children[1]!);collect(children[0]!);return;}
  if(comparisonOperator(plain,resolved)!=='eq'||children.length!==2)return;
  for(const [left,right] of [[children[0]!,children[1]!],[children[1]!,children[0]!]] as const){
   const column=stripExprParens(left),rhs=stripExprParens(right);
   if(!rowidUses.has(column)||rhs.signature!=='expr ::= term')continue;
   const value=exprInteger32(rhs);
   if(value!==null&&effectiveCollation(children[0]!,children[1],resolved)==='binary'){fact={column,value};return;}
  }
 };
 collect(root);
 if(!fact)return fixed;
 for(const term of terms){
  const tree=term.expression.reduction;
  if(term.virtual||term.origin.kind!=='where'||tree?.kind!=='reduction')continue;
  if(includeDeterministicTerms&&whereExpressionIsDeterministic(tree,resolved)){
   // A transferred physical rowid has integer affinity. In this caller
   // EP_FixedCol can remove its prerequisite even inside scalar arguments.
   for(const column of rowidUses)if(column!==fact.column&&reductionContains(tree,column))fixed.set(column,fact.value);
  }
  const op=comparisonOperator(tree,resolved),children=exprChildren(tree);
  if(!op||!['eq','lt','le','gt','ge','is'].includes(op)||children.length!==2)continue;
  for(const [left,right] of [[children[0]!,children[1]!],[children[1]!,children[0]!]] as const){
   const column=stripExprParens(left);
   if(column!==fact.column&&rowidUses.has(column)&&predicateTermUsage(resolved,right).preLoop)fixed.set(column,fact.value);
  }
 }
 return fixed;
}

export function physicalPreLoopTerms(terms:readonly WhereTerm[],resolved:ResolvedSelect,fixed:ReadonlyMap<ExprReduction,bigint>=new Map()):readonly WhereTerm[] {
 const hasRight=resolved.sources.some(source=>effectiveSourceJoin(resolved,source).right);
 return terms.filter(term=>!term.virtual&&(term.origin.kind==="where"||
  (term.origin.kind==="join-on"&&term.origin.join==='inner'&&!hasRight))&&!term.outerOn&&
  term.expression.reduction?.kind==="reduction"&&whereExpressionIsDeterministic(term.expression.reduction,resolved)&&
  (term.prereqAll===0n||fixed.size>0&&prereq(resolved,term.expression.reduction,fixed)===0n));
}
/** constructAutomaticIndex's all-ready key expansion and covering layout.
 * A resolved owner supplies source-safe partial-build predicates separately
 * from driving keys; they never grant disableTerm credit. Without that owner
 * predicates remain residual. No persistent IndexNode exists. */
export function automaticIndexDescriptor(candidate:AutomaticIndexCandidate,clause:WhereClause,notReady:SourceMask,needed:ReadonlySet<NeededColumn>,encoding:DatabaseEncoding,resolved?:ResolvedSelect):AutomaticIndexDescriptor|null {
 const {source,sourceOrdinal}=candidate,table=source.table;
 notReady|=sourceBit(sourceOrdinal);
 if(table.kind!=="table"||(candidate.prereq&notReady)!==0n||!clause.terms.includes(candidate.seed)||!termCanDriveAutomaticIndex(candidate.seed,source,sourceOrdinal,notReady,resolved))return null;
 const keys:AutomaticIndexKey[]=[],seen=new Set<ColumnNode>();let prereq=candidate.prereq;
 // Native idxCols aliases columns>=63 to bit63 for driving-key dedup.
 let highColumn=false;
 for(const term of clause.terms){
  if(!termCanDriveAutomaticIndex(term,source,sourceOrdinal,notReady,resolved))continue;
  const left=term.left!,column=left.column!;
  if(seen.has(column)||(left.columnIndex>=63&&highColumn))continue;
  if(term.effectiveCollation===null)return null;
  keys.push(freeze({column,columnIndex:left.columnIndex,term,affinity:column.affinity,collation:requireCollation(term.effectiveCollation)}));
  seen.add(column);if(left.columnIndex>=63)highColumn=true;prereq|=term.prereqRight;
 }
 if(!keys.length)return null;
 const fields:(ColumnNode|null)[]=keys.map(key=>key.column);
 // resolve.c sqlite3ExprColUsed expands any generated-column reference
 // to all columns, not only the expression's dependencies (stored or virtual).
 // IPK names resolve to iColumn=-1: rowidUsed, not colUsed. Normalize
 // caller coverage too; the identity tail below already supplies this value.
 const referenced=new Set<NeededColumn>([...needed].filter(column=>table.withoutRowid||column!==integerPrimaryKeyColumn(table)));
 for(const term of clause.terms)if(term.left?.source===source&&term.left.columnIndex>=0)referenced.add(table.columns[term.left.columnIndex]!);
 for(const use of resolved?.columnUses??[])for(const ref of use.mergedSources??[use])if(ref.source===source&&ref.columnIndex>=0)referenced.add(table.columns[ref.columnIndex]!);
 const allColumns=table.columns.some(column=>referenced.has(column)&&column.generatedExpr!==null);
 const highNeeded=allColumns||table.columns.slice(63).some(column=>referenced.has(column));
 for(let i=0;i<table.columns.length;i++){
  const column=table.columns[i]!;
  // where.c expands high payload only from colUsed, not extraCols. A high
  // implicit WR PK alone sets extraCols bit63 but does not append payload.
  if(i>=63){if(highNeeded){fields.push(column);seen.add(column);}continue;}
  if(!seen.has(column)&&(allColumns||referenced.has(column)||(table.withoutRowid&&table.primaryKey.includes(column)))){fields.push(column);seen.add(column);}
 }
 if(!table.withoutRowid)fields.push(null);
 const terms:KeyTerm[]=fields.map((_,i)=>({collation:i<keys.length?keys[i]!.collation:"binary"}));
 const keyInfo=new KeyInfo({encoding,totalFieldCount:fields.length,keyFieldCount:fields.length,terms});
 const buildPredicates=resolved?.sources[sourceOrdinal]===source?clause.terms.filter(term=>automaticIndexBuildPredicate(term,resolved,sourceOrdinal)):[];
 return freeze({kind:"automatic-index",candidate,keys:Object.freeze(keys),fields:Object.freeze(fields),keyInfo,prereq,bloom:keys.some(key=>key.affinity!=="text"),buildPredicates:Object.freeze(buildPredicates)});
}
export interface StandaloneBloomDescriptor {
 readonly kind:"standalone-bloom";readonly loop:BtreeWhereLoop;
 readonly equality:readonly (IndexConstraintAdmission|RowidConstraint)[];
 readonly bytes:number;readonly requiresTableCursor:true;
}
/** whereCheckIfBloomFilterIsUseful runs on the selected path, independently
 * of automatic candidates. WHERE_SELFCULL is produced by output adjustment
 * on the immutable loop. SQL enables persistent-index/IPK equality and local
 * LEFT/IN filters; only ready non-outer non-IN levels are pulled down.
 * Frame/drain handoff and skip-scan placement remain unfinished. */
export function standaloneBloomDescriptors(path:WherePath,enabled:boolean):readonly StandaloneBloomDescriptor[] {
 const result:StandaloneBloomDescriptor[]=[];let searches=0n;
 if(!enabled||path.loops.length<2)return Object.freeze(result);
 for(let i=0;i<path.loops.length;i++){
  const loop=path.loops[i]!,table=loop.source.table;
  if(table.kind!=="table"||!table.hasStat1)break;
  if(i>0&&(loop.kind==="index"||loop.kind==="rowid")&&loop.selfCulling===true){
   const cap=loop.capability;
   const equality:readonly (IndexConstraintAdmission|RowidConstraint)[]=loop.kind==="rowid"
    ? cap?.rowidEquality?[cap.rowidEquality]:[]
    : cap?cap.equalitySlots.filter((slot):slot is IndexConstraintAdmission=>slot!==null):[];
   // WHERE_COLUMN_EQ is set by native WO_EQ|WO_IS producers.
   if(equality.length&&equality.some(slot=>slot.operator==="eq"||slot.operator==="is")&&searches>BigInt(table.nRowLogEst)){
    let n=BigInt(table.nRowLogEst)%10n,x=BigInt(table.nRowLogEst)/10n;
    if(n>=5n)n-=2n;else if(n>=1n)n-=1n;
    const population=x>60n?0x7fffffffffffffffn:x>=3n?(n+8n)<<(x-3n):(n+8n)>>(3n-x);
    const bytes=Number(population<10000n?10000n:population>10000000n?10000000n:population);
    result.push(freeze({kind:"standalone-bloom",loop,equality:Object.freeze([...equality]),bytes,requiresTableCursor:true}));
   }
  }
  searches+=loop.outputRows;
 }
 return Object.freeze(result);
}
function bound(operator:WhereOperator):IndexConstraintAdmission["bound"] {return operator==="eq"||operator==="is"||operator==="is-null"||operator==="in"?"equality":operator==="gt"?"lower-exclusive":operator==="ge"?"lower-inclusive":operator==="lt"?"upper-exclusive":"upper-inclusive"}
function indexedOperandIdentity(term:WhereTerm):string|null {if(term.indexedIdentity!==undefined)return term.indexedIdentity;const reduction=term.expression.reduction;if(!reduction||reduction.kind!=="reduction")return null;const children=exprChildren(reduction);const operand=term.originalIndexedOperand==="left"?children[0]:children[1];return operand?expressionStructuralIdentity(asExpr(operand),true):null;}
const admissionCache=new WeakMap<WhereTerm,WeakMap<PhysicalIndex,Map<number,IndexConstraintAdmission|null>>>();
/** whereScanNext's compatibility gate. Original operand orientation and the
 * already-resolved original-order collation are retained rather than rebuilt. */
export function admitIndexConstraint(term:WhereTerm,physical:PhysicalIndex,fieldOrdinal:number):IndexConstraintAdmission|null {
 let byPhysical=admissionCache.get(term);if(!byPhysical){byPhysical=new WeakMap();admissionCache.set(term,byPhysical);}let byOrdinal=byPhysical.get(physical);if(!byOrdinal){byOrdinal=new Map();byPhysical.set(physical,byOrdinal);}if(byOrdinal.has(fieldOrdinal))return byOrdinal.get(fieldOrdinal)!;
 const field=physical.fields[fieldOrdinal],keyInfoTerm=physical.keyInfo.terms[fieldOrdinal];
 if((term.virtualNull&&field?.column?.notNull)||!field||!keyInfoTerm||field.role==="stored-column"||term.operator===null||!term.outerJoinSafe.mayDrive){byOrdinal.set(fieldOrdinal,null);return null;}
 const expressionMatch=term.left?.source.table===physical.index.table&&term.left?.columnIndex===-2&&field.expression!==null&&indexedOperandIdentity(term)===expressionStructuralIdentity(field.expression,true);
 if(field.role==="rowid-tail"?!(term.left?.source.table===physical.index.table&&(term.left.rowid||term.left.column&&isIntegerPrimaryKeyAlias(physical.index.table,term.left.column))):field.column?term.left?.column!==field.column:!expressionMatch){byOrdinal.set(fieldOrdinal,null);return null;}
 let comparison:SeekComparisonMode;
 if(term.operator==="is-null")comparison=freeze({kind:"is-null"});
 else {const affinity=field.role==="rowid-tail"?"numeric":field.column?comparisonAffinity(field.column,term.rightAffinity):"blob";if((field.column&&!affinityOk(field.column,affinity))||term.effectiveCollation!==field.collation){byOrdinal.set(fieldOrdinal,null);return null;}comparison=freeze({kind:"comparison",affinity,collation:term.effectiveCollation});}
 const admission=freeze({term,physicalIndex:physical,fieldOrdinal,field,keyInfoTerm,operator:term.operator,originalIndexedOperand:term.originalIndexedOperand,comparison,bound:bound(term.operator)});byOrdinal.set(fieldOrdinal,admission);return admission;
}
function isIntegerPrimaryKeyAlias(table:IndexNode["table"],column:ColumnNode|null):boolean {return column===null&&!table.withoutRowid||column!==null&&integerPrimaryKeyColumn(table)===column;}
function fieldMatchesColumn(physical:PhysicalIndex,field:PhysicalIndexField,wanted:ColumnNode|null):boolean {return wanted!==null&&field.column===wanted||(field.role==="rowid-tail"&&isIntegerPrimaryKeyAlias(physical.index.table,wanted));}
/** where.c:5397 / expr.c:sqlite3ExprCompareSkip: compare this physical
 * field's expression. Effective collation is checked separately. */
function fieldMatchesOrder(physical:PhysicalIndex,field:PhysicalIndexField,wanted:OrderRequirement):boolean {
 if(!field.expression)return wanted.expressionIdentity===undefined&&fieldMatchesColumn(physical,field,wanted.column);
 const node=field.expression.reduction;
 return wanted.expressionIdentity!==undefined&&node?.kind==='reduction'&&expressionStructuralIdentity(asExpr(unwrap(node as ExprReduction)))===wanted.expressionIdentity;
}
function bigNullOrder(term:OrderRequirement):boolean{return term.nulls!=null&&term.nulls!==(term.descending?'last':'first');}
// wherePathSatisfiesOrderBy's WHERE_IPK field is XN_ROWID. A real rowid
// scan needs only its direction, not the index NULL-partition traversal.
// A transient reader or a null-extended join occurrence is not that proof.
function physicalRowidHasNoNullPartition(source:ResolvedSource):boolean {
 return source.table.kind==='table'&&source.table.rootPage>0&&!source.table.withoutRowid&&!source.joinFromLeft.outer&&!source.joinFromLeft.left&&!source.joinFromLeft.right&&!source.leftOfRightJoin;
}
function orderContribution(physical:PhysicalIndex,equality:readonly (IndexConstraintAdmission|null)[],order:readonly OrderRequirement[],ordinal:number,unbounded:boolean):{count:number;reverse:boolean;nullPartition?:IndexNullPartition}{
 // where.c:5289: bUnordered indexes provide no physical order proof,
 // even when stat1 still permits equality and skip-scan admission.
 if(physical.index.unordered)return {count:0,reverse:false};
 const relevant=order.filter(item=>item.sourceOrdinal===ordinal);
 if(!relevant.length)return {count:0,reverse:false};
 const partitioned=relevant.some(bigNullOrder);
 if(partitioned){
  // where.c:5414–5445: BIGNULL belongs to the first unfixed field,
  // but subsequent fields still match in the same traversal direction.
  // The supported producers start at field zero of an unbounded single loop.
  if(relevant.length!==order.length||!bigNullOrder(relevant[0]!)||!relevant[0]!.partitionEmission||
     !unbounded||equality.length||!physical.fields[0]?.expression)return {count:0,reverse:false};
 }
 let direction:boolean|null=null,count=0,requested=0,fieldOrdinal=0;
 // where.c:wherePathSatisfiesOrderBy (eqOpMask): EQ/IS/ISNULL
 // may be skipped to reach later ORDER terms. IN is not a fixed column:
 // it must itself match the next ORDER term or the suffix is not ordered.
 while(fieldOrdinal<equality.length){const field=physical.fields[fieldOrdinal]!,admission=equality[fieldOrdinal];const wanted=relevant[requested];if(wanted&&fieldMatchesOrder(physical,field,wanted)&&field.collation===wanted.collation){if(!admission||admission.operator==="in"){const reverse=field.descending!==wanted.descending;if(direction!==null&&direction!==reverse)return {count,reverse:direction};direction=reverse;}requested++;count++;}else if(!admission||admission.operator==="in")return {count,reverse:direction??false};fieldOrdinal++;}
 for(;requested<relevant.length;requested++,fieldOrdinal++){
  const field=physical.fields[fieldOrdinal],wanted=relevant[requested]!;
  if(!field||!fieldMatchesOrder(physical,field,wanted)||field.collation!==wanted.collation||
     (bigNullOrder(wanted)&&fieldOrdinal!==0))break;
  const reverse=field.descending!==wanted.descending;
  if(direction!==null&&direction!==reverse)break;
  direction=reverse;count++;
 }
 const reverse=direction??false;
 // These callers consume a complete partitioned order, not a block-sort prefix.
 if(partitioned){
  if(count!==order.length)return {count:0,reverse:false};
  return {count,reverse,nullPartition:freeze({field:0,nullFirst:relevant[0]!.descending,reverse})};
 }
 return {count,reverse};
}
function admissionOrder(a:IndexConstraintAdmission,b:IndexConstraintAdmission):number {const ap=a.term.prereqRight,bp=b.term.prereqRight;if(ap!==bp)return ap<bp?-1:1;return a.bound.localeCompare(b.bound)||a.term.id-b.term.id;}
// build.c recomputes colNotIdxed when creating the implicit UNIQUE index,
// before convertToWithoutRowidTable appends its PK suffix. Those fields are
// readable by the final where.c rewrite, but do not establish IDX_ONLY.
function coveringField(index:IndexNode,physical:PhysicalIndex,need:NeededColumn):boolean {
 if(need===ROWID_NEEDED)return physical.fields.some(field=>field.role==='rowid-tail');
 if(index.table.withoutRowid&&index.origin==='unique')return index.terms.some(term=>term.column===need&&need.generatedStorage!=='virtual');
 return physical.fields.some(field=>field.column===need);
}
function makeCapability(index:IndexNode,physical:PhysicalIndex,equality:readonly (IndexConstraintAdmission|null)[],lower:IndexConstraintAdmission|null,upper:IndexConstraintAdmission|null,ordinal:number,needed:ReadonlySet<NeededColumn>,order:readonly OrderRequirement[]):BtreeCapability {const nSkip=equality.filter(a=>a===null).length,constrained=equality.length-nSkip+(lower||upper?1:0),ordering=orderContribution(physical,equality,order,ordinal,!lower&&!upper),rowidAlias=index.table.primaryKey.length===1&&isIntegerPrimaryKeyAlias(index.table,index.table.primaryKey[0]!),covering=[...needed].every(need=>coveringField(index,physical,need)||(!index.table.withoutRowid&&rowidAlias&&index.table.primaryKey.includes(need as ColumnNode)));return freeze({inSeekScan:equality.some(slot=>slot?.inSeekScan),index,physicalIndex:physical,nEq:equality.length,nSkip,equalitySlots:Object.freeze([...equality]),lower,upper,constrainedFields:constrained,orderTermsSatisfied:ordering.count,reverse:ordering.reverse,...(ordering.nullPartition?{nullPartition:ordering.nullPartition}:{}),covering,needsTableLookup:!covering,rowidEquality:null,rowidLower:null,rowidUpper:null});}
/** whereLoopAddBtreeIndex proposes alternatives rather than choosing the first
 * term. Each equality chain and each applicable lower/upper pair retains its
 * own exact admissions and prerequisite mask for whereLoopInsert/path solving. */
/** where.c:constraintCompatibleWithOuterJoin, represented LEFT tranche.
 * Both sPk rowid exploration and persistent fields share this target proof. */
function leftTargetCompatible(term:WhereTerm,source:ResolvedSource,ordinal:number):boolean {
 return !source.joinFromLeft.left||(term.outerOn===true&&term.joinOwner===ordinal);
}
function* capabilities(index:IndexNode,terms:readonly WhereTerm[],ordinal:number,needed:ReadonlySet<NeededColumn>,order:readonly OrderRequirement[],targetSource:ResolvedSource,skipScan:boolean,inSeekScan:boolean,proposalScan?:{clause:WhereClause;resolved:ResolvedSelect;source:ResolvedSource;result:{ok:boolean};progressCheck?:(()=>void)|undefined;sampleEnter?:((admission:IndexConstraintAdmission,equality:readonly (IndexConstraintAdmission|null)[])=>()=>void)|undefined}):Generator<BtreeCapability> {
 const physical=index.physical;if(!physical)return;
 // where.c:3588: secondary recursion includes physical key tails; primary
 // recursion stops at nKeyCol. The physical-tail limit does not depend
 // on WHERE_SKIPSCAN; ordinary equalities consume tails as well.
 const fieldCount=index.origin!=="primary-key"?physical.fields.length:physical.declaredFieldCount;
 // Source proposals suspend at insertion for ordinary and OR builders.
 // Each recursive frame owns its insertion return; child DONE is ignored.
 function* visit(field:number,equality:readonly (IndexConstraintAdmission|null)[]):Generator<BtreeCapability>{
  if(field>=fieldCount){yield makeCapability(index,physical!,equality,null,null,ordinal,needed,order);return;}
  const scanField=physical!.fields[field]!;
  const target=proposalScan&&(scanField.column||scanField.role==="rowid-tail")?freeze({source:proposalScan.source,sourceOrdinal:ordinal,column:scanField.column,columnIndex:scanField.role==="rowid-tail"?-1:proposalScan.source.table.columns.indexOf(scanField.column!),rowid:scanField.role==="rowid-tail"}):null;
  const matches=target&&proposalScan?scanWhereTerms(proposalScan.clause,target,proposalScan.resolved,term=>term.operator!==null&&(term.prereqRight&sourceBit(ordinal))===0n):terms;
  const admit=(term:WhereTerm):IndexConstraintAdmission|null=>{
   let useSeekScan=false;
   // Transitive matches retain the original semantic admission contract.
   // Changing the physical target is not permission to revive an unsafe term.
   if(!term.outerJoinSafe.mayDrive)return null;
   // constraintCompatibleWithOuterJoin: nullable LEFT target requires its
   // own outer ON carrier, stable even in borrowed one-term clauses.
   if(!leftTargetCompatible(term,targetSource,ordinal))return null;
   // where.c:3364–3409. With an accumulated iteration multiplier >=2,
   // an unfavorable IN estimate continues the term scan (it must not emit
   // the equality proposal or recurse). The distinct WHERE_IN_SEEKSCAN
   // alternative at multiplier<2 is fenced until its consuming machinery lands.
   if(term.operator==="in"&&index.hasStat1){
    const size=BigInt(index.rowLogEst[0]??99);
    if(size>=10n){
     let multiplier=0n;
     for(let i=0;i<equality.length;i++){
      const slot=equality[i]!;
      multiplier+=slot===null?BigInt((index.rowLogEst[i]??99)-(index.rowLogEst[i+1]??23))+5n:slot.operator==="in"?literalInLogEst(slot.term):0n;
     }
     const nIn=literalInLogEst(term),logK=nIn<=10n?0n:BigInt(sqliteLogEst(nIn)-33),logSize=size<=10n?0n:BigInt(sqliteLogEst(size)-33);
     if(BigInt(index.rowLogEst[field]??23)+logK+10n-(nIn+logSize)<0n){
      // multiplier>=2: source continues. Below2 source owns
      // WHERE_IN_SEEKSCAN (earlyout/order flags and SeekScan lowering).
      // Source optimization control: admit flag only below multiplier2.
      // Explicitly disabled optimization retains residual IN on valid
      // prefix alternatives; skipped slots already increase multiplier.
      if(multiplier>=2n||!inSeekScan)return null;
      useSeekScan=true;
     }
    }
   }

   // indexColumnNotNull: declared columns own nullability; expression fields
   // remain nullable. WO_IS is not WO_ISNULL and must remain eligible.
   if((term.operator==="is-null"||term.virtualNull)&&scanField.column?.notNull)return null;
   // where.c enrolls the paired range at saved_nEq after scalar equality
   // recursion. Reentry precedes equality compilation, so each TEXT/BLOB
   // pass rebuilds the full key. IN/skip frames do not share this ownership.
   if(term.likePrefix&&(equality.some(a=>a===null||a.operator==='in')||index.table.withoutRowid||target&&term.left?.source!==target.source))return null;
   // whereLoopAddBtreeIndex removes all range bits from bUnordered opMask.
   if(index.unordered&&(term.operator==="gt"||term.operator==="ge"||term.operator==="lt"||term.operator==="le"))return null;
   if(!target||term.left?.source===target.source&&term.left.columnIndex===target.columnIndex)return (()=>{const admission=admitIndexConstraint(term,physical!,field);return admission&&useSeekScan?freeze({...admission,inSeekScan:true}):admission;})();
   // whereScanNext borrowed scalar admission. Keep original term/RHS provenance;
   // physical target is the index field, not a fabricated term.left.
   if(!term.operator||term.operator==="in")return null; // IN requires its existing admission contract.
   let comparison:SeekComparisonMode;
   if(term.operator==="is-null")comparison=freeze({kind:"is-null"});
   else {
    if(term.effectiveCollation!==scanField.collation)return null;
    const affinity=comparisonAffinity(scanField.column!,term.rightAffinity);
    if(!affinityOk(scanField.column!,affinity))return null;
    comparison=freeze({kind:"comparison",affinity,collation:scanField.collation});
   }
   return freeze({term,physicalIndex:physical!,fieldOrdinal:field,field:scanField,keyInfoTerm:physical!.keyInfo.terms[field]!,operator:term.operator,originalIndexedOperand:term.originalIndexedOperand,comparison,bound:bound(term.operator)});
  };
  if(proposalScan){
   // where.c:3284,3580–3613: ordinary skip and OR frames share source
   // insertion ordering; the enclosing insertion rc owns the next
   // scan transition; decrement-to-zero is still SQLITE_OK. Recursive
   // return is ignored by C. Resume frames lazily using their own insertion
   // rc, not a global DONE inferred from the counter or a child return.
   for(const term of matches){
    const admission=admit(term);if(!admission)continue;
    if(admission.bound==="equality"){
     const prefix=[...equality,admission];
     const restore=proposalScan.sampleEnter?.(admission,equality);
     try{
     yield makeCapability(index,physical!,prefix,null,null,ordinal,needed,order);
     const rc=proposalScan.result.ok;
     if(field+1<fieldCount){if(prefix.length>3)proposalScan.progressCheck?.();yield* visit(field+1,prefix);}
     proposalScan.result.ok=rc; // C deliberately ignores the recursive return.
     if(!rc)break;
     }finally{restore?.();}
    }
    else if(admission.bound.startsWith("lower")){
     if(admission.term.likePrefix){
      // where.c paired TERM_LIKEOPT enrollment: never expose a half range.
      const upperTerm=[...matches].find(t=>t.likePrefix?.range===admission.term.likePrefix!.range&&t.likePrefix.edge==='upper');
      const upper=upperTerm?admit(upperTerm):null;
      if(upper){yield makeCapability(index,physical!,equality,admission,upper,ordinal,needed,order);if(!proposalScan.result.ok)break;}
      continue;
     }
     yield makeCapability(index,physical!,equality,admission,null,ordinal,needed,order);
     const rc=proposalScan.result.ok;
     // WHERE_BTM_LIMIT recursion permits upper bounds only, restarting
     // the field scan after the lower-only proposal is inserted.
     for(const upperTerm of target?scanWhereTerms(proposalScan.clause,target,proposalScan.resolved,t=>(t.operator==="lt"||t.operator==="le")&&(t.prereqRight&sourceBit(ordinal))===0n):terms.filter(t=>t.operator==="lt"||t.operator==="le")){
      const upper=upperTerm.likePrefix?null:admit(upperTerm);if(upper){yield makeCapability(index,physical!,equality,admission,upper,ordinal,needed,order);if(!proposalScan.result.ok)break;}
     }
     proposalScan.result.ok=rc;
     if(!rc)break;
    }else {if(admission.term.likePrefix)continue;yield makeCapability(index,physical!,equality,null,admission,ordinal,needed,order);if(!proposalScan.result.ok)break;}
   }
   // Skip recursion runs after ordinary scan termination even on DONE.
   // Its resize assigns enclosing rc=OK; the child return is ignored.
   yield* skip();
   return;
  }
  function* skip():Generator<BtreeCapability>{
   // where.c:3614–3650: only a leading run of null slots, before final
   // declared key. No fabricated SQL-NULL equality or physical-tail key.
   if(skipScan&&equality.every(a=>a===null)&&field+1<physical!.declaredFieldCount&&index.hasStat1&&!index.noSkipScan&&(index.rowLogEst[field+1]??0)>=42){
    // whereLoopResize's successful nullable-slot allocation sets rc=OK
    // even when the preceding insertion returned DONE. Immutable frames
    // own restoration of slots/output; only insertion feedback is mutable.
    if(proposalScan)proposalScan.result.ok=true;
    yield* visit(field+1,[...equality,null]);
    if(proposalScan)proposalScan.result.ok=true;
   }
  }
  const admissions=[...matches].map(admit).filter((item):item is IndexConstraintAdmission=>item!==null).sort(admissionOrder);
  for(const equal of admissions.filter(item=>item.bound==="equality"))yield* visit(field+1,[...equality,equal]);
  const lowers=admissions.filter(item=>item.bound.startsWith("lower")),uppers=admissions.filter(item=>item.bound.startsWith("upper"));
  if(!lowers.length&&!uppers.length){if(equality.some(a=>a!==null)||equality.length===0)yield makeCapability(index,physical!,equality,null,null,ordinal,needed,order);}
  else
  for(const lower of lowers.length?lowers:[null])for(const upper of uppers.length?uppers:[null]){
   if((lower?.term.likePrefix||upper?.term.likePrefix)&&(!lower?.term.likePrefix||lower.term.likePrefix.range!==upper?.term.likePrefix?.range))continue;
   yield makeCapability(index,physical!,equality,lower,upper,ordinal,needed,order);
  }
  yield* skip();
 }
 yield* visit(0,[]);
}
/** expr.c:sqlite3ExprCompare identity for the represented expression-index
 * grammar. Compare the generated parse structure, not reconstructed SQL text.
 * Parentheses are transparent; source/join provenance remains on WhereTerm. */
export function expressionStructuralIdentity(expression:ExprNode,skipTopCollate=false,columnIdentity?:(node:ExprReduction)=>string|null):string {
 const root=expression.reduction;if(!root||root.kind!=="reduction")return "";
 const identity=(value:LemonValue<SqlToken>):string=>{
  if(value.kind==="terminal"){const token=value.value;if(!token||token.kind==="space"||token.kind==="comment")return "";if(token.kind==="integer"){const raw=token.text.replaceAll("_","");try{let n:bigint;if(/^0x/i.test(raw)){n=BigInt(raw);if(n>0x7fffffffffffffffn&&n<=0xffffffffffffffffn)n-=0x10000000000000000n;}else n=BigInt(raw);if(n>=-0x8000000000000000n&&n<=0x7fffffffffffffffn)return `integer(${n})`;}catch{/* retain token identity */}}const text=token.kind==="id"||token.kind==="keyword"?sqliteAsciiFold(token.text):token.text;return `t(${token.kind}:${JSON.stringify(text)})`;}
  const column=columnIdentity?.(value);if(column!==null&&column!==undefined)return column;
  if(value.signature==="expr ::= LP expr RP")return identity(exprChildren(value)[0]!);
  // expr.c TK_IS/TK_ISNOT with literal NULL become TK_ISNULL/TK_NOTNULL.
  // Schema predicates and analyzed WHERE nodes must compare the same opcode.
  const nullOperand=notNullTarget(asExpr(value));
  if(nullOperand?.reduction)return `notnull(${identity(nullOperand.reduction)})`;
  return `r(${value.signature}:${value.children.map(identity).filter(Boolean).join(",")})`;
 };const comparable=skipTopCollate&&root.signature.startsWith("expr ::= expr COLLATE")?exprChildren(root)[0]!:root;return identity(comparable);
}
function directExprReductions(value:LemonValue<SqlToken>):ExprReduction[] {if(value.kind!=="reduction")return[];const out:ExprReduction[]=[];for(const child of value.children){if(child.kind!=="reduction")continue;if(child.signature.startsWith("expr ::="))out.push(child);else if(!child.signature.startsWith("select ::="))out.push(...directExprReductions(child));}return out;}
function isNullLiteral(expression:ExprNode):boolean {return expression.tokens.length===1&&sqliteAsciiFold(expression.tokens[0]!.text)==="null";}
/** expr.c:sqlite3ExprImpliesExpr TK_NOTNULL consumes its unary pLeft.
 * Both generated postfix forms and IS NOT NULL production denote that node. */
function notNullTarget(expression:ExprNode):ExprNode|null {
 const root=expression.reduction;if(!root||root.kind!=="reduction")return null;
 const r=unwrap(root),es=exprChildren(r);
 if(r.signature==="expr ::= expr ISNULL|NOTNULL"||r.signature==="expr ::= expr NOT NULL"){
  return asExpr(r).tokens.at(-1)?.text.toUpperCase()==="ISNULL"?null:asExpr(es[0]!);
 }
 if(r.signature!=="expr ::= expr IS NOT expr")return null;
 return es[1]&&isNullLiteral(asExpr(unwrap(es[1])))?asExpr(es[0]!):null;
}
/** expr.c:exprImpliesNotNull represented branches. When uncertain this returns
 * false, preserving whereUsablePartialIndex's correctness-first admission. */
function simpleColumnName(expression:ExprNode):string|null {const r=expression.reduction;if(!r||r.kind!=="reduction")return null;const u=unwrap(r);if(!(u.signature==="expr ::= ID|INDEXED|JOIN_KW"||u.signature.startsWith("expr ::= nm DOT nm")))return null;const ids=asExpr(u).tokens.filter(t=>t.kind==="id"||t.kind==="keyword");return ids.length?sqliteAsciiFold(ids.at(-1)!.text):null;}
// The schema predicate is parsed independently of the SELECT. For a column
// proof its unqualified name denotes this index's table; the query operand
// must be a resolved use of that same source and physical column. Never use
// the spelling of another source's column as evidence (expr.c:6698-6710).
type ProofIdentity=(query:ExprNode,target:ExprNode)=>boolean;
function partialProofIdentity(resolved:ResolvedSelect,source:ResolvedSource):ProofIdentity {
 return (query,target)=>{
  const name=simpleColumnName(target),r=query.reduction;
  if(name===null||!r||r.kind!=="reduction")return false;
  const plain=unwrap(r);
  if(simpleColumnName(asExpr(plain))===null)return false;
  const use=resolved.columnUses.find(item=>item.selectDepth===0&&item.expression===plain);
  if(!use||use.source!==source)return false;
  const column=use.columnIndex<0?null:source.table.columns[use.columnIndex];
  return column!==null&&column!==undefined&&sqliteAsciiFold(column.name)===name;
 };
}
function exprImpliesNotNull(expression:ExprNode,target:ExprNode,sameResolvedExpression:ProofIdentity,seenNot=false):boolean {
 if(sameResolvedExpression(expression,target))return !isNullLiteral(target);
 const r=expression.reduction;if(!r||r.kind!=="reduction")return false;/* exprImpliesNotNull walks only immediate Expr operands. The SELECT beneath IN must not contribute its result expression as an operand of TK_IN. */const es=exprChildren(r).map(asExpr),sig=r.signature;
 const propagatesBoth=sig.includes(" EQ|NE ")||sig.includes(" LT|GT|GE|LE ")||sig.includes(" PLUS|MINUS ")||sig.includes(" BITOR|LSHIFT|RSHIFT ")||sig.includes(" CONCAT ");if(propagatesBoth)seenNot=true;
 // expr.c:exprImpliesNotNull has no TK_AND/TK_OR cases. Top-level AND
 // splitting belongs to analyzeWhere. Never infer non-NULL through Boolean
 // operands: NULL AND false is false, NULL OR true is true.
 if(sig==="expr ::= expr AND expr")return false;
 // Bounded true-only OR proof compensates for absent upstream OR-derived
 // terms: every arm must independently prove the same target. It is NOT
 // valid beneath NOT/non-NULL contexts. See TRANSLATION R1 correction.
 if(sig==="expr ::= expr OR expr")return !seenNot&&es.length===2&&es.every(e=>exprImpliesNotNull(e,target,sameResolvedExpression,false));
 if(sig==="expr ::= expr in_op LP select RP"){const negated=r.children.some(child=>child.kind==="reduction"&&child.signature==="in_op ::= NOT IN");return !seenNot&&!negated&&!!es[0]&&exprImpliesNotNull(es[0],target,sameResolvedExpression,true);}
 if(sig==="expr ::= expr in_op LP exprlist RP")return exprImpliesNotNull(es[0]!,target,sameResolvedExpression,true);
 if(sig==="expr ::= expr between_op expr AND expr"){const negated=r.children.some(child=>child.kind==="reduction"&&child.signature==="between_op ::= NOT BETWEEN");if(seenNot||negated)return false;return es.slice(1).some(e=>exprImpliesNotNull(e,target,sameResolvedExpression,true))||exprImpliesNotNull(es[0]!,target,sameResolvedExpression,true);}
 if(propagatesBoth||sig.includes(" STAR|SLASH|REM ")||sig.includes(" BITAND|BITOR|LSHIFT|RSHIFT "))return es.some(e=>exprImpliesNotNull(e,target,sameResolvedExpression,seenNot));
 if(sig==="expr ::= LP expr RP"||sig==="expr ::= expr COLLATE ID|STRING"||sig==="expr ::= PLUS|MINUS expr")return !!es[0]&&exprImpliesNotNull(es[0],target,sameResolvedExpression,seenNot);
 if(sig==="expr ::= NOT expr"||sig==="expr ::= BITNOT expr")return !!es[0]&&exprImpliesNotNull(es[0],target,sameResolvedExpression,true);
 if((sig==="expr ::= expr IS expr"||sig==="expr ::= expr IS NOT expr")&&!seenNot){const truth=expression.tokens.at(-1);if(truth&&["true","false"].includes(sqliteAsciiFold(truth.text))&&sig==="expr ::= expr IS expr")return !!es[0]&&exprImpliesNotNull(es[0],target,sameResolvedExpression,true);}
 return false;
}
function isIntegerZero(expression:ExprNode):boolean {const r=expression.reduction;if(!r||r.kind!=="reduction")return false;if(r.signature==="expr ::= LP expr RP"||r.signature==="expr ::= PLUS|MINUS expr"){const es=exprChildren(r);return es.length===1&&isIntegerZero(asExpr(es[0]!));}if(r.signature!=="expr ::= term")return false;const term=r.children.find((child):child is ExprReduction=>child.kind==="reduction"&&child.signature.startsWith("term ::="));if(!term||term.signature!=="term ::= INTEGER")return false;const token=asExpr(term).tokens[0];if(!token)return false;try{return BigInt(token.text.replaceAll("_",""))===0n}catch{return false;}}
function iifCondition(expression:ExprNode):ExprNode|null {const r=expression.reduction;if(!r||r.kind!=="reduction")return null;const es=directExprReductions(r);if(r.signature.startsWith("expr ::= ID|INDEXED|JOIN_KW LP")){const name=expression.tokens[0]&&sqliteAsciiFold(expression.tokens[0].text);if(name!=="iif"&&name!=="if")return null;if(es.length===2)return asExpr(es[0]!);if(es.length===3&&(isNullLiteral(asExpr(es[2]!))||isIntegerZero(asExpr(es[2]!))||sqliteAsciiFold(asExpr(es[2]!).tokens[0]?.text??"")==="false"))return asExpr(es[0]!);return null;}if(r.signature==="expr ::= CASE case_operand case_exprlist case_else END"){const operand=r.children.find((child):child is ExprReduction=>child.kind==="reduction"&&child.signature.startsWith("case_operand ::="));if(operand?.signature!=="case_operand ::=")return null;const hasElse=r.children.some(child=>child.kind==="reduction"&&child.signature==="case_else ::= ELSE expr");if(es.length!==2+(hasElse?1:0))return null;if(!hasElse||isNullLiteral(asExpr(es[2]!))||isIntegerZero(asExpr(es[2]!))||sqliteAsciiFold(asExpr(es[2]!).tokens[0]?.text??"")==="false")return asExpr(es[0]!);}return null;}
function exprImpliesExpr(query:ExprNode,predicate:ExprNode,sameResolvedExpression:ProofIdentity):boolean {if(sameResolvedExpression(query,predicate))return true;const pr=predicate.reduction;if(pr?.kind==="reduction"&&pr.signature==="expr ::= expr OR expr"&&directExprReductions(pr).some(e=>exprImpliesExpr(query,asExpr(e),sameResolvedExpression)))return true;const target=notNullTarget(predicate),queryTarget=notNullTarget(query);if(target!==null&&queryTarget!==null&&sameResolvedExpression(queryTarget,target))return true;if(target!==null&&exprImpliesNotNull(query,target,sameResolvedExpression))return true;const condition=iifCondition(query);return condition!==null&&exprImpliesExpr(condition,predicate,sameResolvedExpression);}
function stripExprParens(node:ExprReduction):ExprReduction {
 while(node.signature==='expr ::= LP expr RP')node=exprChildren(node)[0]!;
 return node;
}
function splitExpressionAnd(expression:ExprNode,out:ExprNode[],schemaParensTransparent:boolean):void {
 const raw=expression.reduction;
 const reduction=schemaParensTransparent&&raw?.kind==='reduction'?stripExprParens(raw):raw;
 if(reduction?.kind==='reduction'&&reduction.signature==='expr ::= expr AND expr'){
  for(const child of exprChildren(reduction))splitExpressionAnd(asExpr(child),out,schemaParensTransparent);
 }else out.push(expression);
}
// where.c:3915ff operates on the schema's SELF predicate. Parentheses are
// transparent; COLLATE and unary operators are not a left TK_COLUMN.
function partialSelfColumn(index:IndexNode,node:ExprReduction):number {
 if(node.signature!=='expr ::= ID|INDEXED|JOIN_KW'&&!node.signature.startsWith('expr ::= nm DOT nm'))return -1;
 const names=asExpr(node).tokens.filter(t=>t.text!=='.').map(t=>dequotedName(t.text));
 if(names.length>1&&names.at(-2)!==sqliteAsciiFold(index.table.name))return -1;
 return index.table.columns.findIndex(column=>sqliteAsciiFold(column.name)===names.at(-1));
}
function partialConstant(index:IndexNode,node:LemonValue<SqlToken>):boolean {
 if(node.kind==='terminal')return true;
 const sig=node.signature;
 // expr.c:exprIsConst(mode 1, no Parse), after resolve.c set EP_ConstFunc.
 if(sig.startsWith('select ::=')||sig.startsWith('expr ::= expr in_op nm ')||sig.startsWith('expr ::= RAISE'))return false;
 if(sig==='expr ::= expr in_op LP exprlist RP'&&unwrap(exprChildren(node)[0]!).signature==='expr ::= LP nexprlist COMMA expr RP')return false;
 if(sig==='expr ::= ID|INDEXED|JOIN_KW'||sig.startsWith('expr ::= nm DOT nm')){
  return partialSelfColumn(index,node)<0&&/^(true|false)$/i.test(asExpr(node).tokens[0]?.text??'')&&asExpr(node).tokens.length===1;
 }
 if(sig.startsWith('expr ::= ID|INDEXED|JOIN_KW LP')||sig==='term ::= CTIME_KW'){
  const name=asExpr(node).tokens[0]?.text;
  if(!name||!builtinFunction(dequotedName(name))?.flags.some(flag=>flag==='constant'||flag==='slow-changing'))return false;
 }
 return node.children.every(child=>partialConstant(index,child));
}
function partialScanConstants(index:IndexNode):bigint {
 const equalityBit=(node:ExprReduction):bigint=>{
  const [lhs,rhs]=exprChildren(node);
  if(!lhs||!rhs)return 0n;
  const is=node.signature==='expr ::= expr IS expr'||node.signature==='expr ::= expr IS NOT DISTINCT FROM expr';
  if(!is&&(node.signature!=='expr ::= expr EQ|NE expr'||node.children.some(part=>part.kind==='terminal'&&['!=','<>'].includes(part.value.text))))return 0n;
  let left=lhs;
  while(left.signature==='expr ::= LP expr RP')left=exprChildren(left)[0]!;
  const i=partialSelfColumn(index,left),column=index.table.columns[i];
  if(!column||i>=63||column.affinity==='blob'||!partialConstant(index,rhs))return 0n;
  let plain=rhs;
  while(plain.signature==='expr ::= LP expr RP')plain=exprChildren(plain)[0]!;
  const truth=unwrap(rhs),token=asExpr(truth).tokens[0]?.text??'';
  if(is&&(isNullLiteral(asExpr(plain))||(/^(true|false)$/i.test(token)&&truth.signature==='expr ::= ID|INDEXED|JOIN_KW'&&partialSelfColumn(index,truth)<0)))return 0n;
  // Explicit COLLATE on the RHS wins against the bare left column.
  const explicit=(value:LemonValue<SqlToken>):string|undefined=>{
   if(value.kind!=='reduction')return undefined;
   if(value.signature.startsWith('expr ::= expr COLLATE')){
    const token=value.children.filter(part=>part.kind==='terminal').at(-1);
    if(token?.kind==='terminal')return dequotedName(token.value.text);
   }
   for(const child of value.children){const found=explicit(child);if(found!==undefined)return found;}
  };
  return (explicit(rhs)??sqliteAsciiFold(column.collation??'binary'))==='binary'?1n<<BigInt(i):0n;
 };
 const visit=(raw:ExprReduction):bigint=>{
  const node=stripExprParens(raw);
  if(node.signature==='expr ::= expr AND expr'){
   const [lhs,rhs]=exprChildren(node);
   // where.c:3926–3961 recurses right, then tests only the immediate left.
   return visit(rhs!)|equalityBit(stripExprParens(lhs!));
  }
  return equalityBit(node);
 };
 const root=index.partialWhere?.reduction;
 return root?.kind==='reduction'?visit(root):0n;
}
/** where.c:whereUsablePartialIndex conservative represented branch. Exact
 * sqlite3ExprCompare identity is accepted. Wider OR/NOT-NULL implication is
 * uncertainty and omits the candidate rather than risking incomplete rows. */
function usablePartialIndex(index:IndexNode,terms:readonly WhereTerm[],source:ResolvedSource,ordinal:number,resolved?:ResolvedSelect,rightJoinDrain?:true):boolean {
 if(!index.partialWhere)return true;if(source.leftOfRightJoin||!resolved)return false;
 const sameResolvedExpression=partialProofIdentity(resolved,source);
 const exactFreshPredicate=(query:ExprNode,predicate:ExprNode):boolean=>{
  // Compare the schema SELF expression after mapping column references onto
  // the fresh singleton's resolved table occurrence, not by SQL text.
  const schemaId=expressionStructuralIdentity(predicate,false,node=>{
   const column=partialSelfColumn(index,node);
   return column<0?null:`column(${column})`;
  });
  const queryId=expressionStructuralIdentity(query,false,node=>{
   if(node.signature==='expr ::= LP expr RP'||node.signature.startsWith('expr ::= expr COLLATE'))return null;
   const use=resolved.columnUses.find(item=>item.selectDepth===0&&item.expression===node);
   return use?.source===source&&!use.mergedSources&&use.columnIndex>=0?`column(${use.columnIndex})`:null;
  });
  return schemaId===queryId;
 };
 // Schema DDL retains LP/RP reductions; parse.y:1176 returns the inner
 // Expr. The fresh SELF proof splits these ANDs independently of scan cost.
 const required:ExprNode[]=[];splitExpressionAnd(index.partialWhere,required,rightJoinDrain===true&&index.table.withoutRowid);
 const bit=sourceBit(ordinal);return required.every(predicate=>terms.some(term=>!term.virtual&&(term.prereqAll&bit)!==0n&&
  (exprImpliesExpr(term.expression,predicate,sameResolvedExpression)||
   (rightJoinDrain&&index.table.withoutRowid&&exactFreshPredicate(term.expression,predicate)))&&
  (!source.joinFromLeft.left&&!source.joinFromLeft.right||(term.outerOn&&term.joinOwner===ordinal))));
}
/** where.c:indexMightHelpWithOrderBy tests usefulness before full proof. */
function indexMightHelpWithOrderBy(index:IndexNode|null,ordinal:number,table:ResolvedSource["table"],order:readonly OrderRequirement[]):boolean {
 return table.kind==='table'&&!index?.unordered&&order.some(term=>term.sourceOrdinal===ordinal&&(term.expressionIdentity===undefined&&isIntegerPrimaryKeyAlias(table,term.column)||!!index?.physical?.fields.some(field=>field.role==="declared"&&fieldMatchesOrder(index.physical!,field,term))));
}
/** expr.c:2899 sqlite3ExprIsInteger with pParse=0: EP_IntValue only,
 * unary signs recurse; parentheses are transparent parse nodes. Do not use
 * runtime INTEGER conversion or constant folding to manufacture EP_IntValue. */
export function exprInteger32(value:ExprReduction):bigint|null {
 if(value.signature==="expr ::= LP expr RP")return exprInteger32(exprChildren(value)[0]!);
 if(value.signature==="expr ::= PLUS|MINUS expr"){
  const child=exprInteger32(exprChildren(value)[0]!);if(child===null)return null;
  return value.children.some(c=>c.kind==="terminal"&&c.value.text==="-")?-child:child;
 }
 if(value.signature!=="expr ::= term")return null;
 const term=value.children.find(c=>c.kind==="reduction");
 if(term?.kind!=="reduction"||term.signature!=="term ::= INTEGER")return null;
 const token=term.children.find(c=>c.kind==="terminal");if(token?.kind!=="terminal")return null;
 try{const n=BigInt(token.value.text.replaceAll("_",""));return n>=0n&&n<=2147483647n?n:null;}catch{return null;}
}
/** where.c:3037 whereLoopOutputAdjust. Cardinality is adjusted after run
 * costing, before insertion; residual predicates do not reduce physical work.
 * Likelihood/truthProb producers are not yet represented. TERM_HEURTRUTH
 * feeds builder-owned HIGHTRUTH/second-pass state (where.c3519/7086). SELFCULL
 * is published on the same immutable loop for standalone admission, not guessed
 * by its consumer from output cardinality or a nonempty residual list. */
function outputAdjust(loop:BtreeWhereLoop,clause:WhereClause,budget:WherePlanBudget,rowLogEst?:bigint):{outputRows:bigint;selfCulling:boolean} {
 const truth=budget.truth??=( {high:new Set(),heuristic:new Set(),secondPass:false} );
 const cap=loop.capability,used=cap?[...cap.equalitySlots.filter((a):a is IndexConstraintAdmission=>a!==null).map(a=>a.term),cap.lower?.term,cap.upper?.term,cap.rowidEquality?.term,cap.rowidLower?.term,cap.rowidUpper?.term].filter((t):t is WhereTerm=>!!t):[];
 const self=sourceBit(loop.sourceOrdinal),allowed=loop.prereq|self;
 let rows=loop.outputRows,reduce=0n,selfCulling=loop.selfCulling??false;
 for(const term of clause.terms){
  if(term.virtual||(term.prereqAll&~allowed)!==0n||(term.prereqAll&self)===0n)continue;
  if(used.some(t=>t===term||t.parentId===term.id))continue;
  budget.progressCheck?.(); // where.c:3060, after unused-term proof, before output reduction.
  // where.c WHERE_SELFCULL: exact local prerequisite ownership, then
  // null-rejecting WO_EQ/LT/LE/GT/GE/IN, or a non-outer target. IS and
  // IS NULL deliberately do not prove culling of a null-extended row.
  if(term.prereqAll===self&&(['eq','lt','le','gt','ge','in'].includes(term.operator??'')||(!loop.source.joinFromLeft.left&&!loop.source.leftOfRightJoin)))selfCulling=true;
  rows--;
  if((term.operator==="eq"||term.operator==="is")&&!truth.high.has(term)){
   // sqlite3ExprIsInteger tests the syntactic right operand, not the indexed
   // orientation. Only literal +/- integer leaves qualify, not folded math.
   const root=term.expression.reduction,rhs=root?.kind==="reduction"?expressionOperand(root,1):undefined;
   const smallValue=rhs?exprInteger32(rhs):null,small=smallValue!==null&&smallValue>=-1n&&smallValue<=1n;
   const k=small?10n:20n;if(reduce<k){truth.heuristic.add(term);reduce=k;}
  }
 }
 if(loop.source.table.kind!=='table')throw new Error('physical output adjustment on module');
 const limit=(rowLogEst??BigInt(loop.source.table.nRowLogEst))-reduce;
 return {outputRows:rows>limit?limit:rows,selfCulling};
}
function insertWhereLoop(loop:BtreeWhereLoop,source:ResolvedSource,sourceOrdinal:number,clause:WhereClause,options:CandidateOptions,loops:WhereLoop[],budget:WherePlanBudget,completion:{done:boolean}):boolean {
  if(source.table.kind!=='table')throw new Error('physical insertion on module');
  const table=source.table;
  const candidate=freeze({...loop,...(loop.kind==="multi-or"?{outputRows:loop.outputRows}:outputAdjust(loop,clause,budget,options.rowLogEst)),sortIdentity:loop.kind==="multi-or"?0:indexMightHelpWithOrderBy(loop.capability?.index??null,sourceOrdinal,source.table,options.orderBy)?(loop.capability?.index?table.indexes.indexOf(loop.capability.index)+2:1):0});
  if(options.orSet){const cap=loop.capability,nLTerm=loop.kind==="multi-or"?1:cap?cap.nEq+Number(!!cap.lower)+Number(!!cap.upper)+Number(!!cap.rowidEquality)+Number(!!cap.rowidLower)+Number(!!cap.rowidUpper):0;if(budget.remaining===0n){completion.done=true;return whereOrCollect(options.orSet,budget,nLTerm,{prereq:0n,rRun:0n,nOut:0n});}budget.remaining--;const adjusted=whereLoopAdjustCost(options.ordinaryLoops?[...options.ordinaryLoops,...loops]:loops,candidate);if(nLTerm)whereOrInsert(options.orSet,adjusted.prereq,adjusted.runCost,adjusted.outputRows);return true;}
  return whereLoopInsert(loops,candidate,budget,options.ordinaryLoops);

}
/** where.c:3290/3490/3601: each equality proposal owns the extracted
 * prefix through insertion and recursion. NOTFOUND leaves the inherited valid
 * prefix untouched; IN restores it for every member. A child cannot publish
 * its prefix into a sibling, including generator close and thrown work checks. */
function sampleFrames(index:IndexNode,probe:Stat4Probe|undefined){
 const counts:(bigint|null)[]=[];
 const enter=(admission:IndexConstraintAdmission,equality:readonly (IndexConstraintAdmission|null)[])=>{
  const slot=equality.length,valid=probe?.nRecValid,active=probe?.nField,length=counts.length;
  try{
   const hasMultiplier=equality.some(a=>a===null||a.operator==="in"&&literalInLogEst(a.term)!==0n);
   counts[slot]=probe&&index.stat4&&slot<index.stat4.nSampleCol&&!hasMultiplier?sampleEquality(index,probe,admission,slot):null;
  }catch(error){if(probe){probe.nRecValid=valid!;probe.nField=active!;}counts.length=length;throw error;}
  return ()=>{if(probe){probe.nRecValid=valid!;probe.nField=active!;}counts.length=length;};
 };
 return {counts,enter};
}
/** Direct invocation of the same AddBtreeIndex production/insertion owners.
 * Unlike AddBtree, this starts at the recursive template, not its full scan. */
export function btreeIndexLoops(source:ResolvedSource,sourceOrdinal:number,index:IndexNode,clause:WhereClause,options:CandidateOptions):readonly WhereLoop[]{
 const loops:WhereLoop[]=[],budget=options.planBudget??{remaining:21000n},completion=options.completion??{done:false},result={ok:true};completion.done=false;
 const own:WhereTerm[]=[];
 if(!options.resolved)for(let wc:WhereClause|null=clause;wc;wc=wc.outer)for(const term of wc.terms)if(term.left?.source===source&&term.outerJoinSafe.mayDrive&&leftTargetCompatible(term,source,sourceOrdinal))own.push(term);
 const sampleProbe=index.stat4?.nSample&&index.physical?new Stat4Probe(index.physical.keyInfo,()=>budget.progressCheck?.(),budget.reserveProbe,budget.reprepare):undefined;
 const frames=sampleFrames(index,sampleProbe);
 try{for(const cap of whereLoopAddBtreeIndex(index,own,sourceOrdinal,options.neededColumns,options.orderBy,source,options.skipScan!==false,options.inSeekScan!==false,options.resolved?{clause,resolved:options.resolved,source,result,progressCheck:budget.progressCheck,sampleEnter:frames.enter}:undefined)){
 result.ok=insertWhereLoop(indexCandidate(cap,source,sourceOrdinal,index,clause,{...options,planBudget:budget,sampleProbe,sampleCounts:options.resolved?frames.counts:undefined}),source,sourceOrdinal,clause,options,loops,budget,completion);
 }}finally{sampleProbe?.release();}
 completion.done=!result.ok;return Object.freeze(loops);
}
function indexCandidate(proposal:BtreeCapability,source:ResolvedSource,sourceOrdinal:number,index:IndexNode,clause:WhereClause,options:CandidateOptions):BtreeWhereLoop {
 // where.c:4189–4229: the drain has no destination Select. The ordinary
 // colUsed proof can affect cost without making this loop index-only. The
 // schema-wide covering branch is independent of that Select (build.c:4305).
 const freshWr=options.rightJoinDrain&&index.table.withoutRowid;
 const physical=proposal.physicalIndex!;
 const coversTable=freshWr&&(index.origin==='primary-key'||(index.origin==='create'&&index.table.columns.every(column=>
  physical.fields.some(field=>field.column===column))));
 const covering=freshWr?index.origin==='primary-key':proposal.covering;
 // Even a schema-wide covering secondary positions the borrowed primary:
 // wherecode.c:2171 excludes WHERE_RIGHT_JOIN from omitTable.
 const cap=covering===proposal.covering?proposal:freeze({...proposal,covering,needsTableLookup:!covering});
 // A full scan uses missing column demand; recursive seeks use IDX_ONLY
 // (where.c:4250ff vs 3558ff). TOPBIT remains missing without a Select
 // to walk, and virtual generated columns do not clear colNotIdxed bits.
 const needed=freshWr?[...options.neededColumns]:[];
 // resolve.c:876ff expands a resolved reference to a generated column.
 const costDemand=needed.some(need=>!('kind' in need)&&need.generatedExpr!==null)
  ? index.table.columns : needed;
 const scanConstants=freshWr&&!coversTable&&proposal.constrainedFields===0?partialScanConstants(index):0n;
 const chargeLookup=!freshWr?cap.needsTableLookup:!coversTable&&(proposal.constrainedFields!==0||
  costDemand.some(need=>{
   if('kind' in need)return true;
   const ordinal=index.table.columns.indexOf(need);
   return ordinal<0||ordinal>=63||((scanConstants&(1n<<BigInt(ordinal)))===0n&&
    (!coveringField(index,physical,need)||need.generatedStorage==='virtual'));
  }));
 const selected=[...cap.equalitySlots,cap.lower,cap.upper].filter((a):a is IndexConstraintAdmission=>a!==null),prereq=selected.reduce((mask,admission)=>mask|admission.term.prereqRight,options.sourcePrereq??0n),estimate=indexLoopEstimate(index,cap,source,clause,options.resolved,options.sampleProbe,options.planBudget,options.sampleCounts,chargeLookup),owned=clause.terms.filter(term=>(term.prereqAll&sourceBit(sourceOrdinal))!==0n);
 return freeze({source,sourceOrdinal,prereq,capability:cap,kind:"index",...(freshWr?{plannerIndexOnly:coversTable}:{}),indexRowSize:BigInt(index.szIdxRow),setupCost:0n,runCost:estimate.run,outputRows:estimate.rows,terms:Object.freeze(owned)});
}
/** whereLoopAddBtree's deterministic no-stat candidate subset. */
export function btreeLoops(source:ResolvedSource,sourceOrdinal:number,clause:WhereClause,options:CandidateOptions):readonly WhereLoop[] {
 if(source.table.kind!=='table')throw new Error("module dispatched to physical candidate builder");

 const table=source.table;
 if(options.forcedIndex&&options.notIndexed)throw new WherePlanningUnsupportedError("INDEXED BY and NOT INDEXED conflict");
 if(options.forcedIndex&&options.forcedIndex.table!==source.table)throw new WherePlanningUnsupportedError("forced index does not belong to source table");
 // build.c:sqlite3KeyInfoOfIndex deactivates unknown-CollSeq indexes;
 // where.c:wherePathSolver reports no query solution for forced use.
 if(options.forcedIndex&&!options.forcedIndex.physical){
   if(missingIndexCollation(options.forcedIndex))throw new SqlParseError("no query solution");
   throw new WherePlanningUnsupportedError(`unsupported physical index layout: ${options.forcedIndex.name}`);
 }
 const primary=source.table.withoutRowid?source.table.indexes.find(index=>index.origin==="primary-key"):undefined;
 const completion=options.completion??{done:false};completion.done=false;
 const sourcePrereq=options.sourcePrereq??0n;
 const scanOrder=options.orderBy.find(term=>term.sourceOrdinal===sourceOrdinal&&term.expressionIdentity===undefined&&isIntegerPrimaryKeyAlias(table,term.column)&&(!bigNullOrder(term)||physicalRowidHasNoNullPartition(source)))??null;
 const scanCapability:BtreeCapability=freeze({index:null,physicalIndex:null,nEq:0,nSkip:0,equalitySlots:Object.freeze([]),lower:null,upper:null,constrainedFields:0,orderTermsSatisfied:scanOrder?1:0,reverse:scanOrder?.descending??false,covering:true,needsTableLookup:false,rowidEquality:null,rowidLower:null,rowidUpper:null});
 // whereScanNext walks pWC then pOuter for constraint lookup. Keep the
 // clause-local residual inventory separate: outer constraints are not owned
 // by this arm, and outer OR parents must not trigger recursive exploration.
 const scanTerms:WhereTerm[]=[],seenTerms=new Set<WhereTerm>();
 if(!options.orSet)for(let wc:WhereClause|null=clause;wc;wc=wc.outer)for(const term of wc.terms)if(!seenTerms.has(term)){seenTerms.add(term);scanTerms.push(term);}
 const rowLogEst=options.rowLogEst??BigInt(table.nRowLogEst);
 const owned=clause.terms.filter(term=>(term.prereqAll&sourceBit(sourceOrdinal))!==0n),own=options.orSet?[]:scanTerms.filter(term=>term.left?.source===source&&term.outerJoinSafe.mayDrive&&leftTargetCompatible(term,source,sourceOrdinal)),scan:BtreeWhereLoop=freeze({source,sourceOrdinal,prereq:sourcePrereq,capability:scanCapability,kind:"table-scan",setupCost:0n,runCost:rowLogEst+16n-(source.table.indexes.some(index=>!!index.stat4?.nSample)?2n:0n),outputRows:rowLogEst,terms:Object.freeze(owned)});
 // where.c:4031–4061,4119–4145: WR starts at the real index list.
 // NOT INDEXED cuts off only the synthetic rowid sPk's link to that list.
 const loops:WhereLoop[]=[],budget=options.planBudget??{remaining:21000n};
 const insert=(loop:BtreeWhereLoop):boolean=>insertWhereLoop(loop,source,sourceOrdinal,clause,options,loops,budget,completion);
 // whereLoopFindLesser's SETUP-INVARIANT requires auto before zero-setup
 // scans/indexes. Cost-only OR builders must never inherit this capability.
 if(options.automaticIndex&&!options.rightJoinDrain&&!options.orSet&&!options.forcedIndex&&!options.notIndexed){
  for(const automatic of automaticIndexCandidates(source,sourceOrdinal,clause,{...options.automaticIndex,sourcePrereq:sourcePrereq|options.automaticIndex.sourcePrereq},options.resolved,rowLogEst)){
   const loop:BtreeWhereLoop=freeze({source,sourceOrdinal,prereq:automatic.prereq,kind:"automatic-index",automatic,capability:null,sortIdentity:0,setupCost:automatic.setupCost,runCost:automatic.runCost,outputRows:automatic.outputRows,terms:Object.freeze([automatic.seed])});
   if(!whereLoopInsert(loops,loop,budget,options.ordinaryLoops))return Object.freeze(loops);
  }
 }
 if(!options.forcedIndex&&!source.table.withoutRowid&&!insert(scan))return Object.freeze(loops);
 // A successful scan insertion is OK even when it consumed the last slot.
 if(!options.orSet&&budget.remaining===0n)return Object.freeze(loops);
 const rowid=own.filter(term=>term.left?.rowid&&term.operator!==null&&term.operator!=="is-null").sort((a,b)=>a.prereqRight<b.prereqRight?-1:a.prereqRight>b.prereqRight?1:a.id-b.id),rowEquals=rowid.filter(term=>term.operator==="eq"||term.operator==="is"),rowLowers=rowid.filter(term=>term.operator==="gt"||term.operator==="ge"),rowUppers=rowid.filter(term=>term.operator==="lt"||term.operator==="le");
 const rowOrder=scanOrder;
 function* rowCostTerms(upperOnly=false):Generator<WhereTerm> {
  // Suspend semantic admission at each proposal, including the enclosing
  // upper-only restart. Exhaustion closes both for-of iterators.
  const mask=(term:WhereTerm):boolean=>upperOnly?term.operator==="lt"||term.operator==="le":!!term.operator&&["eq","is","gt","ge","lt","le"].includes(term.operator);
  const target:ColumnBinding=freeze({source,sourceOrdinal,column:null,columnIndex:-1,rowid:true});
  const direct=function*():Generator<WhereTerm>{
   for(let wc:WhereClause|null=clause;wc;wc=wc.outer)for(const term of wc.terms)if(term.left?.source===source&&term.left.rowid&&mask(term))yield term;
  };
  // whereScanInit(sPk,-1) leaves zCollName null: no comparison affinity or
  // collseq filtering, but equivalence expansion/reverse-cycle proof applies.
  const candidates=options.resolved?scanWhereTerms(clause,target,options.resolved,mask):direct();
  for(const term of candidates){
   if((term.prereqRight&sourceBit(sourceOrdinal))!==0n)continue;
   if(!term.outerJoinSafe.mayDrive||!leftTargetCompatible(term,source,sourceOrdinal))continue;
   yield term;
  }
 }
 // where.c4835 excludes RIGHT/FULL, not LEFT: ON arms retain ownership
 // through orArmClause; WhereEnd owns final LEFT null extension.
 if(!source.table.withoutRowid&&!options.forcedIndex&&(options.orSet||rowEquals.length||rowLowers.length||rowUppers.length)){const make=(term:WhereTerm|null):RowidConstraint|null=>term&&term.operator?freeze({term,operator:term.operator,originalIndexedOperand:term.originalIndexedOperand,bound:bound(term.operator)}):null,propose=(rowEq:WhereTerm|null,rowLower:WhereTerm|null,rowUpper:WhereTerm|null):boolean=>{const rowidCovering=[...options.neededColumns].every(need=>need===ROWID_NEEDED),used=[rowEq,rowLower,rowUpper].filter((x):x is WhereTerm=>!!x),cap:BtreeCapability=freeze({index:null,physicalIndex:null,nEq:0,nSkip:0,equalitySlots:Object.freeze([]),lower:null,upper:null,constrainedFields:1,orderTermsSatisfied:rowOrder?1:0,reverse:rowOrder?.descending??false,covering:rowidCovering,needsTableLookup:!rowidCovering,rowidEquality:make(rowEq),rowidLower:make(rowLower),rowidUpper:make(rowUpper)});return insert(freeze({source,sourceOrdinal,prereq:used.reduce((m,t)=>m|t.prereqRight,sourcePrereq),capability:cap,kind:"rowid",indexRowSize:3n,setupCost:0n,runCost:logEstAdd(BigInt(table.nRowLogEst)<=10n?0n:BigInt(sqliteLogEst(BigInt(table.nRowLogEst))-33),(rowEq?0n:rangeRows(BigInt(table.nRowLogEst),!!rowLower,!!rowUpper))+16n),outputRows:rowEq?0n:rangeRows(BigInt(table.nRowLogEst),!!rowLower,!!rowUpper),terms:Object.freeze(owned)}));};{
 // sPk uses whereLoopAddBtreeIndex: insert current lower before restarting
 // upper-only scan, then resume stored term order. No Cartesian inventory.
 rowCost:for(const term of rowCostTerms()){
  if(term.operator==="eq"||term.operator==="is"){
   if(!propose(term,null,null))return Object.freeze(loops);
  }else if(term.operator==="gt"||term.operator==="ge"){
   const rc=propose(null,term,null);
   for(const upper of rowCostTerms(true)){
    if(upper.operator!=="lt"&&upper.operator!=="le")continue;
    if(!propose(null,term,upper))break;
   }
   // sPk uses the same ignored recursive upper return as real indexes.
   completion.done=!rc;
   if(!rc)return Object.freeze(loops);
  }else if(term.operator==="lt"||term.operator==="le"){
   if(!propose(null,null,term))return Object.freeze(loops);
  }
 }
 }}
 // AddBtree continues from successful sPk into real indexes even at zero.
 if(!options.orSet&&budget.remaining===0n)return Object.freeze(loops);
 const suppressPersistentIndexes=options.notIndexed&&!table.withoutRowid;
 const indexResult={ok:true};
 indexes:for(const index of source.table.indexes){const physicalPrimary=source.table.withoutRowid&&index.origin==="primary-key";if(suppressPersistentIndexes)continue;if(options.forcedIndex&&index!==options.forcedIndex)continue;if(!usablePartialIndex(index,clause.terms,source,sourceOrdinal,options.resolved,options.rightJoinDrain))continue;const sampleProbe=index.stat4?.nSample&&index.physical?new Stat4Probe(index.physical.keyInfo,()=>budget.progressCheck?.(),budget.reserveProbe,budget.reprepare):undefined;const frames=sampleFrames(index,sampleProbe);try{for(const cap of indexProposals(!!options.forcedIndex,indexResult,index,own,sourceOrdinal,options.neededColumns,options.orderBy,source,options.skipScan!==false,options.inSeekScan!==false,options.resolved?{clause,resolved:options.resolved,source,result:indexResult,progressCheck:budget.progressCheck,sampleEnter:frames.enter}:undefined)){indexResult.ok=true;if(!options.forcedIndex&&!physicalPrimary&&!(options.rightJoinDrain&&table.withoutRowid)&&!index.partialWhere&&cap.constrainedFields===0&&!indexMightHelpWithOrderBy(index,sourceOrdinal,source.table,options.orderBy)&&(!cap.covering||index.unordered||index.szIdxRow>=source.table.szTabRow))continue;if(!insert(indexCandidate(cap,source,sourceOrdinal,index,clause,{...options,planBudget:budget,sampleProbe,sampleCounts:options.resolved?frames.counts:undefined}))){indexResult.ok=false;}}}finally{sampleProbe?.release();}completion.done=!indexResult.ok;if(completion.done)return Object.freeze(loops);}

 // whereLoopAddOr. Copied cost builders share the construction budget;
 // physical branch choice is deliberately absent from the published union.
 // where.c4835 excludes RIGHT/FULL, not LEFT: ON arms retain ownership
 // through orArmClause; WhereEnd owns final LEFT null extension.
 // AddOr has no INDEXED BY veto: recursive AddBtree retains the forced index.
 // Non-single vector arms use the existing AND-owned field analysis below;
 // splitting fields again in the OR clause would duplicate their ownership.
 if(!options.notIndexed&&!source.joinFromLeft?.right&&!source.joinFromLeft?.outer&&!source.leftOfRightJoin){
  for(const parent of clause.terms){
   const info=parent.info;
   if(info?.kind!=="or"||(info.indexable&sourceBit(sourceOrdinal))===0n)continue;
   const sum:WhereOrSet={a:[]};let first=true;
   for(const arm of info.clause.terms.filter(term=>!term.virtual)){
    const armClause=orArmClause(arm,sourceOrdinal,clause,info.clause);
    if(!armClause)continue;
    const current:WhereOrSet={a:[]},armCompletion={done:false};
    btreeLoops(source,sourceOrdinal,armClause,{...options,orderBy:[],planBudget:budget,orSet:current,completion:armCompletion,ordinaryLoops:options.ordinaryLoops?[...options.ordinaryLoops,...loops]:loops});
    if(armCompletion.done){completion.done=true;return Object.freeze(loops);}
    if(!whereOrAccumulate(sum,current,first,logEstAdd))break;
    first=false;
    // Last successful arm remains OK at zero; publication owns DONE.
   }
   for(const cost of sum.a){if(!insert(freeze({source,sourceOrdinal,kind:"multi-or",orInfo:info,capability:null,sortIdentity:0,prereq:cost.prereq,setupCost:0n,runCost:cost.rRun+1n,outputRows:cost.nOut,terms:Object.freeze([parent])})))return Object.freeze(loops);}
   if(!options.orSet&&budget.remaining===0n)break;
  }
 }
 if(!options.orSet&&options.forcedIndex&&!loops.some(loop=>loop.kind==="index"||loop.kind==="multi-or"))throw new WherePlanningUnsupportedError(`forced index is unusable: ${options.forcedIndex.name}`);
 // No executable scan can supply this source. Do not demand the primary
 // descriptor when a secondary path is available; WhereBegin owns that open.
 if(!options.orSet&&!loops.length&&primary&&!primary.physical){const missing=missingIndexCollation(primary);if(missing)throw new SqlParseError(`no such collation sequence: ${missing}`);}
 return Object.freeze(loops);
}
/** where.c:whereLoopAddOr arm dispatch. Native tempWC carries one matching
 * stored orientation. This bounded immutable representation groups an original
 * direct term with its immediate commuted children: only the orientation for
 * the target drives access, while original identity survives child consumption.
 * AND info owns its clause; the OR clause is not an outer constraint scope.
 * Grouping is not a claim of general proposal-count or cost parity. */
export function orArmClause(arm:WhereTerm,sourceOrdinal:number,outer:WhereClause,owned?:WhereClause):WhereClause|null {
 if(arm.info?.kind==="and")return arm.info.clause;
 const terms=[arm,...(owned?.terms.filter(term=>term.parentId===arm.id)??[])];
 return terms.some(term=>term.left?.sourceOrdinal===sourceOrdinal)?whereClause(terms,outer):null;
}
/** wherecode.c Case 5 constructs xN AND w, distinct from whereLoopAddOr's
 * cost exploration. Only original indexable enclosing terms enter w. The
 * original parent predicate remains owned by the common body. Row-value
 * slices cannot be factored into an arm's enclosing constraints.
 * Do not borrow pOuter unfiltered: EP_Subquery must never be an arm key. */
export function orRuntimeArmClause(arm:WhereTerm,sourceOrdinal:number,outer:WhereClause,owned?:WhereClause):WhereClause|null {
 const hasSubquery=(value:LemonValue<SqlToken>):boolean=>value.kind==='reduction'&&
  (value.signature.startsWith('select ::=')||value.children.some(hasSubquery));
 const factored:WhereTerm[]=[];
 if(!arm.outerOn){
  for(const term of outer.terms){
   if(term.virtual||term.rowValueRole==='slice'||term.outerOn||term.operator===null)continue;
   if(term.expression.reduction&&hasSubquery(term.expression.reduction))continue;
   factored.push(term);
  }
 }
 const scope=whereClause(factored);
 if(arm.info?.kind==='and')return whereClause(arm.info.clause.terms,scope);
 const terms=[arm,...(owned?.terms.filter(term=>term.parentId===arm.id)??[])];
 return terms.some(term=>term.left?.sourceOrdinal===sourceOrdinal)?whereClause(terms,scope):null;
}
/** build.c:sqlite3DefaultRowEst, analyze.c:analysisLoader: the slots
 * after slot zero are absolute prefix cardinalities, not decrements. */
function rangeRows(rows:bigint,lower:boolean,upper:boolean,virtualLower=false):bigint {
 // whereRangeScanEst: clamp nNew before choosing min(nOut-boundCount,nNew).
 const bounds=BigInt(Number(lower)+Number(upper));
 if(bounds===0n)return rows;
 const adjusted=rows-20n*(bounds-(virtualLower?1n:0n))-(bounds===2n?20n:0n);
 const nNew=adjusted<10n?10n:adjusted;
 return rows-bounds<nNew?rows-bounds:nNew;
}
/** Literal scalar IN list cardinality, where.c:3360. Count immediate
 * semantic list entries, not nested expression commas or distinct values. */
function literalInLogEst(term:WhereTerm):bigint {
 // where.c:3334: SELECT RHS uses the native 25-row tuning estimate, not
 // result execution or a fabricated expression list. Scalar first branch;
 // vector repeated-term multiplicity is not admitted by this carrier yet.
 if(term.inSelectRhs)return 46n;
 const root=term.expression.reduction;
 const list=root?.kind==="reduction"?root.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("exprlist ::=")):undefined;
 const n=list?.kind==="reduction"?directExprReductions(list).length:0;
 if(n===0)throw new Error("IN admission requires a nonempty expression list");
 return BigInt(sqliteLogEst(BigInt(n)));
}
/** whereEqualScanEst/whereInScanEst: unavailable is fallback, not NULL. */
function sampleOperand(a:IndexConstraintAdmission):LemonValue<SqlToken>|undefined {
 const root=a.term.expression.reduction;
 return root?.kind==="reduction"?exprChildren(root)[a.originalIndexedOperand==="left"?1:0]:undefined;
}
function sampleSet(probe:Stat4Probe,a:IndexConstraintAdmission,slot:number,expr=sampleOperand(a)):boolean {
 // The grammar RHS is only a carrier; never estimate from its empty token.
 // Byte-owned prefix bounds currently retain generic range selectivity.
 if(a.term.likePrefix)return false;
 if(a.operator==="is-null"||a.term.virtualNull){probe.setLiteral(slot,null);return true;}
 return probe.setExpression(slot,expr,a.field.column?.affinity??"blob");
}
function sampleEquality(index:IndexNode,probe:Stat4Probe,a:IndexConstraintAdmission,slot:number):bigint|null {
 if(probe.nRecValid<slot)return null;
 const one=(expr:LemonValue<SqlToken>|undefined):bigint|null=>{
  if(slot+1>=index.physical!.fields.length)return 1n;
  if(!sampleSet(probe,a,slot,expr))return null;
  probe.nRecValid=slot+1;probe.nField=slot+1;
  return whereKeyStats(index.stat4!,probe,false).equal;
 };
 if(a.operator!=="in")return one(sampleOperand(a));
 const root=a.term.expression.reduction;
 const list=root?.kind==="reduction"?root.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("exprlist ::=")):undefined;
 if(!list)return null;
 const valid=probe.nRecValid,active=probe.nField;
 let total=0n;
 for(const expr of directExprReductions(list)){
  try{const n=one(expr);if(n===null)return null;total=BigInt.asUintN(64,total+n);}
  finally{probe.nRecValid=valid;probe.nField=active;}
 }
 const max=logEstToInt(BigInt(index.rowLogEst[0]??99));
 return total>max?max:total;
}
// util.c sqlite3LogEstToInt. Required by IN's clamp, not nRowEst0.
function logEstToInt(n:bigint):bigint {
 let x=n%10n;n/=10n;if(x>=5n)x-=2n;else if(x>=1n)x-=1n;
 if(n>60n)return (1n<<63n)-1n;
 return n>=3n?(x+8n)<<(n-3n):(x+8n)>>(3n-n);
}
/** whereRangeScanEst's known-prefix scalar KeyStats branch. */
function sampleRange(index:IndexNode,probe:Stat4Probe,cap:BtreeCapability,rows:bigint):bigint {
 if(!cap.lower&&!cap.upper)return rows;
 const valid=probe.nRecValid,active=probe.nField;
 let lower=cap.lower,upper=cap.upper,lo=0n,hi=index.stat4!.nRowEst0,li=-2,ui=-1;
 try{
  probe.nField=valid;
  if(cap.nEq){const a=whereKeyStats(index.stat4!,probe,false);lo=a.less;hi=BigInt.asUintN(64,a.less+a.equal);}
  if(cap.physicalIndex!.fields[cap.nEq]!.descending)[lower,upper]=[upper,lower];
  if(lower&&sampleSet(probe,lower,cap.nEq)){
   probe.nField=cap.nEq+1;const a=whereKeyStats(index.stat4!,probe,false);li=a.sample;
   const n=BigInt.asUintN(64,a.less+((lower.operator==="gt"||lower.operator==="le")?a.equal:0n));
   if(n>lo)lo=n;rows--;lower=null;
  }
  if(upper&&sampleSet(probe,upper,cap.nEq)){
   probe.nField=cap.nEq+1;const a=whereKeyStats(index.stat4!,probe,true);ui=a.sample;
   const n=BigInt.asUintN(64,a.less+((upper.operator==="gt"||upper.operator==="le")?a.equal:0n));
   if(n<hi)hi=n;rows--;upper=null;
  }
  let next=hi>lo?BigInt(sqliteLogEst(hi-lo))-(li===ui?20n:0n):10n;
  if(next<rows)rows=next;
  return rangeRows(rows,!!lower,!!upper,!!lower?.term.virtualNull);
 }finally{probe.nField=active;probe.nRecValid=valid;}
}
function indexLoopEstimate(index:IndexNode,cap:BtreeCapability,source:ResolvedSource,clause:WhereClause,resolved?:ResolvedSelect,probe?:Stat4Probe,budget?:WherePlanBudget,counts?:readonly (bigint|null)[],chargeLookup=cap.needsTableLookup):{run:bigint;rows:bigint}{
 const estimates=index.rowLogEst;
 const size=BigInt(estimates[0]??99),logSize=size<=10n?0n:BigInt(sqliteLogEst(size)-33);
 let rows=size,inMul=0n;
 const valid=probe?.nRecValid,active=probe?.nField;
 if(probe&&!counts){probe.nRecValid=0;probe.nField=0;}
 try{
 for(let i=0;i<cap.nEq;i++){
   const admission=cap.equalitySlots[i];
   if(admission===null){const nIter=BigInt((estimates[i]??99)-(estimates[i+1]??23));rows-=nIter;inMul+=nIter+5n;continue;}
   if(!admission)throw new Error("missing equality slot");
   const saved=rows,nIn=admission.operator==="in"?literalInLogEst(admission.term):0n;
   const nOut=inMul===0n&&probe&&index.stat4&&i<index.stat4.nSampleCol?(counts?counts[i]??null:sampleEquality(index,probe,admission,i)):null;
   if(nOut){
    rows=BigInt(sqliteLogEst(nOut));
    if(i===0&&rows+10n>size&&budget){const truth=budget.truth??={high:new Set(),heuristic:new Set(),secondPass:false};truth.high.add(admission.term);if(truth.heuristic.has(admission.term))truth.secondPass=true;}
    if(rows>saved)rows=saved;
    rows-=nIn;
   }else {rows+=BigInt((estimates[i+1]??23)-(estimates[i]??99));if(admission.operator==="is-null")rows+=10n;}
   if(admission.operator==="in"){
     inMul+=literalInLogEst(admission.term);
   }
 }
 // where.c:whereRangeScanEst/whereRangeAdjust: each bound reduces by 20,
 // paired default bounds subtract another 20, clamp to 10 and at most
 // saved_nOut minus the number of bounds. Not a 10/20 total reduction.
 if(probe&&index.stat4?.nSample&&cap.nEq<index.stat4.nSampleCol&&(cap.lower||cap.upper)&&!cap.lower?.term.likePrefix){
  if(probe.nRecValid===cap.nEq)rows=sampleRange(index,probe,cap,rows);
  else{
   // whereRangeScanEst: invalid prefix uses scalar sample counts, not
   // KeyStats. A paired one-sample interval deliberately retains fallback.
   const lower=cap.lower?sampleOperand(cap.lower):undefined,upper=cap.upper?sampleOperand(cap.upper):undefined;
   const estimate=stat4SkipScanRange({probe,samples:index.stat4.samples,column:cap.nEq,
    affinity:cap.physicalIndex!.fields[cap.nEq]!.column?.affinity??"blob",
    ...(lower?{lower}:{}),...(upper?{upper}:{})});
   rows=estimate.done?rows-BigInt(estimate.adjust):rangeRows(rows,!!cap.lower,!!cap.upper,!!cap.lower?.term.virtualNull);
  }
 }else rows=rangeRows(rows,!!cap.lower,!!cap.upper,!!cap.lower?.term.virtualNull);
 const ratio=15n*BigInt(index.szIdxRow)/BigInt(index.table.szTabRow);
 const idx=cap.constrainedFields===0?rows+1n+ratio:logEstAdd(logSize,rows+1n+ratio);
 let lookup=rows+16n;
 if(cap.constrainedFields===0&&chargeLookup&&resolved){
  // where.c:4258–4278 and expr.c:exprIdxCover: stop at the FIRST
  // noncovered clause term. Other cursors do not require this table lookup.
  for(const term of clause.terms){
   const root=term.expression.reduction;
   if(!root||root.kind!=="reduction")break;
   const covered=resolved.columnUses.filter(use=>use.source===source&&reductionContains(root,use.expression)).every(use=>
    use.columnIndex<0?cap.physicalIndex!.fields.some(field=>field.role==="rowid-tail"):
    cap.physicalIndex!.fields.some(field=>fieldMatchesColumn(cap.physicalIndex!,field,source.table.columns[use.columnIndex]!)));
   if(!covered)break;
   lookup-=term.operator==="eq"||term.operator==="is"?20n:1n;
  }
 }
 return {run:(chargeLookup?logEstAdd(idx,lookup):idx)+inMul,rows:rows+inMul};
 }finally{if(probe){probe.nRecValid=valid!;probe.nField=active!;}}
}
/** where.c:whereSortingCost (LIMIT costing is a separate, unported branch). */
function sortCost(rows:bigint,columns:number,orderTerms:number,ordered:number,wantDistinct:boolean):bigint {
 let cost=rows+BigInt(sqliteLogEst(BigInt(Math.floor((columns+59)/30))));
 if(ordered>0)cost+=BigInt(sqliteLogEst(BigInt(Math.floor((orderTerms-ordered)*100/orderTerms)))-66);
 const logRows=wantDistinct&&rows>10n?rows-10n:rows;
 return cost+(logRows<=10n?0n:BigInt(sqliteLogEst(logRows)-33));
}
/** Internal source owner, shared by AddBtree and direct recursion controls.
 * Yields insertion templates; callers return insertion status through result. */
export const whereLoopAddBtreeIndex=capabilities;

/** where.c:4242–4295 inserts eligible full-index alternatives before
 * constrained recursion, even when an equality depends on a later cursor.
 * Otherwise a WR primary loses its prerequisite-free storage scan. */
function* indexProposals(forced:boolean,result:{ok:boolean},...args:Parameters<typeof capabilities>):Generator<BtreeCapability>{
 const [index,,ordinal,needed,order]=args;
 const physical=index.physical;
 // where.c uses already-owned column coverage only after structural gates.
 // Do not consume needed-column iterators for an excluded full-scan path.
 const structural=!!physical&&(forced||index.table.withoutRowid||!!index.partialWhere||indexMightHelpWithOrderBy(index,ordinal,index.table,order));
 const coveringPossible=!!physical&&!index.unordered&&index.szIdxRow<index.table.szTabRow;
 const scan=structural||coveringPossible?makeCapability(index,physical!,[],null,null,ordinal,needed,order):null;
 const eligible=!!scan&&(structural||scan.covering);
 if(eligible){
  yield scan!;
  // where.c4290: full scan DONE breaks the index loop, unlike recursive
  // children whose return is intentionally ignored by their parent frame.
  if(!result.ok)return;
 }
 for(const cap of whereLoopAddBtreeIndex(...args))if(cap.constrainedFields!==0||!eligible)yield cap;
}
/** where.c:whereLoopCheaperProperSubset / whereLoopAdjustCost: compare
 * admitted terms and index coverage, including case 2 across indexes. The
 * template is adjusted against loops inserted before it, never future loops. */
function properSubset(weak:WhereLoop,strong:WhereLoop):boolean {
 const a=weak.capability,b=strong.capability;
 if(weak.kind!=="index"||strong.kind!=="index"||!a||!b)return false;
 if(weak.runCost>strong.runCost&&weak.outputRows>strong.outputRows)return false;
 if(a.index===b.index&&a.nEq<b.nEq&&a.nSkip===0&&b.nSkip===0)return true;
 const terms=(cap:BtreeCapability)=>[...cap.equalitySlots,cap.lower,cap.upper].filter((x):x is IndexConstraintAdmission=>x!==null).map(x=>x.term);
 const left=terms(a),right=terms(b);
 if(left.length>=right.length || b.nSkip>a.nSkip || ((weak.plannerIndexOnly??a.covering)&&!(strong.plannerIndexOnly??b.covering)))return false;
 return left.every(term=>right.includes(term));
}
export function whereLoopInsertCandidates(loops:readonly WhereLoop[],budget:WherePlanBudget={remaining:21000n}):WhereLoop[]{
 const inserted:WhereLoop[]=[];
 for(const candidate of loops)if(!whereLoopInsert(inserted,candidate,budget))break;
 return inserted;
}
/** whereLoopAdjustCost reads the enclosing ordinary pLoops, including in
 * cost-only copied builders. It never inserts a branch physical choice. */
function whereLoopAdjustCost(inserted:readonly WhereLoop[],candidate:WhereLoop):WhereLoop {
 let template=candidate;
  if(candidate.kind==="index")for(const previous of inserted){
   if(previous.sourceOrdinal!==template.sourceOrdinal||previous.kind!=="index")continue;
   if(properSubset(previous,template))template=freeze({...template,runCost:template.runCost<previous.runCost?template.runCost:previous.runCost,outputRows:template.outputRows<previous.outputRows-1n?template.outputRows:previous.outputRows-1n});
   else if(properSubset(template,previous))template=freeze({...template,runCost:template.runCost>previous.runCost?template.runCost:previous.runCost,outputRows:template.outputRows>previous.outputRows+1n?template.outputRows:previous.outputRows+1n});
  }
 return template;
}
/** false is SQLITE_DONE; dropped and replaced templates still return OK. */
function whereLoopInsert(inserted:WhereLoop[],candidate:WhereLoop,budget:WherePlanBudget,ordinaryLoops:readonly WhereLoop[]=[]):boolean {
 if(budget.remaining===0n)return false;budget.remaining--;let template=candidate;
 template=whereLoopAdjustCost([...ordinaryLoops,...inserted],template);
  // whereLoopFindLesser: null means discard; list end means append.
  const lesser=(start:number):number|null=>{
   for(let i=start;i<inserted.length;i++){
    const old=inserted[i]!;
    if(old.sourceOrdinal!==template.sourceOrdinal||(old.sortIdentity??0)!==(template.sortIdentity??0))continue;
    if((old.setupCost!==0n&&template.setupCost!==0n&&old.setupCost!==template.setupCost)||old.setupCost<template.setupCost)throw new Error("WHERE setup invariant");
    // Native declared equality indexes replace auto regardless of estimated
    // run/output cost, but neither skip-scan nor IS NULL has that privilege.
    if(old.kind==="automatic-index"&&template.kind==="index"&&template.capability?.nSkip===0&&template.capability.equalitySlots.some(slot=>slot?.operator==="eq"||slot?.operator==="is")&&(old.prereq&template.prereq)===template.prereq)return i;
    if((old.prereq&template.prereq)===old.prereq&&old.setupCost<=template.setupCost&&old.runCost<=template.runCost&&old.outputRows<=template.outputRows)return null;
    if((old.prereq&template.prereq)===template.prereq&&old.runCost>=template.runCost&&old.outputRows>=template.outputRows)return i;
   }
   return inserted.length;
  };
  const at=lesser(0);if(at===null)return true;
  if(at<inserted.length){let tail=at+1;while(tail<inserted.length){const remove=lesser(tail);if(remove===null||remove===inserted.length)break;inserted.splice(remove,1);tail=remove;}inserted[at]=template;}
  else inserted.push(template);
 return true;
}
/** Exact port of util.c:sqlite3LogEstAdd for bigint LogEst units. */
export function logEstAdd(a:LogicalEstimate,b:LogicalEstimate):LogicalEstimate {const x=[10n,10n,9n,9n,8n,8n,7n,7n,7n,6n,6n,6n,5n,5n,5n,4n,4n,4n,4n,3n,3n,3n,3n,3n,3n,2n,2n,2n,2n,2n,2n,2n];if(a<b)return logEstAdd(b,a);const d=a-b;if(d>49n)return a;if(d>31n)return a+1n;return a+x[Number(d)]!;}
/** where.c:computeMxChoice default, without the unrepresented star heuristic. */
export function wherePathChoiceWidth(sourceCount:number):1|5|12{return sourceCount<=1?1:sourceCount===2?5:12;}
/** where.c:5835ff. Ordered traversal, unsorted accumulators and bounded slots. */
// Case5's recursive SrcList excludes already-positioned enclosing sources.
// Original source ordinals remain stable here: initialReady represents those
// outer sources, never remaining/unpositioned sources. Normal planning uses0.
/** wherePathSatisfiesOrderBy: ORDER proof for physical rowid
 * loops. Keep the matched mask and order-distinct state across loop boundaries;
 * a unique rowid prefix may be followed by an ordered inner loop. */
function joinedOrder(loops:readonly WhereLoop[],order:readonly OrderRequirement[],clause?:WhereClause,distinctBy=false):number|null {
 let matched=0n,distinct=true,ready=0n;
 const done=(1n<<BigInt(order.length))-1n;
 for(const loop of loops){
  if(!distinct||matched===done)break;
  const cap=loop.capability;
  if(!cap||loop.source.table.kind!=="table"||loop.source.table.withoutRowid||cap.index?.unordered){distinct=false;break;}
  // wherePathSatisfiesOrderBy credits ready scalar equalities even when
  // the current loop did not use them as search keys. In particular a
  // residual can make a materialized prefix's ORDER column constant.
  for(let i=0;i<order.length;i++){
   const term=order[i]!;
   if(term.sourceOrdinal!==loop.sourceOrdinal||term.expressionIdentity!==undefined||matched&(1n<<BigInt(i)))continue;
   const fixed=clause?.terms.find(t=>t.left?.source===loop.source&&t.left.columnIndex!==-2&&t.left.column===term.column
    && (t.prereqRight&~ready)===0n&&t.outerJoinSafe.mayDrive
    &&leftTargetCompatible(t,loop.source,loop.sourceOrdinal)
    &&(t.operator==='eq'||t.operator==='is'||t.operator==='is-null'));
   if(fixed&&(fixed.operator==='is-null'||term.column===null||term.collation===fixed.effectiveCollation))matched|=1n<<BigInt(i);
  }
  ready|=sourceBit(loop.sourceOrdinal);
  if(matched===done)break;
  const table=loop.source.table;
  const same=(term:OrderRequirement,column:ColumnNode|null)=>term.sourceOrdinal===loop.sourceOrdinal&&term.expressionIdentity===undefined&&(term.column===column||isIntegerPrimaryKeyAlias(table,term.column)&&isIntegerPrimaryKeyAlias(table,column));
  const fixed=cap.rowidEquality?[{column:null,operator:cap.rowidEquality.operator,collation:"binary"}]:cap.equalitySlots.flatMap(a=>a&&!a.field.expression&&a.operator!=="in"?[{column:a.field.column,operator:a.operator,collation:a.field.collation}]:[]);
  for(let i=0;i<order.length;i++)if(fixed.some(f=>same(order[i]!,f.column)&&order[i]!.collation===f.collation))matched|=1n<<BigInt(i);
  if(cap.rowidEquality)continue; // WHERE_ONEROW
  distinct=cap.index?.unique===true&&cap.nSkip===0;
  const fields=cap.physicalIndex?.fields??[{column:null,role:"rowid-tail",descending:false,collation:"binary"}];
  let reverse:boolean|null=null,rowidMatched=false;
  for(let j=0;j<fields.length;j++){
   const field=fields[j]!;
   // Expression nullability is not proved by the physical descriptor.
   const expressionField=cap.physicalIndex?.fields[j];
   const isExpression=!!expressionField?.expression;
   if(isExpression)distinct=false;
   const eq=cap.equalitySlots[j];
   if(eq&&eq.operator!=="in"){if(eq.operator==="is"||eq.operator==="is-null")distinct=false;continue;}
   if(field.column&&!field.column.notNull)distinct=false;
   const matches=(term:OrderRequirement)=>term.sourceOrdinal===loop.sourceOrdinal&&(isExpression
    ?fieldMatchesOrder(cap.physicalIndex!,expressionField!,term):same(term,field.column));
   const rowid=!isExpression&&(field.role==="rowid-tail"||isIntegerPrimaryKeyAlias(loop.source.table,field.column));
   const i=order.findIndex((term,i)=>(matched&(1n<<BigInt(i)))===0n&&
    (!distinctBy||matches(term)&&(rowid||term.collation===field.collation))),term=order[i];
   const needsNullPartition=term&&bigNullOrder(term)&&!(rowid&&!cap.physicalIndex&&physicalRowidHasNoNullPartition(loop.source));
   if(!term||!matches(term)||(!rowid&&term.collation!==field.collation)||needsNullPartition&&cap.nullPartition?.field!==j){
    if(j===0||j<(cap.index?.terms.length??1))distinct=false;
    break;
   }
   const rev=field.descending!==term.descending;
   if(reverse!==null&&reverse!==rev){distinct=false;break;}
   // Lowering already consumes each loop's retained reverse capability.
   if(!distinctBy&&rev!==cap.reverse){distinct=false;break;}
   reverse=rev;matched|=1n<<BigInt(i);if(rowid)rowidMatched=true;
  }
  if(rowidMatched)distinct=true;
  if(distinct)for(let i=0;i<order.length;i++)if(order[i]!.sourceOrdinal===loop.sourceOrdinal)matched|=1n<<BigInt(i);
 }
 if(matched===done)return order.length;
 if(distinct)return null;
 let prefix=0;while(matched&(1n<<BigInt(prefix)))prefix++;return prefix;
}
export function wherePathSolver(candidates:readonly (readonly WhereLoop[])[],sourceCount:number,maxChoices=wherePathChoiceWidth(sourceCount),orderTerms=0,resultColumns=1,sortRows:bigint|null=null,initialReady=0n,order:readonly OrderRequirement[]=[],clause?:WhereClause,distinct?:'implicit'|'explicit'):WherePath {
 if(!Number.isSafeInteger(maxChoices)||maxChoices<1)throw new RangeError("invalid WHERE choice width");
 let paths:WherePath[]=[freeze({loops:Object.freeze([]),ready:initialReady,reverse:0n,rows:0n,cost:0n,unsortedCost:0n,orderTermsSatisfied:orderTerms&&sourceCount?null:0})];
 // where.c:5812: indexed production loops always carry their immutable width.
 const indexedWidth=(loop:WhereLoop):bigint=>{if(loop.indexRowSize===undefined)throw new Error("indexed WHERE loop missing row width");return loop.indexRowSize;};
 const noBetter=(candidate:WhereLoop,baseline:WhereLoop):boolean=>candidate.kind!=="index"||baseline.kind!=="index"||indexedWidth(candidate)>=indexedWidth(baseline);
 for(let depth=0;depth<sourceCount;depth++){
  const next:WherePath[]=[];let worst=0,mxCost=0n,mxUnsort=0n;
  for(const path of paths)for(const group of candidates)for(const loop of group){
   const bit=sourceBit(loop.sourceOrdinal);if(path.ready&bit||(loop.prereq&~path.ready)!==0n)continue;
   if(loop.kind==="automatic-index"&&path.rows<3n)continue; // where.c smallouter
   let unsorted=loop.runCost+path.rows;if(loop.setupCost!==0n)unsorted=logEstAdd(loop.setupCost,unsorted);unsorted=logEstAdd(unsorted,path.unsortedCost);
   const ready=path.ready|bit,rows=path.rows+loop.outputRows;
   // where.c:wherePathSatisfiesOrderBy: an IPK equality is WHERE_ONEROW,
   // so it cannot disrupt the ordering delivered by a later loop. Retain
   // unknown ordering until that producer is visited; do not infer uniqueness
   // from a statistical nOut of zero. Once all ORDER terms are matched by
   // an outer loop, inner iteration cannot unmatch them (source obSat==obDone).
   // Partial joined proofs remain conservative.
   const singleton=(item:WhereLoop)=>item.kind==="rowid"&&item.capability?.rowidEquality!==null&&item.capability?.rowidEquality!==undefined;
   const ordered=path.orderTermsSatisfied===null
    ? order.length?joinedOrder([...path.loops,loop],order,clause,distinct==='implicit'): (path.loops.every(singleton)
       ? (loop.capability?.orderTermsSatisfied??0)>0&&(depth===sourceCount-1||(loop.capability?.orderTermsSatisfied??0)===orderTerms)?(loop.capability?.orderTermsSatisfied??0):singleton(loop)&&depth<sourceCount-1?null:0
       : 0)
    : path.orderTermsSatisfied;
   let cost=unsorted;if(ordered!==null&&ordered<orderTerms)cost=logEstAdd(unsorted,sortCost(sortRows??rows,resultColumns,orderTerms,ordered,distinct!==undefined))+3n;else unsorted-=2n;
   const proposal:WherePath=freeze({loops:Object.freeze([...path.loops,loop]),ready,reverse:path.reverse|(loop.capability?.reverse?bit:0n),rows,cost,unsortedCost:unsorted,orderTermsSatisfied:ordered});
   let slot=next.findIndex(old=>old.ready===ready&&((old.orderTermsSatisfied===null)===(proposal.orderTermsSatisfied===null)||depth===sourceCount-1));
   if(slot<0){
    if(next.length>=maxChoices&&(cost>mxCost||(cost===mxCost&&unsorted>=mxUnsort)))continue;
    slot=next.length<maxChoices?next.length:worst;
   }else{
    const old=next[slot]!;
    if(old.cost<cost||(old.cost===cost&&old.rows<rows)||(old.cost===cost&&old.rows===rows&&old.unsortedCost<unsorted)||(old.cost===cost&&old.rows===rows&&old.unsortedCost===unsorted&&noBetter(loop,old.loops[depth]!)))continue;
   }
   next[slot]=proposal;
   if(next.length>=maxChoices){worst=0;mxCost=next[0]!.cost;mxUnsort=next[0]!.rows;for(let i=1;i<next.length;i++){const old=next[i]!;if(old.cost>mxCost||(old.cost===mxCost&&old.unsortedCost>mxUnsort)){worst=i;mxCost=old.cost;mxUnsort=old.unsortedCost;}}}
  }
  paths=next;
 }
 // where.c:6168: exhausted construction leaves no complete path: SQLITE_ERROR,
 // not an unsupported SQL construct (public prepare maps SqlParseError to1).
 if(paths.length!==1)throw new SqlParseError("no query solution");return paths[0]!;
}

type ExprReduction=LemonValue<SqlToken>&{readonly kind:"reduction"};
function exprChildren(node:ExprReduction):ExprReduction[]{return node.children.filter((x):x is ExprReduction=>x.kind==="reduction"&&x.signature.startsWith("expr ::="));}
/** Project the parser carrier's Expr child without allocating an inventory.
 * where.c:3090 reads pExpr->pRight. No memo: borrowed mutable carriers must
 * remain live, including after the output-adjustment progress callback. */
function expressionOperand(node:ExprReduction,ordinal:number):ExprReduction|undefined {
 for(const child of node.children)if(child.kind==="reduction"&&child.signature.startsWith("expr ::=")){
  if(ordinal--===0)return child;
 }
 return undefined;
}
function asExpr(node:ExprReduction):ExprNode {const tokens:SqlToken[]=[];const collect=(x:LemonValue<SqlToken>):void=>{if(x.kind==="terminal"){if(x.value)tokens.push(x.value);}else x.children.forEach(collect)};collect(node);return Object.freeze({kind:"tokens",tokens:Object.freeze(tokens),reduction:node});}
function unwrap(node:ExprReduction):ExprReduction {let at=node;while(at.signature==="expr ::= LP expr RP"||at.signature.startsWith("expr ::= expr COLLATE")){const child=exprChildren(at)[0];if(!child)break;at=child;}return at;}
/** expr.c:sqlite3ExprSkipCollateAndLikely, with parse.y parentheses as
 * transparent carriers. Resolved builtin likely/unlikely/likelihood calls
 * carry EP_Unlikely upstream; do not skip arbitrary function arguments. */
function skipCollateAndLikely(node:ExprReduction,resolved?:ResolvedSelect):ExprReduction {
 // C resolveAlias has already replaced identifiers before this loop. In TS,
 // follow that carrier at every step, including function-list arguments.
 const copied=(value:ExprReduction):ExprReduction=>{
  let at=unwrap(value);
  while(resolved?.aliasUses?.has(at))at=unwrap(resolved.aliasUses.get(at)!);
  return at;
 };
 let at=copied(node);
 while(at.signature.startsWith("expr ::= ID|INDEXED|JOIN_KW LP")){
  const token=at.children.find(x=>x.kind==="terminal");
  const name=token?.kind==="terminal"?dequotedName(token.value.text):"";
  if(!["likely","unlikely","likelihood"].includes(name))break;
  const list=at.children.find((x):x is ExprReduction=>x.kind==="reduction"&&x.signature.startsWith("exprlist ::="));
  const args:ExprReduction[]=[];
  const collect=(part:ExprReduction):void=>{
   for(const child of part.children)if(child.kind==="reduction"){
    if(child.signature.startsWith("expr ::="))args.push(child);else collect(child);
   }
  };
  if(list)collect(list);
  if(args.length!==(name==="likelihood"?2:1))break;
  at=copied(args[0]!);
 }
 return producedExpressionTree(at,v=>singletonInProduction(v)) as ExprReduction;
}
function dequotedName(text:string,fold=true):string {
 const quote=text[0],end=quote==="["?"]":quote;
 if(quote==='"'||quote==="'"||quote==="`"||quote==="["){
  // util.c sqlite3Dequote stops at the first unescaped closing delimiter.
  // A CAST typetoken may include trailing size/name text after that quote.
  let value="";
  for(let i=1;i<text.length;i++){
   if(text[i]===end){if(text[i+1]!==end)break;value+=end;i++;}
   else value+=text[i];
  }
  text=value;
 }
 return fold?sqliteAsciiFold(text):text;
}
function reductionContains(root:ExprReduction,needle:ExprReduction):boolean {return root===needle||root.children.some(x=>x.kind==="reduction"&&reductionContains(x,needle));}
function columnUse(resolved:ResolvedSelect,node:ExprReduction){let plain=unwrap(node);while(resolved.aliasUses?.has(plain))plain=unwrap(resolved.aliasUses.get(plain)!);return resolved.columnUses.find(use=>use.selectDepth===0&&use.expression===plain);}
// resolve.c lookupName replaces FULL merged names with TK_FUNCTION coalesce.
// whereexpr.c:exprMightBeIndexed accepts TK_COLUMN, not its first constituent.
function binding(resolved:ResolvedSelect,node:ExprReduction):ColumnBinding|null {const use=columnUse(resolved,node);if(!use||use.mergedSources)return null;const column=use.columnIndex<0?null:use.source.table.columns[use.columnIndex]??null;return freeze({source:use.source,sourceOrdinal:resolved.sources.indexOf(use.source),column,columnIndex:use.columnIndex,rowid:use.columnIndex<0});}
/** whereexpr.c:exprMightBeIndexed: recursive uses are dependencies, not
 * ordinary bindings. A non-column operand may bind only an actual expression
 * field on the exact source whose uses it contains. -2 is XN_EXPR, not rowid. */
// expr.c sqlite3ExprCompare substitutes the query cursor for schema cursor -1.
// Resolve each leaf before discarding qualification; another alias of the same
// table must not become the indexed source merely because names match.
function indexedExpressionIdentity(resolved:ResolvedSelect,node:ExprReduction,source:ResolvedSource,strict=false):string {
 return expressionStructuralIdentity(asExpr(node),true,part=>{if(!['expr ::= ID|INDEXED|JOIN_KW','expr ::= nm DOT nm','expr ::= nm DOT nm DOT nm'].includes(part.signature))return null;const use=binding(resolved,part);if(!use)return strict?"unbound-column":null;if(use.source!==source)return `other-source(${use.sourceOrdinal},${use.columnIndex})`;return `r(expr ::= ID|INDEXED|JOIN_KW:t(id:${JSON.stringify(sqliteAsciiFold(use.column?.name??'rowid'))}))`;});
}
function indexedBinding(resolved:ResolvedSelect,node:ExprReduction):ColumnBinding|null {
 const direct=binding(resolved,node);if(direct)return direct;
 const mask=prereq(resolved,node);if(mask===0n)return null;
 for(const [sourceOrdinal,source] of resolved.sources.entries()){
  if(mask!==sourceBit(sourceOrdinal))continue;
  const identity=indexedExpressionIdentity(resolved,unwrap(node),source);
  if(source.table.kind==='table'&&source.table.indexes.some(index=>index.physical?.fields.some(field=>field.expression!==null&&expressionStructuralIdentity(field.expression,true)===identity)))return freeze({source,sourceOrdinal,column:null,columnIndex:-2,rowid:false});
 }
 return null;
}
function selectInLoopRhs(resolved:ResolvedSelect,node:ExprReduction,prereqRight:SourceMask):SelectInLoopRhs|undefined {
 if(node.signature!=="expr ::= expr in_op LP select RP"||node.children.some(child=>child.kind==='reduction'&&child.signature==='in_op ::= NOT IN'))return undefined;
 const reduction=node.children.find((child):child is ExprReduction=>child.kind==='reduction'&&child.signature.startsWith('select ::='));
 const select=reduction?.semantic as SelectNode|undefined;
 if(!select)return undefined;
 const find=(owner:ResolvedSelect):ResolvedSelect|undefined=>{
  if(owner.source===select)return owner;
  for(const child of owner.nested){const found=find(child);if(found)return found;}
  for(const arm of owner.compoundArms??[]){const found=find(arm);if(found)return found;}
  return undefined;
 };
 const plan=find(resolved);
 if(!plan)throw new Error('IN SELECT lost its resolved identity');
 const expression=asExpr(node),lhs=exprChildren(node)[0];
 return freeze({kind:'select',demand:'loop',select,resolved:plan,expression,
  parameterOccurrences:Object.freeze(asExpr(reduction!).tokens.filter(token=>token.kind==='variable')),
  prereq:prereqRight,scalar:plan.result.length===1&&lhs?.signature!=="expr ::= LP nexprlist COMMA expr RP",
  correlated:plan.correlated,unique:true,skipNull:true});
}
function rhsPrereq(resolved:ResolvedSelect,node:ExprReduction,orientation:"left"|"right",operator:WhereOperator|null):SourceMask {
 const children=exprChildren(node);
 if(operator!=="in")return operator==="is-null"?0n:children[orientation==="left"?1:0]?prereq(resolved,children[orientation==="left"?1:0]!):0n;
 // IN's RHS is an exprlist (not a direct expr child). Visit every reduction
 // except the LHS so a dependency in any list member cannot disappear.
 const lhs=children[0];let mask=0n;for(const child of node.children)if(child.kind==="reduction"&&child!==lhs)mask|=prereq(resolved,child);return mask;
}
// whereexpr.c ExprUsageFull's bVarSelect is independent of the source mask.
export function termHasCorrelatedSelect(resolved:ResolvedSelect,node:ExprReduction):boolean {
 const plans=new Map<SelectNode,ResolvedSelect>();
 const remember=(plan:ResolvedSelect):void=>{plans.set(plan.source,plan);for(const child of plan.nested)remember(child);for(const arm of plan.compoundArms??[])remember(arm);};
 remember(resolved);
 const visit=(tree:ExprReduction):boolean=>{
  const plan=plans.get(tree.semantic as SelectNode);
  if(plan&&plan!==resolved&&plan.correlated)return true;
  const alias=resolved.aliasUses?.get(tree);
  return !!alias&&visit(alias)||tree.children.some(child=>child.kind==='reduction'&&visit(child));
 };
 return visit(node);
}
// expr.c sqlite3ExprCoveredByIndex/exprIdxCover: only this cursor's columns
// matter, and the expression walker does not descend into SELECTs.
export function termCoveredByIndex(resolved:ResolvedSelect,node:ExprReduction,source:ResolvedSource,physical:PhysicalIndex):boolean {
 const visit=(tree:ExprReduction):boolean=>{
  if(tree.signature.startsWith('select ::='))return true;
  const alias=resolved.aliasUses?.get(tree);if(alias)return visit(alias);
  for(const use of resolved.columnUses)if(use.expression===tree)for(const ref of use.mergedSources??[use]){
   if(ref.source!==source)continue;
   const column=source.table.columns[ref.columnIndex];
   if(!physical.fields.some(field=>fieldMatchesColumn(physical,field,column??null)))return false;
  }
  return tree.children.every(child=>child.kind!=='reduction'||visit(child));
 };
 return visit(node);
}
function prereq(resolved:ResolvedSelect,node:ExprReduction,fixed?:ReadonlyMap<ExprReduction,bigint>):SourceMask {
 // whereexpr.c:ExprUsageFull/exprSelectUsage uses the enclosing MaskSet:
 // child-local cursor identities have no bit there. Correlated carriers live
 // on the child NameContext, not in the parent's depth-zero columnUses.
 const bitFor=(source:ResolvedSource):SourceMask=>{const at=resolved.sources.indexOf(source);return at<0?0n:sourceBit(at);};
 const plans=new Map<SelectNode,ResolvedSelect>();
 const remember=(plan:ResolvedSelect):void=>{plans.set(plan.source,plan);for(const child of plan.nested)remember(child);for(const arm of plan.compoundArms??[])remember(arm);};
 remember(resolved);
 const selectUsage=(plan:ResolvedSelect):SourceMask=>{
   let mask=0n;
   // Match exprSelectUsage's owning clauses, not LIMIT/OFFSET or every
   // unrelated resolved child. Nested SELECTs are reached from these roots.
   const expressions=[...plan.source.result,...plan.source.groupBy,
     ...plan.source.orderBy.map(term=>term.expr),plan.source.where,
     plan.source.having,...plan.sources.flatMap(source=>[source.on,...(source.arguments??[])])];
   for(const expression of expressions)if(expression?.reduction?.kind==='reduction')mask|=usage(plan,expression.reduction as ExprReduction);
   const derived=plan.source.from.derived;
   if(derived){
    const table=plan.sources[derived.index]?.table;
    const rows=table?.kind==='table'?retainedValuesRowPlan(table,derived.select)?.valuesRowPlans:undefined;
    if(rows){for(const row of rows){remember(row);mask|=selectUsage(row);}}
    else {const child=plans.get(derived.select);if(child)mask|=selectUsage(child);}
   }
   for(const arm of plan.compoundArms??[])mask|=selectUsage(arm);
   return mask;
 };
 const usage=(owner:ResolvedSelect,root:ExprReduction):SourceMask=>{
   let mask=0n;
   for(const use of owner.columnUses)if(!fixed?.has(use.expression)&&reductionContains(root,use.expression))for(const ref of use.mergedSources??[use])mask|=bitFor(ref.source);
   for(const [alias,value] of owner.aliasUses??[])if(reductionContains(root,alias))mask|=usage(owner,value);
   const walk=(tree:ExprReduction):void=>{
     const child=plans.get(tree.semantic as SelectNode);
     if(child){mask|=selectUsage(child);return;}
     for(const value of tree.children)if(value.kind==='reduction')walk(value);
   };
   walk(root);return mask;
 };
 return usage(resolved,node);
}
// exprAnalyze's opMask admits WO_SINGLE only when operand usage is disjoint.
// Keep binding/operator evidence for residuals; it is not indexable evidence.
/** whereexpr.c:termIsEquivalence (default SQLITE_Transitive enabled).
 * This flag belongs to semantic analysis, independently of single-index
 * admission. It is not permission to substitute a transitive seek operand. */
function termEquivalence(resolved:ResolvedSelect,draft:{node:ExprReduction;origin:TermOrigin;operator:WhereOperator|null;left:ColumnBinding|null}):boolean {
 if(draft.operator!=="eq"&&draft.operator!=="is")return false;
 if(draft.origin.kind==="join-on"&&draft.origin.join==="left")return false;
 // resolveAlias copies result expression and its flags before analysis.
 const aliasOperand=(node:ExprReduction):ExprReduction=>{
  let at=node;
  for(;;){
   const alias=resolved.aliasUses?.get(at);
   if(alias){at=alias;continue;}
   if(at.signature==="expr ::= LP expr RP"){const child=exprChildren(at)[0];if(child){at=child;continue;}}
   return at;
  }
 };
 const hasCollate=(carrier:ExprReduction):boolean=>{
  const node=aliasOperand(carrier);
  return node.signature.startsWith("expr ::= expr COLLATE")||node.children.some(child=>child.kind==="reduction"&&(child.signature.startsWith("expr ::=")||child.signature.startsWith("exprlist ::=")||child.signature.startsWith("nexprlist ::="))&&hasCollate(child));
 };
 if(hasCollate(draft.node))return false;
 if(draft.operator==="is"&&resolved.sources.length>=2&&effectiveLeftOfRightJoin(resolved,resolved.sources[0]!))return false;
 const children=exprChildren(draft.node),lhs=children[0],rhs=children[1];
 if(!lhs||!rhs)return false;
 const left=aliasOperand(lhs),right=aliasOperand(rhs);
 const a=resolvedExpressionAffinity(left,resolved)??"blob",b=resolvedExpressionAffinity(right,resolved)??"blob";
 if(a!==b&&(!numericAffinity(a)||!numericAffinity(b)))return false;
 return sqliteAsciiFold(resolvedExpressionCollation(left,resolved)??"binary")===sqliteAsciiFold(resolvedExpressionCollation(right,resolved)??"binary");
}
/** where.c:whereScanNext column equivalence visitation. Acceptance callback
 * owns opMask/index affinity/collation admission; yielded terms retain their
 * original RHS and binding provenance. Not a rewritten index constraint. */
export function* scanWhereTerms(clause:WhereClause,target:ColumnBinding,resolved:ResolvedSelect,accept:(term:WhereTerm)=>boolean):Generator<WhereTerm> {
 const slots:ColumnBinding[]=[target];
 const same=(a:ColumnBinding,b:ColumnBinding):boolean=>a.sourceOrdinal===b.sourceOrdinal&&a.columnIndex===b.columnIndex;
 const rhs=(term:WhereTerm,skipCollate:boolean):ColumnBinding|null=>{
  const root=term.expression.reduction;
  if(!root||root.kind!=="reduction")return null;
  const children=exprChildren(root);let node=children[term.originalIndexedOperand==="right"?0:1];
  // parse.y parentheses retain the expression opcode, not a wrapper. Remove
  // only those carriers before testing raw TK_COLUMN; keep COLLATE intact.
  while(node){
   if(node.signature==="expr ::= LP expr RP"){node=exprChildren(node)[0];continue;}
   // resolve.c resolveAlias copies the expression opcode, not TK_ID. Keep
   // its COLLATE/function carrier for raw reverse-cycle inspection.
   const alias=resolved.aliasUses?.get(node);
   if(!alias)break;
   node=alias;
  }
  // Expansion skips COLLATE; reverse-cycle proof tests the raw TK_COLUMN.
  if(skipCollate&&node)node=skipCollateAndLikely(node,resolved);
  return node&&!node.signature.startsWith("expr ::= expr COLLATE")?binding(resolved,node):null;
 };
 for(let i=0;i<slots.length;i++){
  for(let wc:WhereClause|null=clause;wc;wc=wc.outer){
   for(const term of wc.terms){
    if(!term.left||!same(term.left,slots[i]!))continue;
    // Expression-index fields require ExprCompareSkip, not sentinel equality.
    if(target.columnIndex===-2)continue;
    if(i>0&&term.outerOn)continue;
    if(term.equivalence&&slots.length<11){
     const right=rhs(term,true);
     if(right&&!slots.some(slot=>same(slot,right)))slots.push(right);
    }
    if(!accept(term))continue;
    if(term.operator==="eq"||term.operator==="is"){
     const rawRight=rhs(term,false);
     if(rawRight&&same(rawRight,target))continue;
    }
    yield term;
   }
  }
 }
}
function singleIndexMask(term:WhereTerm):SourceMask {
 return term.operator&&term.left&&(term.prereqRight&sourceBit(term.left.sourceOrdinal))===0n?sourceBit(term.left.sourceOrdinal):0n;
}
/** WHERE codegen consumes separate top-level AND terms, including on aggregate input. */
export function whereConjuncts(resolved:ResolvedSelect):readonly ExprReduction[] {
 const reduction=resolved.source.where?.reduction;
 return reduction?.kind==='reduction'?wherePredicateTerms(reduction,resolved):[];
}
/** Base terms for local WHERE producers without a physical WhereClause. */
export function wherePredicateTerms(node:ExprReduction,resolved?:ResolvedSelect):readonly ExprReduction[] {
 const parts:ExprReduction[]=[];
 splitAnd(node,parts,resolved);
 // whereClauseInsert stores the unwrapped expression even for an unsplit
 // term. This is not a rule of generic ExprIfTrue/False dispatch.
 return parts.map(part=>skipCollateAndLikely(part,resolved));
}
function splitAnd(node:ExprReduction,out:ExprReduction[],resolved?:ResolvedSelect):void {
 // parse.y LP expr RP returns the same Expr; unlike COLLATE it is not an
 // opcode that WhereSplit must preserve as an unsplit residual term.
 let at=node;
 while(at.signature==="expr ::= LP expr RP"){const child=exprChildren(at)[0];if(!child)break;at=child;}
 const inspected=skipCollateAndLikely(at,resolved);
 if(inspected.signature==="expr ::= expr AND expr"){for(const child of exprChildren(inspected))splitAnd(child,out,resolved);}else out.push(at);
}
/** Normalize planner-local transformations without crossing SELECT scopes. */
function producedExpressionTree(v:LemonValue<SqlToken>,produce:(v:ExprReduction)=>ExprReduction):LemonValue<SqlToken> {
 if(v.kind!=="reduction"||v.signature.startsWith("select ::="))return v;
 const next=v.signature.startsWith("expr ::=")?produce(v):v;
 const children=next.children.map(c=>producedExpressionTree(c,produce));
 return children.some((c,i)=>c!==next.children[i])?{...next,children}:next;
}
function singletonInProduction(n:ExprReduction,produce:(v:ExprReduction)=>ExprReduction=v=>v):ExprReduction {
 const parens=(n:ExprReduction):ExprReduction=>n.signature==="expr ::= LP expr RP"?parens(exprChildren(n)[0]!):n;
       if(n.signature!=="expr ::= expr in_op LP exprlist RP")return n;
       const list=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("exprlist ::="));
       const op=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("in_op ::="));
       if(list?.kind!=="reduction"||op?.kind!=="reduction")return n;
       const values=directExprReductions(list),lhs=exprChildren(n)[0];
       if(values.length!==1||!lhs)return n;
       // C parser has produced every descendant before exprIsConst and UPLUS.
       // Traverse expression containers, but never SELECT scopes.
       const rhs=producedExpressionTree(values[0]!,produce) as ExprReduction,leaf=parens(rhs),tokens=asExpr(leaf).tokens;
       // exprNodeIsConstant(mode=1) continues through ordinary operators
       // and walks their children; it does not evaluate arithmetic. Keep
       // mode=1 TK_VARIABLE continues (DDL modes 4/5 differ). Retained
       // token and assigned-slot identity is checked later by same().
       // Keep ID/column/function/SELECT admission unproved here.
       const constant=(v:ExprReduction):boolean=>{
        // Constant walking observes parser-produced empty-IN replacement,
        // not the discarded raw lhs. Reuse that semantic producer.
        v=produce(parens(v));
        const ts=asExpr(v).tokens;
        // TK_ID converts to TK_TRUEFALSE before name resolution in this
        // parser-time mode1 walk; EP_Quoted must prevent that conversion.
        if(v.signature==="expr ::= ID|INDEXED|JOIN_KW"&&ts.length===1&&/^(true|false)$/i.test(ts[0]!.text))return true;
        if(ts.length===1)return ["integer","float","string","blob","variable"].includes(ts[0]!.kind)||ts[0]!.text.toUpperCase()==="NULL";
        const es=exprChildren(v);
        const ordinary=v.signature.startsWith("expr ::= CAST LP expr AS ")||v.signature==="expr ::= PLUS|MINUS expr"||v.signature==="expr ::= BITNOT expr"||/^expr ::= expr (PLUS|MINUS|STAR|SLASH|REM|CONCAT|BITAND|BITOR|LSHIFT|RSHIFT)(\|[^ ]+)* expr$/.test(v.signature);
        // TK_CASE pLeft is optional; x.pList appends ordered WHEN/THEN
        // expressions and optional ELSE. Walk every expression, not results.
        if(v.signature==="expr ::= LP nexprlist COMMA expr RP")return directExprReductions(v).every(constant);
        if(v.signature==="expr ::= CASE case_operand case_exprlist case_else END"){
         const values=directExprReductions(v);
         return values.length>=2&&values.every(constant);
        }
        // Nonempty TK_IN owns pLeft plus x.pList; singleton constant
        // production becomes EQ/UPLUS with the same child obligations. SELECT-backed IN
        // is deliberately excluded: exprIsConst installs SelectWalkFail.
        if(v.signature==="expr ::= expr in_op LP exprlist RP"){
         const list=v.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("exprlist ::="));
         const values=list?.kind==="reduction"?directExprReductions(list):[];
         return es.length===1&&values.length>=1&&constant(es[0]!)&&values.every(constant);
        }
        // TK_BETWEEN owns pLeft plus a two-element x.pList. Its optional
        // NOT parent does not change the constant walk's child obligations.
        if(v.signature==="expr ::= expr between_op expr AND expr")return es.length===3&&es.every(constant);
        const booleanOrComparison=["expr ::= expr ISNULL|NOTNULL","expr ::= expr NOT NULL","expr ::= NOT expr","expr ::= expr EQ|NE expr","expr ::= expr LT|GT|GE|LE expr","expr ::= expr AND expr","expr ::= expr OR expr","expr ::= expr IS expr","expr ::= expr IS NOT expr","expr ::= expr COLLATE ID|STRING"].includes(v.signature);
        return (ordinary||booleanOrComparison)&&es.length>0&&es.every(constant);
       };
       if(!constant(rhs))return n;
       if(parens(lhs).signature==="expr ::= LP nexprlist COMMA expr RP")return n;
       const token=(text:string,kind:SqlToken["kind"])=>({kind:"terminal" as const,tokenId:0,value:{...tokens[0]!,kind,text}});
       const plus:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= PLUS|MINUS expr",children:[token("+","punct"),rhs]};
       const eq:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= expr EQ|NE expr",children:[lhs,token("=","punct"),plus]};
       return op.signature.includes("NOT")?{kind:"reduction",rule:0,signature:"expr ::= NOT expr",children:[token("NOT","keyword"),eq]}:eq;
}
export const rowValueIsSliceSignature='expr ::= expr semantic IS slice expr';
function comparisonOperator(node:ExprReduction,resolved:ResolvedSelect):WhereOperator|null {const text=node.children.filter(x=>x.kind==="terminal").map(x=>x.kind==="terminal"?sqliteAsciiFold(x.value.text):"").join(" ");if(node.signature.startsWith("expr ::= expr EQ|NE expr"))return text.includes("!=")||text.includes("<>")?null:"eq";if(node.signature.startsWith("expr ::= expr LT|GT|GE|LE expr"))return text.includes(">=")?"ge":text.includes("<=")?"le":text.includes(">")?"gt":"lt";if(node.signature==="expr ::= expr in_op LP select RP"){const rhs=selectInLoopRhs(resolved,node,rhsPrereq(resolved,node,'left','in'));return rhs?.scalar?'in':null;}if(node.signature==="expr ::= expr in_op LP exprlist RP")return node.children.some(x=>x.kind==="reduction"&&x.signature==="in_op ::= NOT IN")?null:"in";if(node.signature===rowValueIsSliceSignature)return 'is';if(node.signature==="expr ::= expr IS expr"){const rhs=exprChildren(node)[1];
 // resolve.c TK_IS resolves a skipped ID/TRUEFALSE RHS to TK_TRUTH.
 if(rhs){const truth=skipCollateAndLikely(rhs,resolved),tokens=asExpr(truth).tokens;
  if(truth.signature===constructedTruthSignature||truth.signature==="expr ::= ID|INDEXED|JOIN_KW"&&tokens.length===1&&/^(true|false)$/i.test(tokens[0]!.text)&&!binding(resolved,truth))return null;
 }
 return "is";}if(node.signature==="expr ::= expr ISNULL|NOTNULL"&&!text.includes("notnull"))return "is-null";return null;}
function reverseOperator(op:WhereOperator):WhereOperator{return op==="lt"?"gt":op==="le"?"ge":op==="gt"?"lt":op==="ge"?"le":op;}
function effectiveCollation(left:ExprReduction,right:ExprReduction|undefined,resolved:ResolvedSelect,rightPlan=resolved):BuiltinCollation {
 // where.c whereScanNext/indexInAffinityOk consume the comparison sequence
 // in original operand order (SQLite restores it using EP_Commuted).
 const leftSeq=()=>resolvedExpressionCollation(left,resolved);
 const named=right?selectComparisonCollation(resolvedCollationFlag(left,resolved),resolvedCollationFlag(right,rightPlan),leftSeq,()=>resolvedExpressionCollation(right,rightPlan)):leftSeq();
 return sqliteAsciiFold(named??'binary') as BuiltinCollation;
}
export interface WhereAnalysis {readonly clause:WhereClause;readonly plannerEligible:boolean;readonly fallback:"right-full"|null}
/** whereexpr.c sqlite3WhereSplit/exprAnalyze subset. It consumes resolved
 * expression identity and is the only production constructor for WhereTerm. */
export function analyzeWhere(resolved:ResolvedSelect,includeRightTerms=false,likePrefixes=true,reprepare?:ReprepareContext):WhereAnalysis {return analyzeClause(resolved,includeRightTerms,undefined,null,'and',null,likePrefixes,reprepare);}
function analyzeClause(resolved:ResolvedSelect,includeRightTerms:boolean,input?:readonly {node:ExprReduction;origin:TermOrigin}[],outer:WhereClause|null=null,split:"and"|"or"="and",orOwner:WhereClause|null=null,likePrefixes=false,reprepare?:ReprepareContext):WhereAnalysis {
 if(!includeRightTerms&&resolved.sources.some(source=>effectiveSourceJoin(resolved,source).right||effectiveSourceJoin(resolved,source).outer||effectiveLeftOfRightJoin(resolved,source)))return freeze({clause:whereClause([]),plannerEligible:false,fallback:"right-full"});
 const specs:{node:ExprReduction;origin:TermOrigin}[]=[];
 const base:ExprReduction[]=[];
 const where=resolved.source.where?.reduction;
 if(where?.kind==='reduction')splitAnd(where,base,resolved);
 for(const node of base)specs.push({node,origin:{kind:"where"}});
 resolved.sources.forEach((source,index)=>{if(source.on?.reduction?.kind!=="reduction")return;const parts:ExprReduction[]=[];splitAnd(source.on.reduction as ExprReduction,parts,resolved);for(const node of parts)specs.push({node,origin:{kind:"join-on",rightSource:index,join:effectiveSourceJoin(resolved,source).left||effectiveSourceJoin(resolved,source).right?"left":"inner"}});});
 if(input){specs.length=0;specs.push(...input);}
 type Draft={predicate?:NonNullable<WhereTerm['predicate']>;rowValueRole?:WhereTerm['rowValueRole'];likePrefix?:WhereTerm['likePrefix'];inField?:number;inRhs?:SelectInLoopRhs;virtualNull?:boolean;node:ExprReduction;origin:TermOrigin;operator:WhereOperator|null;left:ColumnBinding|null;rightNode:ExprReduction;orientation:"left"|"right";prereqAll:SourceMask;prereqRight:SourceMask;collation:BuiltinCollation|null;parentId:number|null;childIds:number[];virtual:boolean;outerJoinSafe:{mayDrive:boolean;mayOmitResidual:boolean}};
 const fields=(value:ExprReduction):readonly ExprReduction[]|null=>{
  while(value.signature==='expr ::= LP expr RP'||resolved.aliasUses?.has(value))
   value=resolved.aliasUses?.get(value)??exprChildren(value)[0]!;
  return value.signature==='expr ::= LP nexprlist COMMA expr RP'?directExprReductions(value):null;
 };
 // whereexpr.c:1457–1489. Reuse resolved field reductions, including
 // parameter occurrences. Mixed vector/SELECT needs shared field bindings.
 const rowOperands=(node:ExprReduction,op:WhereOperator|null)=>{
  if(split!=='and'||(op!=='eq'&&op!=='is'))return null;
  const [left,right]=exprChildren(node);
  if(!left||!right)return null;
  const lhs=fields(left),rhs=fields(right);
  return lhs&&rhs&&lhs.length>1&&lhs.length===rhs.length?{lhs,rhs}:null;
 };
 const drafts:Draft[]=new Array(specs.length);
 const analyze=(spec:{node:ExprReduction;origin:TermOrigin},slot?:number,slice?:NonNullable<WhereTerm['predicate']>):void=>{const node=skipCollateAndLikely(spec.node,resolved),origin=spec.origin;let op=comparisonOperator(node,resolved);const children=exprChildren(node),originalLeftNode=children[0]??node,originalRightNode=children[1]??node,originalLeft=indexedBinding(resolved,originalLeftNode),originalRight=indexedBinding(resolved,originalRightNode),all=prereq(resolved,node);let leftNode=originalLeftNode,rightNode=originalRightNode,left=originalLeft,orientation:"left"|"right"="left";
  if(!left&&originalRight&&op&&op!=="in"){orientation="right";op=reverseOperator(op);leftNode=originalRightNode;rightNode=originalLeftNode;left=originalRight;}
  const rightUse=rhsPrereq(resolved,node,orientation,op),leftUse=prereq(resolved,leftNode);const isLeft=origin.kind==="join-on"&&origin.join==="left",mayDrive=op!==null&&!!left&&(rightUse&leftUse)===0n&&!(rightUse&sourceBit(left.sourceOrdinal))&&!(isLeft&&left.sourceOrdinal<origin.rightSource),coll=op===null||op==="is-null"?null:effectiveCollation(originalLeftNode,op==="in"?undefined:originalRightNode,resolved),parentId=slot??drafts.length;
  const operands=rowOperands(node,op);
  const whole=operands!==null;
  const parent:Draft={node,origin,predicate:slice??freeze({conjunct:spec.node,field:null}),operator:whole?null:op,left:whole?null:left,rightNode,orientation,prereqAll:all,prereqRight:rightUse,collation:coll,parentId:null,childIds:[],virtual:whole,outerJoinSafe:{mayDrive:!whole&&mayDrive,mayOmitResidual:!isLeft},...(whole?{rowValueRole:'whole' as const}:slice?{rowValueRole:'slice' as const}:{})};
  if(slot===undefined)drafts.push(parent);else drafts[slot]=parent;
  if(whole){
   const operator=node.children.find(child=>child.kind==='terminal')!;
   // These comparisons are constructed after name resolution. In particular
   // a TK_IS slice with a TRUEFALSE operand is not a parsed TK_TRUTH test.
   const signature=op==='is'?rowValueIsSliceSignature:node.signature;
   operands.lhs.forEach((field,i)=>analyze({node:{kind:'reduction',rule:0,signature,children:[field,operator,operands.rhs[i]!]},origin},undefined,freeze({conjunct:spec.node,field:i})));
   return;
  }
  // whereexpr.c1494: TERM_SLICE retains the original IN expression and
  // resolved SELECT identity. Only the field binding is scalarized.
  const vectorRhs=selectInLoopRhs(resolved,node,rhsPrereq(resolved,node,'left','in'));
  if(split==='and'&&vectorRhs&&!vectorRhs.scalar&&!vectorRhs.select.hasCompound&&!vectorRhs.resolved.windows.length&&originalLeftNode.signature==='expr ::= LP nexprlist COMMA expr RP'){
   const fields:ExprReduction[]=[];
   const collect=(value:LemonValue<SqlToken>):void=>{if(value.kind!=='reduction')return;if(value.signature.startsWith('expr ::=')){fields.push(value);return;}value.children.forEach(collect);};
   originalLeftNode.children.forEach(collect);
   if(fields.length===vectorRhs.resolved.result.length)for(const [inField,field] of fields.entries()){
    const binding=indexedBinding(resolved,field),childId=drafts.length;
    const right=vectorRhs.resolved.result[inField]!.expression.reduction;
    if(!binding||right?.kind!=='reduction')continue;
    parent.childIds.push(childId);
    drafts.push({node,inField,inRhs:vectorRhs,origin,parentId,childIds:[],virtual:true,operator:'in',left:binding,rightNode:right as ExprReduction,orientation:'left',prereqAll:all,prereqRight:vectorRhs.prereq,collation:effectiveCollation(field,right,resolved,vectorRhs.resolved),outerJoinSafe:{mayDrive:!(isLeft&&binding.sourceOrdinal<origin.rightSource)&&!(vectorRhs.prereq&sourceBit(binding.sourceOrdinal)),mayOmitResidual:false}});
   }
  }
  // whereexpr.c TERM_LIKEOPT. These virtual bounds share one range owner;
  // no caller may select only one edge. Keep the original residual even when
  // complete: this bounded tranche does not yet lower conditional disableTerm.
  if(likePrefixes&&split==='and'&&node.signature.startsWith('expr ::= expr likeop expr')){
   const likeop=node.children.find(c=>c.kind==='reduction'&&c.signature.startsWith('likeop ::='));
   const name=likeop?.kind==='reduction'&&!likeop.signature.includes('NOT')?likeop.children.find(c=>c.kind==='terminal'):undefined;
   const mode=name?.kind==='terminal'?sqliteAsciiFold(name.value.text):'';
   const textLiteral=(n:ExprReduction|undefined):Uint8Array|null=>{
    if(!n)return null;const tokens=asExpr(n).tokens;
    return tokens.length===1&&tokens[0]!.kind==='string'?new TextEncoder().encode(tokens[0]!.text.slice(1,-1).replaceAll("''","'")):null;
   };
   const patternBytes=(n:ExprReduction|undefined):Uint8Array|null=>{
    const tokens=n?asExpr(n).tokens:[];
    if(n?.signature!=='expr ::= VARIABLE')return textLiteral(n);
    const value=reprepare?.value(tokens[0]!,'blob','utf-8');
    if(!value)return null;
    try{if(value.initialStorageClass!=='text')return null;value.changeEncoding('utf-8');return value.textBytes().slice();}finally{value.release();}
   };
   const pattern=patternBytes(children[1]),escape=children[2]?textLiteral(children[2]):undefined;
   // Physical schemas carry the database encoding in KeyInfo. With no index
   // there is no selectable prefix candidate and hence no encoding assumption.
   const encoding=originalLeft?.source.table.kind==='table'?originalLeft.source.table.indexes.find(i=>i.physical)?.physical?.keyInfo.encoding:undefined;
   const range=pattern&&encoding&&(mode==='like'||mode==='glob')&&escape!==null?likePrefixRange(pattern,mode,encoding,originalLeft?.column?.affinity==='text',escape):null;
   if(range&&originalLeft&&originalLeft.columnIndex>=0){
    const seed=asExpr(node).tokens[0]!;
    for(const [edge,operator] of [['lower','ge'],['upper','lt']] as const){
     // The bytes are carried separately to String8. The grammar carrier
     // retains a well-formed binary production for ordinary term traversal.
     const rhs:ExprReduction={kind:'reduction',rule:0,signature:'expr ::= term',children:[{kind:'reduction',rule:0,signature:'term ::= STRING',children:[{kind:'terminal',tokenId:0,value:{...seed,kind:'string',text:"''"}}]}]};
     const bound:ExprReduction={kind:'reduction',rule:0,signature:'expr ::= expr LT|GT|GE|LE expr',children:[originalLeftNode,{kind:'terminal',tokenId:0,value:{...seed,kind:'punct',text:operator==='ge'?'>=':'<'}},rhs]};
     if(range.complete)parent.childIds.push(drafts.length);
     drafts.push({node:bound,likePrefix:{range,edge},origin:{kind:'derived',parentTerm:parentId,reason:'range'},operator,left:originalLeft,rightNode:rhs,orientation:'left',prereqAll:all,prereqRight:0n,collation:range.noCase?'nocase':'binary',parentId,childIds:[],virtual:true,outerJoinSafe:{mayDrive:!(isLeft&&originalLeft.sourceOrdinal<origin.rightSource),mayOmitResidual:false}});
    }
   }
  }
  // whereexpr.c1290: AND-owned BETWEEN creates ordered GE/LE children.
  // Keep the parent residual; virtual children own only access constraints.
  if(split==="and"&&node.signature==="expr ::= expr between_op expr AND expr"&&!node.children.some(c=>c.kind==="reduction"&&c.signature==="between_op ::= NOT BETWEEN")&&children.length===3){
   for(const [i,operator] of (["ge","le"] as const).entries()){
    const rhs=children[i+1]!,seed=asExpr(node).tokens[0]!;
    const range:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= expr LT|GT|GE|LE expr",children:[originalLeftNode,{kind:"terminal",tokenId:0,value:{...seed,kind:"punct",text:i===0?">=":"<="}},rhs]};
    const childId=drafts.length,use=prereq(resolved,rhs);
    parent.childIds.push(childId);
    drafts.push({node:range,origin:{kind:"derived",parentTerm:parentId,reason:"range"},operator,left:originalLeft,rightNode:rhs,orientation:"left",prereqAll:prereq(resolved,range),prereqRight:use,collation:effectiveCollation(originalLeftNode,rhs,resolved),parentId,childIds:[],virtual:true,outerJoinSafe:{mayDrive:!!originalLeft&&(use&leftUse)===0n&&!(isLeft&&originalLeft.sourceOrdinal<origin.rightSource),mayOmitResidual:!isLeft}});
   }
  }
  // whereexpr.c1331: linked x>NULL virtual range, not SQL x>NULL.
  const notNull=expressionStructuralIdentity(asExpr(node)).startsWith("notnull(");
  if(notNull&&originalLeft&&originalLeft.columnIndex>=0&&originalLeft.column&&(originalLeft.source.table.kind!=='table'||!isIntegerPrimaryKeyAlias(originalLeft.source.table,originalLeft.column))&&!isLeft){
   const seed=asExpr(node).tokens[0]!;
   const nil:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= term",children:[{kind:"reduction",rule:0,signature:"term ::= NULL|FLOAT|BLOB",children:[{kind:"terminal",tokenId:0,value:{...seed,kind:"keyword",text:"NULL"}}]}]};
   const range:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= expr LT|GT|GE|LE expr",children:[originalLeftNode,{kind:"terminal",tokenId:0,value:{...seed,kind:"punct",text:">"}},nil]};
   const childId=drafts.length;parent.childIds.push(childId);
   drafts.push({node:range,origin:{kind:"derived",parentTerm:parentId,reason:"range"},operator:"gt",left:originalLeft,rightNode:nil,orientation:"left",prereqAll:all,prereqRight:0n,collation:effectiveCollation(originalLeftNode,nil,resolved),parentId,childIds:[],virtual:true,virtualNull:true,outerJoinSafe:{mayDrive:true,mayOmitResidual:true}});
  }
  // whereexpr.c:exprAnalyze creates a virtual commuted child when both
  // operands are indexable columns. It retains original expression collation
  // but owns independent left binding and RHS prerequisites. Exact ordinary
  // driveable children may consume their parent; virtual means no independent
  // residual test, not a prohibition on disableTerm propagation. LEFT ON stays
  // conservative, and the carrier separately gates full prerequisite readiness.
  if(originalLeft&&originalRight&&op&&op!=="in"){const childId=drafts.length,childOp=reverseOperator(op),childLeft=orientation==="left"?originalRight:originalLeft,childRightNode=orientation==="left"?originalLeftNode:originalRightNode,childRightUse=prereq(resolved,childRightNode),childLeftUse=prereq(resolved,orientation==="left"?originalRightNode:originalLeftNode),childMayDrive=(childRightUse&childLeftUse)===0n&&(childRightUse&sourceBit(childLeft.sourceOrdinal))===0n&&!(isLeft&&childLeft.sourceOrdinal<origin.rightSource);parent.childIds.push(childId);drafts.push({node,origin:{kind:"derived",parentTerm:parentId,reason:"commuted"},operator:childOp,left:childLeft,rightNode:childRightNode,orientation:orientation==="left"?"right":"left",prereqAll:all,prereqRight:childRightUse,collation:coll,parentId,childIds:[],virtual:true,outerJoinSafe:{mayDrive:childMayDrive,mayOmitResidual:!isLeft&&childMayDrive}});}
 };
 const outerOn=(draft:Draft):boolean=>draft.parentId!==null?outerOn(drafts[draft.parentId]!):draft.origin.kind==="join-on"&&draft.origin.join==="left";
 const joinOwner=(draft:Draft):number|null=>draft.parentId!==null?joinOwner(drafts[draft.parentId]!):draft.origin.kind==="join-on"?draft.origin.rightSource:null;
 const ids=new Map<number,number>();
 const publish=(draft:Draft,id:number):WhereTerm=>({...(draft.predicate?{predicate:draft.predicate}:{}),...(draft.rowValueRole?{rowValueRole:draft.rowValueRole}:{}),...(draft.likePrefix?{likePrefix:draft.likePrefix}:{}),variableSelect:termHasCorrelatedSelect(resolved,draft.node),id,inField:draft.inField,inSelectRhs:draft.inRhs??(draft.node.signature==='expr ::= expr in_op LP select RP'?selectInLoopRhs(resolved,draft.node,rhsPrereq(resolved,draft.node,'left','in')):undefined),expression:asExpr(draft.node),origin:draft.origin.kind==='derived'?{...draft.origin,parentTerm:ids.get(draft.origin.parentTerm)!}:draft.origin,operator:draft.operator,virtualNull:!!draft.virtualNull,outerOn:outerOn(draft),joinOwner:joinOwner(draft),equivalence:termEquivalence(resolved,draft.parentId!==null?{...draft,origin:drafts[draft.parentId]!.origin}:draft),left:draft.left,rightAffinity:resolvedExpressionAffinity(draft.rightNode,draft.inRhs?.resolved??resolved)??null,effectiveCollation:draft.collation,originalIndexedOperand:draft.orientation,indexedIdentity:draft.left?.columnIndex===-2?indexedExpressionIdentity(resolved,exprChildren(draft.node)[draft.orientation==='left'?0:1]!,draft.left.source):undefined,prereqRight:draft.prereqRight,prereqAll:draft.prereqAll,parentId:draft.parentId===null?null:ids.get(draft.parentId)!,childIds:Object.freeze(draft.childIds.map(child=>ids.get(child)!)),virtual:draft.virtual,outerJoinSafe:freeze(draft.outerJoinSafe)});
 const terms:WhereTerm[]=new Array(specs.length);
 const clause:WhereClause={split,terms,outer};
 let orIndexable=(1n<<BigInt(resolved.sources.length))-1n;
 const finish=(term:WhereTerm,node:ExprReduction,origin:TermOrigin)=>{
  node=unwrap(node);
  if(node.signature==="expr ::= expr OR expr"){
   const parts:ExprReduction[]=[];
   const collect=(n:ExprReduction):void=>{const u=skipCollateAndLikely(n,resolved);if(u.signature==="expr ::= expr OR expr")for(const child of exprChildren(u))collect(child);else parts.push(n);};collect(node);
   const child=analyzeClause(resolved,includeRightTerms,parts.map(node=>({node,origin})),null,"or",clause).clause;
   let indexable=(1n<<BigInt(resolved.sources.length))-1n;
   for(const arm of child.terms.filter(t=>!t.virtual)){
    const alternatives=[arm,...child.terms.filter(t=>t.parentId===arm.id)];
    let mask=0n;
    for(const alt of alternatives){
     if(alt.info?.kind==="and")for(const sub of alt.info.clause.terms){if(sub.operator&&sub.left)mask|=sourceBit(sub.left.sourceOrdinal);}
     else mask|=singleIndexMask(alt);
    }
    indexable&=mask;
   }
   Object.assign(term,{info:freeze({kind:"or" as const,parentTerm:term,clause:child,indexable})});
     const same=(x:ExprReduction,y:ExprReduction):boolean=>{
      // exprCompare compares resolved TK_COLUMN iTable/iColumn, not the
      // original qualifier spelling. COLLATE remains a distinct node.
      const parens=(n:ExprReduction):ExprReduction=>{
       // resolveAlias duplicates the complete expression before ExprCompare.
       const alias=resolved.aliasUses?.get(n);
       if(alias)return parens(alias);
       return n.signature==="expr ::= LP expr RP"?parens(exprChildren(n)[0]!):n;
      };
      x=parens(x);y=parens(y);
      // parse.y mutates an existing TK_UPLUS root to the outer sign,
      // rather than attaching another unary node. Preserve UMINUS children.
      const unarySign=(n:ExprReduction):ExprReduction=>{
       if(n.signature!=="expr ::= PLUS|MINUS expr")return n;
       let child=unarySign(parens(exprChildren(n)[0]!));
       if(child.signature==="expr ::= PLUS|MINUS expr"&&asExpr(child).tokens[0]?.text==="+")child=exprChildren(child)[0]!;
       return {...n,children:[n.children[0]!,child]};
      };
      x=unarySign(x);y=unarySign(y);

      // parse.y empty IN replaces a function-free lhs with lower-case
      // TK_TRUEFALSE. EP_HasFunc preserves lhs via AND/OR instead; do not
      // claim that replacement for function, PTR-function or SELECT carriers.
      const nullTest=(n:ExprReduction):{op:"ISNULL"|"NOTNULL";child:ExprReduction}|null=>{
       const es=exprChildren(n);
       if(es.length===1&&(n.signature==="expr ::= expr ISNULL|NOTNULL"||n.signature==="expr ::= expr NOT NULL"))return {op:asExpr(n).tokens.at(-1)?.text.toUpperCase()==="ISNULL"?"ISNULL":"NOTNULL",child:es[0]!};
       return null;
      };
      // parse.y singleton IN with a constant RHS and scalar LHS produces
      // EQ(lhs, UPLUS(rhs)), optionally wrapped in NOT. Prove literal
      // constants here; function/compound constant admission needs its walker.

      x=singletonInProduction(x);y=singletonInProduction(y);
      // parse.y BETWEEN produces a TK_BETWEEN with ordered two-item list,
      // then an optional TK_NOT parent. Normalize the semantic wrapper,
      // not Boolean value equivalence or reassociation of its children.
      const between=(n:ExprReduction):ExprReduction=>{
       if(n.signature!=="expr ::= expr between_op expr AND expr")return n;
       const op=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("between_op ::="));
       if(op?.kind!=="reduction"||!op.signature.includes("NOT"))return n;
       const base={...n,children:n.children.map(c=>c===op?{...op,signature:"between_op ::= BETWEEN",children:op.children.filter(v=>v.kind!=="terminal"||v.value.text.toUpperCase()!=="NOT")}:c)};
       const token=op.children.find(c=>c.kind==="terminal"&&c.value.text.toUpperCase()==="NOT");
       return token?{...n,signature:"expr ::= NOT expr",children:[token,base]}:n;
      };
      x=between(x);y=between(y);
      // parse.y applies a NOT parent after constructing nonempty IN.
      // Restrict this proof to multi-item scalar lists: empty lists and
      // singleton constant lists have separate semantic production branches.
      const notIn=(n:ExprReduction):ExprReduction=>{
       if(n.signature!=="expr ::= expr in_op LP exprlist RP")return n;
       const op=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("in_op ::="));
       const list=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("exprlist ::="));
       if(op?.kind!=="reduction"||!op.signature.includes("NOT")||list?.kind!=="reduction"||directExprReductions(list).length<2)return n;
       const token=op.children.find(c=>c.kind==="terminal"&&c.value.text.toUpperCase()==="NOT");
       const base={...n,children:n.children.map(c=>c===op?{...op,signature:"in_op ::= IN",children:op.children.filter(v=>v!==token)}:c)};
       return token?{...n,signature:"expr ::= NOT expr",children:[token,base]}:n;
      };
      x=notIn(x);y=notIn(y);


      // sqlite3PExprIs removes a NULL RHS and delegates to PExprIsNull.
      // Compare the produced unary opcode and its child, not grammar aliases.
      const xn=nullTest(x),yn=nullTest(y);
      if(xn||yn)return !!xn&&!!yn&&xn.op===yn.op&&same(xn.child,yn.child);


      const containsSelect=(n:LemonValue<SqlToken>):boolean=>n.kind==="reduction"&&(n.signature.startsWith("select ::=")||n.children.some(containsSelect));
      if(containsSelect(x)||containsSelect(y))return false;
      if(x.signature.startsWith("expr ::= expr COLLATE")||y.signature.startsWith("expr ::= expr COLLATE")){
       if(x.signature!==y.signature)return false;
       const name=(n:ExprReduction)=>{const t=n.children[n.children.length-1];return t?.kind==="terminal"?dequotedName(t.value.text):null;};
       if(name(x)!==name(y))return false;
       const xchild=exprChildren(x)[0],ychild=exprChildren(y)[0];
       return !!xchild&&!!ychild&&same(xchild,ychild);
      }else{
       const xb=binding(resolved,x),yb=binding(resolved,y);
       if(xb||yb)return !!xb&&!!yb&&xb.source===yb.source&&xb.columnIndex===yb.columnIndex;
      }
      // resolve.c lookupName converts unbound, unquoted true/false IDs to
      // TK_TRUEFALSE without rewriting zToken. ExprCompare uses strcmp for
      // that opcode (not the function/collation case-insensitive branch).
      // Resolved columns above retain their own owner/column identity.
      const booleanToken=(n:ExprReduction):string|null=>{
       if(n.signature!=="expr ::= ID|INDEXED|JOIN_KW")return null;
       const token=asExpr(n).tokens[0];
       return token&&/^(true|false)$/i.test(token.text)?token.text:null;
      };
      const xbool=booleanToken(x),ybool=booleanToken(y);
      if(xbool!==null||ybool!==null)return xbool!==null&&xbool===ybool;
      if(x.signature.startsWith("expr ::= CAST")||y.signature.startsWith("expr ::= CAST")){
       if(x.signature!==y.signature)return false;
       // parse.y passes typetoken to ExprAlloc(dequote=1); ExprCompare
       // uses strcmp for TK_CAST, unlike function/collation names.
       const typeToken=(n:ExprReduction)=>{
        const type=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("typetoken ::="));
        if(!type||type.kind!=="reduction")return null;
        const tokens=asExpr(type).tokens;
        // The production carries parse.y's exact byte span, including trivia.
        // Synthetic reductions without it retain only provable single tokens.
        const raw=typeof type.semantic==="string"?type.semantic:tokens.length===0?"":tokens.length===1?tokens[0]!.text:null;
        return raw===null?null:dequotedName(raw,false);
       };
       const xt=typeToken(x),yt=typeToken(y),xc=exprChildren(x)[0],yc=exprChildren(y)[0];
       return xt!==null&&xt===yt&&!!xc&&!!yc&&same(xc,yc);
      }
      const xtokens=asExpr(x).tokens,ytokens=asExpr(y).tokens;
      if(xtokens.length===1&&ytokens.length===1&&xtokens[0]!.kind==="integer"&&ytokens[0]!.kind==="integer"){
       // parse.y INTEGER / sqlite3ExprInt32 uses sqlite3GetInt32, not int64
       // runtime numeric conversion. Decimal parsing retains its prefix rule.
       const intValue=(text:string):bigint|null=>{
        // GetInt32 stops at the first non-digit in both bases (including
        // underscores), unlike runtime sqlite3DecOrHexToI64 conversion.
        const hex=/^0[xX][0-9a-fA-F]+/.exec(text),digits=hex?hex[0]:/^[0-9]+/.exec(text)?.[0];
        if(!digits)return null;
        const value=BigInt(digits);return value<=2147483647n?value:null;
       };
       const xv=intValue(xtokens[0]!.text),yv=intValue(ytokens[0]!.text);
       return xv!==null||yv!==null?xv!==null&&yv!==null&&xv===yv:xtokens[0]!.text===ytokens[0]!.text;
      }
      // parse.y STAR and omitted exprlist both call ExprFunction with null list.
      const emptyFunction=(n:ExprReduction):ExprReduction=>{
       if(n.signature!=="expr ::= ID|INDEXED|JOIN_KW LP STAR RP")return n;
       return {...n,signature:"expr ::= ID|INDEXED|JOIN_KW LP distinct exprlist RP",children:[n.children[0]!,n.children[1]!,{kind:"reduction",rule:0,signature:"distinct ::=",children:[]},{kind:"reduction",rule:0,signature:"exprlist ::=",children:[]},n.children[3]!]};
      };
      x=emptyFunction(x);y=emptyFunction(y);
      // parse.y likeop constructs a function node with pattern,lhs[,escape], then NOT.
      const infixFunction=(n:ExprReduction):ExprReduction=>{
       if(!n.signature.startsWith("expr ::= expr likeop expr"))return n;
       const op=n.children.find(c=>c.kind==="reduction"&&c.signature.startsWith("likeop ::="));
       if(!op||op.kind!=="reduction")return n;
       const name=op.children.find(c=>c.kind==="terminal"&&c.value.text.toUpperCase()!=="NOT");
       if(!name||name.kind!=="terminal")return n;
       const es=exprChildren(n),args=[es[1]!,es[0]!,...es.slice(2)];
       let list:ExprReduction={kind:"reduction",rule:0,signature:"nexprlist ::= expr",children:[args[0]!]};
       const punct=(text:string):LemonValue<SqlToken>=>({...name,value:{...name.value,kind:"punct",text}});
       for(const arg of args.slice(1))list={kind:"reduction",rule:0,signature:"nexprlist ::= nexprlist COMMA expr",children:[list,punct(","),arg]};
       const fn:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= ID|INDEXED|JOIN_KW LP distinct exprlist RP",children:[name,punct("("),{kind:"reduction",rule:0,signature:"distinct ::=",children:[]},{kind:"reduction",rule:0,signature:"exprlist ::= nexprlist",children:[list]},punct(")")]};
       return op.signature.includes("NOT")?{kind:"reduction",rule:0,signature:"expr ::= NOT expr",children:[op.children[0]!,fn]}:fn;
      };
      x=infixFunction(x);y=infixFunction(y);
      // sqlite3ExprFunction dequotes its name before ExprCompare's
      // case-insensitive TK_FUNCTION token check. Other terminals keep
      // their own semantics (including DISTINCT and list order).
      if(x.signature.startsWith("expr ::= ID")&&x.signature.includes(" LP ")&&y.signature===x.signature){
       const normalize=(n:ExprReduction):ExprReduction=>({...n,children:n.children.map((c,i)=>i===0&&c.kind==="terminal"?{...c,value:{...c.value,kind:"id" as const,text:dequotedName(c.value.text)}}:c)});
       const nx=normalize(x),ny=normalize(y);
       if(nx.children[0]?.kind==="terminal"&&ny.children[0]?.kind==="terminal"&&nx.children[0].value.text!==ny.children[0].value.text)return false;
       x=nx;y=ny;
      }
      const xc=exprChildren(x),yc=exprChildren(y);
      if(xc.length||yc.length||[...x.children,...y.children].some(c=>c.kind==="reduction"&&!c.signature.startsWith("expr ::="))){
       if(x.signature!==y.signature||xc.length!==yc.length)return false;
       // exprCompareList compares argument/list elements in stored order.
       // Walk grammar carriers, delegating expression nodes back to resolved
       // comparison rather than comparing their original qualified spelling.
       if([...x.children,...y.children].some(c=>c.kind==="reduction"&&!c.signature.startsWith("expr ::="))){
        const carrier=(a:LemonValue<SqlToken>,b:LemonValue<SqlToken>):boolean=>{
         if(a.kind!==b.kind)return false;
         if(a.kind==="terminal"&&b.kind==="terminal")return a.value.kind===b.value.kind&&(a.value.kind==="id"||a.value.kind==="keyword"?sqliteAsciiFold(a.value.text)===sqliteAsciiFold(b.value.text):a.value.text===b.value.text);
         if(a.kind!=="reduction"||b.kind!=="reduction")return false;
         if(a.signature.startsWith("expr ::=")&&b.signature.startsWith("expr ::="))return same(a,b);
         // parse.y distinct semantic value only sets EP_Distinct for
         // DISTINCT; ALL and the empty production leave identical flags.
         if(a.signature.startsWith("distinct ::=")&&b.signature.startsWith("distinct ::="))return a.signature.includes("DISTINCT")===b.signature.includes("DISTINCT");
         if(a.signature!==b.signature||a.children.length!==b.children.length)return false;
         return a.children.every((c,i)=>carrier(c,b.children[i]!));
        };
        return x.children.length===y.children.length&&x.children.every((c,i)=>carrier(c,y.children[i]!));
       }
       // tokenize.c maps !=/<> to TK_NE and =/== to TK_EQ;
       // parse.y stores that opcode, not the operator's source spelling.
       const terminals=(n:ExprReduction)=>n.children.filter(c=>c.kind==="terminal").map(c=>c.kind==="terminal"?(c.value.text==="!="||c.value.text==="<>"?"TK_NE":c.value.text==="="||c.value.text==="=="?"TK_EQ":sqliteAsciiFold(c.value.text)):"").join("|");
       if(terminals(x)!==terminals(y))return false;
       return xc.every((n,i)=>same(n,yc[i]!));
      }
      // Anonymous variables at different token positions own distinct slots.
      const xt=asExpr(x).tokens,yt=asExpr(y).tokens;
      if(xt.some(t=>t.text==="?")||yt.some(t=>t.text==="?"))return x===y;
      return expressionStructuralIdentity(asExpr(x))===expressionStructuralIdentity(asExpr(y));
     };
   // whereNthSubterm / whereCombineDisjuncts: two original arms only.
   const arms=child.terms.filter(t=>!t.virtual);
   if(indexable!==0n&&child.terms.length===2){
    const subterms=(arm:WhereTerm)=>arm.info?.kind==="and"?arm.info.clause.terms:[arm];
    const allowed=new Set<WhereOperator>(["eq","lt","le","gt","ge"]);
    for(const one of subterms(arms[0]!))for(const two of subterms(arms[1]!)){
     // whereCombineDisjuncts tests eOperator WO_EQ/LT/LE/GT/GE, not
     // the retained SQL operator. AND allowedOp cursor masks may include
     // overlapping terms whose analyzed eOperator is only WO_EQUIV/zero.
     if(singleIndexMask(one)===0n||singleIndexMask(two)===0n)continue;
     if(!one.operator||!two.operator||!allowed.has(one.operator)||!allowed.has(two.operator))continue;
     const ops=[one.operator,two.operator];
     if(!ops.every(op=>["eq","lt","le"].includes(op))&&!ops.every(op=>["eq","gt","ge"].includes(op)))continue;
     if(one.originalIndexedOperand!==two.originalIndexedOperand)continue;
     const a=one.expression.reduction as ExprReduction,b=two.expression.reduction as ExprReduction,ac=exprChildren(a),bc=exprChildren(b);
     if(ac.length!==2||bc.length!==2)continue;
     if(!same(ac[0]!,bc[0]!)||!same(ac[1]!,bc[1]!))continue;
     const normalized=(one.operator===two.operator?one.operator:ops.some(op=>op==="lt"||op==="le")?"le":"ge") as "eq"|"lt"|"le"|"gt"|"ge";
     // Our retained expression keeps the original operands even when analysis
     // commutes a right-indexed term. Convert the operator back at this seam;
     // analyzing it again then produces the same normalized necessary bound.
     const op=(one.originalIndexedOperand==="right"?reverseOperator(normalized):normalized) as "eq"|"lt"|"le"|"gt"|"ge",text={eq:"=",lt:"<",le:"<=",gt:">",ge:">="}[op];
     const node:ExprReduction={...a,signature:op==="eq"?"expr ::= expr EQ|NE expr":"expr ::= expr LT|GT|GE|LE expr",children:a.children.map(x=>x.kind==="terminal"?{...x,value:{...x.value,text}}:x)};
     const analyzed=analyzeClause(resolved,includeRightTerms,[{node,origin}]).clause;
     const base=terms.length;
     for(const derived of analyzed.terms)terms.push(freeze({...derived,id:base+derived.id,virtual:true,parentId:derived.parentId===null?null:base+derived.parentId,childIds:Object.freeze(derived.childIds.map(id=>base+id))}));
    }
   }

   // exprAnalyzeOrTerm case 1: candidate cursor mask follows copied/virtual
   // EQ orientations. Physical IN admission remains the ordinary IN contract.
   const originals=child.terms.filter(t=>!t.virtual);
   let chngToIN=indexable;
   for(const arm of originals){
    const orientations=[arm,...child.terms.filter(t=>t.parentId===arm.id)];
    let mask=0n;
    for(const alt of orientations)if(alt.operator==="eq"&&singleIndexMask(alt)!==0n&&alt.left)mask|=sourceBit(alt.left.sourceOrdinal);
    chngToIN&=mask;
   }
   let previousCursor:number|null=null;
   for(let attempt=0;attempt<2&&chngToIN!==0n;attempt++){
    const candidate=child.terms.find(t=>t.operator==="eq"&&t.left&&t.left.sourceOrdinal!==previousCursor&&(chngToIN&sourceBit(t.left.sourceOrdinal))!==0n);
    if(!candidate?.left)break;
    previousCursor=candidate.left.sourceOrdinal;
    const candidateExprs=exprChildren(candidate.expression.reduction as ExprReduction);
    const candidateLhs=candidateExprs[candidate.originalIndexedOperand==="right"?1:0]!;
    const selected:WhereTerm[]=[];let ok=true;
    // The pinned TERM_OK pass visits every stored entry, including copied
    // originals and virtual commutations. Other cursors clear their mark;
    // column/affinity failures do not stop the pass or reorder its entries.
    for(const oriented of child.terms){
     if(oriented.left?.sourceOrdinal!==previousCursor)continue;
     if(oriented.left.columnIndex!==candidate.left.columnIndex){ok=false;continue;}
     const es=exprChildren(oriented.expression.reduction as ExprReduction);
     const lhs=es[oriented.originalIndexedOperand==="right"?1:0]!,rhs=es[oriented.originalIndexedOperand==="right"?0:1]!;
     // XN_EXPR is shared by every expression field, not a column identity.
     // exprAnalyzeOrTerm requires sqlite3ExprCompare(...,-1)==0 here.
     if(candidate.left.columnIndex===-2&&!same(lhs,candidateLhs)){ok=false;continue;}
     const rightAffinity=resolvedExpressionAffinity(rhs,resolved),leftAffinity=resolvedExpressionAffinity(lhs,resolved);
     if(rightAffinity!==undefined&&rightAffinity!==leftAffinity){ok=false;continue;}
     selected.push(oriented);
    }
    if(!ok)continue;
    // TERM_OK entries are appended in stored clause order, not arm choice order.
    const chosen=child.terms.filter(t=>selected.includes(t));
    const operands=(t:WhereTerm)=>exprChildren(t.expression.reduction as ExprReduction);
    const last=chosen.at(-1)!;const lhs=operands(last)[last.originalIndexedOperand==="right"?1:0]!;
    const seed=asExpr(node).tokens[0]!;
    const punct=(text:string):LemonValue<SqlToken>=>({kind:"terminal",tokenId:0,value:{...seed,kind:"punct",text}});
    let list:ExprReduction={kind:"reduction",rule:0,signature:"nexprlist ::= expr",children:[operands(chosen[0]!)[chosen[0]!.originalIndexedOperand==="right"?0:1]!]};
    for(const entry of chosen.slice(1))list={kind:"reduction",rule:0,signature:"nexprlist ::= nexprlist COMMA expr",children:[list,punct(","),operands(entry)[entry.originalIndexedOperand==="right"?0:1]!]};
    const inNode:ExprReduction={kind:"reduction",rule:0,signature:"expr ::= expr in_op LP exprlist RP",children:[lhs,{kind:"reduction",rule:0,signature:"in_op ::= IN",children:[{kind:"terminal",tokenId:0,value:{...seed,kind:"keyword",text:"IN"}}]},punct("("),{kind:"reduction",rule:0,signature:"exprlist ::= nexprlist",children:[list]},punct(")")]};
    const derived=analyzeClause(resolved,includeRightTerms,[{node:inNode,origin}]).clause.terms[0]!;
    const id=terms.length;
    terms.push(freeze({...derived,id,virtual:true,parentId:term.id}));
    Object.assign(term,{childIds:Object.freeze([...term.childIds,id])});
    break;
   }

  }else if(split==="or"&&orIndexable!==0n&&singleIndexMask(term)===0n){
   const parts:ExprReduction[]=[];splitAnd(node,parts,resolved);
   const child=analyzeClause(resolved,includeRightTerms,parts.map(node=>({node,origin})),orOwner).clause;
   Object.assign(term,{info:freeze({kind:"and" as const,clause:child})});
  }
  if(split==="or"&&orIndexable!==0n){
   // exprAnalyzeOrTerm: copied originals defer their mask to the virtual
   // commuted child; non-single AND masks use allowed single operators.
   if(term.info?.kind==="and"||singleIndexMask(term)===0n){
    let mask=0n;
    if(term.info?.kind==="and")for(const sub of term.info.clause.terms)if(sub.operator&&sub.left)mask|=sourceBit(sub.left.sourceOrdinal);
    orIndexable&=mask;
   }else if(term.virtual||term.childIds.length===0){
    let mask=singleIndexMask(term);
    if(term.virtual&&term.parentId!==null){const parent=terms[term.parentId]!;mask|=singleIndexMask(parent);}
    orIndexable&=mask;
   }
  }
  freeze(term);
 };
 // Reserve original slots, then analyze and publish each original's
 // derivatives before visiting the preceding original (whereexpr.c:1321,1890).
 // OR-arm mask folding visits the completed child clause in stored order.
 for(let i=specs.length-1;i>=0;i--){
  const start=drafts.length;
  analyze(specs[i]!,i);
  const end=drafts.length,base=terms.length;
  ids.set(i,i);
  for(let j=start;j<end;j++)ids.set(j,base+j-start);
  terms[i]=publish(drafts[i]!,i);
  for(let j=start;j<end;j++)terms.push(publish(drafts[j]!,base+j-start));
  if(split==='and'){
   finish(terms[i]!,drafts[i]!.node,drafts[i]!.origin);
   for(let j=start;j<end;j++)finish(terms[base+j-start]!,drafts[j]!.node,drafts[j]!.origin);
  }
 }
 if(split==='or'){
  const ordered=[...ids].sort((a,b)=>a[1]-b[1]);
  for(const [draftId,id] of ordered)finish(terms[id]!,drafts[draftId]!.node,drafts[draftId]!.origin);
 }
 Object.freeze(terms);
 return freeze({clause:freeze(clause),plannerEligible:true,fallback:null});
}

/** wherecode.c:sqlite3WhereRightJoinLoop pSubWhere. Stop before filtering
 * at the first virtual term or slice, except for the exact ROWVAL whole.
 * ON/USING ownership never becomes an unmatched residual. */
export function rightJoinResidual(resolved:ResolvedSelect,ordinal:number):readonly WhereTerm[] {
 if(effectiveLeftOfRightJoin(resolved,resolved.sources[ordinal]!))return Object.freeze([]);
 const ready=(1n<<BigInt(ordinal+1))-1n,out:WhereTerm[]=[];
 for(const term of analyzeWhere(resolved,true,false).clause.terms){
  if((term.virtual||term.rowValueRole==='slice')&&term.rowValueRole!=='whole')break;
  if((term.prereqAll&~ready)!==0n)continue;
  if(term.origin.kind!=="where")continue;
  out.push(term);
 }
 return Object.freeze(out);
}

export interface WherePlanRequest {/** Publish WHERE_WANT_DISTINCT's row estimate, independent of ORDER/DISTINCT lowering support. */readonly wantDistinctOutput?:true;/** SELECT can consume the singleton implicit DISTINCT ordering proof. */readonly distinct?:true;/** Singleton WHERE_RIGHT_JOIN re-entry: no destination SELECT/ORDER; neededColumns is copied resolved RHS demand, not the shared body's supply contract. */readonly rightJoinDrain?:true;/** Live FROM coroutine scan estimates, keyed by resolved SrcItem. */readonly coroutineScans?:ReadonlyMap<ResolvedSource,bigint>;readonly materializedRowEstimates?:ReadonlyMap<ResolvedSource,bigint>;/** Scan-only transient readers, keyed by their resolved SrcItem. */readonly materializedScans?:ReadonlyMap<ResolvedSource,bigint>;/** Caller can lower paired TEXT/BLOB prefix ranges. */readonly likePrefixes?:boolean;readonly automaticIndex?:AutomaticIndexContext;readonly automaticIndexEphemeralSources?:ReadonlySet<ResolvedSource>;readonly neededColumns:readonly ReadonlySet<NeededColumn>[];readonly orderBy:readonly OrderRequirement[];readonly excludedIndexSources?:ReadonlySet<number>;readonly planBudget?:WherePlanBudget;readonly externalAvailable?:ReadonlySet<ResolvedSource>}
/** Internal lowering publication: source term flags are mutable while AddAll
 * explores/rebuilds, then copied without retaining the reusable builder sets. */
export interface WhereTruthPublication {readonly high:readonly WhereTerm[];readonly heuristic:readonly WhereTerm[];readonly secondPass:boolean}
function publishTruth(truth?:WhereTruthState):WhereTruthPublication {return freeze({high:Object.freeze([...(truth?.high??[])]),heuristic:Object.freeze([...(truth?.heuristic??[])]),secondPass:truth?.secondPass??false});}
export interface WherePlanSelection {/** Signed sqlite3WhereOutputRowCount, absent when no represented path was selected. */readonly whereOutputLogEst?:LogicalEstimate;readonly distinctOrdered?:true;readonly orderSatisfiedByRowidShortcut?:true;readonly truth:WhereTruthPublication;readonly analysis:WhereAnalysis;readonly path:WherePath|null;readonly plannerCandidates:number;readonly plannerPaths:number}
/** Publish the lowering handoff without asking a caller to reconstruct either
 * term eligibility or INDEXED BY/NOT INDEXED gates. */
const activeWhereBudgets=new WeakSet<WherePlanBudget>();
export function planWhere(resolved:ResolvedSelect,request:WherePlanRequest):WherePlanSelection {
 const budget=request.planBudget??{remaining:20000n};
 const nested=activeWhereBudgets.has(budget),remaining=budget.remaining,truth=budget.truth;
 activeWhereBudgets.add(budget);
 let completed=false;
 try{const result=planWhereInvocation(resolved,{...request,planBudget:budget});completed=true;return result;}
 finally{
  // whereBeginError/whereInfoFree discard failed clause-local analysis. Keep
  // only successful outer publication; nested use always restores its owner.
  if(nested||!completed){budget.remaining=remaining;if(truth)budget.truth=truth;else delete budget.truth;}
  if(!nested)activeWhereBudgets.delete(budget);
 }
}
function planWhereInvocation(resolved:ResolvedSelect,request:WherePlanRequest):WherePlanSelection {
 // whereBegin initializes sWLB before access-path/fallback branches. Each
 const distinctBy=request.distinct===true&&!resolved.source.hasOrderBy;
 const orderBy=distinctBy?resolvedWhereOrder(resolved,false,true):request.orderBy;
 // invocation owns fresh analysis even when it does not enter AddAll.
 const planBudget:WherePlanBudget=request.planBudget??{remaining:20000n};
 const initialLimit=planBudget.constructionLimit??20000n;planBudget.remaining=initialLimit;planBudget.truth={high:new Set(),heuristic:new Set(),secondPass:false};
 // whereLoopAddAll's LTORJ/RIGHT prerequisites retain the physical order
 // across one barrier with up to three physical rowid sources, or a
 // two-table pair with a WITHOUT ROWID RHS. Neither mPrior nor the B-tree
 // builder's mPrereq depends on the LHS record layout. Wider layouts keep
 // fallback; repeated RIGHT barriers are not admitted here.
 const hasRightFull=resolved.sources.some(source=>effectiveSourceJoin(resolved,source).right||effectiveSourceJoin(resolved,source).outer||effectiveLeftOfRightJoin(resolved,source));
 const boundedWrRight=resolved.sources.length===2&&resolved.sources[0]!.table.kind==='table'&&resolved.sources[1]!.table.kind==='table'&&resolved.sources[1]!.table.withoutRowid&&effectiveSourceJoin(resolved,resolved.sources[1]!).right;
 const matchedRight=hasRightFull&&resolved.sources.length<=3&&resolved.sources.filter(source=>effectiveSourceJoin(resolved,source).right).length===1&&(resolved.sources.every(source=>source.table.kind==='table'&&!source.table.withoutRowid)||boundedWrRight)&&!resolved.sources.some(source=>source.using);
 if(hasRightFull&&!matchedRight){const analysis=analyzeWhere(resolved);return freeze({analysis,truth:publishTruth(planBudget.truth),path:null,plannerCandidates:0,plannerPaths:0});}
 // Represented WITHOUT ROWID layouts participate through their synthetic
 // primary-index owner and physical secondary descriptors.
 const rawAnalysis=analyzeWhere(resolved,matchedRight,request.likePrefixes===true,planBudget.reprepare);
 // whereScanNext/termCanDriveIndex: outer ON drives only its RHS. The
 // bounded path keeps WHERE post-extension (no non-null WHERE proofs).
 const analysis=matchedRight?freeze({...rawAnalysis,clause:whereClause(rawAnalysis.clause.terms.map(term=>{
  const owner=term.joinOwner;
  // whereexpr.c: EP_OuterON supplies the owner bit and the earlier-source
  // mask, including on commuted terms. The latter is not a loop-order proof.
  const outerMask=term.outerOn&&owner!=null?sourceBit(owner):0n;
  return freeze({...term,prereqAll:term.prereqAll|outerMask,
   prereqRight:term.prereqRight|(outerMask===0n?0n:outerMask-1n),
   outerJoinSafe:freeze({mayDrive:term.outerJoinSafe.mayDrive&&owner!=null&&term.left?.sourceOrdinal===owner,mayOmitResidual:false})});
 }))}):rawAnalysis;

 const buildAll=()=>{const ordinaryLoops:WhereLoop[]=[];
 let joinBarrier=0n,firstPastRight=false,hasRightCross=false;return resolved.sources.map((source,ordinal)=>{planBudget.remaining+=1000n;const prefix=(1n<<BigInt(ordinal))-1n;if(matchedRight){
 // whereLoopAddAll: mPrereq/mPrior and bFirstPastRJ retain the
 // semantic RIGHT operand and LTORJ/CROSS ordering restrictions.
 if(firstPastRight||effectiveSourceJoin(resolved,source).left||effectiveSourceJoin(resolved,source).right||effectiveSourceJoin(resolved,source).cross||effectiveLeftOfRightJoin(resolved,source)){
  if(effectiveLeftOfRightJoin(resolved,source)||effectiveSourceJoin(resolved,source).cross)hasRightCross=true;
  joinBarrier|=prefix;firstPastRight=effectiveSourceJoin(resolved,source).right;
 }else if(!hasRightCross)joinBarrier=0n;
 }else{if(effectiveSourceJoin(resolved,source).left)joinBarrier|=prefix|sourceBit(ordinal);if(effectiveSourceJoin(resolved,source).cross)joinBarrier|=prefix;}const sourcePrereq=joinBarrier&~sourceBit(ordinal); const scanPopulation=request.coroutineScans?.get(source)??request.materializedScans?.get(source);
 if(scanPopulation!==undefined){
  // whereLoopAddBtree full scan only: neither the coroutine register nor
  // this retained ephemeral reader exposes a physical positioning cursor.
  const scan:BtreeWhereLoop={source,sourceOrdinal:ordinal,prereq:sourcePrereq,capability:null,kind:'table-scan',setupCost:0n,runCost:scanPopulation+16n,outputRows:scanPopulation,terms:Object.freeze([])};
  const added:WhereLoop[]=[];
  whereLoopInsert(added,freeze({...scan,...outputAdjust(scan,analysis.clause,planBudget,scanPopulation)}),planBudget,ordinaryLoops);
  ordinaryLoops.push(...added);return added;
 }
 if(source.table.kind==='metadata-module'){const added=whereLoopInsertCandidates(metadataWhereLoops(resolved,source,request.externalAvailable??new Set(),sourcePrereq),planBudget);ordinaryLoops.push(...added);return added;}if(source.table.kind==='json-module'){
 if(source.indexedBy!==null)throw new WherePlanningUnsupportedError(`no such index: ${source.indexedBy}`);
 // whereLoopAddVirtualOne inserts every successful BestIndex template via
 // whereLoopInsert, just like AddBtree. Share dominance and builder budget;
 // raw virtual templates are not automatically retained path candidates.
 // whereLoopAddAll: later sources at and beyond the first outer/CROSS
 // boundary are not advertised to xBestIndex at all, not merely unready.
 let unusable=0n;
 for(let i=ordinal+1;i<resolved.sources.length;i++){
  const join=effectiveSourceJoin(resolved,resolved.sources[i]!);
  if(unusable!==0n||join.outer||join.left||join.right||join.cross)unusable|=sourceBit(i);
 }
 const added=whereLoopInsertCandidates(jsonWhereLoops(resolved,source,request.externalAvailable??new Set(),sourcePrereq,unusable),planBudget);
 ordinaryLoops.push(...added);return added;
 }if(source.table.kind!=='table')throw new WherePlanningUnsupportedError('module requires its Filter producer');const forced=source.indexedBy===null?null:source.table.indexes.find(index=>sqliteAsciiFold(index.name)===sqliteAsciiFold(source.indexedBy!))??null;if(source.indexedBy!==null&&!forced)throw new WherePlanningUnsupportedError(`no such index: ${source.indexedBy}`);const materializedEstimate=request.materializedRowEstimates?.get(source);const added=btreeLoops(source,ordinal,analysis.clause,{...(materializedEstimate===undefined?{}:{rowLogEst:materializedEstimate}),...(request.automaticIndex?{automaticIndex:{...request.automaticIndex,ephemeral:request.automaticIndex.ephemeral||request.automaticIndexEphemeralSources?.has(source)===true}}:{}),forcedIndex:forced,...(request.rightJoinDrain?{rightJoinDrain:true as const}:{}),notIndexed:source.notIndexed||request.excludedIndexSources?.has(ordinal)===true,sourcePrereq,neededColumns:request.neededColumns[ordinal]??new Set(),orderBy,resolved,planBudget,ordinaryLoops});ordinaryLoops.push(...added);return added;});};
 let groups=buildAll();
 if(planBudget.truth.secondPass){planBudget.remaining=initialLimit;planBudget.progressCheck?.();groups=buildAll();}
 const unsorted=wherePathSolver(groups,resolved.sources.length,wherePathChoiceWidth(resolved.sources.length));
 // where.c:whereInterstageHeuristic. Equality/NULL/IN-constrained leading
 // loops in the first solution prohibit unconstrained scans in the ordered
 // solver; stop at the first non-equality loop. This is not hot-equality
 // suppression: it acts only after the first solver selected a search.
 if(orderBy.length)for(const loop of unsorted.loops){
  if(!(loop.capability?.nEq||loop.capability?.rowidEquality))break;
  groups=groups.map((group,ordinal)=>ordinal===loop.sourceOrdinal?group.filter(candidate=>candidate.kind!=="table-scan"&&(candidate.kind!=="index"||candidate.capability!.constrainedFields!==0)):group);
 }
 const sortRows=unsorted.rows<0n?1n:unsorted.rows+1n;
 const chosenPath=orderBy.length?wherePathSolver(groups,resolved.sources.length,wherePathChoiceWidth(resolved.sources.length),orderBy.length,resolved.result.length,sortRows,0n,orderBy,analysis.clause,request.distinct?(distinctBy?'implicit':'explicit'):undefined):unsorted;
 // where.c:6200–6209 publishes DISTINCTBY adjacency but not revLoop.
 // Emitters also read per-loop direction for positioning, range ends and steps.
 const path=distinctBy&&chosenPath.reverse!==0n?freeze({...chosenPath,reverse:0n,loops:Object.freeze(chosenPath.loops.map(loop=>{
  const cap=loop.capability;
  return cap?.reverse?freeze({...loop,capability:freeze({...cap,reverse:false})}):loop;
 }))}):chosenPath;
 const distinctOrdered=distinctBy&&orderBy.length!==0&&path.orderTermsSatisfied===orderBy.length&&path.loops.length===1&&
   path.loops[0]!.kind!=='multi-or'&&!path.loops[0]!.capability?.nSkip&&!path.loops[0]!.capability?.equalitySlots.some(slot=>slot?.operator==='in');
 // whereShortCut publishes the whole ORDER list as satisfied for a rowid
 // EQ/IS lookup, independent of whether its expressions match physical keys.
 // Publish the bounded proof only for the selected one-source point seek.
 const loop=path.loops[0],source=resolved.sources[0];
 const equality=loop?.kind==='rowid'?loop.capability?.rowidEquality:null;
 const shortcutEligible=resolved.sources.length===1&&source?.table.kind==='table'&&source.indexedBy===null&&!source.notIndexed;
 const orderSatisfiedByRowidShortcut=shortcutEligible&&(equality?.operator==='eq'||equality?.operator==='is')&&equality.term.prereqRight===0n;
 // whereShortCut also probes complete nonpartial unique keys (including the
 // WITHOUT ROWID primary), before path selection. Use the same represented
 // WHERE term/physical-key admission as AddBtree, not the selected path's nEq.
 const uniqueIndexShortcut=shortcutEligible&&source.table.indexes.some(index=>{
  const physical=index.physical;
  if(!physical||!index.unique||index.partialWhere!==null||index.terms.length===0||index.terms.length>3)return false;
  const allowIs=indexUniqueNotNull(index);
  return index.terms.every((_,field)=>analysis.clause.terms.some(term=>
   term.left?.source===source&&term.prereqRight===0n&&(term.operator==='eq'||(allowIs&&term.operator==='is'))&&
   admitIndexConstraint(term,physical,field)!==null));
 });
 // The one-row shortcut publishes 1, bypassing the normal post-solve
 // DISTINCT discount. This publication does not replace the path or its raw rows.
 const whereOutputLogEst=orderSatisfiedByRowidShortcut||uniqueIndexShortcut?1n:path.rows-(request.wantDistinctOutput===true?30n:0n);
 return freeze({analysis,whereOutputLogEst,...(distinctOrdered?{distinctOrdered:true as const}:{}),...(orderSatisfiedByRowidShortcut?{orderSatisfiedByRowidShortcut:true as const}:{}),truth:publishTruth(planBudget.truth),path,plannerCandidates:groups.reduce((sum,group)=>sum+group.length,0),plannerPaths:path.loops.length});
}

/** SELECT resolution owns alias/ordinal precedence and effective collation.
 * An expression requirement is local to one resolved source occurrence, and
 * only the selected loop may prove it from its physical key. */
export function resolvedWhereOrder(resolved:ResolvedSelect,partitionEmission=false,distinctBy=false):readonly OrderRequirement[] {
 const requirements:OrderRequirement[]=[];
 const terms=distinctBy?resolved.result.map(result=>({expr:result.expression,descending:false,nulls:null})):resolved.source.orderBy;
 for(const [index,term] of terms.entries()){
  const resultIndex=resolved.orderResultColumns[index],result=distinctBy?resolved.result[index]:resultIndex!=null?resolved.result[resultIndex]:null;
  const expression=result?.expression??term.expr;
  if(!expression||expression.reduction&&expression.reduction.kind!=="reduction")return Object.freeze([]);
  const node=expression.reduction as ExprReduction|undefined,use=node?columnUse(resolved,node):undefined;
  // Expanded stars have no syntax tree. Their exact direct slot is already
  // the resolved cursor/column identity; a merged slot is not a column proof.
  // FULL USING can attach a representative use to a coalesced expression,
  // but SQLite's ORDER proof requires TK_COLUMN, not one COALESCE input.
  if(result?.resolution==="coalesce"||use?.mergedSources)return Object.freeze([]);
  const direct=!node&&result?.resolution==="direct"?result:null;
  const source=use?.source??direct?.source,columnIndex=use?.columnIndex??direct?.columnIndex;
  const mask=!source&&node?prereq(resolved,node):0n;
  // Source-free result expressions can match a physical expression field.
  const sourceOrdinal=source?resolved.sources.indexOf(source):distinctBy&&mask===0n&&resolved.sources.length===1?0:resolved.sources.findIndex((_,i)=>mask===sourceBit(i));
  if(sourceOrdinal<0)return Object.freeze([]);
  const owner=resolved.sources[sourceOrdinal]!;
  const column=columnIndex==null||columnIndex===-1?null:owner.table.columns[columnIndex];
  if(column===undefined||columnIndex===-1&&owner.table.kind==='table'&&owner.table.withoutRowid)return Object.freeze([]);
  // Resolve the effective ORDER comparator before narrowing to built-ins.
  // In particular, an unavailable explicit name must not become BINARY.
  const collation=sqliteAsciiFold((distinctBy?(node?resolvedExpressionCollation(node,resolved):result?.descriptor.collation):effectiveOrderTerm(resolved,index).collation)??column?.collation??"binary");
  if(collation!=="binary"&&collation!=="nocase"&&collation!=="rtrim")return Object.freeze([]);
  const shape: Pick<OrderRequirement,'sourceOrdinal'|'descending'|'collation'|'nulls'|'partitionEmission'>={sourceOrdinal,descending:term.descending,collation,nulls:term.nulls,...(partitionEmission&&resolved.sources.length===1?{partitionEmission:true as const}:{})};
  if(columnIndex!=null)requirements.push(freeze({...shape,column}));
  else if(node&&owner.table.kind==='table'&&!owner.table.withoutRowid&&resolved.sources.length===1){
   const requirement=freeze({...shape,column:null,expressionIdentity:indexedExpressionIdentity(resolved,skipCollateAndLikely(node,resolved),owner,true)});
   // This only inventories a supported key shape. The selected path must
   // still match its own fields, collation, prefix and direction.
   if(!distinctBy&&!owner.table.indexes.some(index=>index.physical?.fields.some(field=>fieldMatchesOrder(index.physical!,field,requirement))))return Object.freeze([]);
   requirements.push(requirement);
  }
  else return Object.freeze([]);
 }
 return Object.freeze(requirements);
}

// wherecode.c disableTerm: invocation-local CODED and virtual-child accounting.
// Only exact admitted scalar constraints reach this carrier; remaining truth
// stays with the branch consumer. No mutation of published WHERE terms.
export function branchConsumedTerms(loop:WhereLoop,clause:WhereClause,ready:SourceMask):ReadonlySet<WhereTerm>{
 const coded=new Set<WhereTerm>(),remaining=new Map<WhereTerm,number>();
 const cap=loop.capability;if(!cap)return coded;
 const terms=clause.terms;
 const disable=(term:WhereTerm):void=>{
  if(coded.has(term)||(term.prereqAll&~ready)!==0n||!term.outerJoinSafe.mayOmitResidual)return;
  coded.add(term);
  if(term.parentId===null)return;
  const parent=terms.find(t=>t.id===term.parentId);if(!parent)return;
  const count=(remaining.get(parent)??parent.childIds.length)-1;
  remaining.set(parent,count);if(count===0)disable(parent);
 };
 for(const admission of [...cap.equalitySlots,cap.lower,cap.upper,cap.rowidEquality,cap.rowidLower,cap.rowidUpper]){
  if(!admission)continue;
  // Planner admission owns affinity/collation equivalence; no represented
  // row-value slice or lossy expression constraints are admitted here.
  disable(admission.term);
 }
 return coded;
}
