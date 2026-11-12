import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Observe the no-FROM branch only; this is source-order, not exhaustive CFG proof.
function observe(branch){
 const steps=[
  "const gate=producer.where?compileExpressionTree(expressionFromReduction(producer.where.reduction!),ops,()=>builder.register(),parameters,undefined,'false-or-null'):null;",
  'const skip=gate===null?null:ops.length;',
  "if(gate!==null)ops.push({code:'IfNot',p1:gate,p2:0});",
  'const first=builder.range(columns.length);',
  'emitSelectDestination(ops,destination,first,columns.length);',
  'if(skip!==null)(ops[skip]as{p2:number}).p2=ops.length;',
 ].map(s=>s.replace(/\s+/g,''));
 let previous=-1;
 for(const step of steps){
  const index=branch.indexOf(step);
  assert.ok(index>previous,`missing or reordered caller step: ${step}`);
  assert.equal(branch.indexOf(step,index+step.length),-1,'duplicate step');
  previous=index;
 }
}
function branchOf(source){
 const start=source.indexOf('function compileCteDerivedSources(');
 const end=source.indexOf('function compileCteDerivedSourcesFallback(',start);
 assert.ok(start>=0&&end>start,'CTE owner boundaries');
 const owner=source.slice(start,end);
 const marker=owner.indexOf('// select.c:sqlite3Select codes a no-FROM WHERE gate before');
 const finish=owner.indexOf("ops.push({code:'Return',p1:ret})",marker);
 assert.ok(marker>=0&&finish>marker,'no-FROM branch boundaries');
 return owner.slice(marker,finish).replace(/\s+/g,'');
}
const source=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
test('zero-source CTE observer rejects damaged caller contracts',()=>{
 const branch=branchOf(source);observe(branch);
 for(const [label,from,to] of [
  ['input','expressionFromReduction(producer.where.reduction!)','expressionFromReduction(producer.result[0].reduction!)'],
  ['operation space','!),ops,','!),otherOps,'],
  ['register owner','()=>builder.register()','()=>otherBuilder.register()'],
  ['parameter identity',',parameters,undefined',',otherParameters,undefined'],
  ['missing callback slot',",undefined,'false-or-null'",",'false-or-null'"],
  ['invented callback',",undefined,'false-or-null'",",compileSubquery,'false-or-null'"],
  ['NULL policy',"'false-or-null'","'false'"],
  ['gate register','p1:gate,p2:0','p1:first,p2:0'],
  ['branch polarity',"code:'IfNot'","code:'If'"],
  ['destination owner','ops,destination,first,columns.length','ops,otherDestination,first,columns.length'],
  ['patch target','as{p2:number}).p2=ops.length','as{p2:number}).p2=0'],
 ]){
  assert.ok(branch.includes(from),`damage applies: ${label}`);
  assert.throws(()=>observe(branch.replace(from,to)),assert.AssertionError,label);
 }
 const destination='emitSelectDestination(ops,destination,first,columns.length);';
 const gate="if(gate!==null)ops.push({code:'IfNot',p1:gate,p2:0});";
 const patch='if(skip!==null)(ops[skip]as{p2:number}).p2=ops.length;';
 for(const [label,damaged] of [
  ['late gate',branch.replace(gate,'').replace(destination,destination+gate)],
  ['early skip patch',branch.replace(patch,'').replace(destination,patch+destination)],
 ])assert.throws(()=>observe(damaged),assert.AssertionError,label);
});

// Pinned select.c:sqlite3Select/ selectInnerLoop: no-FROM WHERE precedes the
// destination insertion; vdbeaux.c builds both in one Vdbe address space.
// Independently captured 3.53.4 source-ID-checked native output: see
// $SAIVAGE_CARD_WORK_ROOT/cte-vm/oracle.py (typed sqlite3_column_type/int64).
test('zero-source materialized CTE WHERE owns its parent destination',async(t)=>{
 observe(branchOf(source));
 const {startFixtureServer}=await import('./fixture-server.mjs');
 const {openFixture}=await import('./public-api-adapter.mjs');
 const bridge=await startFixtureServer(new URL('../fixtures',import.meta.url).pathname);let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/empty`));
  let completed=0;
  for(const [sql,expected] of [
   ['WITH q(x) AS MATERIALIZED (SELECT 1 AS x WHERE 0) SELECT x FROM q',[]],
   ['WITH q(x) AS MATERIALIZED (SELECT 1 AS x WHERE 1) SELECT x FROM q',[[1n]]],
   ['WITH q(x) AS MATERIALIZED (SELECT 1 AS x WHERE 1) SELECT a.x,b.x FROM q a JOIN q b ON a.x=b.x ORDER BY 1',[[1n,1n]]],
  ]){
   const stmt=db.prepare(sql).statement;
   try{for(let pass=0;pass<2;pass++){
    const rows=[];
    while(await stmt.step()==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>{assert.equal(stmt.columnType(i),'integer');return stmt.column(i)}));
    assert.deepEqual(rows,expected,sql);completed++;if(pass===0)stmt.reset();
   }}finally{stmt.finalize()}
  }
  assert.equal(completed,6);
  t.diagnostic('Reached original 3 public SQL cases, 2 cycles each; INTEGER types/reset checked');
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()))}
});
