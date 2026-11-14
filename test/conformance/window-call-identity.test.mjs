import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
// Pinned SQLite 3.53.4 public-C observations; A7 G24 comparison records
// preserve the original three witnesses and all five metadata fields.
const native=JSON.parse(fs.readFileSync(new URL('./window-call-identity-native.json',import.meta.url)));
// Captured via sqlite3 public C API, SourceID verified against manifest.json;
// exact capture commands and corrected 42-pair comparison: card-o-b-a status.
const cases=[
 ['SELECT CASE WHEN a>2 THEN row_number() OVER (ORDER BY a) ELSE 0 END FROM t1 ORDER BY a',[0,2,3,4]],
 ['SELECT row_number() OVER (ORDER BY a)%2 FROM t1 ORDER BY a',[1,0,1,0]],
 ['SELECT row_number() OVER (ORDER BY a)+row_number() OVER (ORDER BY a) FROM t1 ORDER BY a',[2,4,6,8]],
 ['SELECT lag(a,1,99) OVER (ORDER BY a)+10 FROM t1 ORDER BY a',[109,11,13,15]],
 ['SELECT abs(row_number() OVER (ORDER BY a)-3) FROM t1 ORDER BY a',[2,1,0,1]],
 ['SELECT sum(a) OVER (ORDER BY a)+10 FROM t1 ORDER BY a',[11,14,19,26]],
];
test('exact Window call terminals preserve surrounding expressions and argument ownership',async()=>{
 for(const encoding of ['utf8','utf16le','utf16be']){
  const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
  const previous=globalThis.fetch;let db;
  try{
   globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/window-call-identity');
   for(const [sql,expected] of cases){let statement;
    try{
     statement=db.prepare(sql).statement;assert.ok(statement);
     assert.equal(statement.columnCount,1);
     const metadata=statement.columnMetadata(0);assert.equal(metadata.declaredType,null);assert.equal(metadata.database,null);assert.equal(metadata.table,null);assert.equal(metadata.origin,null);assert.equal(typeof metadata.name,'string');
     for(let cycle=0;cycle<2;cycle++){
      if(cycle)statement.reset();const actual=[];
      while(await statement.step()==='row'){assert.equal(statement.columnType(0),'integer',sql);actual.push(statement.column(0));}
      assert.deepEqual(actual,expected.map(BigInt),`${encoding}: ${sql}`);
     }
    }finally{statement?.finalize();}
   }
   for(const {sql,metadata,rows} of native){let statement;
    try{
     statement=db.prepare(sql).statement;assert.ok(statement);
     assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),metadata);
     for(let cycle=0;cycle<3;cycle++){
      if(cycle)statement.reset();const actual=[];
      while(await statement.step()==='row')actual.push(Array.from({length:statement.columnCount},(_,i)=>{
       const type=statement.columnType(i),value=statement.column(i);
       return {type,value:type==='integer'||type==='real'?String(value):type==='blob'?Array.from(value,b=>b.toString(16).padStart(2,'0')).join(''):value};
      }));
      assert.deepEqual(actual,rows,`${encoding}: ${sql}`);
     }
    }finally{statement?.finalize();}
   }
   // Genuine call-local scalar FILTER must still reject before publication.
   for(const sql of ['SELECT abs(a) FILTER (WHERE a>2) FROM t1','SELECT abs(a) FILTER (WHERE a>2) OVER () FROM t1']){
    assert.throws(()=>db.prepare(sql),{message:sql.includes('OVER')?'abs() may not be used as a window function':'FILTER may not be used with non-aggregate abs()'});
   }
  }finally{db?.close();globalThis.fetch=previous;}
 }
});
