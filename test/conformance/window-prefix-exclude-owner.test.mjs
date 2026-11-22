import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {compileWindowSelectLowering} from '../../src/internal/vdbe.ts';
import {open} from '../../src/index.ts';
import {EphemeralIndexCursor} from '../../src/internal/private-state.ts';
import {VdbeHostAdmission} from '../../src/internal/vdbe-host-admission.ts';
import {privateAccounting} from './public-api-adapter.mjs';
import http from 'node:http';
import fs from 'node:fs';

const table={kind:'table',name:'t',tableName:'t',rootPage:2,sql:'',columns:[{name:'i',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[],nRowLogEst:200};
const schema={tables:new Map([['t',table]])};
for(const exclusion of ['', ' EXCLUDE NO OTHERS'])test(`prefix ROWS application: ${exclusion||'implicit'}`,()=>{
 const sql=`SELECT i,sum(i) OVER (ORDER BY i ROWS UNBOUNDED PRECEDING${exclusion}) FROM t ORDER BY i`;
 const {program:{ops}}=compileWindowSelectLowering(expandAndResolveSelect(parseSql(sql).statement,schema),'utf-8',{encoding:'utf-8'});
 if(!exclusion){
  assert.ok(ops.some(op=>op.code==='AggValue'&&op.name==='sum'));
  assert.ok(ops.some(op=>op.code==='EphemeralDelete'));
  return;
 }
 const application=ops.filter(op=>op.code==='OpenDup').at(-1).p1;
 const seeks=ops.flatMap((op,pc)=>op.code==='EphemeralSeekRowid'&&op.p1===application?[pc]:[]);
 assert.equal(seeks.length,2,'normal and EOF sites both apply the inclusive prefix');
 for(const seek of seeks){
  const rowid=ops[seek+1],end=ops[seek+2],final=ops[ops[seek].jump];
  assert.equal(rowid.code,'EphemeralRowid');assert.equal(rowid.p1,application);
  assert.equal(end.code,'IfRegisterGt');assert.equal(end.left,rowid.p2);
  assert.equal(end.jump,ops[seek].jump,'beyond end and empty seek converge on finalization');
  assert.ok(ops.slice(0,seek).some(op=>op.code==='EphemeralRowid'&&op.p1!==application&&op.p2===end.right));
  const step=ops.slice(seek+3,end.jump).find(op=>op.code==='AggStep');
  assert.equal(final.code,'AggFinal');assert.equal(final.p1,step.p2);
  assert.deepEqual(ops[end.jump-1],{code:'EphemeralNext',p1:application,p2:seek+1});
  assert.equal(ops[end.jump+1].code,'Copy');
  assert.equal(ops[end.jump+1].p1,final.p1);
  const ready=ops.findIndex((op,pc)=>pc>end.jump+1&&op.code==='Yield');
  assert.equal(ops[ready-1].code,'Integer');assert.equal(ops[ready-1].p1,1n);
 }
 assert.ok(!ops.some(op=>op.code==='AggValue'||op.code==='EphemeralDelete'));
});

for(const [label,frame,results,rowids,nexts,lastResult,key='i',deletesExpected,partition=''] of [
 ['prefix','ROWS UNBOUNDED PRECEDING EXCLUDE NO OTHERS',[1n,3n,6n],[1n,1n,1n],6,3n],
 ['bounded','ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING EXCLUDE CURRENT ROW',[2n,4n,2n],[1n,1n,2n],7,null],
 ['bounded current-end','ROWS BETWEEN 1 PRECEDING AND CURRENT ROW EXCLUDE NO OTHERS',[1n,3n,5n],[1n,1n,2n],5,3n,'i',1],
 ['bounded following-end','ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING EXCLUDE NO OTHERS',[3n,6n,5n],[1n,1n,2n],7,3n,'i',1],
 ['partitioned following-end','ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING EXCLUDE NO OTHERS',[3n,3n,3n],[1n,1n,1n],5,3n,'i',0,'PARTITION BY i>2 '],
 ['current peer','GROUPS BETWEEN CURRENT ROW AND CURRENT ROW EXCLUDE NO OTHERS',[3n,3n,3n],[1n,1n,3n],5,3n,'i>2',2],
 ['current suffix','ROWS BETWEEN CURRENT ROW AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS',[6n,5n,3n],[1n,2n,3n],6,3n,'i',2],
 ['preceding suffix','ROWS BETWEEN 1 PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS',[6n,6n,5n],[1n,1n,2n],8,3n,'i',1],
 ['finite following','ROWS BETWEEN 1 FOLLOWING AND 2 FOLLOWING EXCLUDE NO OTHERS',[5n,3n,null],[2n,3n,4n],3,null,'i',3],
 ['finite preceding','ROWS BETWEEN 2 PRECEDING AND 1 PRECEDING EXCLUDE NO OTHERS',[null,1n,3n],[1n,1n,1n],3,null,'i',0],
])test(`${label} retains its application position across a host task and releases on interruption`,async()=>{
 const bytes=fs.readFileSync(new URL('../fixtures/aggregate-window/typed.db',import.meta.url));
 const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const seek=EphemeralIndexCursor.prototype.seekRowid,next=EphemeralIndexCursor.prototype.next,del=EphemeralIndexCursor.prototype.deleteCurrent;
 const host=VdbeHostAdmission.prototype.checkpoint;
 let db,stmt,application,seeks=[],advances=0,deletes=0,inside=false,gate,chargeSeek=false;
 EphemeralIndexCursor.prototype.deleteCurrent=async function(...args){await del.apply(this,args);deletes++;};
 VdbeHostAdmission.prototype.checkpoint=function(){
  if(inside&&gate){const {entered,pending}=gate;gate=undefined;entered();return pending;}
  return host.call(this);
 };
 EphemeralIndexCursor.prototype.seekRowid=async function(rowid,control){
  application??=this;
  if(this!==application)return seek.call(this,rowid,control);
  seeks.push(rowid);
  inside=true;
  try{
   // Force an admission boundary within the real, interruptible cursor seek.
   return await seek.call(this,rowid,{...control,checkpoint:units=>control.checkpoint(chargeSeek&&units>0?100000:gate?256:units)});
  }finally{inside=false;}
 };
 EphemeralIndexCursor.prototype.next=function(){if(this===application)advances++;return next.call(this);};
 const arm=()=>{
  let entered,release;
  const reached=new Promise(r=>{entered=r;});
  const pending=new Promise(r=>{release=r;});
  gate={entered,pending};return {reached,release};
 };
 const released=()=>{const a=privateAccounting(stmt);assert.equal(a.ownedBytes,0);assert.equal(a.openCursors,0);assert.equal(a.chargedBytes,a.refundedBytes);};
 try{
  db=await open(new Request(`http://127.0.0.1:${server.address().port}/fixture`));
  stmt=db.prepare(`SELECT i,sum(i) OVER (${partition}ORDER BY ${key} ${frame}) FROM t WHERE i>?1 ORDER BY ${key}`).statement;
  stmt.bind(1,0n);
  const first=arm(), step=stmt.step();
  try{
   await Promise.race([first.reached,step.then(()=>assert.fail('row preceded application suspension'))]);
   assert.deepEqual(seeks,rowids.slice(0,1));assert.equal(advances,0);assert.ok(privateAccounting(stmt).ownedBytes>0);
  }finally{first.release();}
  assert.equal(await step,'row');assert.equal(stmt.column(1),results[0]);
  for(const expected of results.slice(1)){assert.equal(await stmt.step(),'row');assert.equal(stmt.column(1),expected);}
  assert.deepEqual([seeks,advances],[rowids,nexts]);
  if(deletesExpected!==undefined&&label!=='finite following')assert.equal(deletes,deletesExpected);
  assert.equal(await stmt.step(),'done');released();
  if(label==='finite following')assert.equal(deletes,deletesExpected,'last returned row retires on resumption');
  stmt.reset();stmt.bind(1,1n);application=undefined;seeks=[];advances=0;
  const controller=new AbortController(), interrupted=arm();
  const pending=stmt.step({signal:controller.signal});
  let saved;
  const rejected=assert.rejects(pending,e=>{saved=e;return e.kind==='cancelled';});
  try{
   await Promise.race([interrupted.reached,rejected.then(()=>assert.fail('cancel preceded application suspension'))]);
   controller.abort();
  }finally{interrupted.release();}
  await rejected;await assert.rejects(stmt.step(),e=>e===saved);
  assert.deepEqual([seeks,advances],[rowids.slice(0,1),0]);released();assert.throws(()=>stmt.reset(),e=>e===saved);
  if(label==='current suffix'||label.startsWith('finite ')){
   // Exhaust the real VM work limit on a visited application-seek record,
   // not in the sorter. The injected charge is not a natural SQL threshold.
   application=undefined;seeks=[];advances=0;chargeSeek=true;
   await assert.rejects(stmt.step({maxWorkUnits:5000}),e=>{saved=e;return e.kind==='limit'&&e.message==='statement exceeds maxWorkUnits';});
   chargeSeek=false;
   assert.deepEqual([seeks,advances],[rowids.slice(0,1),0]);released();
   await assert.rejects(stmt.step(),e=>e===saved);assert.throws(()=>stmt.reset(),e=>e===saved);
  }
  if(label.startsWith('finite ')){
   // Advance the execution clock only after the real seek suspends.
   application=undefined;seeks=[];advances=0;
   const now=Date.now, deadline=arm();let elapsed=0;
   Date.now=()=>now()+elapsed;
   try{
    const timed=assert.rejects(stmt.step({timeoutMs:60_000}),e=>{saved=e;return e.kind==='timeout';});
    try{
     await Promise.race([deadline.reached,timed.then(()=>assert.fail('timeout preceded application suspension'))]);
     elapsed=60_000;
    }finally{deadline.release();}
    await timed;
   }finally{Date.now=now;}
   assert.deepEqual([seeks,advances],[rowids.slice(0,1),0]);released();
   await assert.rejects(stmt.step(),e=>e===saved);assert.throws(()=>stmt.reset(),e=>e===saved);
  }
  stmt.bind(1,2n);assert.equal(await stmt.step(),'row');assert.equal(stmt.column(1),lastResult);
  stmt.finalize();released();stmt=undefined;
 }finally{
  VdbeHostAdmission.prototype.checkpoint=host;EphemeralIndexCursor.prototype.seekRowid=seek;EphemeralIndexCursor.prototype.next=next;EphemeralIndexCursor.prototype.deleteCurrent=del;
  try{stmt?.finalize();}finally{db?.closeDeferred();await new Promise(r=>server.close(r));}
 }
});

for(const [label,frame,expected] of [
 ['suffix','1 PRECEDING AND UNBOUNDED FOLLOWING',5n],
 ['finite preceding','2 PRECEDING AND 1 PRECEDING',3n],
 ['finite following','1 FOLLOWING AND 2 FOLLOWING',null],
])test(`${label} cache is cleared before the outer sorter publishes a row`,async()=>{
 const bytes=fs.readFileSync(new URL('../fixtures/aggregate-window/typed.db',import.meta.url));
 const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const seek=EphemeralIndexCursor.prototype.seekRowid;
 let db,stmt,application;
 EphemeralIndexCursor.prototype.seekRowid=function(...args){application=this;return seek.apply(this,args);};
 try{
  db=await open(new Request(`http://127.0.0.1:${server.address().port}/fixture`));
  stmt=db.prepare(`SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN ${frame} EXCLUDE NO OTHERS) FROM t ORDER BY i DESC`).statement;
  assert.equal(await stmt.step(),'row');
  assert.deepEqual([stmt.column(0),stmt.column(1)],[3n,expected]);
  assert.ok(privateAccounting(stmt).openCursors>0,'the outer destination still owns live state');
  assert.equal(application.size,0,'the shared frame cache no longer owns any rows');
  stmt.finalize();
  const a=privateAccounting(stmt);
  assert.deepEqual([a.ownedBytes,a.openCursors,a.chargedBytes-a.refundedBytes],[0,0,0]);
  stmt=undefined;
 }finally{
  EphemeralIndexCursor.prototype.seekRowid=seek;
  try{stmt?.finalize();}finally{db?.closeDeferred();await new Promise(r=>server.close(r));}
 }
});
