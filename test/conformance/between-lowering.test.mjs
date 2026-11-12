import assert from 'node:assert/strict';
import test from 'node:test';
import {parseSql} from '../../src/internal/parse.ts';
import {compileScalarSelect} from '../../src/internal/vdbe.ts';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture} from './public-api-adapter.mjs';

function program(sql){const parsed=parseSql(sql);assert.equal(parsed.statement?.kind,'select');return compileScalarSelect(parsed.statement,'utf-8')}
const projection=program('SELECT abs(10) BETWEEN 5 AND 15');

// expr.c:exprCodeBetween saves lhs once and delegates GE/LE through AND.
// Affinity can mutate comparison operands: follow Copy provenance, not aliases.
function assertSavedLeft(ops){
 const calls=ops.filter(op=>op.code==='Function');
 assert.equal(calls.length,1,'lhs once');
 const saved=calls[0].p2;
 const comparisons=ops.filter(op=>op.code==='Binary'&&['>=','<='].includes(op.op));
 assert.deepEqual(comparisons.map(op=>op.op),['>=','<='],'comparison order');
 const [lower,upper]=comparisons;
 assert.notEqual(lower.p1,upper.p1,'isolated comparison operands');
 for(const comparison of comparisons){
  assert.notEqual(comparison.p1,saved,'saved lhs protected');
  const copies=ops.filter(op=>op.code==='Copy'&&op.p1===saved&&op.p2===comparison.p1);
  assert.equal(copies.length,1,'saved lhs provenance');
  assert.ok(ops.indexOf(calls[0])<ops.indexOf(copies[0]),'produce before copy');
  assert.ok(ops.indexOf(copies[0])<ops.indexOf(comparison),'copy before compare');
 }
 const conjunctions=ops.filter(op=>op.code==='Binary'&&op.op==='AND');
 assert.equal(conjunctions.length,1,'shared boolean owner');
 assert.deepEqual([conjunctions[0].p1,conjunctions[0].p2],[lower.p3,upper.p3],'comparison results feed AND');
 assert.ok(ops.indexOf(lower)<ops.indexOf(upper)&&ops.indexOf(upper)<ops.indexOf(conjunctions[0]),'dependency order');
 const result=ops.find(op=>op.code==='ResultRow');
 assert.ok(result,'public result');
 assert.ok(ops.some(op=>op.code==='Copy'&&op.p1===conjunctions[0].p3&&op.p2===result.p1),'AND feeds public result');
 assert.ok(!ops.some(op=>['Expression','ShortCircuit'].includes(op.code)),'projected eager lowering');
}

test('BETWEEN follows saved lhs copies into ordered GE/LE and three-valued AND',()=>{
 assertSavedLeft(projection.ops);
});

test('saved-left observer rejects broken ownership, order and boolean composition',()=>{
 const mutate=change=>{const ops=structuredClone(projection.ops);change(ops);assert.throws(()=>assertSavedLeft(ops),assert.AssertionError)};
 const comparison=ops=>ops.find(op=>op.code==='Binary'&&op.op==='>=');
 const saved=ops=>ops.find(op=>op.code==='Function').p2;
 mutate(ops=>ops.push({...ops.find(op=>op.code==='Function')}));
 mutate(ops=>{comparison(ops).p1=saved(ops)});
 mutate(ops=>{ops.find(op=>op.code==='Binary'&&op.op==='<=').p1=comparison(ops).p1});
 mutate(ops=>{ops.find(op=>op.code==='Copy'&&op.p1===saved(ops)).p1=-1});
 mutate(ops=>{const i=ops.indexOf(comparison(ops));ops.unshift(...ops.splice(i,1))});
 mutate(ops=>{ops.find(op=>op.code==='Binary'&&op.op==='AND').op='OR'});
 mutate(ops=>{ops.find(op=>op.code==='Binary'&&op.op==='AND').p2=saved(ops)});
 mutate(ops=>{const result=ops.find(op=>op.code==='ResultRow');ops.find(op=>op.code==='Copy'&&op.p2===result.p1).p1=saved(ops)});
 mutate(ops=>ops.push({code:'ShortCircuit'}));
 mutate(ops=>ops.push({code:'Expression'}));
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`projected BETWEEN truth and required upper error ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/`));
  const statement=db.prepare('SELECT ?1 BETWEEN ?2 AND ?3').statement;
  try{
   // False defeats NULL in either comparison; otherwise NULL is retained.
   for(const [lhs,lower,upper,expected] of [[10n,5n,15n,1n],[2n,5n,15n,0n],[20n,5n,15n,0n],[null,5n,15n,null],[10n,null,15n,null],[10n,5n,null,null],[20n,null,15n,0n],[2n,5n,null,0n]]){
    statement.bind(1,lhs);statement.bind(2,lower);statement.bind(3,upper);
    for(let pass=0;pass<2;pass++){
     assert.equal(await statement.step(),'row');assert.equal(statement.column(0),expected);
     assert.equal(statement.columnType(0),expected===null?'null':'integer');
     assert.equal(await statement.step(),'done');statement.reset();
    }
   }
  }finally{statement.finalize()}
  const error=db.prepare('SELECT abs(2) BETWEEN 5 AND abs(-9223372036854775808)').statement;
  try{
   let saved;try{await error.step()}catch(e){saved=e}
   assert.equal(saved?.message,'integer overflow');
   await assert.rejects(error.step(),e=>e===saved);assert.throws(()=>error.reset(),e=>e===saved);
  }finally{error.finalize()}
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()))}
});
