import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {cases} from './nested-distinct-offset-cases.mjs';

const fixtures=new URL('../fixtures/',import.meta.url);
const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',fixtures)));
const fields=['name','declaredType','database','table','origin'];
function error(e){
 assert.equal(e.kind,'sqlite');
 return [e.code,e.extendedCode,e.message];
}
function cell(value){
 if(value===null)return {type:'null'};
 assert.equal(typeof value,'bigint');
 return {type:'integer',value:String(value)};
}
async function capture(db,{name,sql,bindings,rebind}){
 let s;
 try{s=db.prepare(sql).statement}catch(e){return {name,prepare:error(e)}}
 const metadata=()=>Array.from({length:s.columnCount},(_,i)=>fields.map(k=>s.columnMetadata(i)[k]??null));
 const bind=values=>values.forEach((v,i)=>s.bind(i+1,BigInt(v)));
 let finalized=false;
 try{
  bind(bindings);
  const columns=metadata(),runs=[];
  for(let i=0;i<(rebind?3:2);i++){
   if(i===2)bind(rebind);
   const run={rows:[]};let saved;
   try{
    let state;
    while((state=await s.step())==='row')run.rows.push(Array.from({length:s.columnCount},(_,j)=>cell(s.column(j))));
    assert.equal(state,'done');
    run.step='done';
   }catch(e){saved=e;run.step=error(e)}
   if(i===0||(i===1&&rebind)){
    try{s.reset();assert.equal(saved,undefined,sql);run.reset='ok'}
    catch(e){assert.strictEqual(e,saved,sql);run.reset=error(e)}
    assert.deepEqual(metadata(),columns,sql);
   }
   runs.push(run);
  }
  let finalize='ok';
  finalized=true;
  try{s.finalize()}catch(e){finalize=error(e)}
  return {name,columns,runs,finalize};
 }finally{if(!finalized)try{s.finalize()}catch{/* preserve assertion */}}
}

for(const [encoding,suffix,header] of [['UTF-8','',1],['UTF-16LE','-utf16le',2],['UTF-16BE','-utf16be',3]]){
 test(`nested DISTINCT OFFSET public lifecycle (${encoding})`,async t=>{
  const library=process.env.SQLF_NATIVE_LIBRARY;
  assert.ok(library,'SQLF_NATIVE_LIBRARY must name the pinned development oracle');
  const path=fileURLToPath(new URL(`generations/${generationId}/generated/storage-p4096${suffix}.db`,fixtures));
  const bytes=readFileSync(path);
  assert.equal(bytes.readUInt32BE(56),header);
  const native=JSON.parse(execFileSync('python3',['-B',fileURLToPath(new URL('./nested-distinct-offset-native.py',import.meta.url)),library,path],{input:JSON.stringify(cases),encoding:'utf8'}));
  assert.equal(native.length,cases.length);
  // Ensure the oracle actually reaches the assigned error, not a prepare failure.
  for(const name of ['exact','scalar-recover','scalar-set-recover']){
   assert.deepEqual(native.find(c=>c.name===name).runs[0].step,[1,1,'integer overflow']);
  }
  t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
  const db=await open('https://fixture.invalid/nested-distinct-offset.db');
  try{
   for(const [i,c] of cases.entries()) assert.deepEqual(await capture(db,c),native[i],`${c.name}: ${c.sql}`);
  }finally{db.closeDeferred()}
 });
}

test('nested DISTINCT OFFSET jumps over delivery, not EList',async t=>{
 const bytes=readFileSync(new URL(`generations/${generationId}/generated/storage-p4096.db`,fixtures));
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/nested-distinct-offset.db');
 let program;
 const finish=SelectProgramBuilder.prototype.finish;
 t.mock.method(SelectProgramBuilder.prototype,'finish',function(...args){return program=finish.apply(this,args)});
 try{
  const tail='abs(?1) WHERE ?4 LIMIT ?2 OFFSET ?3';
  for(const dest of ['mem','set','exists','ordinary-mem','ordinary-set']){
   const ordinary=dest.startsWith('ordinary-');
   const body=`SELECT ${ordinary?'':'DISTINCT '}${tail}`;
   const expr=dest.endsWith('set')?`7 IN (${body})`:dest==='exists'?`EXISTS(${body})`:`(${body})`;
   const {statement}=db.prepare(`SELECT ${expr} AS retained`);
   try{
    const ops=program;
    const offset=ops.findIndex(op=>op.code==='IfPos');
    const where=ops.findLastIndex((op,i)=>i<offset&&op.code==='IfNot');
    const project=ops.findIndex(op=>op.code==='Function'&&op.name==='abs');
    const publish=ops[offset+1];
    assert.ok(where>=0&&offset>where);
    assert.equal(ops[where].p2,ops[offset].p2);
    if(ordinary){
     assert.ok(project>=0);
     // Ordinary paths may lay out EList out of line. The skip target,
     // rather than the instruction address alone, defines demand.
     if(project>offset)assert.ok(project<ops[offset].p2);
     else assert.equal(ops[offset+1].code,'Goto');
     continue;
    }
    if(dest==='exists'){
     assert.equal(project,-1);
     assert.equal(publish.code,'Integer');
     assert.equal(publish.p1,1n);
    }else{
     assert.ok(where<project&&project<offset);
     assert.equal(ops[project].p2,publish.p1);
     if(dest==='mem'){
      assert.equal(publish.code,'Copy');
      assert.notEqual(publish.p1,publish.p2);
      assert.ok(ops.slice(0,where).some(op=>op.code==='Null'&&op.p2===publish.p2));
     }else{
      assert.equal(publish.code,'MakeRecord');
      assert.equal(ops[offset+2].code,'IdxInsert');
      assert.ok(offset+2<ops[offset].p2);
      assert.ok(ops.slice(ops[offset].p2).some(op=>op.code==='InSet'));
     }
    }
    assert.ok(offset+1<ops[offset].p2);
   }finally{statement.finalize()}
  }
 }finally{db.closeDeferred()}
});
