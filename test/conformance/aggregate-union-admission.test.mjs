import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

const oracle=JSON.parse(fs.readFileSync(new URL('./aggregate-union-admission.native.json',import.meta.url)));
const metadataKeys=['name','declaredType','database','table','origin'];
const normalizeError=e=>[e.extendedCode,e.message];
for(const [encoding,imageSha256] of Object.entries(oracle.images)){
 for(const {label,sql,prepare,metadata,cycles,error} of oracle.cases)test(`${label} (${encoding})`,async()=>{
  const bytes=fs.readFileSync(new URL(`../fixtures/generations/${oracle.generation}/generated/subquery-${encoding}.db`,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),imageSha256);
  const fetch=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/aggregate-union-admission');}finally{globalThis.fetch=fetch;}
  try{
   if(prepare){
    assert.throws(()=>db.prepare(sql),e=>{
     if(e.kind==='sqlite'&&e.code===prepare&&JSON.stringify(normalizeError(e))===JSON.stringify(error))return true;
     throw e;
    });
    return;
   }
   const stmt=db.prepare(sql).statement;
   try{
    assert.equal(stmt.columnCount,1);
    assert.deepEqual(metadataKeys.map(k=>stmt.columnMetadata(0)[k]),metadata);
    for(const expected of cycles){
     expected.binds.forEach((value,i)=>stmt.bind(i+1,value));
     for(const [kind,value] of expected.rows){
      assert.equal(await stmt.step(),'row');
      assert.deepEqual([stmt.columnType(0),stmt.column(0)],[kind,BigInt(value)]);
     }
     if(expected.step===1){
      let sticky;
      await assert.rejects(()=>stmt.step(),e=>{
       assert.equal(e.kind,'sqlite');assert.equal(e.code,expected.step);assert.deepEqual(normalizeError(e),expected.error);sticky=e;return true;
      });
      assert.throws(()=>stmt.reset(),e=>e===sticky&&e.code===expected.reset);
     }else{
      if(!expected.early||expected.step===101)assert.equal(await stmt.step(),'done');
      else assert.equal(expected.step,100);
      assert.equal(expected.reset,0);
      stmt.reset();
     }
    }
   }finally{stmt.finalize();}
  }finally{db.close();}
 });
}
