import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {KeyInfo} from '../../src/internal/comparison.ts';
import {SorterCursor,PrivateStateByteBudget} from '../../src/internal/private-state.ts';
import {Mem} from '../../src/internal/mem.ts';
import {VdbeStatement} from '../../src/internal/vdbe.ts';

import {parseSql} from '../../src/internal/parse.ts';
import {VdbeHostAdmission} from '../../src/internal/vdbe-host-admission.ts';

test('window callback inverse ownership follows accumulator and frame',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=text.indexOf('function windowAggregateCallback('),end=text.indexOf('\n}',start)+2;
 const emit=Function(`${stripTypeScriptTypes(text.slice(start,end))};return windowAggregateCallback`)();
 for(const inverse of [false,true])for(const bounded of [false,true])for(const alternate of [false,true])for(const filterColumn of [null,3]){
  const ops=[],win={regAccum:7,filterColumn,argumentColumn:2,window:{functionName:'min',argumentCount:1,frame:{start:{kind:bounded?'preceding':'unbounded'}}}};
  emit(ops,win,10,inverse,'nocase',alternate?8:7);
  const callback=ops[filterColumn===null?0:1];
  assert.equal(callback.code,inverse?'AggInverse':'AggStep');
  assert.deepEqual(callback.args,[12]);assert.equal(callback.p2,alternate?8:7);
  assert.equal(callback.collation,'nocase');
  if(inverse)assert.equal('windowInverse' in callback,false);
  else assert.equal(callback.windowInverse,bounded&&!alternate);
  if(filterColumn!==null)assert.deepEqual(ops[0],{code:'IfNot',p1:13,p2:2});
  assert.equal(ops.length,filterColumn===null?1:2);
 }
});

