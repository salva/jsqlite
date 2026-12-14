import test from 'node:test';
import assert from 'node:assert/strict';
import {KeyInfo} from '../../src/internal/comparison.ts';
import {Mem} from '../../src/internal/mem.ts';
import {EphemeralIndexCursor,PrivateStateByteBudget,PrivateStateLimitError,SorterCursor} from '../../src/internal/private-state.ts';
const m=n=>{const x=new Mem();n===null?x.setNull():x.setInt64(BigInt(n));return x};
const text=value=>{const x=new Mem();x.setText(new TextEncoder().encode(value),'utf-8');return x};
const noopControl={async checkpoint(){}};

test('ORDER record slots own serial values for append, replacement and rollback',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 const limits={maxEntries:1,maxKeyBytes:8,maxBytes:128}, budget=new PrivateStateByteBudget(limits.maxBytes);
 const sorter=new SorterCursor(info,limits,budget,true);
 const key=m(5),better=m(1), tag=text('[1]'), compact=new Mem(), wide=new Mem(), blob=new Mem();
 tag.setSubtype(74);
 compact.setIntReal(-(1n<<47n));wide.setIntReal(1n<<47n);
 blob.setBlob(Uint8Array.of(7),{zeroTail:2});
 const input=[tag,compact,wide,blob];
 try{
  await sorter.insertBounded([key],input,1n,noopControl);
  assert.equal(tag.subtypeValue(),74);
  assert.equal(compact.initialStorageClass,'real');
  const bytes=budget.usedBytes;
  const slot=await sorter.admit([better],1n,noopControl);
  assert.equal(slot,0);
  let calls=0;
  const cancelled=new Error('cancel after replacement');
  await assert.rejects(sorter.insertAdmitted([better],[m(null)],slot,{async checkpoint(){if(++calls===3)throw cancelled}}),error=>error===cancelled);
  assert.equal(budget.usedBytes,bytes);
  await sorter.sort(noopControl);assert.equal(sorter.first(),true);
  tag.setNull();blob.setNull();
  const [t,c,w,b]=sorter.data();
  assert.deepEqual([t.subtypeValue(),t.textValue(),c.initialStorageClass,c.integerValue(),w.initialStorageClass,w.realValue(),[...b.blobValue()]],
   [0,'[1]','integer',-(1n<<47n),'real',Number(1n<<47n),[7,0,0]]);
  const replacement=text('[2]');replacement.setSubtype(74);
  try{await sorter.insertAdmitted([better],[replacement],slot,noopControl);}finally{replacement.release();}
  await sorter.sort(noopControl);assert.equal(sorter.first(),true);
  assert.deepEqual(sorter.data().map(v=>[v.subtypeValue(),v.textValue()]),[[0,'[2]']]);
 }finally{sorter.close();for(const cell of [key,better,...input])cell.release();}
 const closed=budget.snapshot();
 assert.equal(closed.ownedBytes,0);
 assert.equal(closed.chargedBytes,closed.refundedBytes);
});
test('typed sorter is stable, bounded, and resumable at comparison checkpoints',async()=>{const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]}),s=new SorterCursor(info,{maxEntries:3,maxKeyBytes:8,maxBytes:48});await s.insert([m(2)],[m(20)],noopControl);await s.insert([m(1)],[m(10)],noopControl);await s.insert([m(1)],[m(11)],noopControl);let checks=0;await s.sort({async checkpoint(){checks++;await Promise.resolve()}});const out=[];for(let ok=s.first();ok;ok=s.next())out.push(s.data()[0].integerValue());assert.deepEqual(out,[10n,11n,20n]);assert.ok(checks>0);await assert.rejects(s.insert([m(4)],[m(4)],noopControl),PrivateStateLimitError);s.close();s.close()});
test('ephemeral index uses Mem equality including NULL and enforces entry limit',async()=>{const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]}),e=new EphemeralIndexCursor(info,{maxEntries:1,maxKeyBytes:8,maxBytes:8}),control={async checkpoint(){}};await e.insert([m(null)],control);assert.equal(await e.found([m(null)],control),true);await assert.rejects(e.insert([m(1)],control),PrivateStateLimitError);e.close();e.close()});

