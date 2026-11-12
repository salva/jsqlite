import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from '../../src/index.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
const folder=process.env.INDEX_FIXTURES;
const receipt=JSON.parse(fs.readFileSync(`${folder}/native.json`));
assert.equal(receipt.sourceId,JSON.parse(fs.readFileSync(new URL('../../reference/sqlite/manifest.json',import.meta.url))).sqliteSourceId);
for(const file of receipt.files)test(`index semantic terms ${file.file}`,async()=>{
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(fs.readFileSync(`${folder}/${file.file}`));let db;
 try{
  db=await open('https://index.test/db');
  if(file.error){assert.throws(()=>db.prepare('SELECT x FROM t'),e=>e.code===11);return;}
  const owner=ImmutableStorage.open(fs.readFileSync(`${folder}/${file.file}`));
  const carrier={[storageOwner]:owner};
  let graph;try{
   assert.throws(()=>loadSchemaGraph(carrier,{check:phase=>{if(phase==='finalize')throw new Error('cancel');}}),/cancel/);
   assert.equal(owner.schemaBytes,0);
   graph=loadSchemaGraph(carrier);
   assert.equal(loadSchemaGraph(carrier),graph);
  }finally{owner.close();}
  for(const [name,column] of Object.entries(file.columns)){
   const term=graph.indexes.get(name).terms[0];
   assert.equal(term.column?.name??null,column,name);
   assert.equal(term.expression!==null,column===null,`${name} expression ownership`);
  }
  for(const expected of file.reads){const s=db.prepare(expected.sql).statement;
   try{for(let run=0;run<2;run++){
    assert.deepEqual(expected.columns.map((_,i)=>s.columnMetadata(i)),expected.columns);
    const rows=[];while(await s.step()==='row')rows.push(expected.columns.map((_,i)=>{const type=s.columnType(i),value=s.column(i);return {type,value:type==='integer'?String(value):type==='blob'?Buffer.from(value).toString('hex'):value};}));
    assert.deepEqual(rows,expected.rows,expected.sql);s.reset();
   }}finally{s.finalize()}
  }
 }finally{db?.close();globalThis.fetch=old}
});