test('IfNot explicit polarity and NULL admission are independent branch inputs',async()=>{
 for(const whenTrue of [false,true])for(const jumpIfNull of [false,true])for(const value of [null,0n,1n]){
  const taken=value===null?jumpIfNull:(value===1n)===whenTrue;
  const st=new VdbeStatement({ops:[
   value===null?{code:'Null',p2:0}:{code:'Integer',p1:value,p2:0},
   {code:'IfNot',p1:0,p2:4,whenTrue,jumpIfNull},
   {code:'Integer',p1:0n,p2:1},{code:'Goto',p2:5},
   {code:'Integer',p1:1n,p2:1},{code:'ResultRow',p1:1,p2:1},{code:'Halt'}
  ],registers:2,columns:[{name:'taken'}],parameters:[],encoding:'utf-8',maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),taken?1n:0n);
   assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('ShortCircuit predicate NULL policy does not collapse three-valued operands',async()=>{
 for(const kind of ['and','or'])for(const jumpIfNull of [false,true])for(const value of [null,0n,1n]){
  const expected=value===null?(jumpIfNull?null:9n):((kind==='and'&&value===0n)||(kind==='or'&&value===1n))?value:9n;
  const st=new VdbeStatement({ops:[
   value===null?{code:'Null',p2:0}:{code:'Integer',p1:value,p2:0},
   {code:'ShortCircuit',kind,p1:0,p2:1,jump:3,jumpIfNull},
   {code:'Integer',p1:9n,p2:1},{code:'ResultRow',p1:1,p2:1},{code:'Halt'}
  ],registers:2,columns:[{name:'result'}],parameters:[],encoding:'utf-8',maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   assert.equal(await st.step(),'row');assert.equal(st.columnType(0),expected===null?'null':'integer');assert.equal(st.column(0),expected);
   assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('MustBeInt jump0 mismatch differs from nonzero continuation',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const input of ['2.0','2.5','broken'])for(const jump of [false,true]){
  const admitted=input==='2.0';
  const st=new VdbeStatement({ops:[
   {code:'String8',p1:new TextEncoder().encode(input),p2:0},
   {code:'MustBeInt',p1:0,p2:jump?4:0},
   {code:'ResultRow',p1:0,p2:1},{code:'Halt'},
   {code:'Integer',p1:-1n,p2:0},{code:'ResultRow',p1:0,p2:1},{code:'Halt'}
  ],registers:1,columns:[{name:'result'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   if(!admitted&&!jump){
    let primary;await assert.rejects(st.step(),error=>{primary=error;return error.code===20&&error.message==='datatype mismatch';});
    assert.throws(()=>st.reset(),error=>error===primary);
   }else{
    assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),admitted?2n:-1n);
    assert.equal(await st.step(),'done');st.reset();
   }
   assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('scalar NULL publication replaces prior destination for Function and PureFunc',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const code of ['Function','PureFunc']){
  const st=new VdbeStatement({ops:[
   {code:'String8',p1:new TextEncoder().encode('prior'),p2:1},
   {code:'Null',p2:0},{code,name:'abs',args:[0],p2:1,collation:'binary'},
   {code:'ResultRow',p1:1,p2:1},{code:'Halt'}
  ],registers:2,columns:[{name:'result'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'null');assert.equal(st.column(0),null);
   assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('scalar callback errors abort before ResultRow and reset preserves primary',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const code of ['Function','PureFunc'])for(const name of ['abs','json_type']){
  const input=name==='abs'?{code:'Integer',p1:-(1n<<63n),p2:0}:{code:'String8',p1:new TextEncoder().encode('broken'),p2:0};
  const st=new VdbeStatement({ops:[
   {code:'String8',p1:new TextEncoder().encode('prior'),p2:1},input,
   {code,name,args:[0],p2:1,collation:'binary'},
   {code:'ResultRow',p1:1,p2:1},{code:'Halt'}
  ],registers:2,columns:[{name:'result'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   let saved;
   await assert.rejects(()=>st.step(),error=>{saved=error;return error.message===(name==='abs'?'integer overflow':'malformed JSON');});
   assert.throws(()=>st.reset(),error=>error===saved);
   assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('scalar publication checks converted TEXT bytes and BLOB bytes before delivery',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const code of ['Function','PureFunc'])for(const name of ['upper','zeroblob']){
  const text=name==='upper',limit=40,shouldFail=!text||encoding!=='utf-8';
  const st=new VdbeStatement({ops:[
   text?{code:'String8',p1:new TextEncoder().encode('abc'.repeat(10)),p2:0}:{code:'Integer',p1:41n,p2:0},
   {code,name,args:[0],p2:1,collation:'binary'},
   {code:'ResultRow',p1:1,p2:1},{code:'Halt'}
  ],registers:2,columns:[{name:'result'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:limit,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   if(shouldFail){let saved;
    await assert.rejects(()=>st.step(),error=>{saved=error;return error.message==='string or blob too big';});
    assert.throws(()=>st.reset(),error=>error===saved);
   }else{
    assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'text');assert.equal(st.column(0),'ABC'.repeat(10));
    assert.equal(await st.step(),'done');st.reset();
   }
   assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('JSON selected column reads preserve snapshots and clear null extension on next',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const st=new VdbeStatement({ops:[
   {code:'String8',p1:new TextEncoder().encode('["first","second"]'),p2:0},
   {code:'JsonTableRewind',p1:0,input:0,recursive:false,binaryContainers:false,rowStart:1,p2:11},
   {code:'Copy',p1:2,p2:11},{code:'Null',p2:2},{code:'Copy',p1:2,p2:12},
   {code:'ResultRow',p1:11,p2:2},{code:'JsonTableNext',p1:0,rowStart:1,p2:8},
   {code:'Goto',p2:11},{code:'Copy',p1:2,p2:12},{code:'ResultRow',p1:11,p2:2},
   {code:'JsonTableClose',p1:0},{code:'Halt'}
  ],registers:13,columns:[{name:'saved'},{name:'live'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   for(const row of [['first',null],['first','second']]){assert.equal(await st.step(),'row');assert.deepEqual([st.column(0),st.column(1)],row);}
   assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('short ephemeral records use Column P4 default, absent default NULL, and NullRow NULL',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])
 for(const [sql,affinity,expected,rawDefault=false] of [
  ['-(-5)','integer',5n],['abs(7)','integer',null],
  ['1.25','text','1.25'],['CAST(7 AS TEXT)','text','7'],
  ['-9223372036854775808','integer',-(1n<<63n)],
  ['-(-9223372036854775808)','numeric',9223372036854775808],
  ['-0x10','integer',-16n],['-(NULL)','integer',null],
  ["'007'",'text','007'],["X'00ff'",'blob',new Uint8Array([0,255])],
  ['true','integer',1n,true],['FALSE','text','0',true],
  ['"true"','text','true',true],['[false]','text','false',true],
  ['`TRUE`','text','TRUE',true],['unrecognized','text','unrecognized',true],
  ['NULL','text',null,true],['1_2','integer',12n,true],['1_0e-1','text','10e-1',true],
 ]){
  const expression=rawDefault?parseSql(`CREATE TABLE t(x DEFAULT ${sql})`).statement.columns[0].defaultExpr:parseSql(`SELECT ${sql}`).statement.result[0];
  const keyInfo=new KeyInfo({encoding,totalFieldCount:1,keyFieldCount:1,terms:[{}]});
  const st=new VdbeStatement({ops:[
   {code:'OpenEphemeral',p1:0,keyInfo},
   {code:'Integer',p1:1n,p2:0},{code:'MakeRecord',p1:0,p2:1,p3:1},
   {code:'NewRowid',p1:0,p2:2},{code:'Insert',p1:0,p2:1,p3:2},
   {code:'Rewind',p1:0,p2:12},
   {code:'Column',p1:1,p2:3,p3:0,columnDefault:{expression,affinity}},
   {code:'ResultRow',p1:3,p2:1},
   {code:'Column',p1:2,p2:3,p3:0},{code:'ResultRow',p1:3,p2:1},
   {code:'NullRow',p1:0},{code:'Column',p1:1,p2:3,p3:0},
   {code:'ResultRow',p1:3,p2:1},{code:'Halt'}
  ],registers:4,columns:[{name:'default'}],parameters:[],encoding,maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){for(const value of [expected,null,null]){assert.equal(await st.step(),'row');assert.deepEqual(st.column(0),value);}assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);}}finally{st.finalize();}
 }
});

test('aggregate value preserves state for inverse while final publishes and resets',async()=>{
 const st=new VdbeStatement({ops:[
  {code:'Integer',p1:7n,p2:0},{code:'AggStep',name:'sum',args:[0],p2:1,collation:'binary',windowInverse:true},
  {code:'AggValue',name:'sum',p1:1,p2:2},{code:'ResultRow',p1:2,p2:1},
  {code:'AggValue',name:'sum',p1:1,p2:2},{code:'ResultRow',p1:2,p2:1},
  {code:'AggInverse',name:'sum',args:[0],p2:1,collation:'binary'},
  {code:'AggFinal',name:'sum',p1:1},{code:'ResultRow',p1:1,p2:1},{code:'Halt'}
 ],registers:3,columns:[{name:'sum'}],parameters:[],encoding:'utf-8',maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
 try{for(let pass=0;pass<2;pass++){
  for(const expected of [7n,7n,null]){assert.equal(await st.step(),'row');assert.equal(st.column(0),expected);}
  assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
 }}finally{st.finalize();}
});

test('window extrema application removes duplicate entries and skips NULL',async()=>{
 for(const name of ['min','max']){
  const ops=[{code:'Integer',p1:2n,p2:0},{code:'AggStep',name,args:[0],p2:1,collation:'binary',windowInverse:true},
   {code:'AggStep',name,args:[0],p2:1,collation:'binary',windowInverse:true},
   {code:'Null',p2:0},{code:'AggStep',name,args:[0],p2:1,collation:'binary',windowInverse:true},
   {code:'AggInverse',name,args:[0],p2:1,collation:'binary'},
   {code:'Integer',p1:2n,p2:0},{code:'AggInverse',name,args:[0],p2:1,collation:'binary'},
   {code:'AggValue',name,p1:1,p2:2},{code:'ResultRow',p1:2,p2:1},
   {code:'AggInverse',name,args:[0],p2:1,collation:'binary'},
   {code:'AggValue',name,p1:1,p2:2},{code:'ResultRow',p1:2,p2:1},{code:'Halt'}];
  const st=new VdbeStatement({ops,registers:3,columns:[{name:'extremum'}],parameters:[],encoding:'utf-8',maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxBytes:1000000,maxEntries:100,maxKeyBytes:10000}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   assert.equal(await st.step(),'row');assert.equal(st.column(0),2n);
   assert.equal(await st.step(),'row');assert.equal(st.column(0),null);
   assert.equal(await st.step(),'done');st.reset();assert.equal(st.privateAccounting().ownedBytes,0);
  }}finally{st.finalize();}
 }
});

test('CompareJump applies permutation before BIGNULL then DESC',async()=>{
 for(const desc of [false,true])for(const nullsLarge of [false,true]){
  const keyInfo=new KeyInfo({encoding:'utf-8',totalFieldCount:2,keyFieldCount:2,terms:[{collation:'nocase',desc,nullsLarge},{collation:'binary'}]});
  const expected=(nullsLarge?1:-1)*(desc?-1:1);
  const st=new VdbeStatement({ops:[
   {code:'Integer',p1:99n,p2:0},{code:'Null',p2:1},
   {code:'Integer',p1:0n,p2:2},{code:'Integer',p1:1n,p2:3},
   {code:'CompareJump',left:0,right:2,count:2,permutation:[1,0],keyInfo,less:5,equal:7,greater:9},
   {code:'Integer',p1:-1n,p2:4},{code:'Goto',p2:10},
   {code:'Integer',p1:0n,p2:4},{code:'Goto',p2:10},
   {code:'Integer',p1:1n,p2:4},{code:'ResultRow',p1:4,p2:1},{code:'Halt'}
  ],registers:5,columns:[{name:'comparison'}],parameters:[],encoding:'utf-8',maxWorkUnits:10000,maxResultBytes:10000,privateStateLimits:{maxBytes:2200,maxEntries:1,maxKeyBytes:1100}},()=>{},()=>()=>{},()=>{});
  try{for(let pass=0;pass<2;pass++){
   assert.equal(await st.step(),'row');assert.equal(st.column(0),BigInt(expected));
   assert.equal(await st.step(),'done');st.reset();
  }}finally{st.finalize();}
 }
});

test('mixed pending/void compare terms, stable merge publication and failed-sort cleanup',async()=>{
 const keyInfo=new KeyInfo({encoding:'utf-8',totalFieldCount:3,keyFieldCount:3,terms:[{},{},{}]});
 const m=n=>{const v=new Mem();v.setInt64(BigInt(n));return v};
 for(const failAt of [0,2,4]){
  const budget=new PrivateStateByteBudget(96),s=new SorterCursor(keyInfo,{maxEntries:3,maxKeyBytes:24,maxBytes:96},budget);
  for(const [last,payload] of [[2,20],[1,10],[1,11]])await s.insert([m(1),m(1),m(last)],[m(payload)],{checkpoint(){}});
  let count=0;const error=new Error('pending compare/merge failure');
  try{
   const pending=s.sort({checkpoint(units){assert.equal(units,1);count++;if(count===failAt)return Promise.reject(error);if(count%2===0)return Promise.resolve();}});
   // No partially merged ordering is published while comparison/move is pending.
   const original=[];for(let ok=s.first();ok;ok=s.next())original.push(s.data()[0].integerValue());
   assert.deepEqual(original,[20n,10n,11n]);assert.equal(budget.usedBytes,96);
   if(failAt){await assert.rejects(pending,e=>e===error);const unchanged=[];for(let ok=s.first();ok;ok=s.next())unchanged.push(s.data()[0].integerValue());assert.deepEqual(unchanged,original);}
   else{await pending;assert.equal(count,15,'three comparisons of three terms plus six merge moves');const rows=[];for(let ok=s.first();ok;ok=s.next())rows.push(s.data()[0].integerValue());assert.deepEqual(rows,[10n,11n,20n]);}
  }finally{s.close();assert.equal(budget.usedBytes,0);}
 }
});

// Observe the real VM-supplied control; do not reproduce its remaining-units loop.
// Pinned vdbe.c check_for_interrupt checks interrupt before progress; reset in
// vdbeaux.c halts partial execution before transferring the saved error.
const info=new KeyInfo({encoding:'utf-8',totalFieldCount:1,keyFieldCount:1,terms:[{}]});
// Whole-owner budget: owned String backing (1100) and independent sorter key
// (1100) overlap. Native OP_String borrows static P4; this VM owns its text.
function statement(){return new VdbeStatement({ops:[
 {code:'SorterOpen',p1:0,keyInfo:info},{code:'String8',p1:new TextEncoder().encode('x'.repeat(1100)),p2:0},
 {code:'SorterInsert',p1:0,keyStart:0,keyCount:1,payload:0,payloadCount:0},
 {code:'SorterSort',p1:0,emptyJump:7},{code:'SorterData',p1:0,p2:1,count:0},
 {code:'Integer',p1:19n,p2:1},{code:'ResultRow',p1:1,p2:1},{code:'Halt'}
],registers:2,columns:[{name:'n'}],parameters:[],encoding:'utf-8',maxWorkUnits:10000,maxResultBytes:10000,privateStateLimits:{maxBytes:2200,maxEntries:1,maxKeyBytes:1100}},()=>{},()=>()=>{},()=>{});}

test('production observation owns fresh execution and stable program identities',async()=>{
 const a=statement(),b=statement();
 try{
  assert.equal(a.privateAccounting().executionId,null);
  const prepared=a.privateAccounting();
  assert.deepEqual(prepared.executedOps,[]);
  assert.ok(prepared.emittedOps.includes('SorterInsert'));
  assert.ok(Object.isFrozen(prepared.emittedOps));
  assert.equal(await a.step(),'row');
  const first=a.privateAccounting(),retained=JSON.stringify(first);
  assert.ok(first.ownedBytes>0);assert.ok(first.ownerId>0);
  assert.equal(first.chargedBytes-first.refundedBytes,first.ownedBytes);
  assert.ok(first.executionId);assert.ok(first.planId);assert.ok(Object.isFrozen(first));
  assert.ok(Object.isFrozen(first.executedOps));
  assert.ok(first.executedOps.includes('ResultRow'));
  assert.equal(first.executedOps.includes('Halt'),false);
  assert.equal(first.emittedOps.includes('Halt'),true);
  assert.deepEqual(prepared.executedOps,[]);
  assert.equal(await a.step(),'done');assert.equal(a.privateAccounting().executionId,first.executionId);
  assert.equal(await a.step(),'done');assert.equal(a.privateAccounting().executionId,first.executionId);
  await b.step();const survivor=b.privateAccounting();
  assert.notEqual(survivor.executionId,first.executionId);
  a.reset();assert.equal(a.privateAccounting().executionId,null);
  const released=a.privateAccounting();assert.equal(released.ownerId,first.ownerId);
  assert.equal(released.ownedBytes,0);assert.equal(released.chargedBytes,released.refundedBytes);
  assert.deepEqual(a.privateAccounting().executedOps,[]);
  await a.step();const second=a.privateAccounting();
  assert.notEqual(second.executionId,first.executionId);assert.equal(second.planId,first.planId);
  assert.notEqual(second.ownerId,first.ownerId);assert.notEqual(second.ownerId,survivor.ownerId);
  assert.equal(second.chargedBytes,first.chargedBytes);
  assert.equal(second.chargedBytes-second.refundedBytes,second.ownedBytes);
  assert.equal(JSON.stringify(first),retained);
  assert.deepEqual(b.privateAccounting(),survivor);
 }finally{a.finalize();b.finalize();}
});

test('PRIVATE units>256 resumes multiple pending/void quanta exactly, failures clean up and reset',async()=>{
 const insert=SorterCursor.prototype.insert,host=VdbeHostAdmission.prototype.checkpoint;
 const clock=Date.now;
 try{for(const mode of ['success','cancel-before','cancel-after','deadline-before','deadline-after','throw','reject','cancel-after-late','deadline-after-late','reject-late']){
  let inInsert=false,reads=0,aborted=false,expired=false,quanta=[],charges=[],calls=0;
  const reason={mode},failure=new Error(mode);
  const signal={get aborted(){if(inInsert)reads++;return aborted},reason};
  Date.now=()=>expired?100:0;
  SorterCursor.prototype.insert=async function(key,payload,control){
   inInsert=true;
   try{return await insert.call(this,key,payload,{checkpoint(n=0){charges.push(n);return control.checkpoint(n)}})}finally{inInsert=false;}
  };
  VdbeHostAdmission.prototype.checkpoint=function(){
   assert.equal(inInsert,true,'host checkpoint is inside private insertion');
   quanta.push(reads);calls++;
   if(calls===1){
    if(mode==='throw')throw failure;
    if(mode==='reject')return Promise.reject(failure);
    if(mode.endsWith('before')){aborted=mode.startsWith('cancel');expired=mode.startsWith('deadline');}
    return Promise.resolve().then(()=>{if(mode.endsWith('after')){aborted=mode.startsWith('cancel');expired=mode.startsWith('deadline');}});
   }
   if(calls===3&&mode.endsWith('-late')){
    if(mode==='reject-late')return Promise.reject(failure);
    return Promise.resolve().then(()=>{aborted=mode.startsWith('cancel');expired=mode.startsWith('deadline');});
   }
   if(calls%2===1)return Promise.resolve(); // alternating pending/void
  };
  const s=statement();
  if(mode==='success'){
   assert.equal(await s.step({signal,timeoutMs:50}),'row');assert.equal(s.columnInteger(0),19n);
   assert.deepEqual(quanta,[253,509,765,1021]);
   assert.deepEqual(charges,[1101,0,0]);assert.equal(reads,1104,'each charged unit plus final and growth probes, no skip/duplicate');
   assert.equal(await s.step(),'done');s.reset();
  }else{
   let saved;await assert.rejects(s.step({signal,timeoutMs:50}),e=>{saved=e;return mode==='throw'||mode.startsWith('reject')?e===failure:e.kind===(mode.startsWith('cancel')?'cancelled':'timeout')});
   assert.deepEqual(quanta,mode.endsWith('-late')?[253,509,765]:[253]);assert.deepEqual(charges,[1101]);
   assert.equal(reads,(mode.endsWith('-late')?765:253)+(mode==='throw'||mode.startsWith('reject')?0:1),'first post-resume probe rejects before another debit');
   await assert.rejects(s.step(),e=>e===saved);assert.throws(()=>s.reset(),e=>e===saved);
   // A retry under the exact one-entry/2200-byte whole-owner cap proves rollback/close released ownership.
   aborted=false;expired=false;calls=0;quanta=[];charges=[];reads=0;
   VdbeHostAdmission.prototype.checkpoint=()=>undefined;
   assert.equal(await s.step(),'row');assert.equal(s.columnInteger(0),19n);s.reset();
  }
  s.finalize();
 }}finally{SorterCursor.prototype.insert=insert;VdbeHostAdmission.prototype.checkpoint=host;Date.now=clock;}
});