test('private cursors enforce key and aggregate logical-byte limits atomically',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 const keyBounded=new SorterCursor(info,{maxEntries:1,maxKeyBytes:2,maxBytes:100});
 await assert.rejects(keyBounded.insert([text('abc')],[],noopControl),/sorter key exceeds byte limit/);
 // Rejection consumes neither the sole entry nor its byte budget.
 await keyBounded.insert([text('ab')],[],noopControl);
 await keyBounded.sort({async checkpoint(){}});
 assert.equal(keyBounded.first(),true);
 keyBounded.close();

 const totalBounded=new SorterCursor(info,{maxEntries:1,maxKeyBytes:4,maxBytes:3});
 await assert.rejects(totalBounded.insert([text('ab')],[text('cd')],noopControl),/sorter exceeds total byte limit/);
 await totalBounded.insert([text('ab')],[text('c')],noopControl);
 await totalBounded.sort({async checkpoint(){}});
 assert.equal(totalBounded.first(),true);
 assert.equal(totalBounded.data()[0].textValue(),'c');
 totalBounded.close();

 const ephemeral=new EphemeralIndexCursor(info,{maxEntries:1,maxKeyBytes:4,maxBytes:2});
 await assert.rejects(ephemeral.insert([text('abc')],noopControl),/ephemeral index exceeds total byte limit/);
 await ephemeral.insert([text('ab')],noopControl);
 assert.equal(await ephemeral.found([text('ab')],{async checkpoint(){}}),true);
 ephemeral.close();
});

test('private work accounting charges records, bytes, compared terms, and merge moves exactly',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:2,keyFieldCount:2,terms:[{},{}]});
 const sorter=new SorterCursor(info,{maxEntries:2,maxKeyBytes:32,maxBytes:48});
 const insertCharges=[],insertControl={async checkpoint(units=0){insertCharges.push(units)}};
 await sorter.insert([m(1),m(2)],[m(9)],insertControl);
 await sorter.insert([m(1),m(1)],[m(8)],insertControl);
 assert.deepEqual(insertCharges,[25,0,0,25,0,0]);
 const sortCharges=[];await sorter.sort({async checkpoint(units=0){sortCharges.push(units)}});
 assert.deepEqual(sortCharges,[1,1,1,1],'two KeyInfo terms and two merge moves');sorter.close();
 const ephemeral=new EphemeralIndexCursor(info,{maxEntries:2,maxKeyBytes:32,maxBytes:32});
 const charges=[],control={async checkpoint(units=0){charges.push(units)}};
 await ephemeral.insert([m(1),m(2)],control);assert.deepEqual(charges,[17,0,0]);charges.length=0;
 assert.equal(await ephemeral.found([m(1),m(3)],control),false);
 // Zero-unit checkpoints are cancellation boundaries, not comparison work.
 // Keep the exact trace as well as the summed two-KeyInfo-term work assertion.
 assert.deepEqual(charges,[0,1,1,0]);assert.equal(charges.reduce((n,units)=>n+units,0),2);ephemeral.close();
});

test('private insertion checkpoints bracket growth and roll it back on cancellation',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 for(const Cursor of [SorterCursor,EphemeralIndexCursor]){
  const cursor=new Cursor(info,{maxEntries:1,maxKeyBytes:8,maxBytes:8});let calls=0;const cancelled=new Error('cancelled after growth');
  await assert.rejects(cursor instanceof SorterCursor?cursor.insert([m(1)],[],{async checkpoint(){if(++calls===3)throw cancelled}}):cursor.insert([m(1)],{async checkpoint(){if(++calls===3)throw cancelled}}),error=>error===cancelled);
  await (cursor instanceof SorterCursor?cursor.insert([m(2)],[],noopControl):cursor.insert([m(2)],noopControl));
  if(cursor instanceof EphemeralIndexCursor)assert.equal(await cursor.found([m(2)],noopControl),true);cursor.close();
 }
});

test('real private comparisons stop exactly at work, cancel, and deadline boundaries',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:2,keyFieldCount:2,terms:[{},{}]});
 const makeSorter=async()=>{const s=new SorterCursor(info,{maxEntries:2,maxKeyBytes:32,maxBytes:32});await s.insert([m(1),m(2)],[],noopControl);await s.insert([m(1),m(1)],[],noopControl);return s};
 for(const [label,error] of [['work',new Error('work limit')],['cancel',new Error('abort')],['deadline',new Error('timeout')]]){
  const sorter=await makeSorter();let units=0;await assert.rejects(sorter.sort({async checkpoint(n=0){units+=n;if(units>1)throw error}}),caught=>caught===error,label);assert.equal(units,2);sorter.close();
 }
});

