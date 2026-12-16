import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';

// SQLite 3.53.4 select.c publishes the compiled materialized child's estimate
// before WHERE: LIMIT 1 chooses a scan, while LIMIT 16 still uses an autoindex.
for(const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`materialized RHS publishes its row estimate (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`./fixtures/positioned-arrow-${encoding}.db`,import.meta.url));
 const storage=ImmutableStorage.open(bytes),schema=loadSchemaGraph({[storageOwner]:storage}),database=btreeFromStorage(storage);
 const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/splice.db');
 const choices=[];
 try{
  for(const limit of [1,16]){
   const sql=`SELECT p.rowid AS outer_id,d.k FROM t p LEFT JOIN (SELECT rowid AS k FROM t ORDER BY k DESC LIMIT ${limit}) d ON d.k=p.rowid ORDER BY p.rowid`;
   const {ops}=compileSelect(parseSql(sql).statement,schema,database,database.encoding,100,10_000_000,1_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
   assert.ok(ops.some(reader=>reader.code==='OpenEphemeral'&&ops.some(op=>op.code==='NullRow'&&op.p1===reader.p1)));
   choices.push(ops.some(op=>op.code==='OpenAutoindex'));
   const stmt=db.prepare(sql).statement;
   try{
    assert.equal(stmt.columnCount,2);
    assert.deepEqual([0,1].map(i=>['name','declaredType','database','table','origin'].map(k=>stmt.columnMetadata(i)[k]??null)),
     [['outer_id','INTEGER','main','t','rowid'],['k','INTEGER','main','t','rowid']]);
    for(let iteration=0;iteration<2;iteration++){
     const rows=[];let phase;
     while((phase=await stmt.step())==='row')rows.push([0,1].map(i=>[stmt.columnType(i),stmt.column(i)]));
     assert.equal(phase,'done');
     assert.deepEqual(rows,[[['integer',1n],limit===1?['null',null]:['integer',1n]],[['integer',2n],['integer',2n]]]);
     if(iteration===0)stmt.reset();
    }
   }finally{stmt.finalize();}
  }
 }finally{db.close();}
 assert.equal(fetch.mock.callCount(),1);
 assert.deepEqual(choices,[false,true]);
});
