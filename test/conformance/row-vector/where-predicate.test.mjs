import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture} from '../public-api-adapter.mjs';
const queries=JSON.parse(fs.readFileSync(new URL('./where-predicate-queries.json',import.meta.url)));
const oracle=JSON.parse(fs.readFileSync(new URL('./where-predicate-native.json',import.meta.url)));
for(const encoding of ['utf8','utf16le','utf16be'])test(`WHERE/ON/HAVING/FILTER predicate/value caller boundaries ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/`));
  for(const [id,sql] of queries){
   const expected=oracle.cases.find(c=>c.id===id).native,s=db.prepare(sql).statement;
   try{
    if(expected.error){
     let saved;try{await s.step()}catch(e){saved=e}
     assert.equal(saved?.message,expected.error.message,id);assert.equal(saved?.code,expected.error.code??expected.error.primaryCode??1,id);
     await assert.rejects(s.step(),e=>e===saved);assert.throws(()=>s.reset(),e=>e===saved);
    }else{
     for(let run=0;run<2;run++){
      for(const row of expected.rows){assert.equal(await s.step(),'row',id);for(let i=0;i<row.length;i++){assert.equal(s.columnType(i),row[i].type,id);assert.equal(s.column(i),row[i].type==='integer'?BigInt(row[i].value):null,id)}}
      assert.equal(await s.step(),'done',id);s.reset();
     }
    }
   }finally{s.finalize()}
  }
 }finally{db?.closeDeferred();await new Promise(r=>server.close(r))}
});