test('bounded sorter top-N replaces and discards atomically with cancellation rollback',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 const sorter=new SorterCursor(info,{maxEntries:1,maxKeyBytes:8,maxBytes:16});
 await sorter.insertBounded([m(5)],[m(50)],1n,noopControl);
 await sorter.insertBounded([m(6)],[m(60)],1n,noopControl); // discard
 let calls=0;const cancelled=new Error('replacement cancelled');
 await assert.rejects(sorter.insertBounded([m(1)],[m(10)],1n,{async checkpoint(){if(++calls===3)throw cancelled}}),error=>error===cancelled);
 await sorter.sort(noopControl);assert.equal(sorter.first(),true);assert.equal(sorter.data()[0].integerValue(),50n,'rollback retains previous candidate');sorter.close();
 const offset=new SorterCursor(info,{maxEntries:2,maxKeyBytes:8,maxBytes:32});
 for(const n of [5,2,4,1])await offset.insertBounded([m(n)],[m(n)],2n,noopControl);
 await offset.sort(noopControl);const kept=[];for(let ok=offset.first();ok;ok=offset.next())kept.push(offset.data()[0].integerValue());assert.deepEqual(kept,[1n,2n]);offset.close();
});

test('one execution byte budget is atomic across simultaneous cursor kinds',async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]}),limits={maxEntries:4,maxKeyBytes:16,maxBytes:12},budget=new PrivateStateByteBudget(12);
 const set=new EphemeralIndexCursor(info,limits,budget),sorter=new SorterCursor(info,limits,budget);
 await set.insert([m(1)],noopControl); // 8; each cursor remains individually below 12
 await assert.rejects(sorter.insert([m(2)],[],noopControl),error=>error instanceof PrivateStateLimitError);
 assert.equal(budget.usedBytes,8,'failed aggregate reservation is atomic');
 set.clear();assert.equal(budget.usedBytes,0);await sorter.insert([m(2)],[],noopControl);
 let checks=0;const cancelled=new Error('post-growth');
 set.clear();sorter.close();assert.equal(budget.usedBytes,0);
 await assert.rejects(set.insert([m(3)],{async checkpoint(){if(++checks===3)throw cancelled}}),error=>error===cancelled);
 assert.equal(budget.usedBytes,0,'post-growth rollback releases aggregate reservation');
 await set.insert([m(4)],noopControl);set.close();assert.equal(budget.usedBytes,0);
});

test('sorter admission does not mutate retention before the producer commits payload', async()=>{
 const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 const limits={maxEntries:1,maxKeyBytes:8,maxBytes:16}, budget=new PrivateStateByteBudget(limits.maxBytes);
 const sorter=new SorterCursor(info,limits,budget);
 const seed=[m(5)], better=[m(1)], equal=[m(5)], payload=[m(50)], next=[m(10)];
 try{
  await sorter.insert(seed,payload,noopControl);
  const initial=budget.snapshot();
  const cancelled=new Error('admission cancelled');
  await assert.rejects(sorter.admit(better,1n,{async checkpoint(){throw cancelled}}),error=>error===cancelled);
  assert.equal(await sorter.admit(equal,1n,noopControl),null,'the later tie loses');
  const slot=await sorter.admit(better,1n,noopControl);
  assert.equal(slot,0);
  assert.deepEqual(budget.snapshot(),initial,'no mutation or reservation before payload');
  let calls=0;
  await assert.rejects(sorter.insertAdmitted(better,next,slot,{async checkpoint(){if(++calls===3)throw cancelled}}),error=>error===cancelled);
  await sorter.sort(noopControl);
  assert.equal(sorter.first(),true);
  assert.equal(sorter.data()[0].integerValue(),50n,'late cancellation restores the old entry');
  assert.equal(budget.snapshot().ownedBytes,initial.ownedBytes);
 }finally{
  sorter.close();
  for(const cell of [...seed,...better,...equal,...payload,...next])cell.release();
 }
 const closed=budget.snapshot();
 assert.equal(closed.ownedBytes,0);
 assert.equal(closed.chargedBytes,closed.refundedBytes);
});
