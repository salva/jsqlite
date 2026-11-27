import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {open} from '../../../src/index.ts';
import {parseSql} from '../../../src/internal/parse.ts';
import {btreeFromStorage} from '../../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../../src/internal/storage.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../../src/internal/vdbe.ts';
import {compileSelect} from '../../../src/internal/select-compiler.ts';
const path=n=>new URL(n,import.meta.url), read=n=>JSON.parse(fs.readFileSync(path(n)));
const fixture=fs.readFileSync(path('physical.db')), native=read('native.json');
const storage=ImmutableStorage.open(fixture), graph=loadSchemaGraph({[storageOwner]:storage});
assert.equal(createHash('sha256').update(fixture).digest('hex'), '609afc43b3f0a602301333c57f594f42e404e4731ef551da9b9f8807e4e6539b');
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
 assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),n.columns);
 assert.deepEqual(Array.from({length:s.parameterCount},(_,i)=>s.parameterName(i+1)),n.parameters);
 const binding=id.endsWith('param')||id==='same-numbered';
 if(binding){s.bind(1,2n);s.bind(2,3n);}
 const first=await drain(s), reset=command(()=>s.reset(),'reset');
 if(binding){s.bind(1,4n);s.bind(2,1n);}
 const second=await drain(s),finalize=command(()=>s.finalize(),'finalize');
 assert.equal(command(()=>c.close(),'close'),n.close);
 assert.deepEqual(normalize(first),n.first);
 assert.deepEqual(normalize(second),n.second);
 for(const [phase,actual] of Object.entries({reset,finalize})){
  if(n[phase]===0)assert.equal(actual,0);
  else assert.deepEqual(actual,{phase,kind:'sqlite',code:n[phase],extendedCode:n.first.error.extendedCode,message:n.first.error.message});
 }
 // Run structural assertions even on cases with equal output; duplicate
 // callbacks, state and modifier cursors are not an equivalent program.
 const ops=compileSelect(parseSql(sql).statement,graph,btreeFromStorage(storage),'utf8',100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
 const steps=ops.filter(o=>o.code==='AggStep'), finals=ops.filter(o=>o.code==='AggFinal');
 const nativeSteps=n.explain.filter(o=>o[1].startsWith('AggStep'));
 const nativeFinals=n.explain.filter(o=>o[1]==='AggFinal');
 assert.equal(steps.length,nativeSteps.length,`${id}: aggregate step count`);
 assert.equal(unique(finals.map(o=>o.p1)).length,unique(nativeFinals.map(o=>o[2])).length,`${id}: aggregate slot count`);
 assert.deepEqual(unique(finals.map(o=>o.p1)).sort(),unique(steps.map(o=>o.p2)).sort());
 assert.deepEqual(steps.map(o=>o.name),nativeSteps.map(o=>o[5].split('(')[0]));
 if(id.startsWith('filter-')||id.startsWith('order-duplicate-filter-')){
  const phases=id.startsWith('order-duplicate-filter-')?2:1;
  assert.deepEqual(finals.map(o=>o.p1),Array.from({length:phases},()=>steps.map(o=>o.p2)).flat());
  assert.deepEqual(nativeFinals.map(o=>o[2]),nativeSteps.map(o=>o[4]));
 }
 checkConsumers(id,ops,n.explain);

});

