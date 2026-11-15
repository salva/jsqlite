import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {openFixture} from './public-api-adapter.mjs';

// ORIGINAL SQLF-0001 seed7 corpus, not the MANUAL-HEX pairs fixture.
// Capture recipe/provenance: docs/research/sqlf-0001-grouped.md.
const native=JSON.parse(fs.readFileSync(new URL('../../docs/research/sqlf-0001-native.json',import.meta.url)));
const hashes={
 'UTF-8':'5366f03fad85ff4c21ed30a0174e4376e1eb39e4c96a1d3af6c5342dac620b7a',
 'UTF-16le':'383053a23add83e3763f5919f258396f855cb5070cf4801e469ec8a80dd50337',
 'UTF-16be':'4de623fa5bd06c4a47e0faf6981c27a67bdeede4b11d650d93bef0be30814f0d',
};
for(const [encoding,hash] of Object.entries(hashes))test(`original grouped SQLF-0001 ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../fixtures/sqlf-0001/${encoding}.db`,import.meta.url));
 assert.equal(createHash('sha256').update(body).digest('hex'),hash);
 const server=http.createServer((_q,r)=>r.end(body));await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const c of native){
   if(c.error){
    for(let run=0;run<2;run++){let unexpected;try{
     assert.throws(()=>{unexpected=db.prepare(c.sql).statement},e=>e.kind==='sqlite'&&e.code===1&&e.message===c.error,c.sql);
    }finally{unexpected?.finalize()}}
    continue;
   }
   const st=db.prepare(c.sql).statement;
   try{
    assert.equal(st.columnCount,c.metadata.length);
    assert.deepEqual(c.metadata.map((_,i)=>st.columnMetadata(i)),c.metadata);
    for(let run=0;run<2;run++){
     const rows=[];
     while(await st.step()==='row')rows.push(c.metadata.map((_,i)=>{const t=st.columnType(i);return[t,t==='integer'?String(st.column(i)):st.column(i)]}));
     assert.equal(rows.length,c.rows.length);assert.deepEqual(rows,c.rows,c.sql);st.reset();
    }
   }finally{st.finalize()}
  }
  // Failed preparation must leave the session usable and closable.
  const st=db.prepare('SELECT 1').statement;try{assert.equal(await st.step(),'row');assert.equal(st.column(0),1n);assert.equal(await st.step(),'done')}finally{st.finalize()}
 }finally{db?.close();await new Promise(r=>server.close(r))}
});
