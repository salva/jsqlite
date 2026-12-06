import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';

// Independently captured pinned native snapshots, supplied by the producer.
// No fallback to a host SQLite or TS-created oracle.
const root=process.env.COMMON_CHECKPOINT_OUTPUT;
assert.ok(root,'COMMON_CHECKPOINT_OUTPUT must name fresh pinned capture output');
const native=JSON.parse(readFileSync(resolve(root,'native.json')));
// Indices refer to the pinned capture inventory: witness, different outer
// ORDER, bounded NULLS FIRST, nonmatching prefix, and synthetic set ORDER.
const sortCounts=new Map([[26,2],[29,3],[30,2],[31,3],[33,2]]);
for(const image of native.encodings)test(`retained ORDER/LIMIT aggregate ${image.encoding}`,async()=>{
 const bytes=readFileSync(image.file);
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
 const storage=ImmutableStorage.open(bytes),graph=loadSchemaGraph({[storageOwner]:storage}),btree=btreeFromStorage(storage);
 try{
  db=await open('https://fixture.invalid/derived-aggregate');
  for(const c of image.cases){
   if(c.prepare!==0){assert.throws(()=>db.prepare(c.sql).statement.finalize(),e=>e.code===c.prepare&&e.message===c.error,c.sql);continue;}
   const expectedSorts=sortCounts.get(image.cases.indexOf(c));
   if(expectedSorts!==undefined){
    const {ops}=compileSelect(parseSql(c.sql).statement,graph,btree,btree.encoding,100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
    const sorts=ops.filter(op=>op.code==='SorterOpen');
    assert.equal(sorts.length,expectedSorts,c.sql);
    for(const sort of sorts)assert.ok(ops.some(op=>op.code==='SorterSort'&&op.p1===sort.p1),c.sql);
   }
   const s=db.prepare(c.sql).statement;
   let terminalError;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),c.metadata,c.sql);
    for(const run of c.runs){const rows=[];let error;
     try{while(await s.step()==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>cell(s.column(i))));}catch(e){error=e;}
     terminalError=error;
     assert.deepEqual(rows,run.rows,c.sql);
     if(run.end===101){assert.equal(error,undefined,c.sql);assert.equal(run.reset,0,c.sql);assert.equal(s.reset(),undefined,c.sql);}
     else{assert.equal(error?.code,run.end,c.sql);assert.equal(error?.message,run.error,c.sql);assert.throws(()=>s.reset(),e=>e===error&&e.code===run.reset,c.sql);}
    }
   }finally{
    if(c.finalize===0)assert.equal(s.finalize(),undefined,c.sql);
    else assert.throws(()=>s.finalize(),e=>e===terminalError&&e.code===c.finalize,c.sql);
   }
  }
 }finally{db?.close();globalThis.fetch=old;}
});

function cell(v){if(v===null)return {type:'null'};if(typeof v==='bigint')return {type:'integer',value:String(v)};if(typeof v==='number'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type:'real',ieee754be:b.toString('hex')};}if(typeof v==='string')return {type:'text',utf8Hex:Buffer.from(v).toString('hex')};return {type:'blob',hex:Buffer.from(v).toString('hex')}}
