import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import {createSelectDelivery} from '../../src/internal/select-delivery.ts';
import {stripTypeScriptTypes} from 'node:module';
import {SelectProgramBuilder,emitSelectDestination} from '../../src/internal/select-program.ts';

// Bound observations to the actual operation owners, not another producer's text.
function commonBreakOwners(source,create=createSelectDelivery){
 const parsed=ts.createSourceFile('vdbe.ts',source,ts.ScriptTarget.Latest,true);
 const body=name=>{
  const node=parsed.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name&&node.body);
  assert.ok(node,`missing implementation ${name}`);return node.getText(parsed);
 };
 const scan=body('compileInnerTableSelect'),derived=body('compileDerivedProducer');
 const union=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8');
 const compound=union.slice(union.indexOf('function emitDerivedUnionAll('));
 assert.match(derived,/else if\(unionProducer\|\|tableAggregateAllProducer\)\{\s*emitDerivedUnionAll\(/);
 assert.match(compound,/compileInnerTableSelect\(armSelect,plan[^\n]*\{schema,builder,ops,parameters,destination:dest,.*compoundLimit:\{registers:limit,stops\}/);
 assert.match(compound,/const limit=computeLimitRegisters\([^\n]*\n\s*emitUnionAllArms\(ops,child.arms,dest,limit/);
 assert.match(compound,/endJumps.push\(ops.length\);ops.push\(\{code:'EndCoroutine'/);
 assert.match(union,/const \{emitRow,patchStops\} = sharedPublication\(/);
 assert.match(union,/patchStops\(ops.length\)/);
 assert.match(scan,/createSelectDelivery\(builder,\{\s*first:resultStart,count:expanded.result.length,destination:owner\?\.destination\?\?\{kind:'output'\},limit,\s*compoundStops:owner\?\.compoundLimit\?\.stops/);
 assert.match(scan,/delivery.innerLoop\(\)/);
 assert.match(scan,/if\(limit&&!owner\?\.compoundLimit\)\(ops\[limit.ifZero\]/);
 // Execute the real helper/builder for both shared and local stop ownership.
 for(const shared of [true,false]){
  const builder=new SelectProgramBuilder(),stops=[];
  const delivery=create(builder,{first:1,count:1,destination:{kind:'output'},limit:{count:2,capacity:3},...(shared?{compoundStops:stops}:{})},emitSelectDestination);
  delivery.innerLoop();const end=delivery.finish();const ops=builder.finish();
  assert.deepEqual(ops.map(op=>op.code),['ResultRow','DecrJumpZero']);
  assert.equal(ops[1].p1,2);assert.equal(ops[1].p2,shared?0:end);
  assert.deepEqual(stops,shared?[1]:[]);
  assert.deepEqual([...delivery.producerStops],shared?[]:[1]);
 }
}


// Syntax-owned merge: adjacent retained FULL replay (select.c 0488) is
// independent. Audit direct edges, including nested closures and callbacks,
// so new helper delegation cannot silently escape the ownership gate.
const mergeSource=fs.readFileSync(new URL('../../src/internal/select-compound-merge.ts',import.meta.url),'utf8');
function functionOwner(source,file,name,expectedCalls){
 const parsed=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
 const node=parsed.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name&&node.body);
 assert.ok(node?.body,`missing implementation of ${name}`);
 if(!expectedCalls)return node.getText(parsed);
 const calls=new Set();
 const visit=node=>{if(ts.isCallExpression(node))calls.add(node.expression.getText(parsed));ts.forEachChild(node,visit);};
 visit(node);
 assert.deepEqual([...calls].sort(),expectedCalls.sort());
 return node.getText(parsed);
}
function assertPositionedTailOwner(source,adapter,merge){
 // The scheduler hands off *before* a fallback can evaluate the EList.
 // It retains the exhaustion gate and patches the very same stop list.
 assert.match(merge,/const tailEnds:number\[\]=\[\];\s*if\(limit\)\{tailEnds\.push\(ops\.length\);ops\.push\(\{code:'IfNot',p1:limit\.count,p2:0\}\);\}[^]*?if\(emitTailArm\?\.\(rowSelect,destination,limit,tailEnds\)\)continue;\s*if\(emitArm\)\{/);
 assert.match(merge,/const end=ops\.length;for\(const at of tailEnds\)\(ops\[at\] as \{p2:number\}\)\.p2=end/);
 assert.match(adapter,/emitScalarCompoundMerge[^]*?emitCompoundMerge\(child,builder,destination,\{[^]*?\.\.\.\(prepared\?\.emitTailArm\?\{emitTailArm:prepared\.emitTailArm\}:\{\}\)/);
 const physical=functionOwner(source,'vdbe.ts','compileSimpleTableCompound');
 assert.match(physical,/const emitTailArm=\(arm:SelectNode,destination:SelectDest,registers:LimitRegisters\|undefined,stops:number\[\]\)=>\{\s*const item=resolved\.find\(item=>item\.arm\.prior===arm\.arms\[0\]!\.prior\);[^]*?if\(item\.aggregate\)emitAggregateArm\(item,destination,\{registers,stops\}\);\s*else scan\(item,'result',\{dest:destination,registers,stops\}\);\s*return true;/);
 assert.match(physical,/emitScalarCompoundMerge\(expandedSelect,[^\n]*?owner\?\.destination\?\?\{kind:'output'\}[^]*?\{plans,limit,order:orderTerms,\.\.\.\(grouped\?\{directArmDestination:true,emitTailArm\}:\{\}\)\}\)/);
 assert.match(physical,/compileAggregateSelect\(item\.standalone,[^]*?\{builder,ops,parameters,destination,linkedPlan:item\.plan,\.\.\.\(compoundLimit\?\{compoundLimit\}:\{\}\)\}/);
 assert.match(physical,/createSelectDelivery\(builder,\{\s*first:row,count:width,destination:shared\.dest,limit:shared\.registers,\s*compoundStops:shared\.stops,distinctCursor:distinct,emitProjection,\s*\},emitSelectDestination\);\s*delivery\.innerLoop\(\);\s*const next=ops\.length;\s*delivery\.continueAt\(next\);\s*ops\.push\(\{code:'Next',p1:cursor,p2:body\}\)/);
}
function mergeOwner(source){
 const adapter=functionOwner(source,'vdbe.ts','emitScalarCompoundMerge',[
  'Array.from','Object.freeze','builder.register','child.arms.map','child.arms.some',
  'compileScalarSelect','compoundOrderRequiresSubquery','computeLimitRegisters','emitCompoundMerge',
  'emitScalarCompoundMerge','expandAndResolveSelect','finiteValuesProducer','resolveCompoundMergeOrder','resolveTransientArm',
  'resolvedCompoundCollation','selectHasAggregate','selectHasWindow','sqliteAsciiFold','terms.map',
 ]);
 const parsed=ts.createSourceFile('vdbe.ts',source,ts.ScriptTarget.Latest,true);
 const imports=parsed.statements.filter(node=>ts.isImportDeclaration(node)&&node.moduleSpecifier.text==='./select-compound-merge.ts');
 assert.equal(imports.length,1);
 const clause=imports[0].importClause;
 assert.ok(clause&&!clause.isTypeOnly&&!clause.name&&clause.namedBindings&&ts.isNamedImports(clause.namedBindings));
 assert.deepEqual(clause.namedBindings.elements.map(specifier=>[specifier.name.text,specifier.isTypeOnly,specifier.propertyName?.text]),[
  ['emitCompoundMerge',false,undefined],['CompoundArmEmitter',true,undefined],['CompoundTailEmitter',true,undefined],
 ]);
 assert.match(adapter,/emitCompoundMerge\(child,builder,destination,/);
 assert.doesNotMatch(adapter,/ops.push|CompareJump|SorterOpen|InitCoroutine|PrivateCursorClose/);
 assert.doesNotMatch(mergeSource,/from .*vdbe\.ts/);
 const merge=functionOwner(mergeSource,'select-compound-merge.ts','emitCompoundMerge',[
  'Array.from','Math.ceil','Object.assign','Object.freeze','[0,1].map',
  'builder.cursor','builder.range','builder.register','child.arms.at','child.arms.every',
  'child.arms.reduce','child.arms.slice','child.arms.slice(1).some',
  'emitArm','emitBounds','emitMerge','emitScalarArm','emitSelectDestination','emitTailArm','emitUnordered',
  'ends.push','isSingletonProducer','mergeOrder.map','mergeOrder.push','mergeOrder.some',
  'ops.push','order.forEach','order.map','output','ownedSorters.push','publishCoroutineOrder','retainedSorters?.push','tailEnds.push',
 ]);
 const forbidden=/OpenEphemeral|SetDelete|SetRetainIntersection|child\.ops|relocateControlTargets/;
 // Follow bounds, destination and wrapper ownership, not incidental neighboring code.
 assertBoundsOwner(source,forbidden);
 const wrapper=functionOwner(source,'vdbe.ts','compoundOrderRequiresSubquery');
 assert.match(wrapper,/child.arms.slice\(1\).some\(arm=>arm.operatorFromPrior!=='union-all'\)/);
 assert.match(wrapper,/explicitCollation\(expressionFromReduction\(term.expr.reduction!\)\)/);
 assert.doesNotMatch(adapter+wrapper+merge,forbidden);
 const destinations=fs.readFileSync(new URL('../../src/internal/select-program.ts',import.meta.url),'utf8');
 const coroutine=destinations.match(/if\(dest.kind==="coroutine"\)\{([^]*?)\n  \}/)?.[1];
 assert.ok(coroutine,'missing coroutine publication branch');
 assert.match(coroutine,/code:"Copy"[^]*?code:"Yield"/);
 assert.doesNotMatch(coroutine,forbidden);
 // The separate table opener is legal, but must not be used by this route.
 assert.doesNotMatch(adapter+wrapper+merge+coroutine,/openSelectTable|selectTableDestination/);
 assertPositionedTailOwner(source,adapter,merge);
 return adapter+wrapper+merge;
}

function assertBoundsOwner(source,forbidden){
 const parsed=ts.createSourceFile('vdbe.ts',source,ts.ScriptTarget.Latest,true);
 const body=name=>{
  const helper=parsed.statements.find(node=>ts.isFunctionDeclaration(node)&&node.name?.text===name);
  assert.ok(helper?.body,`missing ${name}`);
  return helper.getText(parsed);
 };
 for(const name of ['resolveTransientArm','resolveCompoundMergeOrder','computeLimitRegisters','selectBoundsEmitter']){
  assert.doesNotMatch(body(name),forbidden);
 }
 // Follow the binding adapter to the production owner, not just its wrapper.
 assert.match(source,/import \{ emitLimitRegisters, emitScalarLimitRegisters, .*from "\.\/select-bounds\.ts"/);
 assert.match(body('computeLimitRegisters'),/return emitLimitRegisters\(select,selectBoundsEmitter\(/);
 assert.match(body('computeScalarLimitRegisters'),/return emitScalarLimitRegisters\(select,selectBoundsEmitter\(/);
 for(const name of ['computeLimitRegisters','computeScalarLimitRegisters','selectBoundsEmitter'])
  assert.doesNotMatch(body(name),/MustBeInt|OffsetLimit|IfNot/);
 const bounds=fs.readFileSync(new URL('../../src/internal/select-bounds.ts',import.meta.url),'utf8');
 assert.doesNotMatch(bounds,forbidden);
 assert.match(bounds,/code:"MustBeInt"[^]*?code:"IfNot"[^]*?out\.expression\(select\.offset\)[^]*?code:"OffsetLimit"/);
 assert.match(bounds,/code:"Binary",op:"!="[^]*?affinity:"numeric"[^]*?code:"MustBeInt"/);
}

test('production LIMIT adapters bind SELECT bounds generation without owning opcodes',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assertBoundsOwner(source,/OpenEphemeral|SetDelete|SetRetainIntersection|child\.ops|relocateControlTargets/);
});

// select.c:multiSelect and tag-select-0482 share the enclosing Parse/Vdbe.
// This slice gate complements, and does not replace, the broader owner gate.
test('table compound derived producer emits into enclosing coroutine destination',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=source.indexOf('  }else if(tableCompoundProducer){');
 assert.ok(start>=0);
 const branch=source.slice(start,source.indexOf('  }else{',start));
 assert.match(branch,/compileSimpleTableCompound\([\s\S]*destination:\{kind:'coroutine'/);
 assert.doesNotMatch(branch,/child\.ops|relocateControlTargets/);
 const lowering=source.slice(source.indexOf('function compileSimpleTableCompound('),source.indexOf('/** select.c SRT_EphemTab'));
 assert.match(lowering,/builder=owner\?\.builder/);
 assert.match(lowering,/owner\?\.destination/);
 assert.match(lowering,/if\(!owner\)ops.push\(\{code:"Halt"\}\)/);
 // Projection binding owns rowid aliases; the table compound must not read
 // a guessed physical column directly (selectInnerLoop -> sqlite3ExprCode).
 assert.match(lowering,/item.plan.result.forEach\(\(result,index\)=>/);
 assert.match(lowering,/bindResolvedExpression\(expressionFromReduction\(result.expression.reduction!\),resolvedExpressionCarrier\(item.plan,result.expression.reduction! as Reduction\),\(\)=>cursor,true\)/);
 // Expanded '*' columns still pass through expression coding: IPK is read
 // via its resolved index/cursor and affinity, never a guessed Column opcode.
 assert.match(lowering,/!result.expression.reduction&&result.resolution==='direct'/);
 assert.match(lowering,/const column=result.columnIndex!/);
 assert.match(lowering,/kind:'column',name:result.name,index:column,cursor,affinity:result.source!\.table.columns\[column\]\?\.affinity\?\?'integer'/);
 assert.match(lowering,/p2:row\+index/);
});

function derivedMergeBranch(source){
 const producer=functionOwner(source,'vdbe.ts','compileDerivedProducer');
 const start=producer.indexOf('  }else if(setProducer||mixedProducer||ordered){');
 const end=producer.indexOf('  }else if(unionProducer||tableAggregateAllProducer){',start);
 assert.ok(start>=0&&end>start);
 const branch=producer.slice(start,end);
 assert.match(branch,/emitScalarCompoundMerge\([^\n]*builder,parameters,\{kind:'coroutine'/);
 return branch+mergeOwner(source);
}

test('ordered scalar compound derived producer owns wide rows and multiple keys',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 assert.match(branch,/builder.range\(width\)/);
 // ORDER identity is resolved once by the shared per-arm alias/expression owner.
 assert.match(branch,/resolveCompoundMergeOrder\(child,/);
 const order=source.slice(source.indexOf('function resolveCompoundMergeOrder('),source.indexOf('function compileSimpleTableCompound('));
 assert.match(order,/select.orderBy.map/);
 assert.match(branch,/emitSelectDestination\(ops,destination,row,width\)/);
 assert.doesNotMatch(branch,/child\.ops|relocateControlTargets/);
});

test('ordered and streaming compound VALUES arms emit every row in parent',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 assert.match(branch,/for\(const expressions of arm.valuesRows\?\?\[arm.result\]\)/);
 const producer=functionOwner(source,'vdbe.ts','compileDerivedProducer');
 assert.match(producer,/\}else if\(unionProducer\|\|tableAggregateAllProducer\)\{\s*emitDerivedUnionAll\(/);
 assert.match(source,/\{compileCteUnionAll, emitDerivedUnionAll\} = createUnionAllCompiler\(/);
 const all=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8');
 const tail=all.slice(all.indexOf('function emitDerivedUnionAll('));
 assert.match(tail,/for\(const expressions of arm.valuesRows\?\?\[arm.result\]\)/);
 assert.doesNotMatch(branch+tail,/child\.ops|relocateControlTargets/);
});

test('set and mixed VALUES arms finish intersection after the complete right arm',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 assert.match(branch,/for\(const expressions of arm.valuesRows\?\?\[arm.result\]\)/);
 assert.match(branch,/operator==='intersect'\|\|operator==='union-all'/);
 assert.match(branch,/explicitCollation/);
 assert.doesNotMatch(branch,/child\.ops|relocateControlTargets/);
});

test('set derived producer compares and yields complete multi-column keys',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 assert.match(branch,/keyFieldCount:width/);
 assert.match(branch,/builder.range\(width\)/);
 assert.match(branch,/code:'CompareJump'/);
 assert.match(branch,/emitSelectDestination\(ops,destination,row,width\)/);
});

test('represented ordered sets sort prefix and ALL tail before shared limits',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 assert.match(branch,/root&&limit\?\.offset/);
 assert.match(branch,/keyInfo:mergeKeyInfo/);
 assert.match(branch,/child.hasOrderBy\?child.arms.length-1/);
 assert.doesNotMatch(branch,/child\.ops|relocateControlTargets/);
});

test('grouped derived aggregate delegates complete ORDER list to aggregate owner',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const begin=source.indexOf('function compileDerivedProducer(');
 const guard=source.slice(source.indexOf('  const aggregateProducer=',begin),source.indexOf('\n',source.indexOf('  const aggregateProducer=',begin)));
 assert.doesNotMatch(guard,/aggregateOrder|orderBy.length/);
 const start=source.indexOf('  }else if(aggregateProducer){',begin);
 const branch=source.slice(start,source.indexOf('  }else if(tableProducer)',start));
 assert.match(branch,/compileAggregateSelect\(/);
 assert.match(branch,/destination:\{kind:'coroutine'/);
 assert.doesNotMatch(branch,/relocateControlTargets/);
});

test('zero-source compound DISTINCT admission stays local to single-row SELECT arms',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const begin=source.indexOf('function compileDerivedProducer(');
 for(const name of ['ordered','unionProducer','scalarSetArms']){
  const start=source.indexOf(`  const ${name}=`,begin);
  const guard=source.slice(start,source.indexOf('\n',start));
  assert.match(guard,/!arm.hasDistinct\|\|arm.origin==='select'&&!arm.valuesRows/);
  assert.doesNotMatch(guard,/!derived.select.hasDistinct/);
 }
});

test('aggregate ALL HAVING preserves semantic arm identity and destination ownership',()=>{
 const parser=fs.readFileSync(new URL('../../src/internal/parse.ts',import.meta.url),'utf8');
 assert.match(parser,/having:havingExpr\?Object.freeze/);
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8').split('function emitDerivedUnionAll(')[1];
 assert.match(source,/else if\(unionProducer\|\|tableAggregateAllProducer\)\{\s*emitDerivedUnionAll\([^\n]*\n\s*\{builder,parameters,destination:\{kind:'coroutine'/);
 assert.match(branch,/hasHaving:arm.hasHaving,having:arm.having\?\?null/);
 assert.match(branch,/compileAggregateSelect\(armSelect/);
 assert.match(branch,/destination:dest,[^\n]*compoundLimit:\{registers:limit,stops\}/);
 assert.doesNotMatch(branch,/OpenEphemeral|EphemeralRewind/);
 assert.doesNotMatch(branch,/relocateControlTargets|child\.ops/);
});

test('physical compound DISTINCT filters each arm before destination and limits',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const scan=source.indexOf('  const scan=(item:typeof resolved[number]',source.indexOf('function compileSimpleTableCompound('));
 assert.ok(scan>=0);
 // Recursive and joined producers delegate projection/DISTINCT to their
 // own scan owners. Inspect only the ordinary physical scan here, not an
 // earlier delegated callback's emitResult in the same enclosing function.
 const begin=source.indexOf("if(item.table.kind!=='table')",scan);
 const end=source.indexOf('  if(select.hasOrderBy)',begin);
 assert.ok(begin>scan&&end>begin);
 const branch=source.slice(begin,end);
 assert.match(branch,/item.arm.hasDistinct\?builder.cursor\(\):undefined/);
 // DISTINCT compares resolved projected values, not the source column when
 // the projection carries COLLATE or is an expression.
 assert.match(branch,/const distinctTerms=resolvedResultKeyTerms\(item.plan\)/);
 assert.match(branch,/for\(const \{collation\} of distinctTerms\)/);
 assert.match(branch,/totalFieldCount:width,keyFieldCount:width,terms:distinctTerms/);
 assert.match(branch,/code:"Found",p1:distinct,keyStart:row,keyCount:width,jump:0/);
 assert.match(branch,/code:"IdxInsert",p1:distinct,keyStart:row,keyCount:width/);
 assert.ok(branch.indexOf('skip=emitResult()')>branch.indexOf('code:"Found"'));
 assert.match(branch,/\(ops\[duplicate\] as \{jump:number\}\).jump=next/);
});

test('physical compound scan rejects unrepresented GROUP/HAVING before emission',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=source.indexOf('function compileSimpleTableCompound(');
 const guard=source.indexOf('arm.hasGroupBy||arm.hasHaving',start);
 assert.ok(guard>start);
 assert.ok(guard<source.indexOf('const resolved=select.arms.map',start));
 assert.ok(guard<source.indexOf('const builder=owner?.builder',start));
 assert.match(source.slice(start,guard+250),/unsupportedClassification:"temporary"/);
});

test('grouped ALL owns per-arm GROUP carrier and common exhaustion',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const union=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8');
 assert.match(source,/const tableAggregateAllProducer=.*hasCompound/);
 assert.match(union,/groupBy:arm.groupBy\?\?Object.freeze\(\[\]\)/);
 assert.match(source,/if\(parent\?\.compoundLimit\)parent.compoundLimit.stops.push\(\.\.\.groupLimitJumps\)/);
 assert.match(source,/if\(groupLimit&&!parent\?\.compoundLimit\)\(ops\[groupLimit.ifZero\]/);
 const parser=fs.readFileSync(new URL('../../src/internal/parse.ts',import.meta.url),'utf8');
 assert.match(parser,/return\{groupBy,having:havingExpr/);
});

test('mixed grouped ALL ordinary arm uses parent producer and common break',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 commonBreakOwners(source);
 // In-memory negatives retain production bytes and prove responsibility checks.
 const binding='compoundStops:owner?.compoundLimit?.stops';
 assert.ok(source.includes(binding),`mutation target ${binding}`);
 assert.throws(()=>commonBreakOwners(source.replace(binding,'compoundStops:undefined')),assert.AssertionError);
 const delivery=fs.readFileSync(new URL('../../src/internal/select-delivery.ts',import.meta.url),'utf8');
 const start=delivery.indexOf('export function createSelectDelivery('),branch='if(row.compoundStops){';
 assert.ok(start>=0&&delivery.indexOf(branch,start)>=0,`mutation target ${branch}`);
 const mutant=delivery.slice(start+'export '.length).replace(branch,'if(false){');
 const create=Function(`${stripTypeScriptTypes(mutant)};return createSelectDelivery`)();
 assert.throws(()=>commonBreakOwners(source,create),assert.AssertionError);
});

test('grouped compound descriptor production resolves rightmost arm carriers',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const union=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8');
 assert.match(source,/if\(preparedChild&&\(tableCompoundProducer\|\|tableAggregateAllProducer\)\)\{\s*tableCompoundPlan=preparedChild.plan/);
 assert.match(source,/emitDerivedUnionAll\([^\n]*\n[^\n]*tableAggregateAllProducer&&tableCompoundPlan\?\.compoundArms\?\{linkedPlan:tableCompoundPlan\}/);
 assert.match(union,/const linkedPlan=owner.linkedPlan\?\.compoundArms\?\.\[index\]/);
 assert.match(union,/compileAggregateSelect\(armSelect[^\n]*\{linkedPlan,...bindings\}/);
 assert.match(union,/linkedPlan\?\?expandAndResolveSelect\(armSelect/);
});

test('physical compound derived names and origins have separate semantic owners',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assert.match(source,/const preparedColumns=prepared&&prepared.plan.result.map[^\n]*name:prepared.plans\[0\]!.result\[index\]!.name/);
 assert.match(source,/tableCompoundPlan\?\{columns:tableCompoundPlan.result.map[^\n]*name:tableCompoundPlan.compoundArms\?\.\[0\]\?\.result\[index\]\?\.name\?\?expressionName[^\n]*declaredType:result.descriptor.declaredType/);
 assert.match(source,/firstNames=expandedValuesNames\?\?[^\n]*preparedColumns!.map\(column=>column.name\)/);
});

test('specialized joined ordered ALL supplies the first scan to the arm merge',()=>{
 const binding=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=fs.readFileSync(new URL('../../src/internal/select-joined-union-all.ts',import.meta.url),'utf8');
 assert.match(binding,/createJoinedUnionAllCompiler\(expressionFromReduction,compileExpressionTree,[\s\S]*?compileResolvedTableProducer\(select[^\n]*\{\.\.\.owner,plan\}[\s\S]*?else\{\s*compileInnerTableSelect\(select,plan/);
 assert.doesNotMatch(binding,/function compileJoinedUnionAll\(/);
 assert.match(branch,/parent\?\.builder\?\?new SelectProgramBuilder<Op>/);
 assert.match(branch,/emitCompoundMerge\(select,builder,parent\?\.destination/);
 assert.match(branch,/emitJoinedRows\(leftSelect[\s\S]*?\{builder,ops,parameters,destination\}/);
 assert.doesNotMatch(branch,/SorterInsert|producer\.ops|producer\.registers|producerEnd|relocateControlTargets|p2:op.p2\+1/);
});

test('live ordered ALL composer emits every VALUES row to its destination',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 const normalize=ordered.slice(ordered.indexOf('const orderedArm='),ordered.indexOf('export function supportsRetainedJoinedOrder('));
 assert.match(normalize,/hasValues:arm.origin==='values'/);
 assert.match(branch,/select.arms.map\(arm=>orderedArm\(select,arm\)\)/);
 assert.match(branch,/compileScalarSelect\(arm,database.encoding/);
 assert.match(branch,/emitSelectDestination\(ops,destination,first,count\)/);

});

test('ordered compound producers retain arm GROUP/HAVING and dispatch groups to aggregate owner',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 const normalize=ordered.slice(ordered.indexOf('const orderedArm='),ordered.indexOf('export function supportsRetainedJoinedOrder('));
 assert.match(normalize,/groupBy:arm.groupBy\?\?Object.freeze\(\[\]\),having:arm.having\?\?null/);
 assert.match(branch,/select.arms.map\(arm=>orderedArm\(select,arm\)\)/);
 assert.match(branch,/if\(selectHasAggregate\(arm\)\|\|arm.hasGroupBy\)/);
 assert.match(branch,/compileAggregateSelect\(arm.*builder,ops,parameters,destination/);
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assert.match(source,/if\(select.hasCompound\)\{\s*const compiled=compileTableCompoundProducer\([^;]*privateStateLimits,shared\)/);
 assert.match(source,/if\(compiled&&'ops' in compiled\)return compiled/);
 assert.match(source,/ops:shared\.builder\.ops,registers:shared\.builder\.registers[^\n]*columns:compiled\.columns/);
 assert.match(source.slice(source.indexOf('function compileTableCompoundProducer('),source.indexOf('function compileDerivedProducer(')),/if\(select.orderBy.length\)\{[\s\S]*compileOrderedCteUnionAll[\s\S]*rejectUnsupportedSelectClauses/);
});

test('ordered compound collation is first available resolved arm collation with ORDER override',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 assert.match(branch,/if\(resultCollations\[column\]!==undefined\)continue/);
 assert.match(branch,/const expanded=collationPlan/);
 assert.match(branch,/explicitCollation.*\?\?resultCollations\[orderIndexes\[index\]!\]\?\?'binary'/);
});

test('ordered compound implicit collation consumes resolver-linked source primitive',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 assert.match(branch,/resolvedExpressionCollation\(expression.reduction!,collationPlan\)/);
 const resolver=fs.readFileSync(new URL('../../src/internal/resolve.ts',import.meta.url),'utf8');
 assert.match(resolver,/use.expression===node/);
 assert.match(resolver,/terminals\[0\]==='\+'/);
});

test('comparison chooses an EP_Collate path before looking up its sequence',async()=>{
 const {open}=await import('../../src/index.ts');
 const fixture=new URL('../fixtures/generations/g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0/generated/',import.meta.url);
 const cases=[
  ["CASE WHEN 1 BETWEEN 0 AND 2 COLLATE nocase THEN 'a' ELSE 'z' COLLATE binary END='A'",1n],
  ["CASE WHEN 1 IN (1,2 COLLATE nocase) THEN 'a' ELSE 'z' COLLATE binary END='A'",1n],
  ["CASE WHEN (1,2 COLLATE rtrim)=(1,2) THEN 'a' ELSE 'z' COLLATE nocase END='A'",0n],
  ["(CASE WHEN (1,2 COLLATE rtrim)=(1,2) THEN 'a' ELSE 'z' END)=('A' COLLATE nocase)",0n],
  ["'A' IN ('a' COLLATE nocase,'b')",0n],
  ["'A' IN ('a' COLLATE nocase)",1n],
  ["'A' IN (SELECT 'a' COLLATE nocase)",1n],
  ["(SELECT 'a' COLLATE nocase) IN (SELECT 'A')",0n],
  ["CASE 'a' WHEN 'A' COLLATE nocase THEN 1 ELSE 0 END",1n],
  ["CASE (CASE WHEN (1,2 COLLATE rtrim)=(1,2) THEN 'a' ELSE 'z' END) WHEN 'A' COLLATE nocase THEN 1 ELSE 0 END",0n],
  ["(CASE WHEN (1,2 COLLATE rtrim)=(1,2) THEN 'a' ELSE 'z' END) BETWEEN ('Z' COLLATE nocase) AND 'z'",1n],
  ["('a',2) IN (SELECT CASE WHEN (1,2 COLLATE rtrim)=(1,2) THEN 'A' ELSE 'z' END,2)",0n],
 ];
 const queries=cases.map(([expression,value])=>[`SELECT ${expression} AS hit`,[value],['hit',null,null,null,null]]);
 queries.push(
  ["SELECT a FROM t1 WHERE (CASE WHEN c IS NOT NULL AND 1 BETWEEN 0 AND 2 COLLATE nocase THEN c ELSE 'z' COLLATE binary END)='ALPHA' ORDER BY a",[1n,3n],['a','INTEGER','main','t1','a']],
  ["SELECT count(*) AS hit FROM t1 GROUP BY c HAVING (CASE WHEN c IS NOT NULL AND 1 IN (1,2 COLLATE nocase) THEN c ELSE 'z' COLLATE binary END)='ALPHA'",[2n],['hit',null,null,null,null]],
  ["SELECT (CASE WHEN 1 BETWEEN 0 AND 2 COLLATE nocase THEN c ELSE 'z' COLLATE binary END)='ALPHA' AS hit FROM t1 WHERE a=1 UNION ALL SELECT c='ALPHA' FROM t1 WHERE a=7",[1n,0n],['hit',null,null,null,null]],
 );
 for(const encoding of ['utf8','utf16le','utf16be']){
  const fetch=globalThis.fetch;
  let db;
  try{
   globalThis.fetch=async()=>new Response(fs.readFileSync(new URL(`subquery-${encoding}.db`,fixture)));
   db=await open('https://fixture.invalid/comparison-collation.db');
  }finally{globalThis.fetch=fetch;}
  try{
   for(const [sql,values,metadata] of queries){
    const {statement}=db.prepare(sql);
    try{
     assert.equal(statement.columnCount,1);
     const m=statement.columnMetadata(0);
     assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],metadata);
     for(let run=0;run<2;run++){
      for(const value of values){
       assert.equal(await statement.step(),'row',sql);
       assert.equal(statement.columnType(0),'integer',sql);
       assert.equal(statement.column(0),value,`${encoding}: ${sql}`);
      }
      assert.equal(await statement.step(),'done',sql);
      statement.reset();
     }
    }finally{statement.finalize();}
   }
  }finally{db.close();}
 }
});

test('scalar NEEDCOLL producer and constant consumer share first available argument contract',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assert.match(source,/flags.includes\('need-collation'\)/);
 assert.match(source,/for\(const arg of args\)\{const named=expressionCollation\(arg\);if\(named!==undefined\)return requireCollation\(named\)/);
 assert.match(source,/functionArgumentCollation\(expression.name,expression.args\)/);
 assert.match(source,/functionArgumentCollation\(e.name,e.args\)/);
});

test('ordered ALL admits per-arm DISTINCT without compound-wide rejection',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 assert.doesNotMatch(branch.split('\n')[1],/select.hasDistinct/);
 assert.match(branch,/compileInnerTableSelect\(arm,expanded/);
 assert.match(branch,/arm.hasDistinct&&arm.hasValues/);
});

test('direct and ordinary physical DISTINCT share resolved expression KeyInfo terms',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assert.equal((source.match(/terms:resolvedResultKeyTerms\(expanded\)/g)||[]).length,2);
 const start=source.indexOf('function resolvedResultKeyTerms('),branch=source.slice(start,source.indexOf('function compileInnerTableSelect(',start));
 assert.match(branch,/resolvedExpressionCollation\(expr,plan\)/);
 assert.match(branch,/sqliteAsciiFold\(named\)/);
 assert.match(branch,/no such collation sequence/);
});

test('unordered retained sets recursively compose source merge coroutine graph',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const branch=derivedMergeBranch(source);
 // select.c BalancedMerge recursively splits identical UNION/ALL suffixes;
 // mixed prefixes remain left-associated, with immutable first/count ranges.
 assert.match(branch,/operator==='union'\|\|operator==='union-all'/);
 assert.match(branch,/rightCount=run>3\?Math.ceil\(run\/2\):1,leftCount=count-rightCount/);
 assert.match(branch,/branchFirst=side===0\?firstArm:firstArm\+leftCount,branchCount=side===0\?leftCount:rightCount/);
 assert.match(branch,/emitMerge\(branchFirst,branchCount,\{kind:'coroutine'/);
 assert.match(branch,/code:'CompareJump'/);
 assert.match(branch,/previous-key suppression precedes OFFSET/);
 assert.match(branch,/if\(root&&limit\)/);
 assert.doesNotMatch(branch,/OpenEphemeral|SetDelete|SetRetainIntersection|child\.ops|relocateControlTargets/);
});

test('ordered physical DISTINCT arms compose shared merge and retain arm DISTINCT carrier',()=>{
 const ordered=fs.readFileSync(new URL('../../src/internal/select-ordered-union-all.ts',import.meta.url),'utf8');
 const branch=ordered.slice(ordered.indexOf('function compileOrderedCteUnionAll('));
 assert.match(branch,/!arm.hasDistinct\|\|arm.from.items.length>0/);
 assert.match(branch,/emitScalarCompoundMerge\(\{\.\.\.select,arms:Object.freeze/);
 assert.match(branch,/compileInnerTableSelect\(arm,expanded/);
 const merge=functionOwner(mergeSource,'select-compound-merge.ts','emitCompoundMerge');
 assert.match(merge,/hasDistinct:arm.hasDistinct/);
});
test('general transient table uses columnType producer and shared affinity normalization',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const resolver=fs.readFileSync(new URL('../../src/internal/resolve.ts',import.meta.url),'utf8');
 const table=functionOwner(source,'vdbe.ts','transientSourceTable');
 const leaf=functionOwner(source,'vdbe.ts','resolveTransientArm');
 const descriptor=functionOwner(resolver,'resolve.ts','resolveRetainedValuesTable');
 const links=functionOwner(resolver,'resolve.ts','resolveRetainedValuesLinks');
 const seed=functionOwner(resolver,'resolve.ts','terminalValuesSeed');
 const delivery=functionOwner(source,'vdbe.ts','installResolvedTableSources');
 const caller=functionOwner(source,'vdbe.ts','compileResolvedTableProducer');
 assert.match(caller,/installResolvedTableSources\([\s\S]*?compileInnerTableSelect\(/);
 const bind=functionOwner(resolver,'resolve.ts','bindSelectNames');
 // sqlite3SelectPrep completes NameContext resolution before the FROM type-info walk.
 assert.match(table,/!cteNames&&hasRetainedValuesProducer\(producer\)&&finiteValuesProducer\(producer\)[\s\S]*?return resolveRetainedValuesTable\(producer,name,leaf=>resolveTransientArm\(leaf,schema,true\)\)/);
 assert.match(leaf,/namesOnly\?bindSelectNames\(node,schema,bindings\):expandAndResolveSelect\(node,schema,null,0,bindings\)/);
 assert.match(bind,/const plan=resolveSelect\(select,schema,null,0,transientTables,[^;]*,widths\);[\s\S]*?return plan;/);
 assert.doesNotMatch(bind,/finishSelectResolution\(/);
 assert.match(table,/node\?resolvedExpressionDeclaredType\(node,firstPlan\):resolvedResultColumn\(item\)\?\.declaredType/);
 const linked=functionOwner(source,'vdbe.ts','prepareLinkedTableArms');
 // The adjacent walk supplies the written plans; the terminal root keeps
 // both its descriptor provenance and the ELists needed by delivery.
 assert.match(linked,/const plans=expand\?resolveExpandedPhysicalCompoundArms\(producer,schema,bind\):resolveAdjacentCompoundArms\(producer,bind\);/);
 assert.match(linked,/const plan=Object.freeze\(\{\.\.\.plans\.at\(-1\)!,source:producer,compoundArms:Object.freeze\(\[\.\.\.plans\]\)\}\);\s*return \{plans,plan,orderColumns\};/);
 // The noncompound fallback resolves just one arm; the affinity callback
 // resolves VALUES rows, not a second copy of the compound descriptor.
 assert.match(table,/const prepared=producer.hasCompound\?prepareLinkedTableArms\(producer,schema\):undefined;\s*const armPlans=prepared\?\.plans\?\?\[resolveTransientArm\(producer,schema\)\];/);
 assert.match(table,/const firstResults=armPlans\[0\]!\.result;\s*const metadata=ordinary\|\|prepared&&namingArm===producer\?firstResults.map\(/);
 assert.match(table,/collations=resolvedTransientCollations\(armPlans\[0\]!\)/);
 assert.match(table,/const affinityPlans=producer.arms.flatMap\(\(arm,i\)=>preparedValuesAffinityTerms\(producer,arm,armPlans\[i\]!,row=>resolveTransientArm\(row,schema\)\)\);/);
 assert.match(table,/transientSelectColumn\(names\[index\]!,declaredType,subqueryColumnAffinity\(affinityPlans,index\),collations\[index\]!\)/);
 assert.equal([...table.matchAll(/\bresolveTransientArm\(/g)].length,3,'only retained VALUES name/row callbacks and the single-arm fallback may resolve here');
 assert.equal([...table.matchAll(/\bbindTransientProducer\(/g)].length,1,'no separate detached descriptor bind');
 assert.match(table,/bindTransientProducer\(table,prepared\?\.plan\?\?armPlans.at\(-1\)!\);\s*if\(prepared\)transientCompoundPreparations.set\(table,prepared\);/);
 assert.match(delivery,/const compound=transientCompoundPreparations.get\(tables.get\(source.index\)!\);\s*compileChild\(source.select,undefined,undefined,compound\);/);
 assert.match(delivery,/compileChild\(child,\{builder,parameters,destination:\{kind:'coroutine',register,first\}\},prepared,compound\);/);
 assert.match(delivery,/const delivery=compound&&ordinaryPhysicalCompound\(child\)\?compound:undefined;[\s\S]*?compileTableSelect\(child,schema,database,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits,shared,delivery\?\.plans,delivery\?\.orderColumns\)/);
 assert.match(descriptor,/retainedValuesExportNames\(select\)[\s\S]*?resolveRetainedValuesLinks\(/);
 assert.match(descriptor,/transientSelectColumn\(names\[index\]!,\s*node\?resolvedExpressionDeclaredType\(node,first\):slot.descriptor.declaredType,\s*subqueryColumnAffinity\(affinityPlans,index\),resolvedDerivedField\(\[first\],index\).collation\)/);
 assert.match(links,/terminalValuesSeed\(lastArm,lastRows\)[\s\S]*?preparedValuesAffinityTerms\(/);
 assert.match(seed,/return rows\[preparedValuesSpans\(arm\)\.at\(-1\)!\.start\]!/);
 assert.match(descriptor,/bindTransientProducer\(table,correlated&&!terminal.correlated\?Object.freeze\(\{\.\.\.terminal,correlated\}\):terminal\)/);
 // The terminal type producer is not an executable EList chain. Only
 // Set and the normalized single-slot Mem owner may supply the linked rows.
 assert.match(delivery,/owner\?\.plan\?\.sources\[source.index\]\?\.table[\s\S]*?if\(source.select===positionedValues&&\(destination.kind==='set'\|\|\s*destination.kind==='mem'&&destination.width===1&&owner\?\.scalarPrepared&&owner.sharedLimit&&positionedValuesMemSource\(select\)\)\)\s*positionedRows=positionedValuesRows\(select,linked,owner\?\.expressionBinding\);\s*rejectCorrelatedRetainedValues\(linked,source.select===positionedValues\?positionedRows:undefined\);\s*tables.set\(source.index,linked\?\?transientSourceTable\(/);
 const positioned=functionOwner(source,'vdbe.ts','positionedValuesRows');
 assert.match(positioned,/if\(binding&&table&&positionedFiniteValuesSource\(select\)\)\s*return retainedValuesRowPlan\(table,select.from.derived!\.select\);/);
 assert.match(delivery,/if\(child===positionedValues&&positionedRows\)[\s\S]*?linkedPlan:positionedRows,expressionBinding:owner!\.expressionBinding!/);
 for(const body of [table,descriptor])assert.doesNotMatch(body,/declaredType\s*:\s*column\.declaredType/);
});
test('retained derived metadata consumes resolver producer relationship, no independent recursion',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');const start=source.indexOf('function compoundArmColumns('),branch=source.slice(start,source.indexOf('  if(arm.hasValues',start));
 assert.match(branch,/result.descriptor/);assert.doesNotMatch(branch,/columns=compoundArmColumns/);assert.match(branch,/result.resolution!=='direct'/);
});
test('residual compound metadata uses current producer EList without parent projection width',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');const start=source.indexOf('  if(compoundDestinationProducer){'),branch=source.slice(start,source.indexOf('  const alias=',start));
 assert.match(branch,/arms.at\(-1\)/);assert.match(branch,/current.map/);assert.doesNotMatch(branch,/resolveTransientArm\(select,schema\)/);
});
test('coalesce lowers target-before-next argument as expr.c INLINEFUNC_coalesce',()=>{
 const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=source.indexOf('    if(expression.name==="coalesce"||expression.name==="ifnull")');const branch=source.slice(start,source.indexOf('\n    if(',start+8));
 assert.match(branch,/if\(index\)[\s\S]*NotNull[\s\S]*const value=emit\(arg\)/);
 assert.doesNotMatch(branch,/code:"Null"/);
});
