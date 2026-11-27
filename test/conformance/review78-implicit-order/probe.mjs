import assert from 'node:assert/strict';
import fs from 'node:fs';

import {createHash} from 'node:crypto';
import {open} from '../../../dist/index.js';
import {parseSql} from '../../../dist/internal/parse.js';
import {btreeFromStorage} from '../../../dist/internal/btree.js';
import {loadSchemaGraph} from '../../../dist/internal/schema.js';
import {ImmutableStorage,storageOwner} from '../../../dist/internal/storage.js';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../../dist/internal/vdbe.js';
import {compileSelect} from '../../../dist/internal/select-compiler.js';
const path=n=>new URL(n,import.meta.url), read=n=>JSON.parse(fs.readFileSync(path(n)));
const fixture=fs.readFileSync(path('../review77-agginfo/physical.db')), native=read('native.json');
const storage=ImmutableStorage.open(fixture), graph=loadSchemaGraph({[storageOwner]:storage});
assert.equal(createHash('sha256').update(fixture).digest('hex'), '609afc43b3f0a602301333c57f594f42e404e4731ef551da9b9f8807e4e6539b');
const error=(e,phase)=>({phase,kind:e.kind,code:e.code,extendedCode:e.extendedCode,message:e.message});
const cell=(s,i)=>{const type=s.columnType(i), v=s.column(i);if(type==='real'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type,ieee754be:b.toString('hex')}} if(type==='integer')return {type,value:String(v)};if(type==='text')return {type,utf8Hex:Buffer.from(v).toString('hex')};assert.equal(type,'null');return {type}};
const drain=async s=>{const rows=[];try{let rc;while((rc=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>cell(s,i)));assert.equal(rc,'done');return {kind:'done',rows}}catch(e){return {kind:'error',partialRows:rows,error:error(e,'step')}}};
const command=(f,phase)=>{try{f();return 0}catch(e){return error(e,phase)}};
const noKind=({kind,...rest})=>rest;
const normalize=run=>{
 if(run.kind!=='error')return run;
 assert.equal(run.error.kind,'sqlite');
 return {...run,error:noKind(run.error)};
};
const unique=xs=>[...new Set(xs)];
for(const [id,sql] of Object.entries(read('cases.json'))){
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(fixture);
 let c;
 try {c=await open('https://example.invalid/physical.db');} finally {globalThis.fetch=fetch;}
 const n=native[id];
 if(n.prepare){
  assert.throws(()=>c.prepare(sql),e=>{assert.deepEqual(noKind(error(e,'prepare')),n.prepare);return e.kind==='sqlite';});
  assert.equal(command(()=>c.close(),'close'),0);
  console.log(id, "prepare diagnostic agrees");continue;
 }
 const s=c.prepare(sql).statement;
 assert.ok(s);
 assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),n.columns);
 assert.deepEqual(Array.from({length:s.parameterCount},(_,i)=>s.parameterName(i+1)),n.parameters);
 const binding=id.endsWith('param')||id==='same-numbered';
 if(binding){s.bind(1,2n);s.bind(2,3n);}
 const first=await drain(s), reset=command(()=>s.reset(),'reset');
 if(binding){s.bind(1,4n);s.bind(2,1n);}
 const second=await drain(s),finalize=command(()=>s.finalize(),'finalize');
 assert.equal(command(()=>c.close(),'close'),0);
 assert.deepEqual(normalize(first),n.first);
 assert.deepEqual(normalize(second),n.second);
 for(const [phase,actual] of Object.entries({reset,finalize})){
  if(n[phase]===0)assert.equal(actual,0);
  else {
   const diagnostic=(phase==='reset'?n.first:n.second).error;
   assert.deepEqual(actual,{phase,kind:'sqlite',code:n[phase],extendedCode:diagnostic.extendedCode,message:diagnostic.message});
  }
 }

 const ops=compileSelect(parseSql(sql).statement,graph,btreeFromStorage(storage),'utf8',100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
 // A bare ORDER capture belongs to each implicit group, not statement Once.
 const retainedOrder=/^corr-(local|mixed|outer-alone|explicit)-(set|exists)$/.exec(id);
 if(retainedOrder){
  const [,key,dest]=retainedOrder;
  const step=ops.findIndex(op=>op.code==='AggStep'), finish=ops.findIndex(op=>op.code==='AggFinal');
  assert.ok(step>=0&&finish>step,id);
  const capture=dest==='set'&&(key==='local'||key==='mixed');
  const between=ops.slice(step+1,finish);
  assert.equal(between.some(op=>op.code==='Copy'),capture,id);
  assert.ok(between.every(op=>op.code!=='Once'&&op.code!=='Column'),id);
  if(capture){
   const guard=between.find(op=>op.code==='IfNot'&&op.whenTrue);
   assert.ok(guard&&ops.slice(0,step).some(op=>op.code==='AggReset'&&op.captureSeen===guard.p1&&!op.registers.includes(guard.p1)),id);
  }
 }
 if(id==='mem-filter-first'){
  const step=ops.findIndex(op=>op.code==='AggStep');
  const reset=ops.slice(0,step).find(op=>op.code==='AggReset'&&op.captureSeen!==undefined);
  assert.ok(reset&&reset.registers.length===2&&!reset.registers.includes(reset.captureSeen),id);
  assert.ok(ops.slice(0,step).some(op=>op.code==='Not'&&op.p1===reset.captureSeen),id);
 }
 console.log(id,JSON.stringify({first,reset,finalize,ops:ops.map((o,i)=>`${i}:${o.code}`)}));
}

