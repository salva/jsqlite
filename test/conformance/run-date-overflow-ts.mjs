import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {open} from '../../src/index.ts';
const native=JSON.parse(fs.readFileSync(new URL('./cases/date-overflow.native.json',import.meta.url)));
let observations=0;
for(const [encoding,file] of Object.entries({'UTF-8':'users-utf8.db','UTF-16le':'users-utf16le.db','UTF-16be':'users-utf16be.db'})){
 const body=fs.readFileSync(new URL('../fixtures/expression-cursor/'+file,import.meta.url));
 const server=http.createServer((q,r)=>{r.writeHead(200,{'Content-Length':body.length});r.end(body)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{db=await open(new Request(`http://127.0.0.1:${server.address().port}/db`));
 for(const receipt of native.observations.filter(x=>x.encoding===encoding)){
 const st=db.prepare(receipt.sql).statement;
 try{const metadata=Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i));
 for(let execution=0;execution<2;execution++){
 assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i)),metadata);
 receipt.params.forEach((p,i)=>st.bind(i+1,p));assert.equal(await st.step(),'row');
 const row=Array.from({length:st.columnCount},(_,i)=>{const type=st.columnType(i),v=st.column(i);if(type==='null')return{type};if(type==='real'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return{type,hex:b.toString('hex')}}return{type,value:v}});
 assert.deepEqual(row,receipt.row,JSON.stringify({encoding,params:receipt.params,execution}));
 assert.equal(await st.step(),'done');st.reset();observations++;}
 }finally{st.finalize();}}
 }finally{db?.closeDeferred();await new Promise(r=>server.close(r));}
}
assert.equal(observations,240);console.log(JSON.stringify({observations,native:120,cases:40,encodings:3,executions:2,corpusCredit:0}));
