import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const descriptors=[
 {name:'n',declaredType:'INTEGER',database:'main',table:'p',origin:'n'},
 {name:'key',declaredType:null,database:'main',table:'json_each',origin:'key'},
];
const matched=[[2n,0n]], full=[[2n,0n],[3n,null]], completed=[[null,1n],...full];
const filtered="SELECT p.n,j.key FROM (SELECT n,key FROM p) p RIGHT JOIN json_each('[11,22]') j USING(key) WHERE p.n>1 ORDER BY p.n";
const both="SELECT p.n,j.key FROM (SELECT n,key FROM p WHERE n>1) p FULL JOIN json_each('[11,22]') j USING(key) ORDER BY p.n";
async function drain(s,expected){
 const rows=[];let state;
 while((state=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),s.column(i)]));
 assert.equal(state,'done');
 assert.deepEqual(rows,expected.map(row=>row.map(v=>[v===null?'null':'integer',v])));
 assert.equal(privateAccounting(s).openCursors,0);
}
const columns=s=>Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i));

for(const [i,encoding] of ['UTF-8','UTF-16le','UTF-16be'].entries())test(`retained mixed RIGHT/FULL positions original exports (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`./cases/mixed-using-default/${encoding}.db`,import.meta.url));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/mixed-right.db');
 try{
  for(const join of ['RIGHT','FULL'])for(const [from,alias] of [['(SELECT n,key FROM p) p','p'],['(SELECT n,key FROM p) d','d'],['p','p']]){
   const sql=filtered.replace('(SELECT n,key FROM p) p',from).replaceAll('p.n',`${alias}.n`).replace('RIGHT JOIN',`${join} JOIN`);
   const s=db.prepare(sql).statement;
   try{assert.deepEqual(columns(s),descriptors);await drain(s,join==='RIGHT'?matched:full)}finally{s.finalize()}
  }
  // CTE and subquery are separate FROM occurrences. Both destinations must
  // receive the original bound exports, independent of FROM order.
  const withMarker='WITH q AS MATERIALIZED (SELECT 1 AS marker) ';
  const child='(SELECT n,key FROM p WHERE n>1) d';
  const rhs="RIGHT JOIN json_each('[11,22]') j USING(key)";
  for(const from of [`q CROSS JOIN ${child}`,`${child} CROSS JOIN q`]){
   const query=` FROM ${from} ${rhs}`;
   const projected=db.prepare(withMarker+'SELECT d.n,j.key'+query+' WHERE d.n>1').statement;
   try{assert.deepEqual(columns(projected),descriptors);await drain(projected,matched)}finally{projected.finalize()}
   const counted=db.prepare(withMarker+'SELECT count(*)'+query+' WHERE d.n>1').statement;
   try{
    assert.deepEqual(columns(counted),[{name:'count(*)',declaredType:null,database:null,table:null,origin:null}]);
    await drain(counted,[[1n]]);
   }finally{counted.finalize()}
   const complete=db.prepare(withMarker+'SELECT d.n,j.key'+query.replace('RIGHT JOIN','FULL JOIN')+' ORDER BY d.n').statement;
   try{assert.deepEqual(columns(complete),descriptors);await drain(complete,completed)}finally{complete.finalize()}
  }
  const shared=db.prepare(withMarker+`SELECT a.marker,b.marker,d.n,j.key FROM q a CROSS JOIN ${child} CROSS JOIN q b ${rhs} WHERE d.n>1`).statement;
  try{
   await drain(shared,[[1n,1n,2n,0n]]);
   assert.ok(privateAccounting(shared).executedOps.includes('OpenDup'));
   shared.reset();await drain(shared,[[1n,1n,2n,0n]]);
  }finally{shared.finalize()}
  // Declared CTE name does not shadow a derived term's alias.
  const alias=db.prepare(withMarker+`SELECT q.n,j.key FROM q m CROSS JOIN ${child.replace(') d',') q')} ${rhs} WHERE q.n>1`).statement;
  try{assert.deepEqual(columns(alias),descriptors);await drain(alias,matched)}finally{alias.finalize()}
  const physical=db.prepare(withMarker+`SELECT q.marker,j.key FROM q CROSS JOIN p ${rhs} WHERE p.n>1`).statement;
  try{await drain(physical,[[1n,0n]])}finally{physical.finalize()}
  // The WHERE in the original witness hides null-extended left cursors.
  // Filtering inside the child instead exposes both unmatched passes.
  for(const [sql,rows] of [[both,completed],
   ["SELECT d.n,j.key FROM json_each('[11,22]') j FULL JOIN (SELECT n,key FROM p WHERE n>1) d USING(key) ORDER BY d.n",completed],
   ["SELECT d.n,j.key FROM json_each('[11,22]') j RIGHT JOIN (SELECT n,key FROM p WHERE n>1) d USING(key) ORDER BY d.n",full]]){
   const s=db.prepare(sql).statement;
   try{assert.deepEqual(columns(s),descriptors);await drain(s,rows)}finally{s.finalize()}
  }
  const rebound=db.prepare(both.replace('n>1','n>?').replace("'[11,22]'",'?')).statement;
  try{
   assert.deepEqual(columns(rebound),descriptors);
   rebound.bind(1,1n);rebound.bind(2,'[11,22]');await drain(rebound,completed);
   rebound.reset();rebound.bind(1,2n);rebound.bind(2,'[33]');await drain(rebound,[[null,0n],[3n,null]]);
  }finally{rebound.finalize()}
  // A SELECT destination and direct AggInfo both consume positioned rows.
  const aggregate=db.prepare('SELECT count(*) FROM ('+filtered+')').statement;
  try{await drain(aggregate,[[1n]])}finally{aggregate.finalize()}
  const direct=db.prepare(both.replace('p.n,j.key','count(p.n),count(j.key),count(*)').replace(' ORDER BY p.n','')).statement;
  try{await drain(direct,[[2n,2n,3n]])}finally{direct.finalize()}
  for(const prefix of ['',withMarker]){
  const gated=db.prepare(prefix+`SELECT count(j.value) FROM ${prefix?'q CROSS JOIN ':''}(SELECT n,key FROM p WHERE abs(?-n)<10) p FULL JOIN json_each('[11,22]') j USING(key) LIMIT ?`).statement;
  try{
   gated.bind(1,-9223372036854775807n);gated.bind(2,0n);await drain(gated,[]);
   for(const op of ['Gosub','OpenRead','JsonTableRewind','AggStep'])assert.ok(!privateAccounting(gated).executedOps.includes(op),op);
   gated.reset();gated.bind(2,1n);
   await assert.rejects(gated.step(),{code:1,message:'integer overflow'});
   assert.equal(privateAccounting(gated).openCursors,0);
   for(const op of ['Gosub','Once','OpenRead'])assert.ok(privateAccounting(gated).executedOps.includes(op),op);
   assert.throws(()=>gated.reset(),{code:1,message:'integer overflow'});
   gated.bind(1,0n);await drain(gated,[[2n]]);
  }finally{gated.finalize()}
  }
 }finally{db.close()}
});
