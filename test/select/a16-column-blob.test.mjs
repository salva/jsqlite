import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
const oracle=JSON.parse(fs.readFileSync(new URL('../../docs/research/a16-column-blob/native.json',import.meta.url)));
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const types={1:'integer',2:'real',3:'text',4:'blob',5:'null'};
for(const fixture of oracle.cases)test(`columnBlob pinned native bytes and ownership ${fixture.encoding}`,async()=>{
 const name='encoding-'+fixture.encoding.toLowerCase().replace('utf-','utf');
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/${name}.db`,import.meta.url));
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;try{db=await open('https://fixture.invalid/'+name);}finally{globalThis.fetch=old;}
 const s=db.prepare(oracle.sql).statement;s.bind(1,'éΩ');
 for(const i of [-1,12,0.5])assert.throws(()=>s.columnBlob(i),e=>e.code===25);
 assert.throws(()=>s.columnBlob(0),e=>e.kind==='misuse');
 assert.equal(await s.step(),'row');const retained=[];
 for(let i=0;i<12;i++){
  const expected=fixture.columns[i];assert.deepEqual(s.columnMetadata(i),fixture.metadata[i]);
  const value=s.column(i);const blob=s.columnBlob(i);retained.push(blob);
  assert.equal(blob===null?null:Buffer.from(blob).toString('hex'),expected.blob);
  assert.equal(s.columnType(i),types[expected.type]);
  // Other accessors must not mutate original manifest/value or resident bytes.
  s.columnText(i);s.columnInteger(i);s.columnReal(i);
  assert.deepEqual(s.column(i),value);assert.equal(s.columnType(i),types[expected.type]);
  assert.equal(s.columnBlob(i)===null?null:Buffer.from(s.columnBlob(i)).toString('hex'),expected.blob);
  if(blob?.length){const saved=blob[0];blob[0]^=255;assert.equal(s.columnBlob(i)[0],saved);blob[0]=saved;}
 }
 s.reset();assert.throws(()=>s.columnBlob(0),e=>e.kind==='misuse');assert.equal(await s.step(),'row');assert.equal(await s.step(),'done');s.finalize();
 // Ordinary scalar literals use expr.c TK_STRING -> OP_String8 and therefore
 // have database-encoded resident bytes, independently of accessor conversion.
 const literal=db.prepare("SELECT 'éΩ'").statement;await literal.step();
 const literalHex={'UTF-8':'c3a9cea9','UTF-16le':'e900a903','UTF-16be':'00e903a9'};
 assert.equal(Buffer.from(literal.columnBlob(0)).toString('hex'),literalHex[fixture.encoding]);literal.finalize();db.close();
 for(let i=0;i<12;i++)assert.equal(retained[i]===null?null:Buffer.from(retained[i]).toString('hex'),fixture.columns[i].blob);
});
