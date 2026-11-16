import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {open} from '../../src/index.ts';
import {SorterCursor,EphemeralIndexCursor} from '../../src/internal/private-state.ts';
import {privateAccounting} from './public-api-adapter.mjs';
const current=JSON.parse(fs.readFileSync('test/fixtures/CURRENT.json')).generationId;
const rows=[
 ['sorter',`test/fixtures/generations/${current}/generated/expr-relational.db`,'SELECT y FROM t1 ORDER BY y DESC',SorterCursor],
 ['distinct',`test/fixtures/generations/${current}/generated/expr-relational.db`,'SELECT DISTINCT y%2 FROM t1',EphemeralIndexCursor],
 ['group',`test/fixtures/generations/${current}/generated/expr-relational.db`,'SELECT y,count(*) FROM t1 GROUP BY y ORDER BY y',SorterCursor],
 ['retained',`test/fixtures/generations/${current}/generated/subquery-utf8.db`,'WITH c AS MATERIALIZED (SELECT a AS n FROM t1 LIMIT 2) SELECT n FROM c',EphemeralIndexCursor],
];
const drain=async s=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),s.column(i)]));return out};
const empty=s=>{const a=privateAccounting(s);assert.equal(a.ownedBytes,0);assert.equal(a.chargedBytes,a.refundedBytes)};
for(const [name,fixture,sql,Owner] of rows)test(`R4 ${name}: native normal, populated-owner abort, reset/finalize release/reuse`,async()=>{
 const bytes=fs.readFileSync(fixture),receipt=JSON.parse(fs.readFileSync(path.join(process.env.R4_FAMILY_NATIVE_DIR,name,'native.json')));
 assert.equal(receipt.sql,sql);assert.equal(receipt.fixtureSha256,createHash('sha256').update(bytes).digest('hex'));
 assert.equal(receipt.sourceId,JSON.parse(fs.readFileSync('reference/sqlite/manifest.json')).sqliteSourceId);
 const expected=receipt.rows.map(row=>row.map(c=>[c.type,c.type==='integer'?BigInt(c.value):c.value]));
 const originalFetch=globalThis.fetch;let db,s;const insert=Owner.prototype.insert;
 try{
  globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/r4');globalThis.fetch=originalFetch;
  s=db.prepare(sql).statement;assert.deepEqual(await drain(s),expected);s.reset();empty(s);
  for(const disposition of ['reset','finalize']){
   const ac=new AbortController(),reason=new Error(`${name} populated abort`);let entered=0;
   Owner.prototype.insert=async function(...args){
    await insert.apply(this,args);if(this instanceof EphemeralIndexCursor)assert.ok(this.size>0);entered++;ac.abort(reason);
    await args.at(-1).checkpoint(0);
   };
   let saved;await assert.rejects(s.step({signal:ac.signal}),e=>{saved=e;return e.kind==='cancelled'&&e.cause===reason});
   assert.equal(entered,1);empty(s);await assert.rejects(s.step(),e=>e===saved);
   Owner.prototype.insert=insert;
   if(disposition==='reset'){assert.throws(()=>s.reset(),e=>e===saved);assert.deepEqual(await drain(s),expected);s.reset();empty(s);}
   else{assert.throws(()=>s.finalize(),e=>e===saved);empty(s);s=undefined;}
   const reuse=db.prepare('SELECT 7').statement;assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),7n);reuse.finalize();
  }
 }finally{globalThis.fetch=originalFetch;Owner.prototype.insert=insert;try{s?.finalize()}catch{}db?.closeDeferred()}
});
