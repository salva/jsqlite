import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from '../../src/index.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
const capture=JSON.parse(fs.readFileSync(new URL('./cases/row-width-unsupported-collation.json',import.meta.url)));
for(const variant of capture.variants)test(`${variant.encoding}: init collation retention is not query availability`,async()=>{
 const bytes=fs.readFileSync(new URL(`../../${variant.fixture}`,import.meta.url));
 const owner=ImmutableStorage.open(bytes),carrier={[storageOwner]:owner};
 try{
  assert.throws(()=>loadSchemaGraph(carrier,{check:phase=>{if(phase==='finalize')throw new Error('cancel');}}),/cancel/);
  assert.equal(owner.schemaBytes,0);
  const graph=loadSchemaGraph(carrier);
  assert.equal(graph.indexes.get('qi').terms[0].collation.toLowerCase(),'custom');
  assert.equal(graph.indexes.get('qi').physical,null);
  assert.equal(loadSchemaGraph(carrier),graph);
 }finally{owner.close();}
 assert.throws(()=>loadSchemaGraph(carrier));
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
 try{
  db=await open('https://index.test/unavailable');
  // The unused unavailable index must not poison typed table reads or metadata.
  const statement=db.prepare('SELECT a,b FROM q NOT INDEXED').statement;
  try{for(let run=0;run<2;run++){
   assert.deepEqual([0,1].map(i=>statement.columnMetadata(i)),[
    {name:'a',declaredType:'CHAR(100)',database:'main',table:'q',origin:'a'},
    {name:'b',declaredType:'INTEGER',database:'main',table:'q',origin:'b'}]);
   assert.equal(await statement.step(),'row');
   assert.deepEqual([0,1].map(i=>[statement.columnType(i),statement.column(i)]),[['text','A'],['integer',1n]]);
   assert.equal(await statement.step(),'done');statement.reset();
  }}finally{statement.finalize();}
  for(const sql of ['SELECT a COLLATE custom FROM q', 'SELECT a COLLATE custom COLLATE binary FROM q']){
   const s=db.prepare(sql).statement;
   try{for(let run=0;run<2;run++){
    assert.deepEqual(s.columnMetadata(0),{name:'a COLLATE custom'+(sql.includes('COLLATE binary')?' COLLATE binary':''),declaredType:null,database:null,table:null,origin:null});
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'text');assert.equal(s.column(0),'A');
    assert.equal(await s.step(),'done');s.reset();
   }}finally{s.finalize();}
  }
  for(let attempt=0;attempt<2;attempt++){
   assert.throws(()=>db.prepare('SELECT a FROM q INDEXED BY qi'),e=>e.code===1&&e.message==='no query solution');
   for(const sql of ['SELECT a FROM q ORDER BY a COLLATE custom','SELECT a FROM q WHERE a COLLATE custom = \'A\''])
    assert.throws(()=>db.prepare(sql),e=>e.code===1&&e.extendedCode===257&&e.message==='no such collation sequence: custom');
  }
  // Pinned expr.c: only selected comparator consumers acquire a CollSeq.
  for(const [sql,type,value] of [
   ["SELECT (a COLLATE custom)||'!' FROM q",'text','A!'],
   ['SELECT length(a COLLATE custom) FROM q','integer',1n],
   ["SELECT a FROM q WHERE a COLLATE binary = 'A' COLLATE custom",'text','A'],
   ['SELECT a COLLATE custom FROM q ORDER BY 1 COLLATE binary','text','A'],
  ]){const s=db.prepare(sql).statement;try{
   assert.equal(await s.step(),'row');assert.equal(s.columnType(0),type);assert.equal(s.column(0),value);assert.equal(await s.step(),'done');
  }finally{s.finalize();}}
  for(const sql of ['SELECT DISTINCT a COLLATE custom FROM q','SELECT a FROM q GROUP BY a COLLATE custom',"SELECT min(a COLLATE custom,'Z') FROM q",'SELECT a COLLATE custom FROM q ORDER BY 1',"SELECT a FROM q WHERE a COLLATE custom IN ('A')"])
   assert.throws(()=>db.prepare(sql),e=>e.code===1&&e.message==='no such collation sequence: custom');
  // ORDER KeyInfo is acquired even when the rowid access path needs no sorter;
  // automatic-index construction must fail through the same public boundary.
  for(let attempt=0;attempt<2;attempt++)for(const sql of [
   'SELECT rowid FROM q ORDER BY rowid COLLATE custom',
   'SELECT l.a FROM q AS l JOIN q AS r ON l.a COLLATE custom=r.a',
  ])assert.throws(()=>db.prepare(sql),e=>e.kind==='sqlite'&&e.code===1&&e.extendedCode===257&&e.message==='no such collation sequence: custom',sql);
  for(const sql of ['SELECT rowid FROM q ORDER BY rowid COLLATE custom COLLATE binary','SELECT rowid AS id FROM q ORDER BY id']){
   const s=db.prepare(sql).statement;
   try{for(let run=0;run<2;run++){
    assert.equal(s.columnCount,1);assert.deepEqual(s.columnMetadata(0),{name:sql.includes(' AS id')?'id':'rowid',declaredType:'INTEGER',database:'main',table:'q',origin:'rowid'});
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),1n);assert.equal(await s.step(),'done');await s.reset();
   }}finally{s.finalize();}
  }
  assert.throws(()=>db.prepare('SELECT missing COLLATE custom FROM q'),/no such column: missing/);
  // select.c:updateAccumulator gates acquisition on NEEDCOLL, not argument syntax.
  for(const sql of [
   'SELECT count(a COLLATE custom) FROM q',
   'SELECT sum(b COLLATE custom) FROM q',
   'SELECT avg(b COLLATE custom) FROM q',
   'SELECT sum(x COLLATE custom) FROM (SELECT 1 AS x)',
   'SELECT count(x COLLATE custom) FROM (SELECT 1 AS x)',
   'SELECT sum(x COLLATE custom) FROM (SELECT sum(1 COLLATE custom) COLLATE binary AS x GROUP BY 1+0)',
  ]){
   const s=db.prepare(sql).statement;
   try{for(let run=0;run<2;run++){
    assert.deepEqual(s.columnMetadata(0),{name:sql.slice(7,sql.indexOf(' FROM')),declaredType:null,database:null,table:null,origin:null});
    assert.equal(await s.step(),'row',sql);
    assert.equal(s.columnType(0),sql.includes('avg(')?'real':'integer',sql);
    assert.equal(s.column(0),sql.includes('avg(')?1:1n,sql);
    assert.equal(await s.step(),'done');s.reset();
   }}finally{s.finalize();}
  }
  for(const sql of [
   'SELECT min(a COLLATE custom) FROM q',
   'SELECT max(a COLLATE custom) FROM q',
   'SELECT max(x COLLATE custom) FROM (SELECT 1 AS x)',
   'SELECT count(DISTINCT a COLLATE custom) FROM q',
   'SELECT sum(b ORDER BY a COLLATE custom) FROM q',
  ])assert.throws(()=>db.prepare(sql),e=>e.code===1&&e.message==='no such collation sequence: custom',sql);
 }finally{db?.close();globalThis.fetch=old;}
});
