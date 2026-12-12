import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixture=name=>readFileSync(new URL(`./cases/json-using-positioned/${name}`,import.meta.url));
const cases=fixture('cases.sql').toString().trim().split('\n');
// SQLite 3.53.4 release oracle, with ENABLE_COLUMN_METADATA. Both engines
// read these same images; preserve ordinal metadata and SQL value types.
const expected=fixture('native.jsonl').toString().trim().split('\n').map(line=>JSON.parse(line));
const error=e=>[e.code??e.kind,e.message];
const columns=st=>Array.from({length:st.columnCount},(_,i)=>{
 const m=st.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];
});
async function rows(st,out){
 out.rows=[];
 try{
  while(await st.step()==='row')out.rows.push(Array.from({length:st.columnCount},(_,i)=>{
   const v=st.column(i);return [st.columnType(i),typeof v==='bigint'?String(v):v];
  }));
  out.step='done';
 }catch(e){out.step=error(e);}
 assert.equal(privateAccounting(st).openCursors,0);
}
const inventoryCases=fixture('prefix-and-inventory.sql').toString().trim().split('\n');
const inventoryExpected=fixture('prefix-and-inventory.jsonl').toString().trim().split('\n').map(line=>JSON.parse(line));
for(const enc of ['UTF-8','UTF-16le','UTF-16be'])test(`JSON USING constraint inventory and prefix dispatch ${enc}`,async t=>{
 t.mock.method(globalThis,'fetch',async()=>new Response(fixture(`${enc}-inventory.db`)));
 const db=await open('https://fixture.invalid/p.db');
 try{
  for(const [index,sql] of inventoryCases.entries()){
   const st=db.prepare(sql).statement;
   const out={enc,case:index,meta:columns(st)};
   try{
    await rows(st,out);
    // Silent valid empty-prefix executions must not select the same
    // automatic-index route as the fixed-input early Filter controls.
    if(index>=8&&index<=14)assert.equal(privateAccounting(st).planKind==='automatic-index',index>=13,sql);
   }finally{try{st.finalize();out.finalize=0;}catch(e){out.finalize=e.code??e.kind;}}
   assert.deepEqual(out,inventoryExpected.find(e=>e.enc===enc&&e.case===index),sql);
  }
 }finally{db.close();}
});

for(const [i,enc] of ['UTF-8','UTF-16le','UTF-16be'].entries())for(const variant of ['malformed','valid'])test(`positioned JSON USING ${enc} ${variant}`,async t=>{
 const bytes=fixture(`${enc}-${variant}.db`);
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/p.db');
 try{
  for(const [index,sql] of cases.entries()){
   const out={enc,variant,case:index};let st;
   try{st=db.prepare(sql).statement;}catch(e){out.prepare=error(e);}
   if(st){
    out.meta=columns(st);
    try{await rows(st,out);}finally{try{st.finalize();out.finalize=0;}catch(e){out.finalize=e.code??e.kind;}}
   }
   assert.deepEqual(out,expected.find(e=>e.enc===enc&&e.variant===variant&&e.case===index),sql);
  }
  if(variant==='malformed'){
   const st=db.prepare(cases[0].replace('SELECT n,json FROM p','SELECT n,CASE WHEN n=2 THEN ?1 ELSE json END AS json FROM p')).statement;
   try{
    st.bind(1,'other');
    await assert.rejects(st.step(),{code:1,message:'malformed JSON'});
    assert.equal(privateAccounting(st).openCursors,0);
    assert.throws(()=>st.reset(),{code:1,message:'malformed JSON'});
    st.bind(1,'[33]');const out={};await rows(st,out);
    const valid=expected.find(e=>e.enc===enc&&e.variant==='valid'&&e.case===0);
    assert.deepEqual(out,{rows:valid.rows,step:valid.step});
   }finally{st.finalize();}
  }
 }finally{db.close();}
});
