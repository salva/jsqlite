import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
const oracle=JSON.parse(fs.readFileSync(new URL('../../docs/research/utf16-literal/native.json',import.meta.url)));
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
for(const enc of ['UTF-8','UTF-16le','UTF-16be'])test(`SQL literal/bound/physical TEXT native parity ${enc}`,async()=>{
 const name='encoding-'+enc.toLowerCase().replace('utf-','utf');
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/${name}.db`,import.meta.url));
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
 try{db=await open('https://fixture.invalid/'+name)}finally{globalThis.fetch=old}
 const retained=[];
 try{for(const expected of oracle.cases.filter(c=>c.encoding===enc)){
  if(expected.error){for(let run=0;run<2;run++){let unexpected;try{assert.throws(()=>{unexpected=db.prepare(expected.sql).statement},e=>e.kind==='sqlite'&&e.code===1&&e.message===expected.error)}finally{unexpected?.finalize()}}continue}
  const s=db.prepare(expected.sql).statement;
  try{
   if(expected.binding!==null)s.bind(1,expected.binding);
   assert.equal(s.columnCount,1);assert.deepEqual(s.columnMetadata(0),expected.metadata);
   for(let run=0;run<2;run++){
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'text');
    const blob=s.columnBlob(0);assert.equal(Buffer.from(blob).toString('hex'),expected.blob);
    assert.equal(s.columnText(0),expected.text);assert.equal(s.column(0),expected.text);
    assert.equal(s.columnType(0),'text');assert.equal(Buffer.from(s.columnBlob(0)).toString('hex'),expected.blob);
    if(blob.length){blob[0]^=255;assert.equal(Buffer.from(s.columnBlob(0)).toString('hex'),expected.blob)}
    retained.push([s.columnBlob(0),expected.blob]);assert.equal(await s.step(),'done');s.reset();assert.throws(()=>s.columnBlob(0),e=>e.kind==='misuse');
   }
  }finally{s.finalize()}
 }}finally{db.close()}
 for(const [blob,hex] of retained)assert.equal(Buffer.from(blob).toString('hex'),hex);
});
