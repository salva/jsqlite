import { JSQLiteError } from './sqlite-error.ts';
import { sqliteAsciiFold } from './sqlite-case.ts';
import { effectiveSourceJoin, columnExpressionAffinity, resolvedExpressionAffinity, resolvedExpressionCollation, resolvedColumnCarrier, resolvedExpressionCarrier, type ResolvedExpressionCarrier, type ResolvedSelect, type ResolvedSource, type ResolvedUsingComparison } from './resolve.ts';

export interface JsonTableConstraint {
 readonly column: number;
 readonly usable: boolean;
 readonly equality: boolean;
}
export interface JsonTableIndex {
 readonly idxNum: 0|1|3;
 /** Constraint indexes in xFilter argument order (JSON, then ROOT). */
 readonly arguments: readonly number[];
 /** Selected constraint indexes whose xBestIndex omit request survives where.c. */
 readonly omit: readonly number[];
}

/** json.c:jsonEachBestIndex. Callers own dependency/readiness classification;
 * resolving a column name does not establish that its value is usable here.
 * Visible constraints remain residual predicates, as do unselected hidden EQs.
 * This does not enroll a module or manufacture a physical schema table. */
export function chooseJsonTableIndex(constraints:readonly JsonTableConstraint[],jsonColumn=8):JsonTableIndex {
 const selected=[-1,-1];
 let unusableMask=0,idxMask=0;
 for(let i=0;i<constraints.length;i++){
  const constraint=constraints[i]!;
  if(constraint.column<jsonColumn)continue;
  const column=constraint.column-jsonColumn;
  if(column>1)throw new JSQLiteError('internal','invalid JSON hidden column');
  const mask=1<<column;
  if(!constraint.usable)unusableMask|=mask;
  else if(constraint.equality){selected[column]=i;idxMask|=mask;}
 }
 if((unusableMask&~idxMask)!==0)throw new JSQLiteError('sqlite','no query solution',{code:1});
 if(selected[0]===-1)return {idxNum:0,arguments:[],omit:[]};
 const args=selected[1]===-1?[selected[0]!]:[selected[0]!,selected[1]!];
 // whereLoopAddVirtualOne tests the aConstraint index, not argvIndex.
 return {idxNum:args.length===1?1:3,arguments:args,omit:args.filter(i=>i<16)};
}

/** where.c:whereLoopAddVirtualOne's prereqRight subset test, over linked
 * source identities instead of native Bitmask bits. Nested SELECT locals are
 * produced inside the argument; their external references remain prerequisites.
 * Availability is supplied by the loop planner, never inferred from scope or
 * selectDepth. This does not decide aggregate-phase or operator eligibility. */
export function jsonTableInputDependencies(
 expression:ResolvedExpressionCarrier,
):ReadonlySet<ResolvedSource> {
 const dependencies=new Set<import('./resolve.ts').ResolvedSource>();
 const local=new Set<import('./resolve.ts').ResolvedSource>();
 const collectSelect=(plan:import('./resolve.ts').ResolvedSelect):void=>{
  for(const source of plan.sources)local.add(source);
  for(const use of plan.columnUses){
   dependencies.add(use.source);
   for(const merged of use.mergedSources??[])dependencies.add(merged.source);
  }
  for(const child of plan.nested)collectSelect(child);
  for(const arm of plan.compoundArms??[])collectSelect(arm);
 };
 const collect=(node:import('./resolve.ts').ResolvedExpressionCarrier):void=>{
  if(node.column){
   dependencies.add(node.column.source);
   for(const merged of node.column.mergedSources??[])dependencies.add(merged.source);
  }
  if(node.select)collectSelect(node.select);
  for(const child of node.children)collect(child);
 };
 collect(expression);
 return new Set([...dependencies].filter(source=>!local.has(source)));
}

export function jsonTableInputReady(expression:ResolvedExpressionCarrier,available:ReadonlySet<ResolvedSource>):boolean {
 return [...jsonTableInputDependencies(expression)].every(source=>available.has(source));
}

