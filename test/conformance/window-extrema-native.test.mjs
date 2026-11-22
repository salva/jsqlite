import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import http from 'node:http';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';
const oracleSets=[
 ['packed extrema',JSON.parse(fs.readFileSync('test/conformance/cases/window-extrema-native.json')),60],
 ['late sliding/following/EXCLUDE drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-late-drains-native.json')),3],
 ['whole-frame EXCLUDE drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-whole-exclude-native.json')),9],
 ['prefix EXCLUDE drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-prefix-exclude-native.json')),5],
 ['bounded ROWS EXCLUDE drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-bounded-exclude-native.json')),4],
 ['current-end NO OTHERS drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-current-no-others-native.json')),6],
 ['fixed-end ROWS suffix drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-suffix-no-others-native.json')),7],
 ['finite same-direction ROWS drains',JSON.parse(fs.readFileSync('test/conformance/cases/window-finite-no-others-native.json')),13]
];
function cell(stmt,i){
 const type=stmt.columnType(i),value=stmt.column(i);
 if(type==='null')return {type};
 if(type==='integer')return {type,value:String(value)};
 if(type==='real'){const bytes=Buffer.alloc(8);bytes.writeDoubleBE(value);return {type,ieee754be:bytes.toString('hex')}}
 return type==='blob'?{type,hex:Buffer.from(value).toString('hex')}:{type,value};
}
for(const [label,oracle,count] of oracleSets)for(const fixture of ['typed','typed-utf-16le','typed-utf-16be'])test(`${label} full typed metadata/native results ${fixture}`,async()=>{
 const bytes=fs.readFileSync(`test/fixtures/aggregate-window/${fixture}.db`);
 const cases=oracle.variants.filter(v=>v.fixture===fixture);
 assert.equal(cases.length,count);
 const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{
  db=await open(new Request(`http://127.0.0.1:${server.address().port}/fixture`));
  for(const c of cases){
   assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),c.fixtureSha256);
   const stmt=db.prepare(c.sql).statement;
   try{
    assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),c.columns,c.sql);
    for(const [run,expected] of c.runs.entries()){
     if(c.binds)stmt.bind(1,BigInt(c.binds[run]));
     const rows=[];
     const drain=async()=>{while(await stmt.step()==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>cell(stmt,i)))};
     if(c.errors?.[run]){
      let first;
      await assert.rejects(drain,error=>{first=error;return error.code===1&&error.message===c.errors[run]});
      await assert.rejects(()=>stmt.step(),error=>error===first);
      assert.deepEqual(rows,expected,c.sql);assert.equal(privateAccounting(stmt).ownedBytes,0);
      assert.throws(()=>stmt.reset(),error=>error===first);
     }else{
      await drain();assert.deepEqual(rows,expected,c.sql);
      assert.equal(privateAccounting(stmt).ownedBytes,0);stmt.reset();
     }
    }
   }finally{stmt.finalize()}
  }
 }finally{db?.closeDeferred();await new Promise(r=>server.close(r))}
});