// JS-only resource contracts: cursor initialization is not record insertion.
// Drive the public API so the LIMIT 0 gate cannot mask an open failure.
async function resource(options, check) {
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(fixture);
 let c;
 try {c=await open('https://example.invalid/physical.db', {limits:options});} finally {globalThis.fetch=fetch;}
 await check(sql=>c.prepare(sql).statement);
 c.close();
}
const sql=read('cases.json');
const setup=e=>e.kind==='limit'&&e.message==='private state exceeds total byte limit';
await resource({maxPrivateEntries:0,maxPrivateBytes:0}, async prepare=>{
 for(const id of ['limit0','bad-limit','materialized-zero','materialized-bad-limit',
                  'ret-mem-ord-offbad','wide-mem-ord-offbad']){
  const s=prepare(sql[id]);
  await assert.rejects(s.step(),setup);
  assert.throws(()=>s.reset(),setup);
  await assert.rejects(s.step(),setup);
  assert.throws(()=>s.finalize(),setup);
 }
 const zero=prepare(sql['no-order-limit0']);
 assert.equal(await zero.step(),'done');zero.finalize();
 const scalar=prepare(sql['materialized-no-order-zero']);
 assert.equal(await scalar.step(),'row');assert.equal(scalar.columnType(0),'null');scalar.finalize();
 const unbounded=prepare(sql.unbounded);
 assert.equal(await unbounded.step(),'row');unbounded.finalize();
});
// Allow the LIMIT text Mem allocation, but not a bounded ORDER arena.
await resource({maxPrivateEntries:0,maxPrivateBytes:1024}, async prepare=>{
 for(const id of ['ret-mem-ord-bad','wide-mem-ord-bad']){
  const s=prepare(sql[id]);
  await assert.rejects(s.step(),setup);
  assert.throws(()=>s.finalize(),setup);
 }
 for(const [id,type,value] of [['ret-mem-none-bad','real',5],['wide-mem-none-bad','real',8],
                               ['ret-exists-ord-bad','integer',1n],['wide-exists-ord-bad','integer',1n]]){
  const s=prepare(sql[id]);
  assert.equal(await s.step(),'row');
  assert.equal(s.columnType(0),type);
  assert.equal(s.column(0),value);
  s.finalize();
 }
});
await resource({maxPrivateEntries:0}, async prepare=>{
 const demanded=prepare(sql.demanded);
 await assert.rejects(demanded.step(),/sorter exceeds entry limit/);
 assert.throws(()=>demanded.finalize(),/sorter exceeds entry limit/);
 for(const id of ['unbounded','limit1','materialized-live']){
  const s=prepare(sql[id]);
  assert.equal(await s.step(),'row');
  const ctl=new AbortController();ctl.abort();
  const cancelled=e=>e.kind==='cancelled';
  await assert.rejects(s.step({signal:ctl.signal}),cancelled);
  assert.throws(()=>s.reset(),cancelled);
  assert.equal(await s.step(),'row');
  s.finalize(); // close while suspended, without stepping Halt
 }
});
// One typed arena fits; Set plus prospective ORDER arenas cannot both fit.
await resource({maxPrivateBytes:9000}, async prepare=>{
 const correlated=prepare(sql.correlated);
 for(let i=0;i<4;i++)assert.equal(await correlated.step(),'row');
 correlated.reset();
 assert.equal(await correlated.step(),'row');correlated.finalize();
 const set=prepare(sql.setlimit);
 await assert.rejects(set.step(),setup);assert.throws(()=>set.finalize(),setup);
 const zero=prepare(sql.limit0);
 assert.equal(await zero.step(),'done');zero.reset();
 assert.equal(await zero.step(),'done');zero.finalize();
});
