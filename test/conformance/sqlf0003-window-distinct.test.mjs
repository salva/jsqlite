import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from '../../src/index.ts';

// Original SQLF-0003 query0 and nearby result-owner boundaries. Supply the
// preserved original corpus (not a regenerated database) for this focused gate.
const corpus=process.env.SQLF0003_CORPUS;
assert.ok(corpus,'SQLF0003_CORPUS must name original final-seed42 directory');
const native=JSON.parse(fs.readFileSync(new URL('./sqlf0003-window-distinct-native.json',import.meta.url)));
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`SQLF0003 native result ownership ${encoding}`,async()=>{
 const previous=globalThis.fetch;let db;
 try{
  globalThis.fetch=async()=>new Response(fs.readFileSync(`${corpus}/${encoding}.db`));
  db=await open('https://sqlf.test/native-distinct');
  for(const {sql,metadata,rows} of native){const stmt=db.prepare(sql).statement;try{
   assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),metadata,sql);
   for(let cycle=0;cycle<3;cycle++){
    if(cycle)stmt.reset();const actual=[];
    while(await stmt.step()==='row')actual.push(Array.from({length:stmt.columnCount},(_,i)=>{
     const type=stmt.columnType(i),v=stmt.column(i);
     return {type,value:type==='blob'?Buffer.from(v).toString('hex'):v===null?null:String(v)};
    }));
    assert.deepEqual(actual,rows,sql);
   }
  }finally{stmt.finalize();}}
  const failed=db.prepare('SELECT DISTINCT rank() OVER () FROM t1').statement;
  try{
   await assert.rejects(()=>failed.step({maxWorkUnits:0}),/maxWorkUnits/);
   assert.throws(()=>failed.reset(),/maxWorkUnits/);
   assert.equal(await failed.step(),'row');assert.equal(failed.column(0),1n);
   assert.equal(await failed.step(),'done');
  }finally{failed.finalize();}
  const cancelled=db.prepare('SELECT DISTINCT rank() OVER () FROM t1').statement;
  const controller=new AbortController();controller.abort('distinct-stop');
  try{
   await assert.rejects(()=>cancelled.step({signal:controller.signal}),error=>error.kind==='cancelled');
   assert.throws(()=>cancelled.reset(),error=>error.kind==='cancelled');
   assert.equal(await cancelled.step(),'row');assert.equal(cancelled.column(0),1n);
   assert.equal(await cancelled.step(),'done');
  }finally{cancelled.finalize();}
 }finally{db?.close();globalThis.fetch=previous;}
});
const cases=[
 ['SELECT DISTINCT RANK() OVER () FROM t1',[[1n]]],
 ['SELECT ALL RANK() OVER () FROM t1',Array.from({length:12},()=>[1n])],
 ['SELECT DISTINCT RANK() OVER () FROM t1 LIMIT 1 OFFSET 1',[]],
 ['SELECT DISTINCT RANK() OVER () FROM t1 ORDER BY 1 DESC LIMIT 1',[[1n]]],
 ['SELECT DISTINCT RANK() OVER (), NULL FROM t1',[[1n,null]]],
 ['SELECT DISTINCT RANK() OVER () FROM t1 WHERE 0',[]],
 ['SELECT DISTINCT row_number() OVER () FROM t1',Array.from({length:12},(_,i)=>[BigInt(i+1)])],
];
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`SQLF0003 window result DISTINCT ${encoding}`,async()=>{
 const original=globalThis.fetch;const bytes=fs.readFileSync(`${corpus}/${encoding}.db`);
 globalThis.fetch=async()=>new Response(bytes);let db;
 try{db=await open('https://sqlf.test/original');for(const [sql,expected] of cases){const stmt=db.prepare(sql).statement;try{for(let run=0;run<2;run++){
 const rows=[];while(await stmt.step()==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>[stmt.columnType(i),stmt.column(i)]));
 assert.deepEqual(rows,expected.map(row=>row.map(v=>[v===null?'null':'integer',v])),sql);
 stmt.reset();
 }}finally{stmt.finalize();}}}finally{db?.close();globalThis.fetch=original;}
});
