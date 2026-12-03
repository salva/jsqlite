import {EphemeralTableCursor} from '../../src/internal/private-state.ts';
import {checkRetainedFillCancellation} from './retained-fill-cancellation.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
// Pinned native receipts and full SQL are preserved in
// docs/research/retained-constant-composition.json.
const cases=JSON.parse(fs.readFileSync(new URL('../../docs/research/retained-constant-composition.json',import.meta.url)));
for(const encoding of ['utf8','utf16le','utf16be'])test(`retained constant SELECT owners ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/retained-constant');}finally{globalThis.fetch=old;}
 try{
  await checkRetainedFillCancellation(db,'WITH c AS MATERIALIZED (SELECT ?1 AS n) SELECT length(n) FROM c ORDER BY n LIMIT 1',v=>BigInt(v.length),EphemeralTableCursor);
  for(const item of cases){
  const s=db.prepare(item.sql).statement;
  try{
   assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>{const m=s.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];}),item.metadata,item.id);
   for(let cycle=0;cycle<2;cycle++){
    const rows=[];
    while(await s.step()==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),typeof s.column(i)==='bigint'?String(s.column(i)):s.column(i)]));
    assert.deepEqual(rows,item.rows,item.id);s.reset();
   }
  }finally{s.finalize();}
 }}finally{db.close();}
});
