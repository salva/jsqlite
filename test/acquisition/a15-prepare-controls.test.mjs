import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open,JSQLiteError} from '../../src/index.ts';
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
async function connection(){const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);try{return await open('https://fixture.invalid/empty');}finally{globalThis.fetch=old;}}
const kind=k=>e=>e instanceof JSQLiteError&&e.kind===k;
for(const sql of ['SELECT 1','','SELECT name FROM sqlite_schema','nonsense'])test(`prepare admission: ${JSON.stringify(sql)}`,async()=>{
 const db=await connection();
 for(const timeoutMs of [NaN,-1,Infinity,-Infinity])assert.throws(()=>db.prepare(sql,{timeoutMs}),kind('misuse'));
 const reason={cancel:'reason'},signal=AbortSignal.abort(reason);
 assert.throws(()=>db.prepare(sql,{signal,timeoutMs:0}),e=>kind('cancelled')(e)&&e.cause===reason);
 assert.throws(()=>db.prepare(sql,{signal,timeoutMs:NaN}),kind('misuse'));
 assert.throws(()=>db.prepare(sql,{timeoutMs:0}),kind('timeout'));
 const s=db.prepare('SELECT 2',{timeoutMs:1000}).statement;
 assert.equal(await s.step(),'row');assert.equal(s.column(0),2n);s.reset();assert.equal(await s.step(),'row');s.finalize();db.close();
});
test('finite positive and omitted duration permit scalar, schema and empty input',async()=>{
 const db=await connection();for(const sql of ['SELECT 1','','SELECT name FROM sqlite_schema'])for(const options of [undefined,{timeoutMs:1000}]){const s=db.prepare(sql,options).statement;if(s){await s.step();s.finalize();}}db.close();
});
test('elapsed construction deadline is checked before source-free publication',async()=>{
 const db=await connection();const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance');let calls=0;
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>++calls<3?0:20}});
 try{assert.throws(()=>db.prepare('SELECT 1',{timeoutMs:10}),kind('timeout'));}finally{Object.defineProperty(globalThis,'performance',descriptor);}
 const s=db.prepare('SELECT 3').statement;s.finalize();db.close();
});
test('deadline after VM allocation finalizes unregistered handle',async()=>{
 const db=await connection();const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance');let calls=0;
 // Scalar SELECT has no optional compiler checkpoint; call4 is post-VM publication.
 Object.defineProperty(globalThis,'performance',{configurable:true,value:{now:()=>++calls<4?0:20}});
 try{assert.throws(()=>db.prepare('SELECT 1',{timeoutMs:10}),kind('timeout'));assert.equal(calls,4);}finally{Object.defineProperty(globalThis,'performance',descriptor);}db.close();
});
test('no-Performance fallback and failed prepare leave no BUSY handle',async()=>{
 const db=await connection();const descriptor=Object.getOwnPropertyDescriptor(globalThis,'performance');Object.defineProperty(globalThis,'performance',{configurable:true,value:undefined});
 try{assert.throws(()=>db.prepare('SELECT 1',{timeoutMs:0}),kind('timeout'));const s=db.prepare('SELECT 1').statement;s.finalize();}finally{Object.defineProperty(globalThis,'performance',descriptor);}db.close();
});
