import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {createHash} from 'node:crypto';
const checkout=process.argv[2]??new URL('../../..',import.meta.url).pathname;
const {open}=await import(new URL(checkout+'/src/index.ts',import.meta.url));
const {parseSql}=await import(new URL(checkout+'/src/internal/parse.ts',import.meta.url));
const {btreeFromStorage}=await import(new URL(checkout+'/src/internal/btree.ts',import.meta.url));
const {loadSchemaGraph}=await import(new URL(checkout+'/src/internal/schema.ts',import.meta.url));
const {ImmutableStorage,storageOwner}=await import(new URL(checkout+'/src/internal/storage.ts',import.meta.url));
const {DEFAULT_PRIVATE_STATE_LIMITS}=await import(new URL(checkout+'/src/internal/vdbe.ts',import.meta.url));
const {compileSelect}=await import(new URL(checkout+'/src/internal/select-compiler.ts',import.meta.url));
const path=n=>new URL('./'+n,import.meta.url), read=n=>JSON.parse(fs.readFileSync(path(n)));
const fixture=fs.readFileSync(path('physical.db')), native=read('native.json');
const storage=ImmutableStorage.open(fixture), graph=loadSchemaGraph({[storageOwner]:storage});
assert.equal(createHash('sha256').update(fixture).digest('hex'), '3f9155148c6ea1f0b5f97e539fe5e11ec4bd820a7844b109ae4cefc4b6ccbb69');
const error=(e,phase)=>({phase,kind:e.kind,code:e.code,extendedCode:e.extendedCode,message:e.message});
const cell=(s,i)=>{const type=s.columnType(i), v=s.column(i);if(type==='real'){const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type,ieee754be:b.toString('hex')}} if(type==='integer')return {type,value:String(v)};if(type==='text')return {type,utf8Hex:Buffer.from(v).toString('hex')};assert.equal(type,'null');return {type}};
const drain=async s=>{const rows=[];try{let rc;while((rc=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>cell(s,i)));assert.equal(rc,'done');return {kind:'done',rows}}catch(e){return {kind:'error',partialRows:rows,error:error(e,'step')}}};
const command=(f,phase)=>{try{f();return 0}catch(e){return error(e,phase)}};
const noKind=({kind,...rest})=>rest;
const normalize=run=>run?.kind==='error'?{...run,error:noKind(run.error)}:run;
const unique=xs=>[...new Set(xs)];
for(const [id,sql] of Object.entries(read('cases.json')))test(id,async()=>{
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(fixture);
 let c;
 try {c=await open('https://example.invalid/physical.db');} finally {globalThis.fetch=fetch;}
 const n=native[id];
 if(n.prepare){
  assert.throws(()=>c.prepare(sql),e=>{assert.deepEqual(noKind(error(e,'prepare')),n.prepare);return e.kind==='sqlite';});
  assert.equal(command(()=>c.close(),'close'),0);
  return;
 }
 const s=c.prepare(sql).statement;
 assert.ok(s);
 const columns=Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i));
 assert.deepEqual(Array.from({length:s.parameterCount},(_,i)=>s.parameterName(i+1)),n.parameters);
 const binding=id.endsWith('param')||id==='same-numbered';
 if(binding){s.bind(1,2n);s.bind(2,3n);}
 const first=await drain(s), reset=command(()=>s.reset(),'reset');
 if(binding){s.bind(1,4n);s.bind(2,1n);}
 const second=await drain(s),finalize=command(()=>s.finalize(),'finalize');
 assert.equal(command(()=>c.close(),'close'),n.close);
 // Run structural assertions even on cases with equal output; duplicate
 // callbacks, state and modifier cursors are not an equivalent program.
 const ops=compileSelect(parseSql(sql).statement,graph,btreeFromStorage(storage),'utf8',100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
 const steps=ops.filter(o=>o.code==='AggStep'), finals=ops.filter(o=>o.code==='AggFinal');
 const nativeSteps=n.explain.filter(o=>o[1].startsWith('AggStep'));
 const nativeFinals=n.explain.filter(o=>o[1]==='AggFinal');
 console.log(JSON.stringify({id,columnsMatch:JSON.stringify(columns)===JSON.stringify(n.columns),first,second,reset,finalize,nativeFirst:n.first,steps:steps.map(o=>o.p2),nativeSteps:nativeSteps.map(o=>o[4]),trace:ops.flatMap((o,pc)=>['AggStep','AggFinal','Copy','Function','ResultRow','SorterInsert','Cast','OpenRead','Column','Integer','Eq','Add'].includes(o.code)?[{pc,...o}]:[])},(_,v)=>typeof v==='bigint'?String(v):v));
 assert.deepEqual(columns,n.columns);
 assert.deepEqual(normalize(first),n.first);
 assert.deepEqual(normalize(second),n.second);
 for(const [phase,actual] of Object.entries({reset,finalize})){
  if(n[phase]===0)assert.equal(actual,0);
  else assert.deepEqual(actual,{phase,kind:'sqlite',code:n[phase],extendedCode:n.first.error.extendedCode,message:n.first.error.message});
 }
 assert.equal(steps.length,nativeSteps.length,`${id}: aggregate step count`);
 assert.equal(unique(finals.map(o=>o.p1)).length,unique(nativeFinals.map(o=>o[2])).length);
 assert.deepEqual(unique(finals.map(o=>o.p1)).sort(),unique(steps.map(o=>o.p2)).sort());
 const copies=(from,to,start,end)=>{
  const live=new Set([from]);
  for(const o of ops.slice(start,end))if(o.code==='Copy'){
   if(live.has(o.p1))live.add(o.p2);else live.delete(o.p2);
  }
  return live.has(to);
 };
 if(id==='grouped'){
  const inserts=ops.flatMap((o,pc)=>o.code==='SorterInsert'&&o.keyCount===2?[{o,pc}]:[]);
  assert.equal(inserts.length,2); // transition and EOF
  for(const {o,pc} of inserts){
   const payload=ops.findLastIndex((f,i)=>i<pc&&f.code==='AggFinal'&&f.p1===steps[0].p2);
   const key=ops.findLastIndex((f,i)=>i<pc&&f.code==='AggFinal'&&f.p1===steps[1].p2);
   assert.ok(payload>=0&&key>payload);
   assert.ok(copies(steps[0].p2,o.payload+1,payload+1,pc));
   assert.ok(copies(steps[1].p2,o.keyStart,key+1,pc));
  }
 }
 if(id==='enclosing'){
  const child=ops.findLastIndex(o=>o.code==='OpenRead');
  const result=ops.findIndex(o=>o.code==='ResultRow');
  const final=ops.findIndex(o=>o.code==='AggFinal'&&o.p1===steps[1].p2);
  assert.ok(final>=0&&final<child&&child<result);
  assert.ok(copies(steps[1].p2,ops[result].p1+1,child+1,result));
 }
});