export interface LinkedJsonTableConstraint {
 readonly column:number;
 readonly equality:boolean;
 readonly rhs?:ResolvedExpressionCarrier;
 /** whereLoopAddVirtualOne mExclude, determined by the enclosing loop. */
 readonly excluded?:boolean;
 readonly limit?:boolean;
}

/** Join whereLoopAddVirtualOne's usable classification to jsonEachBestIndex.
 * Callers still own constraint production (including pFuncArg's unary-plus
 * affinity barrier), available loop positions, and aggregate-phase legality.
 * The initial call permits LIMIT terms (non-NULL pbRetryLimit); a retry
 * without LIMIT passes NULL and excludes them, not the reverse.
 * Returning argument indexes does not consume any residual predicate. */
export function planJsonTableConstraints(
 constraints:readonly LinkedJsonTableConstraint[],
 available:ReadonlySet<import('./resolve.ts').ResolvedSource>,
 retryWithoutLimit=false,
 ready:(constraint:LinkedJsonTableConstraint,index:number)=>boolean=constraint=>!constraint.rhs||jsonTableInputReady(constraint.rhs,available),
):JsonTableIndex {
 return chooseJsonTableIndex(constraints.map((constraint,index)=>({
  column:constraint.column,
  equality:constraint.equality,
  usable:ready(constraint,index)
   &&!constraint.excluded&&(!retryWithoutLimit||!constraint.limit),
 })));
}

export interface JsonTableArgumentConstraint extends LinkedJsonTableConstraint {
 readonly rhs:ResolvedExpressionCarrier;
 readonly equality:true;
 readonly source:ResolvedSource;
 /** TK_UPLUS strips the argument's affinity; it does not coerce its value. */
 readonly rhsAffinity:'none';
 readonly joinOrigin:'inner'|'outer';
 readonly joinOwner:ResolvedSource;
}

/** whereexpr.c:sqlite3WhereTabFuncArgs for JSON's two hidden columns.
 * Retain the linked RHS rather than reconstructing it from tokens. The explicit
 * affinity barrier and ON owner must be consumed by the eventual loop emitter;
 * these terms are not ordinary WHERE equalities and do not remove residuals.
 * This produces constraints only, not module enrollment or loop admission. */
export function jsonTableArgumentConstraints(
 plan:ResolvedSelect,source:ResolvedSource,
):readonly JsonTableArgumentConstraint[] {
 const args=source.arguments??[];
 if(args.length>2)throw new JSQLiteError('sqlite',`too many arguments on ${source.tableName}() - max 2`,{code:1});
 return args.map((argument,index)=>{
  if(argument.reduction?.kind!=='reduction')throw new JSQLiteError('internal','JSON argument lost linked reduction');
  return {
   source,joinOwner:source,column:8+index,equality:true,
   rhs:resolvedExpressionCarrier(plan,argument.reduction),
   rhsAffinity:'none',
   joinOrigin:effectiveSourceJoin(plan,source).left||effectiveSourceJoin(plan,source).right?'outer':'inner',
  };
 });
}

export interface JsonTableEqualityConstraint extends LinkedJsonTableConstraint {
 readonly equality:true;
 readonly rhs:ResolvedExpressionCarrier;
 readonly source:ResolvedSource;
 /** Ordinary WHERE RHS retains its expression affinity (unlike pFuncArg). */
 readonly rhsAffinity:'expression';
  readonly residual:import('./resolve.ts').ResolvedExpressionCarrier;
  readonly commutedChild?:true;
  readonly joinOrigin?:'inner'|'outer';
 readonly joinOwner?:ResolvedSource;
}

/** whereexpr.c:sqlite3WhereSplit/exprAnalyze's ordinary hidden EQ slice.
 * Split AND only; compare linked column ownership, never SQL spelling.
 * Reverse EQ exposes the other operand without discarding its affinity.
 * WHERE/ON (including duplicates) remains residual. This neither enrolls nor
 * schedules a module; join scheduling and non-EQ stay with the enclosing planner.
 */
