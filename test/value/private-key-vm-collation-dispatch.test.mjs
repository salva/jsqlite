import test from 'node:test';
import assert from 'node:assert/strict';
import {VdbeStatement} from '../../src/internal/vdbe.ts';
import {KeyInfo} from '../../src/internal/comparison.ts';

const utf8=new TextEncoder();
const spell=(mode,group,i)=>mode==='nocase'&&i%2?group.toUpperCase():mode==='rtrim'&&i%2?group+'   ':group;
function residentHex(value,encoding){
 const bytes=Buffer.from(value,encoding==='utf-8'?'utf8':'utf16le');
 return (encoding==='utf-16be'?bytes.swap16():bytes).toString('hex');
}
function program(encoding,collation,reverse,spellMode,probe){
 const info=new KeyInfo({encoding,totalFieldCount:3,keyFieldCount:2,terms:[{collation},{},{}]});
 const ops=[{code:'OpenEphemeral',p1:0,keyInfo:info,p4KeyInfo:info}];
 for(const group of ['c','b','a'])for(let i=39;i>=0;i--){
  const value=spell(spellMode,group,i);
  ops.push({code:'String8',p1:utf8.encode(value),p2:1},{code:'Integer',p1:BigInt(i),p2:2},
   {code:'Blob',p1:new Uint8Array(180).fill(17),p2:3},
   {code:'MakeRecord',p1:1,p2:3,p3:4},{code:'IdxInsert',p1:0,p2:4,keyStart:1,keyCount:2});
 }
 ops.push({code:'String8',p1:utf8.encode(probe),p2:1});
 const common={p1:0,keys:[1],affinities:['blob'],keyInfo:info};
 const seek=ops.length;ops.push({code:'IndexSeekPrefix',...common,reverse,p2:0});
 const loop=ops.length;ops.push({code:'IndexPrefixEnd',...common,p2:0},
  {code:'Column',p1:1,p2:5,p3:0},{code:'Column',p1:0,p2:6,p3:0},{code:'Copy',p1:1,p2:7},
  {code:'ResultRow',p1:5,p2:3},{code:reverse?'IndexPrev':'IndexNext',p1:0,p2:loop});
 const end=ops.length;ops.push({code:'Halt'});ops[seek].p2=end;ops[loop].p2=end;
 return {encoding,registers:8,parameters:[],columns:[{name:'suffix'},{name:'group'},{name:'probe'}],maxWorkUnits:2000000,maxResultBytes:10000,privateStateLimits:{maxEntries:200,maxKeyBytes:10000,maxBytes:4000000},ops};
}
for(const encoding of ['utf-8','utf-16le','utf-16be'])
for(const collation of ['binary','nocase','rtrim'])
for(const reverse of [false,true])test(`VM multipage ${encoding}/${collation}/${reverse?'reverse':'forward'} prefix and reset`,async()=>{
 const expected=Array.from({length:40},(_,i)=>BigInt(reverse?39-i:i));
 const cases=[{mode:collation,probe:'b',suffixes:expected},{mode:collation,probe:'d',suffixes:[]}];
 if(collation==='binary'){
  // Same packed spellings as NOCASE/RTRIM, but BINARY must split the group.
  for(const mode of ['nocase','rtrim'])cases.push({mode,probe:'b',suffixes:expected.filter(i=>i%2n===0n)});
 }else{
  cases.push({mode:collation,probe:spell(collation,'b',1),suffixes:expected});
 }
 for(const {mode,probe,suffixes} of cases){
  const statement=new VdbeStatement(program(encoding,collation,reverse,mode,probe),()=>{},()=>()=>{},()=>{});
  try{for(let run=0;run<2;run++){
   const rows=[];
   while(await statement.step()==='row'){
    const suffix=statement.column(0);
    rows.push(suffix);
    const group=spell(mode,'b',Number(suffix));
    for(const [column,value] of [[1,group],[2,probe]]){
     assert.equal(statement.columnType(column),'text');
     assert.equal(statement.column(column),value);
     assert.equal(Buffer.from(statement.columnBlob(column)).toString('hex'),residentHex(value,encoding));
    }
   }
   assert.deepEqual(rows,suffixes);
   assert.equal(await statement.step(),'done');
   assert.equal(statement.privateAccounting().ownedBytes,0);
   if(!run)statement.reset();
  }}finally{statement.finalize()}
 }
});
