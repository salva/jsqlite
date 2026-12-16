import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {privateAccounting} from './public-api-adapter.mjs';

// SQLite 3.53.4 select.c:8873–8905: WHERE positions the input before
// updateAccumulator, then completes before aggregate results are read.
const subtype="SELECT subtype(jsonb_group_array(a)),subtype(jsonb_group_object('k',a)) FROM t";
const forced=' INDEXED BY ix',base=' NOT INDEXED';
for(const enc of ['UTF-8','UTF-16le','UTF-16be']) test(`ungrouped aggregate positioned input: ${enc}`,async()=>{
 const bytes=await readFile(new URL(`./fixtures/positioned-arrow-${enc}.db`,import.meta.url));
 const storage=ImmutableStorage.open(bytes),schema=loadSchemaGraph({[storageOwner]:storage}),database=btreeFromStorage(storage);
 const compile=sql=>compileSelect(parseSql(sql).statement,schema,database,database.encoding,100,10_000_000,1_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
 for(const [hint,indexed] of [[forced,true],[base,false]]){
  const ops=compile(subtype+hint);
  assert.deepEqual(ops.filter(o=>o.code==='OpenRead').map(o=>o.p1),[2]);
  const opens=ops.filter(o=>o.code==='OpenIndex');
  assert.deepEqual(opens.map(o=>o.p1),indexed?[3]:[]);
  if(indexed){
   const cursor=opens[0].p2;
   const step=ops.findIndex(o=>o.code==='AggStep'),final=ops.findIndex(o=>o.code==='AggFinal');
   const rewind=ops.findIndex(o=>o.code==='IndexRewind'&&o.p1===cursor);
   const next=ops.findIndex(o=>o.code==='IndexNext'&&o.p1===cursor);
   assert.ok(rewind>=0&&rewind<step&&step<next&&next<final);
  }
 }
 const saved=globalThis.fetch; globalThis.fetch=async()=>new Response(bytes);
 try{
  const db=await open('https://example.invalid/aggregate-index.db');
  try{
   for(const [sql,value,indexed] of [
    ['SELECT abs(sum(length(a))) AS n FROM t'+forced,6n,true],
    ['SELECT abs(sum(length(a))) AS n FROM t'+base,6n,false],
    ['SELECT abs(sum(length(a))) AS n FROM t'+forced+' WHERE length(a)>9',null,true],
    ['SELECT (SELECT sum(length(a)) FROM t'+forced+') AS n',6n,true],
   ]){
    const s=db.prepare(sql).statement;
    try{
     assert.deepEqual(s.columnMetadata(0),{name:'n',declaredType:null,database:null,table:null,origin:null});
     for(let pass=0;pass<2;pass++){
      assert.equal(await s.step(),'row',sql);assert.equal(s.columnType(0),value===null?'null':'integer');assert.equal(s.column(0),value);
      assert.equal(await s.step(),'done');assert.equal(privateAccounting(s).indexNext,indexed?2:0,sql);
      if(!pass)s.reset();
     }
    }finally{s.finalize();}
   }
   assert.throws(()=>db.prepare('SELECT count(sum(length(a))) FROM t'+forced),{code:1,message:'misuse of aggregate function sum()'});
   assert.throws(()=>db.prepare('SELECT sum(length(a)) FROM t INDEXED BY absent'),{code:1,message:'no such index: absent'});
  }finally{db.close();}
 }finally{globalThis.fetch=saved;}
});
