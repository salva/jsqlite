import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
for(const encoding of ['utf8','utf16le','utf16be']) test(`A21 result-only budget and binding ownership ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/encoding-${encoding}.db`,import.meta.url));
 const old=globalThis.fetch;let db;
 try { globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/a21',{limits:{maxResultBytes:1}}); }
 finally {globalThis.fetch=old;}
 const s=db.prepare('SELECT length(?1), length(?2)').statement;
 try {
  const blob=new Uint8Array([1,2,3,4,5,6,7,8]);s.bind(1,'abcdefgh');s.bind(2,blob);blob.fill(0);
  assert.equal(await s.step(),'row');assert.equal(s.column(0),8n);assert.equal(s.column(1),8n);
  s.reset();assert.equal(await s.step(),'row');assert.equal(s.column(0),8n);
  s.reset();s.clearBindings();assert.equal(await s.step(),'row');assert.equal(s.column(0),null);assert.equal(s.column(1),null);
  s.reset();s.bind(1,'éΩ');s.bind(2,new Uint8Array([9]));assert.equal(await s.step(),'row');assert.equal(s.column(0),2n);
 } finally {s.finalize();}
 // Verify byte identity, not only length: input and returned arrays are independent.
 const copy=db.prepare('SELECT ?1').statement;
 try {
  const input=new Uint8Array([7]);copy.bind(1,input);input[0]=99;
  assert.equal(await copy.step(),'row');const out=copy.columnBlob(0);assert.deepEqual(out,new Uint8Array([7]));out[0]=55;
  assert.deepEqual(copy.columnBlob(0),new Uint8Array([7]));copy.reset();assert.equal(await copy.step(),'row');assert.deepEqual(copy.columnBlob(0),new Uint8Array([7]));
 } finally {copy.finalize();db.close();}
});
