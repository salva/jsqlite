import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {open} from '../../src/index.ts';
const native=JSON.parse(readFileSync(new URL('../../docs/research/g44-compound-native.json',import.meta.url)));
for(const v of native.variants)test(`${v.encoding} ${v.family}: expanded EList and resolved compound ORDER identity`,async()=>{
 const bytes=Buffer.from(v.fixtureBase64,'base64');assert.equal(createHash('sha256').update(bytes).digest('hex'),v.fixtureSha256);
 const prior=globalThis.fetch;let db;globalThis.fetch=async()=>new Response(bytes);
 try{db=await open('https://fixture.invalid/compound-g44');}finally{globalThis.fetch=prior;}
 try{
  for(const item of v.cases){
   if(item.prepare!==0){for(let n=0;n<2;n++)assert.throws(()=>db.prepare(item.sql),e=>e.kind==='sqlite'&&e.code===1&&e.message===item.error,item.sql);continue;}
   const s=db.prepare(item.sql).statement;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),item.metadata,item.sql);
    for(const run of item.runs){const rows=[];while(await s.step()==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>{
     const type=s.columnType(i),value=s.column(i);if(type==='integer')return {type,value:String(value)};if(type==='text')return {type,utf8Hex:Buffer.from(value).toString('hex')};if(type==='null')return {type};throw Error(type);
    }));assert.deepEqual(rows,run.rows,item.sql);assert.equal(run.end,101);s.reset();}
   }finally{s.finalize();}
  }
  const s=db.prepare('SELECT 1').statement;try{assert.equal(await s.step(),'row');assert.equal(s.column(0),1n);assert.equal(await s.step(),'done');}finally{s.finalize();}
 }finally{db.close();}
});
