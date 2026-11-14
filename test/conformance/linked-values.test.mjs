import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture} from './public-api-adapter.mjs';
const cases=JSON.parse(fs.readFileSync(new URL('../../docs/research/linked-values-native.json',import.meta.url)));
// resolve.c result NameContext pNext; select.c multiSelectValues EList identity.
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked VALUES row plans ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const {sql,metadata,rows} of cases){
   let st;try{st=db.prepare(sql).statement;}catch(error){throw new Error(sql,{cause:error});}
   try{
    assert.equal(st.columnCount,metadata.length);
    assert.deepEqual(metadata.map((_,i)=>st.columnMetadata(i)),metadata,sql);
    for(let run=0;run<2;run++){
     const got=[];
     while(await st.step()==='row')got.push(metadata.map((_,i)=>{
      const type=st.columnType(i),v=st.column(i);
      return [type,type==='integer'?String(v):type==='blob'?Buffer.from(v).toString('hex'):v];
     }));
     assert.deepEqual(got,rows,sql);st.reset();
    }
    // Interrupted consumer reuse must discard the prior correlated row's set.
    assert.equal(await st.step(),'row');st.reset();
    assert.equal(await st.step(),'row');st.reset();
   }finally{st.finalize();}
  }
  for(const sql of ['SELECT (VALUES(p.a),(missing)) FROM pairs p','SELECT EXISTS(VALUES(p.a),(missing)) FROM pairs p','SELECT p.a IN (VALUES(p.a),(missing)) FROM pairs p']){
   for(let n=0;n<2;n++)assert.throws(()=>db.prepare(sql),/no such column: missing/);
  }
 }finally{db?.close();await new Promise(resolve=>server.close(resolve));}
});
