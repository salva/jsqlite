import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

const cte='WITH c AS MATERIALIZED (SELECT a FROM t1) ';
const literal=offset=>`${cte}SELECT (SELECT count(*) FROM c HAVING 0 UNION ALL SELECT a FROM t1 LIMIT 1 OFFSET ${offset}) AS result`;
const bound=right=>`(SELECT json_extract('bad','$')||count(*) FROM c HAVING ?2 UNION ALL SELECT ${right} LIMIT 1 OFFSET ?1)`;
const parameterized=`${cte}SELECT ${bound('a FROM t1')} AS result`;
const correlated=`${cte}SELECT ${bound('r.a FROM t1 r WHERE r.a>=x.a')} AS result FROM t1 x JOIN t1 y ON x.a=y.a WHERE x.a<=3 ORDER BY x.a`;
const aggregate=`${cte}SELECT ${bound('a FROM t1')} AS result, count(*) AS n FROM t1`;
const reuse=`${cte}SELECT (SELECT count(*) FROM c HAVING 0 UNION ALL SELECT k.a FROM c k UNION ALL SELECT a FROM t1 LIMIT 1 OFFSET ?1) AS result`;
const result={name:'result',declaredType:'INTEGER',database:'main',table:'t1',origin:'a'};
const count={name:'n',declaredType:null,database:null,table:null,origin:null};
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const values=[1n,3n,5n,7n,null];
const single=value=>[[value]];
// Null rows denote a reached malformed JSON error, not a SQL NULL result.
const cases=[
 ...values.map((value,offset)=>[literal(offset),[result],Array.from({length:3},()=>[[],single(value)])]),
 ...values.map((value,offset)=>[parameterized,[result],[[[offset,0],single(value)],[[offset,null],single(value)],[[offset,1],offset===0?null:single(values[offset-1])]]]),
 [correlated,[result],[[[1,0],[[3n],[5n]]],[[1,null],[[3n],[5n]]],[[2,0],[[5n],[7n]]]]],
 [aggregate,[result,count],[[[1,0],[[3n,4n]]],[[2,null],[[5n,4n]]],[[0,0],[[1n,4n]]]]],
 [reuse,[result],[[[1],single(3n)],[[5],single(3n)],[[8],single(null)]]],
];

for(const encoding of ['utf8','utf16le','utf16be'])test(`linked ALL cursor ownership ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const previous=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/linked-all-cursors');}finally{globalThis.fetch=previous;}
 try{
  for(const [sql,metadata,cycles] of cases){
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),metadata,sql);
    for(const [binds,rows] of cycles){
     binds.forEach((value,i)=>s.bind(i+1,value));
     if(rows===null){
      let sticky;
      await assert.rejects(()=>s.step(),e=>{sticky=e;return e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message==='malformed JSON';},sql);
      assert.throws(()=>s.reset(),e=>e===sticky);
     }else{
      for(const row of rows){
       assert.equal(await s.step(),'row',sql);
       assert.deepEqual(row.map((_,i)=>[s.columnType(i),s.column(i)]),row.map(value=>[value===null?'null':'integer',value]),sql);
      }
      assert.equal(await s.step(),'done',sql);
      s.reset();
     }
    }
   }finally{s.finalize();}
  }
 }finally{db.close();}

 const storage=ImmutableStorage.open(bytes);
 try{
  const database=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
  for(const [sql,outerReads,readerCount] of [[literal(1),0,1],[correlated,2,1],[aggregate,1,1],[reuse,0,2]]){
   const {ops}=compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,database,database.encoding,100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false);
   const readers=ops.filter(op=>op.code==='OpenDup');
   assert.equal(readers.length,readerCount,sql);
   const backing=readers[0].p2;
   assert.ok(readers.every(op=>op.p2===backing),sql);
   const open=ops.findIndex(op=>op.code==='OpenEphemeral'&&op.p1===backing);
   assert.equal(ops[open-1]?.code,'Once',sql);
   const fill=ops[open+1];assert.equal(fill.code,'Gosub');
   const end=ops.findIndex((op,i)=>i>=fill.p2&&op.code==='Return'&&op.p1===fill.p1);
   assert.ok(end>fill.p2,sql);
   const reads=ops.filter(op=>op.code==='OpenRead'&&op.p1===schema.findTable('t1').rootPage);
   assert.equal(reads.length,outerReads+2,sql);
   assert.equal(ops.slice(fill.p2,end).filter(op=>reads.includes(op)).length,1,sql);
   const cursors=[backing,...readers.map(op=>op.p1),...reads.map(op=>op.p2)];
   assert.equal(new Set(cursors).size,cursors.length,`backing, readers, physical fill/arms and caller must not alias: ${sql}`);
  }
 }finally{storage.close();}
});