export function jsonTableEqualityConstraints(
 plan:ResolvedSelect,source:ResolvedSource,
):readonly JsonTableEqualityConstraint[] {
 const terms:JsonTableEqualityConstraint[]=[];
 const visit=(node:import('./resolve.ts').ResolvedExpressionCarrier,joinOwner?:ResolvedSource):void=>{
  if(node.reduction.signature==='expr ::= expr AND expr'){
   for(const child of node.children)visit(child,joinOwner);
   return;
  }
  if(node.reduction.signature!=='expr ::= expr EQ|NE expr'
   ||!node.reduction.children.some(child=>child.kind==='terminal'&&(child.value.text==='='||child.value.text==='=='))
   ||node.children.length!==2)return;
  for(let side=0;side<2;side++){
   const column=node.children[side]!.column;
   if(!column||column.source!==source||column.mergedSources?.length
    ||column.columnIndex>9)continue;
   terms.push({source,column:column.columnIndex,equality:true,
    ...(side===1&&node.children[0]!.column&&!node.children[0]!.column.mergedSources?.length?{commutedChild:true as const}:{}),
    rhs:node.children[1-side]!,rhsAffinity:'expression',residual:node,
    ...(joinOwner?{joinOwner,joinOrigin:effectiveSourceJoin(plan,joinOwner).left||effectiveSourceJoin(plan,joinOwner).right?'outer' as const:'inner' as const}:{})});
  }
 };
 const where=plan.source.where;
 if(where?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,where.reduction));
 // select.c:sqlite3ProcessJoin appends ON terms in source order and marks
 // their owning join cursor, even when the constrained column is elsewhere.
 for(const owner of plan.sources){
  if(owner.on?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,owner.on.reduction),owner);
 }
 return terms;
}

export interface JsonTableComparisonConstraint extends LinkedJsonTableConstraint {
 readonly source:ResolvedSource;
 readonly operator?:'<'|'<='|'>'|'>='|'IS'|'ISNULL';
 readonly equality:false;
 readonly rhsAffinity?:'expression';
  readonly residual:import('./resolve.ts').ResolvedExpressionCarrier;
  readonly commutedChild?:true;
  readonly joinOrigin?:'inner'|'outer';
 readonly joinOwner?:ResolvedSource;
}

/** where.c:allocateIndexInfo passes ranges, IS and unary ISNULL through to xBestIndex.
 * jsonEachBestIndex ignores usable non-EQ terms but still records their
 * unusable hidden-column masks. Keep them residual, never filter arguments.
 * This bounded producer does not synthesize BETWEEN/IN virtual terms. */
