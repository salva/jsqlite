import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {open} from '../../src/index.ts';
import {EphemeralIndexCursor} from '../../src/internal/private-state.ts';
import {privateAccounting} from './public-api-adapter.mjs';
import path from 'node:path';
const native=JSON.parse(fs.readFileSync(path.join(process.env.R4_WINDOW_NATIVE_DIR,'native.json')));
const sql='SELECT a, sum(d) OVER (ORDER BY d ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING) FROM t1';
import {createHash} from 'node:crypto';
const bytes=fs.readFileSync(new URL('../fixtures/aggregate-window/w2rows.db',import.meta.url));
assert.equal(native.sql,sql);
assert.equal(native.fixtureSha256,createHash('sha256').update(bytes).digest('hex'));
assert.equal(native.sourceId,JSON.parse(fs.readFileSync(new URL('../../reference/sqlite/manifest.json',import.meta.url))).sqliteSourceId);
const drain=async s=>{const rows=[];while(await s.step()==='row')rows.push([s.columnType(0),s.column(0),s.columnType(1),s.column(1)]);return rows};
// window.c sqlite3WindowCodeStep buffers input using OP_Insert before frame
// evaluation. Observe the real real frame cursor AFTER a successful insert,
// then use its real control checkpoint: no injected quota or replacement result.
test('R4 window frame buffer: actual insertion abort, saved error, release and reuse',async()=>{
 const server=http.createServer((_q,r)=>r.writeHead(200,{'Content-Length':bytes.length}).end(bytes));
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const insert=EphemeralIndexCursor.prototype.insert;
 let db,s;
 try{
  db=await open(new Request(`http://127.0.0.1:${server.address().port}/window`));
  s=db.prepare(sql).statement;
  const expected=await drain(s);assert.deepEqual(expected,native.rows.map(r=>r.flatMap(c=>[c.type,c.type==='integer'?BigInt(c.value):c.value])));s.reset();
  for(const disposition of ['reset','finalize']){
   if(disposition==='finalize'){s.finalize();s=db.prepare(sql).statement;}
   const controller=new AbortController(),reason=new Error('inside frame buffer');let entered=0;
   EphemeralIndexCursor.prototype.insert=async function(key,control,ordered){
    await insert.call(this,key,control,ordered);
    if(this.size>0){entered++;controller.abort(reason);await control.checkpoint(0);}
   };
   let saved;
   await assert.rejects(s.step({signal:controller.signal}),e=>{saved=e;return e.kind==='cancelled'&&e.cause===reason});
   assert.equal(entered,1,'abort reached an already populated frame buffer');
   EphemeralIndexCursor.prototype.insert=insert;
   const accounting=privateAccounting(s);
   assert.equal(accounting.ownedBytes,0);assert.equal(accounting.chargedBytes,accounting.refundedBytes);
   if(disposition==='reset'){
    assert.throws(()=>s.reset(),e=>e===saved);assert.deepEqual(await drain(s),expected);
   }else{assert.throws(()=>s.finalize(),e=>e===saved);s=undefined;}
   const reuse=db.prepare('SELECT 7').statement;assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),7n);reuse.finalize();
  }
 }finally{
  EphemeralIndexCursor.prototype.insert=insert;
  try{s?.finalize()}catch{}db?.closeDeferred();await new Promise(r=>server.close(r));
 }
});
