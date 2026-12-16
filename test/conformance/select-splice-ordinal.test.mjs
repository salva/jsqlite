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

// select.c tag-select-0230/0240: validate and omit unneeded child ORDER,
// then transfer the eligible later FROM item at iFrom, not the outer reader.
for(const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`ordinary splice at FROM ordinal 1 (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`./fixtures/positioned-arrow-${encoding}.db`,import.meta.url));
 const storage=ImmutableStorage.open(bytes),schema=loadSchemaGraph({[storageOwner]:storage}),database=btreeFromStorage(storage);
 const fetch=t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/splice.db');
 const metaKeys=['name','declaredType','database','table','origin'];
 try{
  for(const bound of ['', ' LIMIT 1']){
   const sql=`SELECT p.rowid AS outer_id,d.k FROM t p LEFT JOIN (SELECT rowid AS k FROM t ORDER BY k DESC${bound}) d ON d.k=p.rowid ORDER BY p.rowid`;
   const {ops}=compileSelect(parseSql(sql).statement,schema,database,database.encoding,100,10_000_000,1_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
   const opens=ops.filter(op=>op.code==='OpenRead');
   assert.deepEqual(opens.map(op=>op.p1),[2,2]);
   assert.notEqual(opens[0].p2,opens[1].p2);
   const ephemeral=ops.filter(op=>op.code==='OpenEphemeral');
   if(bound){
    assert.ok(ephemeral.some(reader=>ops.some(op=>op.code==='NullRow'&&op.p1===reader.p1)));
   }else{
    assert.equal(ephemeral.length,0);
    assert.ok(ops.some(op=>op.code==='NullRow'&&op.p1===opens[1].p2));
    assert.ok(!ops.some(op=>op.code==='NullRow'&&op.p1===opens[0].p2));
   }
   const statement=db.prepare(sql).statement;
   try{
    assert.equal(statement.columnCount,2);
    assert.deepEqual([0,1].map(i=>metaKeys.map(key=>statement.columnMetadata(i)[key]??null)),
     [['outer_id','INTEGER','main','t','rowid'],['k','INTEGER','main','t','rowid']]);
    for(let iteration=0;iteration<2;iteration++){
     const rows=[];let phase;
     while((phase=await statement.step())==='row')rows.push([0,1].map(i=>[statement.columnType(i),statement.column(i)]));
     assert.equal(phase,'done');
     assert.deepEqual(rows,[[['integer',1n],bound?['null',null]:['integer',1n]],[['integer',2n],['integer',2n]]]);
     if(iteration===0)statement.reset();
    }
   }finally{statement.finalize();}
  }
 }finally{db.close();}
 assert.equal(fetch.mock.callCount(),1);
});
