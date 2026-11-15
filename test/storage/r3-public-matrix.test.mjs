import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import {open} from '../../src/index.ts';
const capture=JSON.parse(fs.readFileSync(process.env.R3_NATIVE_CAPTURE || new URL('../../docs/research/card-d-d-r3-native.json',import.meta.url)));
const pin=JSON.parse(fs.readFileSync(new URL('../../reference/sqlite/manifest.json',import.meta.url)));
assert.equal(capture.sourceId,pin.sqliteSourceId);
assert.equal(capture.variants.length,process.env.R3_FIXTURE_ROOT?24:10);
function cell(v){
 if(v===null)return {type:'null'};
 if(typeof v==='bigint')return {type:'integer',value:String(v)};
 if(typeof v==='number'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type:'real',ieee754be:b.toString('hex')};}
 if(typeof v==='string')return {type:'text',utf8Hex:Buffer.from(v).toString('hex')};
 assert(v instanceof Uint8Array);return {type:'blob',hex:Buffer.from(v).toString('hex')};
}
for(const variant of capture.variants)test(`R3 public traversal/payload ${variant.fixture}`,async()=>{
 const bytes=fs.readFileSync(process.env.R3_FIXTURE_ROOT ? `${process.env.R3_FIXTURE_ROOT}/${variant.fixture}` : new URL(`../fixtures/generations/${capture.generation}/generated/${variant.fixture}`,import.meta.url));
 assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),variant.sha256);
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/r3');}
 finally{globalThis.fetch=old;}
 try{for(const c of variant.cases){const st=db.prepare(c.sql).statement;
  try{for(let run=0;run<2;run++){if(run)st.reset();const hash=crypto.createHash('sha256');let count=0;
   while(await st.step()==='row'){const row=Array.from({length:st.columnCount},(_,i)=>cell(st.column(i)));hash.update(JSON.stringify(row)+'\n');count++;}
   assert.equal(count,c.count,c.sql);assert.equal(hash.digest('hex'),c.sha256,c.sql);assert.equal(await st.step(),'done');
  }}finally{st.finalize();}
 }}finally{db.closeDeferred();}
});
