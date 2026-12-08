import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const filtered="SELECT p.n,j.key,j.value FROM (SELECT n,key FROM p) p LEFT JOIN json_each('[11,22]') j USING(key) WHERE p.n>1 ORDER BY p.n";
const renamed="SELECT p.n,j.key,j.value FROM (SELECT n,n AS key FROM p) p LEFT JOIN json_each('[11,22]') j USING(key) ORDER BY p.n";
const hidden="SELECT p.n FROM (SELECT n FROM p) p LEFT JOIN json_each('[11,22]') j USING(key)";
const descriptors=[
 {name:'n',declaredType:'INTEGER',database:'main',table:'p',origin:'n'},
 {name:'key',declaredType:null,database:'main',table:'json_each',origin:'key'},
 {name:'value',declaredType:null,database:'main',table:'json_each',origin:'value'},
];
const typed=rows=>rows.map(row=>row.map(value=>[value===null?'null':'integer',value]));
async function drain(s,expected){
 const rows=[];let state;
 while((state=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),s.column(i)]));
 assert.equal(state,'done');assert.deepEqual(rows,typed(expected));
 assert.equal(privateAccounting(s).openCursors,0);
}

for(const [i,encoding] of ['UTF-8','UTF-16le','UTF-16be'].entries())test(`mixed USING binds original derived exports (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`./cases/mixed-using-default/${encoding}.db`,import.meta.url));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/mixed-derived.db');
 const matched=[[1n,1n,22n],[2n,0n,11n],[3n,null,null]];
 try{
  for(const [sql,rows] of [[filtered,matched.slice(1)],
   [filtered.replace(' WHERE p.n>1',''),matched],
   [filtered.replace('LEFT JOIN','NATURAL LEFT JOIN').replace(' USING(key) WHERE p.n>1',''),matched],
   [renamed,[[1n,1n,22n],[2n,null,null],[3n,null,null]]]]){
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),descriptors);
    await drain(s,rows);
   }finally{s.finalize()}
  }
  assert.throws(()=>db.prepare(hidden),{code:1,message:'cannot join using column key - column not present in both tables'});
  const s=db.prepare(filtered.replace('SELECT n,key FROM p','SELECT n,key FROM p WHERE n>?').replace("'[11,22]'",'?').replace('p.n>1','p.n>?')).statement;
  try{
   s.bind(1,0n);s.bind(2,'[11,22]');s.bind(3,1n);
   await drain(s,matched.slice(1));
   s.reset();s.bind(1,1n);s.bind(2,'[33]');s.bind(3,0n);
   await drain(s,[[2n,0n,33n],[3n,null,null]]);
  }finally{s.finalize()}
  const aggregate=db.prepare("SELECT count(j.value) FROM (SELECT n,n AS key FROM p) p LEFT JOIN json_each('[11,22]') j USING(key)").statement;
  try{await drain(aggregate,[[1n]])}finally{aggregate.finalize()}
  // LIMIT 0 must bypass even the first attempted read of the child. Reuse
  // the statement to check that a later execution does demand that input.
  const gated=db.prepare("SELECT count(j.value) FROM (SELECT n,key FROM p WHERE abs(?-n)<10) p LEFT JOIN json_each('[11,22]') j USING(key) LIMIT ?").statement;
  try{
   gated.bind(1,-9223372036854775807n);gated.bind(2,0n);
   await drain(gated,[]);
   gated.reset();gated.bind(2,1n);
   await assert.rejects(gated.step(),{code:1,message:'integer overflow'});
   assert.equal(privateAccounting(gated).openCursors,0);
   assert.throws(()=>gated.reset(),{code:1,message:'integer overflow'});
   gated.bind(1,0n);gated.bind(2,1n);
   await drain(gated,[[2n]]);
  }finally{gated.finalize()}
 }finally{db.close()}
});