export function jsonTableComparisonConstraints(
 plan:ResolvedSelect,source:ResolvedSource,
):readonly JsonTableComparisonConstraint[] {
 const terms:JsonTableComparisonConstraint[]=[];
 const reverse={'<':'>','<=':'>=','>':'<','>=':'<=','IS':'IS'} as const;
 const visit=(node:import('./resolve.ts').ResolvedExpressionCarrier,joinOwner?:ResolvedSource):void=>{
  if(node.reduction.signature==='expr ::= expr AND expr'){
   for(const child of node.children)visit(child,joinOwner);
   return;
  }
  const unwrap=(value:ResolvedExpressionCarrier):ResolvedExpressionCarrier=>
   value.reduction.signature==='expr ::= LP expr RP'?unwrap(value.children[0]!):value;
  const rhs=node.children[1]&&unwrap(node.children[1]);
  const isNull=node.reduction.signature==='expr ::= expr IS expr'&&rhs?.reduction.signature==='expr ::= term'
   &&rhs.children[0]?.reduction.signature==='term ::= NULL|FLOAT|BLOB'
   &&rhs.children[0].reduction.children.some(child=>child.kind==='terminal'&&sqliteAsciiFold(child.value.text)==='null');
  const postfix=node.reduction.signature==='expr ::= expr ISNULL|NOTNULL'
   &&node.reduction.children.some(child=>child.kind==='terminal'&&sqliteAsciiFold(child.value.text)==='isnull');
  if(isNull||postfix){
   // TK_ISNULL has pLeft only; there is no RHS to commute or evaluate.
   const column=node.children[0]?.column;
   if(column?.source===source&&!column.mergedSources?.length&&column.columnIndex<=9)
    terms.push({source,column:column.columnIndex,equality:false,operator:'ISNULL',residual:node,
     ...(joinOwner?{joinOwner,joinOrigin:effectiveSourceJoin(plan,joinOwner).left||effectiveSourceJoin(plan,joinOwner).right?'outer' as const:'inner' as const}:{})});
   return;
  }
  if(node.children.length!==2)return;
  let operator:Exclude<JsonTableComparisonConstraint['operator'],'ISNULL'|undefined>;
  if(node.reduction.signature==='expr ::= expr IS expr')operator='IS';
  else if(node.reduction.signature==='expr ::= expr LT|GT|GE|LE expr'){
   const token=node.reduction.children.find(child=>child.kind==='terminal');
   if(token?.kind!=='terminal')return;
   const text=token.value.text;
   if(text!=='<'&&text!=='<='&&text!=='>'&&text!=='>=')return;
   operator=text;
  }else return;
  for(let side=0;side<2;side++){
   const column=node.children[side]!.column;
   if(!column||column.source!==source||column.mergedSources?.length
    ||column.columnIndex>9)continue;
   terms.push({source,column:column.columnIndex,equality:false,
    ...(side===1&&node.children[0]!.column&&!node.children[0]!.column.mergedSources?.length?{commutedChild:true as const}:{}),
    operator:side===0?operator:reverse[operator],
    rhs:node.children[1-side]!,rhsAffinity:'expression',residual:node,
    ...(joinOwner?{joinOwner,joinOrigin:effectiveSourceJoin(plan,joinOwner).left||effectiveSourceJoin(plan,joinOwner).right?'outer' as const:'inner' as const}:{})});
  }
 };
 if(plan.source.where?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,plan.source.where.reduction));
 for(const owner of plan.sources){
  if(owner.on?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,owner.on.reduction),owner);
 }
 return terms;
}

/** SELECT constant propagation retains the identity of a fixed column.
 * This slice discovers ordinary scalar equality facts for synthetic USING;
 * the founding WHERE equality itself remains a predicate. */
function usingConstantFacts(plan:ResolvedSelect):{find:(column:ResolvedUsingComparison['right'])=>ResolvedExpressionCarrier|undefined;hasWeakAffinity:boolean}{
 const facts=new Map<ResolvedSource,Map<number,ResolvedExpressionCarrier>>();
 let hasWeakAffinity=false;
 const constant=(node:ResolvedExpressionCarrier):boolean=>!node.column&&!node.select&&
  (['term ::= INTEGER','term ::= STRING','term ::= NULL|FLOAT|BLOB'].includes(node.reduction.signature)||
   (node.children.length>0&&node.children.every(constant)));
 const visit=(node:ResolvedExpressionCarrier):void=>{
  if(node.reduction.signature==='expr ::= expr AND expr'){
   for(const child of [...node.children].reverse())visit(child);
   return;
  }
  if(node.children.length!==2||node.reduction.signature!=='expr ::= expr EQ|NE expr'||
    !node.reduction.children.some(child=>child.kind==='terminal'&&(child.value.text==='='||child.value.text==='==')))return;
  if(sqliteAsciiFold(resolvedExpressionCollation(node.reduction,plan)??'binary')!=='binary')return;
  for(let i=0;i<2;i++){
   const column=node.children[i]!.column,value=node.children[1-i]!;
   if(!column||column.mergedSources?.length||!constant(value)||resolvedExpressionAffinity(value.reduction,plan)!==undefined)continue;
   let fields=facts.get(column.source);
   if(!fields)facts.set(column.source,fields=new Map());
   if(fields.has(column.columnIndex))continue;
   fields.set(column.columnIndex,value);
   const affinity=columnExpressionAffinity(column.source.table.columns[column.columnIndex]);
   hasWeakAffinity ||= affinity===undefined||affinity==='blob';
  }
 };
 // Join terms were appended after WHERE, so inspect FROM in reverse first.
 if(!plan.sources.some(owner=>effectiveSourceJoin(plan,owner).right))for(const owner of [...plan.sources].reverse()){
  if(!effectiveSourceJoin(plan,owner).left&&owner.on?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,owner.on.reduction));
 }
 if(plan.source.where?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,plan.source.where.reduction));
 return {find:column=>facts.get(column.source)?.get(column.columnIndex),hasWeakAffinity};
}