function checkConsumers(id,ops,nativeOps){
 const copies=(reg,to,start,end)=>{
  if(reg===to)return true;
  const reach=new Set([reg]);
  for(const op of ops.slice(start,end))if(op.code==='Copy'&&reach.has(op.p1))reach.add(op.p2);
  return reach.has(to);
 };
 const finals=ops.flatMap((op,i)=>op.code==='AggFinal'?[{pc:i,reg:op.p1}]:[]);
 if(!finals.length)return;
 const {pc,reg}=finals[0];
 const nativeCopies=(reg,to,start,end)=>{
  const reach=new Set([reg]);
  for(const [pc,code,src,dest,count] of nativeOps)if(pc>start&&pc<end){
   if(code==='SCopy'||code==='Copy')for(let i=0;i<=(code==='Copy'?count:0);i++)if(reach.has(src+i))reach.add(dest+i);
  }
  return reach.has(to);
 };
 if(id.startsWith('order-duplicate-')||id==='cast-order-last'){
  // Native reads the selected result from field 0 (the first sorter key)
  // and the duplicate from a payload field. TS keeps both payload cells
  // and copies the selected one into the key before each insert.
  const resultIndex=id.endsWith('-exact')||id==='cast-order-last'?2:1;
  const drain=nativeOps.find(o=>o[1]==='SorterData');
  const row=nativeOps.find(o=>o[1]==='ResultRow');
  const columns=nativeOps.filter(o=>o[0]>drain[0]&&o[0]<row[0]&&o[1]==='Column'&&o[2]===drain[4]);
  assert.equal(columns.find(o=>o[3]===0)[4]-row[2],resultIndex,'native key-backed output index');
  const final=nativeOps.find(o=>o[1]==='AggFinal');
  const insert=nativeOps.find(o=>o[1]==='SorterInsert'&&o[0]>final[0]);
  assert.ok(nativeCopies(final[2],insert[4],final[0],insert[0]));
  const inserts=ops.flatMap((op,i)=>op.code==='SorterInsert'&&i>pc?[{op,i}]:[]);
  assert.equal(inserts.length,2,'group transition and EOF');
  let prev=-1;
  for(const {op,i} of inserts){
   const [producer]=finals.filter(f=>f.pc>prev&&f.pc<i);
   for(const index of [1,2])assert.ok(copies(producer.reg,op.payload+index,producer.pc+1,i),'both payload cells consume one final');
   assert.deepEqual(ops.slice(producer.pc+1,i).filter(o=>o.code==='Copy'&&o.p2===op.keyStart).map(o=>o.p1-op.payload),[resultIndex],'TS key source payload index');
   prev=i;
  }
 }
 if(/^cast-(ir|ri|repeat|same-affinity|dequote(-reverse)?|enclosing)$/.test(id)){
  const owners=id==='cast-repeat'||id.startsWith('cast-dequote')?[0,0]:[0,1];
  const nf=nativeOps.filter(o=>o[1]==='AggFinal');
  assert.deepEqual(nf.map(o=>o[2]),nativeOps.filter(o=>o[1].startsWith('AggStep')).map(o=>o[4]));
  assert.deepEqual(finals.map(f=>f.reg),ops.filter(o=>o.code==='AggStep').map(o=>o.p2));
  const row=ops.findIndex(o=>o.code==='ResultRow'), nr=nativeOps.find(o=>o[1]==='ResultRow');
  for(const [i,owner] of owners.entries()){
   const f=finals[owner], n=nf[owner];
   if(i===1&&id==='cast-enclosing'){
    const enter=ops.findIndex((o,j)=>j>f.pc&&o.code==='OpenRead');
    const fn=ops.findIndex((o,j)=>j>enter&&o.code==='Function'&&o.name==='typeof');
    const ne=nativeOps.find(o=>o[0]>n[0]&&o[1]==='OpenRead');
    const nn=nativeOps.find(o=>o[0]>ne[0]&&o[1]==='Function'&&o[5]==='typeof(1)');
    assert.ok(f.pc<enter&&enter<fn&&fn<row&&nn[0]<nr[0]);
    assert.ok(copies(f.reg,ops[fn].args[0],enter+1,fn),'TS enclosing consumer reads the second final');
    assert.ok(nativeCopies(n[2],nn[3],ne[0],nn[0]),'native enclosing consumer reads the second final');
    assert.ok(copies(ops[fn].p2,ops[row].p1+i,fn+1,row));
    assert.ok(nativeCopies(nn[4],nr[2]+i,nn[0],nr[0]));
   }else{
    assert.ok(f.pc<row&&copies(f.reg,ops[row].p1+i,f.pc+1,row),'TS projection owner');
    assert.ok(n[0]<nr[0]&&nativeCopies(n[2],nr[2]+i,n[0],nr[0]),'native projection owner');
   }
  }
 }
 if(id.startsWith('singleton-')){
  const steps=ops.filter(o=>o.code==='AggStep').map(o=>o.p2);
  const nf=nativeOps.filter(o=>o[1]==='AggFinal');
  assert.deepEqual(nf.map(o=>o[2]),nativeOps.filter(o=>o[1].startsWith('AggStep')).map(o=>o[4]));
  if(id==='singleton-group'){
   const ni=nativeOps.find(o=>o[1]==='SorterInsert'&&o[0]>nf[0][0]);
   const packed=nativeOps.find(o=>o[1]==='MakeRecord'&&o[0]>nf[0][0]&&o[0]<ni[0]&&o[4]===ni[3]);
   // SQLite stores the aggregate cell once: key 0 is also the output value.
   assert.equal(packed[3],2);
   assert.ok(nativeCopies(nf[0][2],packed[2],nf[0][0],packed[0]));
   const inserts=ops.flatMap((o,i)=>o.code==='SorterInsert'&&i>pc?[i]:[]);
   assert.equal(inserts.length,2,'group transition and EOF');
   let prev=-1;
   for(const i of inserts){
    const slots=finals.filter(f=>f.pc>prev&&f.pc<i);
    assert.deepEqual(slots.map(f=>f.reg),steps);
    const [f]=slots;
    assert.ok(copies(f.reg,ops[i].payload+1,f.pc+1,i));
    assert.ok(copies(ops[i].payload+1,ops[i].keyStart,f.pc+1,i));
    prev=i;
   }
  }else{
   const owners={positive:[0,0],negative:[0,0],forms:[0,0,1,2,2,3,3],bare:[0,1],nonconstant:[0,1],
    'plus-rhs':[0,1,1],function:[0,0],volatile:[0,1],quoted:[0,1],param:[0,0,1,1],collate:[0,0,1],
    slow:[0,0],pointer:[0,0,1,1,2,3],'vector-select':[0,1],select:[0,1],enclosing:[0,0]}[id.slice('singleton-'.length)];
   const row=ops.findIndex(o=>o.code==='ResultRow'),nr=nativeOps.find(o=>o[1]==='ResultRow');
   assert.deepEqual(finals.map(f=>f.reg),steps);
   for(const [i,owner] of owners.entries()){
    const f=finals[owner],n=nf[owner];
    let start=f.pc,nstart=n[0];
    if(i===1&&id==='singleton-enclosing'){
     start=ops.findIndex((o,j)=>j>start&&o.code==='OpenRead');
     nstart=nativeOps.find(o=>o[0]>nstart&&o[1]==='OpenRead')[0];
     assert.ok(start>f.pc&&nstart>n[0]);
    }
    assert.ok(start<row&&copies(f.reg,ops[row].p1+i,start+1,row));
    assert.ok(nstart<nr[0]&&nativeCopies(n[2],nr[2]+i,nstart,nr[0]));
   }
  }
 }
 if(id.startsWith('polarity-')||id==='cast-order-distinct'){
  const nf=nativeOps.filter(o=>o[1]==='AggFinal');
  const steps=ops.filter(o=>o.code==='AggStep').map(o=>o.p2);
  const ns=nativeOps.filter(o=>o[1].startsWith('AggStep')).map(o=>o[4]);
  assert.equal(unique(steps).length,2);
  assert.deepEqual(nf.map(o=>o[2]),ns);
  if(id==='polarity-grouped-order'||id==='cast-order-distinct'){
   const ni=nativeOps.find(o=>o[1]==='SorterInsert'&&o[0]>nf[1][0]);
   const packed=nativeOps.find(o=>o[1]==='MakeRecord'&&o[0]>nf[1][0]&&o[0]<ni[0]&&o[4]===ni[3]);
   assert.ok(packed&&packed[3]===3);
   assert.ok(nativeCopies(ns[0],packed[2]+2,nf[0][0],packed[0]));
   assert.ok(nativeCopies(ns[1],packed[2],nf[1][0],packed[0]));
   const inserts=ops.flatMap((o,i)=>o.code==='SorterInsert'&&i>pc?[i]:[]);
   assert.equal(inserts.length,2,'group transition and EOF');
   let prev=-1;
   for(const i of inserts){
    const slots=finals.filter(f=>f.pc>prev&&f.pc<i);
    assert.deepEqual(slots.map(f=>f.reg),steps);
    assert.ok(copies(slots[0].reg,ops[i].payload+1,slots[0].pc+1,i));
    assert.ok(copies(slots[1].reg,ops[i].keyStart,slots[1].pc+1,i));
    prev=i;
   }
  }else{
   const row=ops.findIndex(o=>o.code==='ResultRow'), nr=nativeOps.find(o=>o[1]==='ResultRow');
   assert.deepEqual(finals.map(f=>f.reg),steps);
   const owners=id.endsWith('-reuse')?[0,0,1,1]:id.endsWith('-nested-not')?[0,1,1]:[0,1];
   for(const [i,owner] of owners.entries()){
    const f=finals[owner];
    let start=f.pc, nstart=nf[owner][0];
    if(i===1&&id==='polarity-enclosing'){
     start=ops.findIndex((o,j)=>j>start&&o.code==='OpenRead');
     nstart=nativeOps.find(o=>o[0]>nstart&&o[1]==='OpenRead')[0];
     assert.ok(start>f.pc&&nstart>nf[owner][0]);
    }
    assert.ok(start<row&&copies(f.reg,ops[row].p1+i,start+1,row));
    assert.ok(nstart<nr[0]&&nativeCopies(ns[owner],nr[2]+i,nstart,nr[0]));
   }
  }
 }
 if((id.startsWith('like-')&&id!=='like-spelling')||id==='unary-plus-chain'){
  const steps=ops.filter(o=>o.code==='AggStep');
  assert.deepEqual(finals.map(f=>f.reg),steps.map(o=>o.p2));
  const nativeFinals=nativeOps.filter(o=>o[1]==='AggFinal');
  assert.deepEqual(nativeFinals.map(o=>o[2]),nativeOps.filter(o=>o[1].startsWith('AggStep')).map(o=>o[4]));
  const row=ops.findIndex(o=>o.code==='ResultRow'), nr=nativeOps.find(o=>o[1]==='ResultRow');
  if(id==='unary-plus-chain'){
   for(const [i,f] of [finals[0],finals[1],finals[0]].entries()){
    assert.ok(f.pc<row&&copies(f.reg,ops[row].p1+i,f.pc+1,row));
    const nf=nativeFinals[i===1?1:0];
    assert.ok(nf[0]<nr[0]&&nativeCopies(nf[2],nr[2]+i,nf[0],nr[0]));
   }
  }else if(!id.startsWith('like-two-errors')){
   const like=ops.findIndex(o=>o.code==='Function'&&o.name==='like');
   const nl=nativeOps.find(o=>o[1]==='Function'&&o[5].startsWith('like('));
   assert.ok(finals.at(-1).pc<like&&like<row);
   assert.ok(nativeFinals.at(-1)[0]<nl[0]&&nl[0]<nr[0]);
   for(let i=0;i<2;i++){
    assert.ok(copies(finals[i].reg,ops[like].args[i],finals[i].pc+1,like));
    assert.ok(nativeCopies(nativeFinals[i][2],nl[3]+i,nativeFinals[i][0],nl[0]));
   }
   if(id.includes('escape')){
    const escape=ops.findIndex(o=>o.code==='Function'&&o.name==='substr');
    const ne=nativeOps.find(o=>o[1]==='Function'&&o[5]==='substr(3)');
    assert.ok(finals[2].pc<escape&&escape<like);
    assert.ok(copies(finals[2].reg,ops[escape].args[0],finals[2].pc+1,escape));
    assert.ok(copies(ops[escape].p2,ops[like].args[2],escape+1,like));
    assert.ok(nativeCopies(nativeFinals[2][2],ne[3],nativeFinals[2][0],ne[0]));
    assert.ok(nativeCopies(ne[4],nl[3]+2,ne[0],nl[0]));
   }
   const negated=id==='like-outer-not'||id==='like-not-escape';
   const not=negated?ops.findIndex((o,i)=>i>like&&o.code==='Not'):-1;
   const nn=negated?nativeOps.find(o=>o[0]>nl[0]&&o[1]==='Not'):null;
   if(negated){
    assert.ok(like<not&&not<row&&copies(ops[like].p2,ops[not].p1,like+1,not));
    assert.ok(nl[0]<nn[0]&&nn[0]<nr[0]&&nativeCopies(nl[4],nn[2],nl[0],nn[0]));
   }
   const output=not<0?like:not;
   assert.ok(copies(ops[output].p2,ops[row].p1,output+1,row));
   assert.ok(nativeCopies(nn?nn[3]:nl[4],nr[2],nn?nn[0]:nl[0],nr[0]));
   if(id==='like-enclosing-reuse'||id.startsWith('like-outer')){
    assert.ok(copies(reg,ops[row].p1+1,pc+1,row));
    assert.ok(nativeCopies(nativeFinals[0][2],nr[2]+1,nativeFinals[0][0],nr[0]));
   }
  }
 }
 if(id.startsWith('lexical-deep')){
  const add=ops.findIndex(o=>o.code==='Binary'&&o.op==='+');
  const row=ops.findIndex(o=>o.code==='ResultRow');
  const left=finals[0],right=finals.at(-1);
  assert.ok(right.pc<add&&add<row);
  assert.ok(copies(left.reg,ops[add].p1,left.pc+1,add));
  assert.ok(copies(right.reg,ops[add].p2,right.pc+1,add));
  assert.ok(copies(ops[add].p3,ops[row].p1,add+1,row));
 }
 if(id==='main'||id==='lexical'||id==='outer-inner-param'){
  const row=ops.findIndex(o=>o.code==='ResultRow');
  assert.ok(copies(reg,ops[row].p1,pc+1,row));
  if(id!=='main'){
   const read=ops.findIndex((o,i)=>i>pc&&o.code==='OpenRead');
   assert.ok(read>pc);
   assert.ok(copies(reg,ops[row].p1+1,read+1,row));
  } else {
   assert.equal(nativeOps.filter(o=>o[1]==='SorterOpen').length,1);
   assert.ok(!nativeOps.some(o=>o[1]==='SorterInsert'));
   assert.ok(!ops.some(o=>o.code==='SorterInsert'));
   const [nf]=nativeOps.filter(o=>o[1]==='AggFinal');
   assert.ok(nativeOps.some(o=>o[1]==='Copy'&&o[0]>nf[0]&&o[2]===nf[2]&&o[3]===nativeOps.find(r=>r[1]==='ResultRow')[2]));
  }
 }
 if(!['grouped-unmatched','grouped-order-only','order-match-modifier','alias','ordinal'].includes(id))return;
 const inserts=ops.flatMap((op,i)=>op.code==='SorterInsert'&&i>pc?[{op,i}]:[]);
 assert.equal(inserts.length,2,'group transition and EOF');
 let prev=-1;
 for(const {op,i} of inserts){
  const slots=finals.filter(f=>f.pc>prev&&f.pc<i),[projected,key=projected]=slots;
  assert.equal(slots.length,id==='order-match-modifier'?2:1);
  if(id!=='grouped-order-only')assert.ok(copies(projected.reg,op.payload+1,projected.pc+1,i));
  if(id==='grouped-unmatched'){
   const having=ops.findIndex((o,j)=>j>projected.pc&&j<i&&o.code==='Binary'&&o.op==='IS NOT');
   assert.ok(having>projected.pc&&copies(projected.reg,ops[having].p1,projected.pc+1,having));
   assert.ok(ops.slice(having+1,i).some(o=>o.code==='IfNot'&&o.p1===ops[having].p3));
   const minus=ops.findIndex((o,j)=>j>having&&j<i&&o.code==='Subtract');
   assert.ok(minus>having&&copies(key.reg,ops[minus].p2,key.pc+1,minus));
   assert.ok(copies(ops[minus].p3,op.keyStart,minus+1,i));
  }else if(id==='alias'||id==='ordinal'){
   const copy=ops.findIndex((o,j)=>j>key.pc&&j<i&&o.code==='Copy'&&o.p1===op.payload+1&&o.p2===op.keyStart);
   assert.ok(copy>key.pc&&copies(key.reg,op.payload+1,key.pc+1,copy));
  }else assert.ok(copies(key.reg,op.keyStart,key.pc+1,i));
  prev=i;
 }
}
