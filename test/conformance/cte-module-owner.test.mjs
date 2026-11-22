import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

const native=JSON.parse(readFileSync(new URL('../../docs/research/cte-module-owner/native.json',import.meta.url)));
const {sql,cases,encodings}=JSON.parse(readFileSync(new URL('../../docs/research/cte-module-owner/native-admission.json',import.meta.url)));
function cell(v){if(v===null)return {type:'null'};if(typeof v==='bigint')return {type:'integer',value:String(v)};if(typeof v==='number'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type:'real',ieee754be:b.toString('hex')};}if(typeof v==='string')return {type:'text',utf8Hex:Buffer.from(v).toString('hex')};return {type:'blob',hex:Buffer.from(v).toString('hex')};}
const bag=rows=>rows.map(row=>JSON.stringify(row)).sort();

// Do not let cleanup replace a failed assertion or a step error.
async function using(body,cleanup){
 let failed=false;
 try{return await body();}
 catch(error){failed=true;throw error;}
 finally{
  try{cleanup();}catch(error){if(!failed)throw error;}
 }
}

async function withFixture(image,body){
 const bytes=readFileSync(new URL(`../fixtures/cte-module-owner/${image.file}`,import.meta.url));
 assert.equal(bytes.readUInt32BE(56),encodings.indexOf(image.encoding)+1);
 const previous=globalThis.fetch;
 globalThis.fetch=async()=>new Response(bytes);
 try{
  const db=await open('https://fixture.invalid/cte-module');
  await using(()=>body(db),()=>db.close());
 }finally{globalThis.fetch=previous;}
}

async function assertPrepareThrows(db,query,expected){
 let published;
 await using(()=>assert.throws(()=>{published=db.prepare(query).statement;},expected,query),
             ()=>published?.finalize());
}

function metadata(s){return Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i));}
async function readRows(s){
 const rows=[];
 let state;
 while((state=await s.step())==='row'){
  rows.push(Array.from({length:s.columnCount},(_,i)=>{
   const typed=cell(s.column(i));
   assert.equal(s.columnType(i),typed.type);
   return typed;
  }));
 }
 assert.equal(state,'done');
 return rows;
}

for(const image of native.encodings)test(`CTE module source identity ${image.encoding}`,async()=>{
 await withFixture(image,async db=>{
  for(const expected of image.cases){
   const s=db.prepare(expected.sql).statement;
   assert.ok(s);
   await using(async()=>{
    assert.deepEqual(metadata(s),expected.metadata,expected.sql);
    for(const run of expected.runs){
     if(run.bindings)run.bindings.forEach((v,i)=>s.bind(i+1,typeof v==='number'?BigInt(v):v));
     assert.deepEqual(await readRows(s),run.rows,expected.sql);
     s.reset();
    }
   },()=>s.finalize());
  }
  for(const name of ['missing','rowid']){
   await assertPrepareThrows(db,sql[name],{kind:'sqlite',code:cases[name].prepare,message:cases[name].message});
  }
  for(const name of ['derived','derivedGroup']){
   await assertPrepareThrows(db,sql[name],{
    kind:'unsupported',unsupportedClassification:'temporary',message:'this derived mixed-module source is not implemented',
   });
  }
  const s=db.prepare(sql.recursive).statement;
  assert.ok(s);
  await using(async()=>{
   assert.throws(()=>db.close(),{kind:'sqlite',code:cases.recursive.busy});
   assert.deepEqual(metadata(s),cases.recursive.metadata);
   for(let i=0;i<2;i++){
    assert.deepEqual(bag(await readRows(s)),bag(cases.recursive.rows),sql.recursive);
    s.reset();
   }
  },()=>s.finalize());
  const recovery=db.prepare('SELECT 1').statement;
  assert.ok(recovery);
  await using(async()=>assert.deepEqual(await readRows(recovery),[[{type:'integer',value:'1'}]]),()=>recovery.finalize());
 });
});

test('unexpected prepare success finalizes the published statement and reports the assertion',async()=>{
 await withFixture(native.encodings[0],async db=>{
  await assert.rejects(assertPrepareThrows(db,sql.recursive,{kind:'unsupported'}),{
   code:'ERR_ASSERTION',message:/Missing expected exception/,
  });
  // withFixture's ordinary close must succeed without another finalizer.
 });
});

test('fixture restores Fetch on BUSY close, without masking a body error',async()=>{
 const previous=globalThis.fetch;
 const primary=new Error('primary assertion');
 for(const bodyError of [undefined,primary]){
  let connection,live;
  try{
   await assert.rejects(withFixture(native.encodings[0],db=>{
    connection=db;
    live=db.prepare('SELECT 1').statement;
    assert.ok(live);
    if(bodyError)throw bodyError;
   }),err=>bodyError ? err===bodyError : err.kind==='sqlite'&&err.code===5);
   assert.equal(globalThis.fetch,previous);
  }finally{
   await using(()=>live?.finalize(),()=>connection?.close());
  }
 }
});