export interface JsonTableUsingConstraint extends LinkedJsonTableConstraint {
 readonly equality:true;
 readonly rhs:ResolvedExpressionCarrier;
 readonly source:ResolvedSource;
 readonly joinOwner:ResolvedSource;
 readonly joinOrigin:'inner'|'outer';
 readonly using:ResolvedUsingComparison;
}

export type JsonTableSourceConstraint = JsonTableEqualityConstraint|JsonTableComparisonConstraint|JsonTableArgumentConstraint|JsonTableUsingConstraint;

/** An outer ON term cannot drive a scan before its owner's prefix is ready,
 * even when its value is independent of every prefix column. */
export function jsonTableConstraintDependencies(term:JsonTableSourceConstraint,plan:ResolvedSelect):ReadonlySet<ResolvedSource> {
 const prefix=term.joinOrigin==='outer'?plan.sources.slice(0,plan.sources.indexOf(term.joinOwner!)):[];
 return new Set([...(term.rhs?jsonTableInputDependencies(term.rhs):[]),...prefix]);
}

export function jsonTableConstraintReady(term:JsonTableSourceConstraint,plan:ResolvedSelect,available:ReadonlySet<ResolvedSource>):boolean {
 return [...jsonTableConstraintDependencies(term,plan)].every(source=>available.has(source));
}

/** where.c:sqlite3WhereBegin splits WHERE before adding pFuncArg terms via
 * sqlite3WhereTabFuncArgs. jsonEachBestIndex selects the last usable EQ for
 * each hidden column, so producer order is semantic, not just bookkeeping.
 * Keep ordinary terms as residuals, including those not selected by BestIndex.
 * Enrollment and actual loop availability remain caller-owned. */
