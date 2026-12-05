import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {open} from '../../src/index.ts';
import {parseSql,valuesHasLocalWindow,preparedValuesSpans} from '../../src/internal/parse.ts';
import {openBtreeDatabase} from '../../src/internal/btree.ts';
import {sourceFreeSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';

const cases=JSON.parse(readFileSync(new URL('./values-window-order-native.json',import.meta.url)));
const errorPair=e=>[e.code??null,e.message];
function rc(fn){try{fn();return 'ok'}catch(e){return errorPair(e)}}
async function execute(db,sql,binds){
 let st;try{st=db.prepare(sql).statement}catch(e){return {prepare:errorPair(e)}}
 const m=st.columnMetadata(0),out={metadata:[m.name,m.declaredType],slots:Array.from({length:st.parameterCount},(_,i)=>st.parameterName(i+1)),cycles:[]};
 for(const b of binds){
  for(const [i,v] of Object.entries(b))st.bind(Number(i),BigInt(v));
  const rows=[];let end;
  try{while((end=await st.step())==='row'){
   if(rows.length>=12)throw new Error('row cap');
   rows.push([st.columnType(0),String(st.column(0))]);
  }}catch(e){end=errorPair(e)}
  out.cycles.push([rows,end,rc(()=>st.reset())]);
 }
 out.finalize=rc(()=>st.finalize());return out;
}

for(const enc of ['UTF-8','UTF-16le','UTF-16be'])test(`${enc}: general multiSelect executes written VALUES ELists`,async t=>{
 const image=readFileSync(new URL(`../fixtures/sqlf0004/${enc}.db`,import.meta.url));
 t.mock.method(globalThis,'fetch',async()=>new Response(image));
 const db=await open('https://finite-values.invalid/probe.db');
 try{
  for(const {sql,binds,expected} of cases){
   assert.deepEqual(await execute(db,sql,binds),expected,sql);
   const recovery=db.prepare('SELECT 42').statement;
   try{assert.equal(await recovery.step(),'row');assert.equal(recovery.column(0),42n);}finally{recovery.finalize();}
  }
  const st=db.prepare('VALUES(7),(row_number() OVER ()),(8)').statement;
  try{
   const pending=st.step();
   try{await assert.rejects(async()=>st.step(),e=>e.kind==='misuse');}
   finally{assert.equal(await pending,'row');}
   assert.equal(st.column(0),7n);
   const signal=AbortSignal.abort('stop between VALUES arms');
   let first;await assert.rejects(st.step({signal}),e=>(first=e,e.kind==='cancelled'));
   await assert.rejects(st.step(),e=>e===first);
   assert.throws(()=>st.reset(),e=>e===first);
   assert.equal(await st.step(),'row');assert.equal(st.column(0),7n);
   assert.equal(await st.step(),'row');assert.equal(st.column(0),1n);
   assert.equal(await st.step(),'row');assert.equal(st.column(0),8n);
   assert.equal(await st.step(),'done');
  }finally{st.finalize();}
  for(const [options,kind] of [[{maxWorkUnits:0},'limit'],[{timeoutMs:0},'timeout']]){
   const bounded=db.prepare('VALUES(7),(row_number() OVER ()),(8)').statement;
   try{
    assert.equal(await bounded.step(),'row');
    let first;await assert.rejects(bounded.step(options),e=>(first=e,e.kind===kind));
    assert.throws(()=>bounded.reset(),e=>e===first);
    assert.equal(await bounded.step(),'row');assert.equal(bounded.column(0),7n);
   }finally{bounded.finalize();}
  }
  const bt=openBtreeDatabase(image),schema=sourceFreeSchemaGraph(db);
  for(const sql of ['SELECT (VALUES(CAST(7 AS INTEGER)),(row_number() OVER ())) AS v','SELECT (VALUES(row_number() OVER ()),(CAST(7 AS INTEGER))) AS v']){
   const select=parseSql(sql).statement;
   const {ops}=compileSelect(select,schema,bt,bt.encoding,10000,10000000,16777216,{maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456},false);
   // Both executable arms are compiled; the bound guards later execution.
   assert.equal(ops.filter(op=>op.code==='Cast').length,1);
   assert.ok(ops.some(op=>op.code==='AggStep'));
   assert.ok(ops.some((op,i)=>op.code==='IfNot'&&op.p2>i));
  }
 }finally{db.close();}
});

test('generated VALUES retains written rows and detects only local windows',()=>{
 const node=parseSql('VALUES(3),(4),(row_number() OVER ()),(7),(8)').statement;
 assert.equal(valuesHasLocalWindow(node),true);
 assert.equal(node.arms[0].valuesRows.length,5);
 assert.deepEqual(preparedValuesSpans(node.arms[0]),[{start:0,end:2},{start:2,end:3},{start:3,end:5}]);
 assert.equal(valuesHasLocalWindow(parseSql('VALUES(3),((SELECT row_number() OVER ()))').statement),false);
});
