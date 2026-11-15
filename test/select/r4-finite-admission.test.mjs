import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql,SqlParseError} from '../../src/internal/parse.ts';
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
async function connection(limits){const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);try{return await open('https://fixture.invalid/r4',{limits});}finally{globalThis.fetch=old;}}
const kind=k=>e=>e?.kind===k;
const nested='SELECT '+'('.repeat(32)+'1'+')'.repeat(32);
for(const [name,sql,limits,error] of [
 ['malformed','SELECT (',{},'sqlite'],
 ['SQL byte negative','SELECT 123456789',{maxSqlBytes:12},'limit'],
 ['SQL byte control','SELECT 123',{maxSqlBytes:12},null],
 ['parser depth negative',nested,{maxParserDepth:32},'limit'],
 ['parser depth control',nested,{maxParserDepth:64},null],
 ['expression depth negative','SELECT '+Array(24).fill('1').join('+'),{maxExpressionDepth:8},'limit'],
 ['expression depth control','SELECT '+Array(24).fill('1').join('+'),{maxExpressionDepth:40},null],
])test(`R4 ${name}`,async()=>{
 if(error)assert.throws(()=>parseSql(sql,limits),error==='limit'?RangeError:SqlParseError);
 else assert.equal(parseSql(sql,limits).statement.kind,'select');
 const db=await connection(limits);
 try{for(let cycle=0;cycle<2;cycle++){
  if(error)assert.throws(()=>db.prepare(sql),kind(error));
  else {const s=db.prepare(sql).statement;try{assert.equal(await s.step(),'row');assert.equal(await s.step(),'done');}finally{s.finalize();}}
  const s=db.prepare('SELECT 1').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),1n);s.finalize();
 }}finally{db.close();}
});
test('R4 open preabort/invalid/expired timeout before Fetch plus valid reuse',async()=>{
 const old=globalThis.fetch;let calls=0;globalThis.fetch=async()=>{calls++;return new Response(bytes)};
 try{
  for(const timeoutMs of [-1,NaN,Infinity,-Infinity])await assert.rejects(open('https://fixture.invalid/r4',{timeoutMs}),kind('misuse'));
  const reason={r4:'abort'};
  await assert.rejects(open('https://fixture.invalid/r4',{signal:AbortSignal.abort(reason)}),e=>kind('cancelled')(e)&&e.cause===reason);
  await assert.rejects(open('https://fixture.invalid/r4',{timeoutMs:0}),kind('timeout'));
  assert.equal(calls,0);
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance');let ticks=0;
  Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>ticks++===0?0:20}});
  try{await assert.rejects(open('https://fixture.invalid/r4',{timeoutMs:10}),kind('timeout'));}finally{Object.defineProperty(globalThis,'performance',descriptor);}
  assert.equal(calls,0);
  const db=await open('https://fixture.invalid/r4',{timeoutMs:1000});const s=db.prepare('SELECT 1').statement;assert.equal(await s.step(),'row');s.finalize();db.close();assert.equal(calls,1);
 }finally{globalThis.fetch=old;}
});
test('R4 two bind/reset/rebind/clear cycles and retained BLOB lifetime',async()=>{
 const db=await connection();const s=db.prepare('SELECT ?1,?2').statement;const retained=[];
 try{
  for(let cycle=0;cycle<2;cycle++){
   const input=Uint8Array.of(cycle+1,255);s.bind(1,BigInt(cycle));s.bind(2,input);input.fill(9);
   assert.equal(await s.step(),'row');assert.equal(s.column(0),BigInt(cycle));const blob=s.columnBlob(1);retained.push(blob);assert.deepEqual(blob,Uint8Array.of(cycle+1,255));
   assert.equal(await s.step(),'done');s.reset();assert.equal(await s.step(),'row');assert.deepEqual(s.columnBlob(1),blob);
   s.reset();s.bind(1,BigInt(cycle+10));assert.equal(await s.step(),'row');assert.equal(s.column(0),BigInt(cycle+10));assert.deepEqual(s.columnBlob(1),blob);
   s.reset();s.clearBindings();assert.equal(await s.step(),'row');assert.equal(s.column(0),null);assert.equal(s.column(1),null);s.reset();
  }
 }finally{s.finalize();db.close();}
 assert.deepEqual(retained,[Uint8Array.of(1,255),Uint8Array.of(2,255)]);
});