export function jsonTableConstraints(
 plan:ResolvedSelect,source:ResolvedSource,
):readonly JsonTableSourceConstraint[] {
 // whereexpr.c:sqlite3WhereSplit inserts leaves left-to-right, independently
 // of operator. Do not concatenate operator buckets: indexes in aConstraint
 // and aConstraintUsage must keep the same ordinary-term identity/order.
 const order=new Map<import('./lemon-runtime.ts').LemonValue<import('./tokenize.ts').SqlToken>,number>();
 const visit=(node:import('./resolve.ts').ResolvedExpressionCarrier):void=>{
  if(node.reduction.signature==='expr ::= expr AND expr'){
   for(const child of node.children)visit(child);
  }else if(!order.has(node.reduction))order.set(node.reduction,order.size);
 };
 if(plan.source.where?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,plan.source.where.reduction));
 for(const owner of plan.sources){
  if(owner.on?.reduction?.kind==='reduction')visit(resolvedExpressionCarrier(plan,owner.on.reduction));
 }
 const ordinary=[...jsonTableEqualityConstraints(plan,source),...jsonTableComparisonConstraints(plan,source)];
 ordinary.sort((a,b)=>order.get(a.residual.reduction)!-order.get(b.residual.reduction)!);
 const facts=usingConstantFacts(plan);
 const original:JsonTableSourceConstraint[]=[];
 const commuted:JsonTableSourceConstraint[]=[];
 const appendOrdinary=(owner?:ResolvedSource)=>{
  for(const term of ordinary)if(term.joinOwner===owner)(term.commutedChild?commuted:original).push(term);
 };
 appendOrdinary();
 for(const owner of plan.sources){
  appendOrdinary(owner);
  for(const using of owner.usingComparisons??[]){
   const left=using.left[0]!,right=using.right;
   const joinOrigin=effectiveSourceJoin(plan,owner).left||effectiveSourceJoin(plan,owner).right?'outer':'inner';
   const leftColumn=resolvedColumnCarrier(left.source,left.columnIndex);
   // A TEXT column fixed by a BINARY equality to a string literal can
   // supply that literal directly. Its column affinity leaves the TEXT
   // value unchanged; the founding equality remains a row predicate.
   const fixedLeft=using.left.length===1&&columnExpressionAffinity(left.source.table.columns[left.columnIndex])==='text'?facts.find(left):undefined;
   const leftValue=using.left.length===1?(fixedLeft?.reduction.signature==='expr ::= term'&&fixedLeft.children[0]?.reduction.signature==='term ::= STRING'?fixedLeft:leftColumn):{...leftColumn,column:{...leftColumn.column!,mergedSources:using.left}};
   const constraint=(column:number,rhs:ResolvedExpressionCarrier):JsonTableUsingConstraint=>({
    source,column,equality:true,rhs,joinOwner:owner,joinOrigin,using,
   });
   const weak=(ref:typeof left)=>{const a=columnExpressionAffinity(ref.source.table.columns[ref.columnIndex]);return a===undefined||a==='blob';};
   // The synthetic equality is marked ON at its root, not on both children.
   // A fixed RHS still names its column but cannot be commuted by exprAnalyze.
   const rhsFixed=(!facts.hasWeakAffinity||!weak(right)||columnExpressionAffinity(left.source.table.columns[left.columnIndex])!=='text')&&facts.find(right);
   if(using.left.length===1&&left.source===source&&left.columnIndex>=8&&left.columnIndex<=9)
    original.push(constraint(left.columnIndex,resolvedColumnCarrier(right.source,right.columnIndex)));
   if(right.source===source&&right.columnIndex>=8&&right.columnIndex<=9&&!rhsFixed)
    (using.left.length===1?commuted:original).push(constraint(right.columnIndex,leftValue));
  }
 }
 // An indexable left operand leaves the original term in place. Analysis
 // goes backwards, appending its commuted child after positional arguments.
 return [...original,...jsonTableArgumentConstraints(plan,source),...commuted.reverse()];
}

export interface JsonTableDeclaration {
 readonly name:'json_each'|'json_tree'|'jsonb_each'|'jsonb_tree';
 readonly binary:boolean;
 readonly recursive:boolean;
 readonly columns:readonly {
  readonly name:string;
  readonly hidden:boolean;
  readonly declaredType:''|null;
  readonly affinity:'blob'|'numeric';
 }[];
}

/** json.c:jsonEachConnect's declared virtual schema and connection modes.
 * The four immutable declarations are shared across ASCII-case lookup aliases;
 * linked source occurrences must still retain distinct cursor identities.
 * This is declaration identity only, not a cached connection or cursor.
 * This descriptor has no btree identity and does not enroll or admit a source.
 * Hidden fields remain in the declaration for explicit lookup and xBestIndex;
 * eventual star expansion must omit them, not discard their column indexes.
 * sqlite3_declare_vtab leaves visible untyped fields at NULL decltype, but the
 * HIDDEN suffix leaves an empty type string after native hidden-token removal
 * (vtab.c:sqlite3_declare_vtab). Public column metadata distinguishes the two.
 */
const jsonTableDeclarations:ReadonlyMap<string,JsonTableDeclaration>=new Map(
 (['json_each','json_tree','jsonb_each','jsonb_tree'] as const).map(name=>[name,Object.freeze({
  name,
  binary:name.startsWith('jsonb_'),
  recursive:name.endsWith('_tree'),
  columns:Object.freeze(['key','value','type','atom','id','parent','fullkey','path','json','root'].map((name,index)=>Object.freeze({
   name,hidden:index>=8,declaredType:index>=8?'' as const:null,affinity:index>=8?'numeric' as const:'blob' as const,
  }))),
 })]),
);

export function jsonTableDeclaration(name:string):JsonTableDeclaration|undefined {
 return jsonTableDeclarations.get(sqliteAsciiFold(name));
}
