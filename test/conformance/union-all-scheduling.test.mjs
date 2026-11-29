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

const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const bad="json_extract('bad','$')";
const cte='WITH c AS MATERIALIZED (SELECT a FROM t1) ';
const child=`SELECT ${bad}||count(*) FROM c HAVING ?2 UNION ALL SELECT a FROM t1 LIMIT 1 OFFSET ?1`;
const integer=value=>['integer',value];
const metadata=(name,declaredType=null,database=null,table=null,origin=null)=>({name,declaredType,database,table,origin});
export const cases=[
 ['SELECT 11 AS n UNION ALL SELECT 22',[metadata('n')],[[[],[[integer(11n)],[integer(22n)]]]],'ResultRow'],
 [`SELECT d.n FROM (SELECT 11 AS n UNION ALL SELECT ${bad} LIMIT ?1 OFFSET ?2) d`,[metadata('n')],[[[0,0],[]],[[1,0],[[integer(11n)]]],[[1,1],null],[[1,0],[[integer(11n)]]]],'Yield'],
 [`SELECT d.n FROM (SELECT a AS n FROM t1 GROUP BY a HAVING a=3 UNION ALL SELECT count(*) FROM t1 LIMIT ?1 OFFSET ?2) d`,[metadata('n')],[[[1,0],[[integer(3n)]]],[[1,1],[[integer(4n)]]]],'Yield'],
 [`${cte}SELECT (${child}) AS n`,[metadata('n','INTEGER','main','t1','a')],[[[1,0],[[integer(3n)]]],[[1,null],[[integer(3n)]]],[[1,1],[[integer(1n)]]],[[0,1],null]],'OpenDup'],
 [`${cte}SELECT EXISTS(${child}) AS n`,[metadata('n')],[[[0,1],[[integer(1n)]]],[[4,0],[[integer(0n)]]]],'OpenDup'],
];

for(const encoding of ['utf8','utf16le','utf16be'])test(`unordered ALL destinations and shared stop (${encoding})`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const storage=ImmutableStorage.open(bytes);
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/union-all-scheduling');}finally{globalThis.fetch=old;}
 try{
  const database=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
  for(const [sql,columns,cycles,opcode] of cases){
   const p=compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,database,database.encoding,100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false);
   assert.ok(p.ops.some(op=>op.code===opcode),sql);
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),columns,sql);
    for(const [binds,rows] of cycles){
     binds.forEach((value,i)=>s.bind(i+1,value));
     if(rows===null){
      let sticky;
      await assert.rejects(()=>s.step(),e=>{sticky=e;return e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message==='malformed JSON';},sql);
      assert.throws(()=>s.reset(),e=>e===sticky);
     }else{
      for(const row of rows){
       assert.equal(await s.step(),'row',sql);
       assert.deepEqual(row.map((_,i)=>[s.columnType(i),s.column(i)]),row,sql);
      }
      assert.equal(await s.step(),'done',sql);
      s.reset();
     }
    }
    // Reset a producer after one publication, without reaching its RHS.
    const [binds,rows]=cycles.find(([,r])=>r?.length);
    for(let i=0;i<2;i++){
     binds.forEach((value,j)=>s.bind(j+1,value));
     assert.equal(await s.step(),'row',sql);
     assert.deepEqual(rows[0].map((_,j)=>[s.columnType(j),s.column(j)]),rows[0],sql);
     s.reset();
    }
   }finally{s.finalize();}
  }
 }finally{db.close();storage.close();}
});
