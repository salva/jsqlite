import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Pinned public-C observations, SourceID checked by window-ownership-native.py.
const native=JSON.parse(fs.readFileSync(new URL('./window-ownership-native.json',import.meta.url)));
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
test('resolved window key identity and ordinary expression destinations',async()=>{
 for(const encoding of ['utf8','utf16le','utf16be']){
  const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
  const previous=globalThis.fetch;let db;
  try{
   globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/window-ownership');
   for(const {sql,metadata,rows} of native){let statement;
    try{
     statement=db.prepare(sql).statement;assert.ok(statement,sql);
     assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),metadata,sql);
     for(let cycle=0;cycle<3;cycle++){
      if(cycle)statement.reset();const actual=[];
      while(await statement.step()==='row')actual.push(Array.from({length:statement.columnCount},(_,i)=>({type:statement.columnType(i),value:statement.column(i)===null?null:String(statement.column(i))})));
      assert.deepEqual(actual,rows,`${encoding}: ${sql}`);
     }
    }finally{statement?.finalize();}
   }
   // Window children retain lazy CASE and first-error/reset/finalize ownership.
   const failing=db.prepare('SELECT a,(SELECT sum(abs(-9223372036854775808)) OVER () FROM t1 b WHERE b.a=t1.a) FROM t1 ORDER BY a').statement;
   try{
    for(let cycle=0;cycle<3;cycle++){
     if(cycle)assert.throws(()=>failing.reset(),{message:'integer overflow'});
     await assert.rejects(()=>failing.step(),{message:'integer overflow'});
    }
   }finally{assert.throws(()=>failing.finalize(),{message:'integer overflow'});}
   const control=db.prepare('SELECT 1').statement;
   try{assert.equal(await control.step(),'row');assert.equal(control.column(0),1n);}finally{control.finalize();}
  }finally{db?.close();globalThis.fetch=previous;}
 }
});
