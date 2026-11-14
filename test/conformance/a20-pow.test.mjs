import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture} from './public-api-adapter.mjs';
const evidence=JSON.parse(fs.readFileSync(new URL('./cases/a20-pow.native.json',import.meta.url)));
const pin=JSON.parse(fs.readFileSync(new URL('../../reference/sqlite/manifest.json',import.meta.url)));
assert.equal(evidence.sourceId,pin.sqliteSourceId);
function cell(s,i){const type=s.columnType(i);if(type==='null'){assert.equal(s.column(i),null);return{type};}assert.equal(type,'real');const b=Buffer.alloc(8);b.writeDoubleBE(s.column(i));return{type,bits:b.toString('hex')};}
let observations=0;
for(const file of ['users-utf8.db','users-utf16le.db','users-utf16be.db']){
 const fixture=new URL('../fixtures/expression-cursor/'+file,import.meta.url);
 const server=http.createServer((_q,r)=>{r.writeHead(200,{'Content-Length':fs.statSync(fixture).size});fs.createReadStream(fixture).pipe(r)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 try{const db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/fixture`));try{
  for(const row of evidence.pairs){
   const {statement:s}=db.prepare(`SELECT pow(${row.base},${row.exponent}) AS p,power(${row.base},${row.exponent}) AS q`);
   try{
    for(let run=0;run<2;run++){
     assert.equal(await s.step(),'row');
     for(let i=0;i<2;i++){assert.deepEqual(s.columnMetadata(i),{name:i?'q':'p',declaredType:null,database:null,table:null,origin:null});assert.deepEqual(cell(s,i),row.expected,`${file}:${row.base},${row.exponent}`);}
     assert.equal(await s.step(),'done');s.reset();
    }
   }finally{s.finalize();}observations++;
  }
  const {statement:s}=db.prepare('SELECT pow(?1,?2) AS p,power(?1,?2) AS q');
  try{for(const [b,e,want] of [[1,Infinity,{type:'real',bits:'3ff0000000000000'}],[-1,-Infinity,{type:'real',bits:'3ff0000000000000'}],['1.0',Infinity,{type:'real',bits:'3ff0000000000000'}],[-1,0.5,{type:'null'}],[null,2,{type:'null'}]]){s.bind(1,b);s.bind(2,e);assert.equal(await s.step(),'row');assert.deepEqual(cell(s,0),want);assert.deepEqual(cell(s,1),want);assert.equal(await s.step(),'done');s.reset();}s.clearBindings();assert.equal(await s.step(),'row');assert.deepEqual(cell(s,0),{type:'null'});}finally{s.finalize();}
  assert.throws(()=>db.prepare('SELECT pow(1)'),/arguments/);
 }finally{db.closeDeferred();}}finally{await new Promise(r=>server.close(r));}
}
assert.equal(observations,132);
console.log(JSON.stringify({outcome:'pass',pairs:44,encodings:3,observations,aliases:2,reset:true,bind:true,metadataFields:5}));
