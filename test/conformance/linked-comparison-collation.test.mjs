import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';

// Same committed or-rowid images, checked with SQLite 3.53.4 C API.
const cases=[
 ['vector comparison masks RHS',"('a' COLLATE nocase,1)=(SELECT 'A' COLLATE nonesuch,1)",1n],
 ['scalar IN masks RHS',"'a' COLLATE nocase IN (SELECT 'A' COLLATE nonesuch)",1n,['nocase']],
 ['vector IN uses projected NOCASE',"(SELECT b,1 FROM o WHERE c=5) IN (SELECT 'BETA',1)",1n,['nocase','binary']],
 ['vector equality uses projected NOCASE',"(SELECT b,1 FROM o WHERE c=5)=('BETA',1)",1n],
 ['vector BETWEEN saves projected NOCASE',"(SELECT b,1 FROM o WHERE c=5) BETWEEN ('BETA',1) AND ('BETA',1)",1n],
 ['width-one SELECT has no outer collation',"(SELECT 'a' COLLATE binary) IN (SELECT 'A' COLLATE nocase)",1n,['nocase']],
 ['width-two preserves explicit BINARY',"(SELECT 'a' COLLATE binary,1) IN (SELECT 'A' COLLATE nocase,1)",0n,['binary','binary']],
 ['RHS explicit BINARY overrides implicit NOCASE',"(SELECT b,1 FROM o WHERE c=5) IN (SELECT 'BETA' COLLATE binary,1)",0n,['binary','binary']],
 ['selected unknown vector comparison RHS',"('a',1)=(SELECT 'A' COLLATE nonesuch,1)",null],
 ['selected unknown scalar IN RHS',"'a' IN (SELECT 'A' COLLATE nonesuch)",null],
];
for(const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]){
 for(const [name,expression,wanted,key] of cases)test(`${encoding}: ${name}`,async()=>{
  const bytes=readFileSync(new URL(`../fixtures/or-rowid/${encoding}.db`,import.meta.url));
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;try{db=await open('https://fixture.invalid/linked-comparison.db');}finally{globalThis.fetch=fetch;}
  try{
   let sql=`SELECT ${expression} AS x FROM o LIMIT 1`;
   if(wanted===null){
    assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,message:'no such collation sequence: nonesuch'});
    // The failed prepare did not poison the connection.
    sql='SELECT 1 AS x FROM o LIMIT 1';
   }
   const stmt=db.prepare(sql).statement;
   try{
    assert.equal(stmt.columnCount,1);
    const m=stmt.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['x',null,null,null,null]);
    for(let i=0;i<2;i++){
     assert.equal(await stmt.step(),'row');
     assert.deepEqual([stmt.columnType(0),stmt.column(0)],['integer',wanted??1n]);
     assert.equal(await stmt.step(),'done');
     stmt.reset();
    }
   }finally{stmt.finalize();}
   if(key){
    const database=btreeFromConnection(db);
    const program=compileSelect(parseSql(sql).statement,loadSchemaGraph(db),database,database.encoding,
     Number.MAX_SAFE_INTEGER,10_000_000,1_000_000_000,{maxEntries:100_000,maxKeyBytes:16*1024*1024,maxBytes:256*1024*1024},false);
    assert.deepEqual(program.ops.filter(op=>op.code==='OpenEphemeral').map(op=>op.keyInfo.terms.map(term=>term.collation)),[key]);
   }
  }finally{db.close();}
 });
}
