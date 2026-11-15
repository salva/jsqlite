import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {parseSql} from '../../src/internal/parse.ts';
import {expressionStructurallyEqual} from '../../src/internal/resolve.ts';
import {openFixture} from './public-api-adapter.mjs';
test('INTEGER structural identity follows EP_IntValue rather than int64 runtime value',()=>{
 const expr=t=>parseSql(`SELECT ${t}`).statement.result[0];
 for(const [a,b,equal] of [['1','0x1',true],['2147483647','0x7fffffff',true],['2147483648','0x80000000',false],['0xffffffffffffffff','0XFFFFFFFFFFFFFFFF',false],['9223372036854775807','09223372036854775807',false]])assert.equal(expressionStructurallyEqual(expr(a),expr(b),[]),equal,`${a} vs ${b}`);
});
const cases=JSON.parse(fs.readFileSync(new URL('../../docs/research/signed-hex-native.json',import.meta.url)));
for(const encoding of ['utf8','utf16le','utf16be'])test(`codeInteger signed hex ${encoding}`,async()=>{
 const body=fs.readFileSync(new URL(`../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const {sql,error,metadata,rows} of cases){
   if(error){for(let run=0;run<2;run++){let unexpected;try{assert.throws(()=>{unexpected=db.prepare(sql).statement;},e=>e.code===1&&e.message===error,sql);}finally{unexpected?.finalize();}}continue;}
   const st=db.prepare(sql).statement;
   try{
    assert.deepEqual(metadata.map((_,i)=>st.columnMetadata(i)),metadata,sql);
    for(let run=0;run<2;run++){
     const got=[];while(await st.step()==='row')got.push(metadata.map((_,i)=>{const t=st.columnType(i);return[t,t==='integer'?String(st.column(i)):st.column(i)];}));
     assert.deepEqual(got,rows,sql);st.reset();
    }
   }finally{st.finalize();}
  }
  // Bind storage remains distinct from lexical hex production; reset permits rebind.
  const bound=db.prepare('SELECT ?1=0xffffffff9b0a1fae,typeof(?1),?1 IN (0xffffffff9b0a1fae)').statement;
  try{
   for(const [v,expected] of [[-1693835346n,[1n,'integer',1n]],['0xffffffff9b0a1fae',[0n,'text',0n]]]){
    bound.bind(1,v);assert.equal(await bound.step(),'row');assert.deepEqual([0,1,2].map(i=>bound.column(i)),expected);assert.equal(await bound.step(),'done');bound.reset();
   }
  }finally{bound.finalize();}
 }finally{db?.close();await new Promise(r=>server.close(r));}
});
