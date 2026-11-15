import test from 'node:test';
import assert from 'node:assert/strict';
import {VdbeStatement} from '../../src/internal/vdbe.ts';
import {KeyInfo} from '../../src/internal/comparison.ts';
import {PrivateKeyVmCursor} from '../../src/internal/private-key-vm.ts';
import {EphemeralIndexCursor} from '../../src/internal/private-state.ts';

// OP_IdxInsert borrows the packed input through BtreeInsert and stales cache
// before propagating rc. consumeRecord is the bounded compiler last-use hint,
// not a claim that native OP_IdxInsert clears its input register.
function statement(encoding,consumeRecord){
 const info=new KeyInfo({encoding,totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 return new VdbeStatement({encoding,registers:3,parameters:[],columns:[{name:'x'}],
  maxWorkUnits:100000,maxResultBytes:1000,
  privateStateLimits:{maxEntries:10,maxKeyBytes:1000,maxBytes:100000},ops:[
   {code:'OpenEphemeral',p1:0,keyInfo:info,p4KeyInfo:info},
   {code:'Integer',p1:7n,p2:1},{code:'MakeRecord',p1:1,p2:1,p3:2},
   {code:'IdxInsert',p1:0,p2:2,consumeRecord},
   {code:'ResultRow',p1:1,p2:1},{code:'Halt'}]},()=>{},()=>()=>{},()=>{});
}
// Window Insert decodes packed input into independent cells before consumption.
for(const encoding of ['utf-8','utf-16le','utf-16be'])
for(const fail of [false,true])
test(`Insert decoded carrier lifetime ${encoding} fail=${fail}`,async()=>{
 const info=new KeyInfo({encoding,totalFieldCount:1,keyFieldCount:1,terms:[{}]});
 const s=new VdbeStatement({encoding,registers:5,parameters:[],columns:[{name:'x'}],
  maxWorkUnits:100000,maxResultBytes:1000,
  privateStateLimits:{maxEntries:10,maxKeyBytes:1000,maxBytes:100000},ops:[
   {code:'OpenEphemeral',p1:0,keyInfo:info},
   {code:'String8',p1:new TextEncoder().encode('abc'),p2:1},
   {code:'MakeRecord',p1:1,p2:1,p3:2},{code:'NewRowid',p1:0,p2:3},
   {code:'Insert',p1:0,p2:2,p3:3},
   {code:'Integer',p1:99n,p2:1},{code:'Rewind',p1:0,p2:9},
   {code:'Column',p1:0,p2:4,p3:0},{code:'ResultRow',p1:4,p2:1},{code:'Halt'}]},()=>{},()=>()=>{},()=>{});
 const original=EphemeralIndexCursor.prototype.insert;
 const primary=new Error('post-copy Insert failure');let borrowed,calls=0;
 try{
  EphemeralIndexCursor.prototype.insert=async function(values,...args){
   calls++;borrowed=values[0];assert.equal(borrowed.textValue(),'abc');
   assert.equal(s.privateAccounting().recordBytes,encoding==='utf-8'?69:72);
   await original.call(this,values,...args);
   assert.equal(borrowed.textValue(),'abc');
   if(fail)throw primary;
  };
  if(fail){
   await assert.rejects(s.step(),e=>e===primary);clean(s);
   assert.throws(()=>s.reset(),e=>e===primary);
  }else{
   assert.equal(await s.step(),'row');assert.equal(s.column(0),'abc');
   assert.equal(s.privateAccounting().recordBytes,0);
   assert.equal(await s.step(),'done');clean(s);s.reset();
  }
  assert.equal(calls,1);assert.equal(borrowed.initialStorageClass,'null');
  EphemeralIndexCursor.prototype.insert=original;
  assert.equal(await s.step(),'row');assert.equal(s.column(0),'abc');
  s.reset();clean(s);
 }finally{EphemeralIndexCursor.prototype.insert=original;try{s.finalize()}catch{}}
});

function clean(s){const a=s.privateAccounting();for(const k of ['recordBytes','scratchBytes','memBytes','ownedBytes'])assert.equal(a[k],0,k);assert.equal(a.chargedBytes,a.refundedBytes)}
for(const encoding of ['utf-8','utf-16le','utf-16be'])
for(const consume of [false,true])
for(const fail of [false,true])
test(`IdxInsert packed lifetime ${encoding} consume=${consume} fail=${fail}`,async()=>{
 const survivor=statement(encoding,false),s=statement(encoding,consume);
 const original=PrivateKeyVmCursor.prototype.insert;
 const primary=new Error('post-insert caller failure');let calls=0;
 try{
  assert.equal(await survivor.step(),'row');const live=survivor.privateAccounting();
  PrivateKeyVmCursor.prototype.insert=async function(packed,control){
   calls++;assert.deepEqual([...packed],[2,1,7]);
   assert.equal(s.privateAccounting().recordBytes,67);
   await original.call(this,packed,control);
   // Borrow remains live over the actual async insertion, including rc failure.
   assert.equal(s.privateAccounting().recordBytes,67);
   assert.deepEqual([...packed],[2,1,7]);
   if(fail)throw primary;
  };
  if(fail){
   await assert.rejects(s.step(),e=>e===primary);clean(s);
   await assert.rejects(s.step(),e=>e===primary);
   assert.throws(()=>s.reset(),e=>e===primary);clean(s);
  }else{
   assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);
   assert.equal(s.privateAccounting().recordBytes,consume?0:67);
   assert.equal(await s.step(),'done');clean(s);s.reset();clean(s);
  }
  assert.equal(calls,1);assert.deepEqual(survivor.privateAccounting(),live);
  PrivateKeyVmCursor.prototype.insert=original;
  assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);
  s.reset();clean(s);
  assert.equal(await survivor.step(),'done');clean(survivor);
 }finally{
  PrivateKeyVmCursor.prototype.insert=original;
  for(const x of [s,survivor])try{x.finalize()}catch{}
 }
});
