import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture,privateAccounting} from '../public-api-adapter.mjs';
import {parseSql} from '../../../src/internal/parse.ts';
import {compileScalarSelect} from '../../../src/internal/vdbe.ts';

test('exprCodeBetween saves eager fields once, with distinct comparison copies',()=>{
 const p=compileScalarSelect(parseSql('SELECT (abs(-1),abs(-2)) BETWEEN (0,0) AND (3,3)').statement,'utf8');
 const calls=p.ops.filter(op=>op.code==='Function'&&op.name==='abs');assert.equal(calls.length,2);
 const firstCompare=p.ops.findIndex(op=>op.code==='Binary');
 for(const call of calls){assert.ok(p.ops.indexOf(call)<firstCompare);const reads=p.ops.filter(op=>op.code==='Copy'&&op.p1===call.p2);assert.equal(reads.length,2);assert.notEqual(reads[0].p2,reads[1].p2);assert.ok(reads.every(op=>op.p2!==call.p2));}
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`saved BETWEEN registers ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/`));
  const st=db.prepare('SELECT (?1,?2) BETWEEN (0,0) AND (3,3), CASE WHEN (?1,?2) NOT BETWEEN (0,0) AND (3,3) THEN 9 ELSE 7 END').statement;
  try{
   for(const [a,b,expected] of [[2n,2n,1n],[4n,2n,0n],[null,2n,null],[2.5,2n,1n],['2',2n,0n],[new Uint8Array([2]),2n,0n]]){
    st.bind(1,a);st.bind(2,b);assert.equal(await st.step(),'row');assert.equal(st.column(0),expected);assert.equal(st.column(1),expected===0n?9n:7n);assert.equal(await st.step(),'done');st.reset();
   }
  }finally{st.finalize()}
  for(const sql of [
   'SELECT (SELECT 1,2) BETWEEN (0,0) AND (2,3)',
   'SELECT CASE WHEN (1,2) BETWEEN (0,0) AND (2,3) THEN 1 ELSE abs(-9223372036854775808) END',
   'SELECT 1 WHERE NOT ((1,2) NOT BETWEEN (0,0) AND (2,3))',
  ]){const s=db.prepare(sql).statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),1n);assert.equal(await s.step(),'done');s.reset();assert.equal(await s.step(),'row');s.finalize()}
  for(const sql of ['SELECT (0,abs(-9223372036854775808)) BETWEEN (-1,0) AND (1,0)','SELECT (0,1) BETWEEN (1,0) AND (abs(-9223372036854775808),0)']){
   const s=db.prepare(sql).statement;let saved;try{await s.step()}catch(e){saved=e}assert.equal(saved?.message,'integer overflow');await assert.rejects(s.step(),e=>e===saved);assert.throws(()=>s.reset(),e=>e===saved);s.finalize();
  }
  for(const options of [{maxWorkUnits:1},{timeoutMs:0}]){
   const s=db.prepare('SELECT (1,2) BETWEEN (0,0) AND (3,3)').statement;let saved;
   try{await s.step(options)}catch(e){saved=e}assert.ok(saved);assert.ok(['limit','timeout'].includes(saved.kind));await assert.rejects(s.step(),e=>e===saved);assert.throws(()=>s.reset(),e=>e===saved);s.finalize();
  }
  for(const mode of ['cancel','deadline']){
   const s=db.prepare('SELECT (hex(?1),2) BETWEEN (hex(?1),0) AND (hex(?1),3)').statement;s.bind(1,'x'.repeat(256*1024));
   const abort=new AbortController(),reason=new Error('BETWEEN live abort'),now=Date.now;let ticks=0;
   if(mode==='cancel')setTimeout(()=>abort.abort(reason),0);else Date.now=()=>ticks++<10?1000:1002;
   let saved;try{await s.step(mode==='cancel'?{signal:abort.signal}:{timeoutMs:2})}catch(e){saved=e}finally{Date.now=now}
   assert.equal(saved?.kind,mode==='cancel'?'cancelled':'timeout');if(mode==='cancel')assert.equal(saved.cause,reason);
   await assert.rejects(s.step(),e=>e===saved);assert.throws(()=>s.finalize(),e=>e===saved);
  }
  const member=db.prepare('SELECT ((1,2) IN ((1,2),(3,4)),2) BETWEEN (0,0) AND (2,3)').statement;
  assert.equal(await member.step(),'row');assert.equal(member.column(0),1n);member.reset();assert.equal(privateAccounting(member).ownedBytes,0);assert.equal(privateAccounting(member).chargedBytes,privateAccounting(member).refundedBytes);member.finalize();
  const ok=db.prepare('SELECT (1,2,3) NOT BETWEEN (0,0,0) AND (2,2,2)').statement;assert.equal(await ok.step(),'row');assert.equal(ok.column(0),0n);ok.finalize();
 }finally{db?.closeDeferred();await new Promise(r=>server.close(r))}
});
