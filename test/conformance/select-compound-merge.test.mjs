import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

const {generationId}=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url)));

// Resolve the recipient from the consumer, not from an opcode in the branch
// under test. These witnesses have one result column and one outer consumer.
function rootRecipient(ops,kind){
 if(kind==='output')return {kind};
 if(kind==='set'){
  const lookup=ops.findLast(op=>op.code==='InSet');
  return {kind,cursor:lookup.p1};
 }
 const output=ops.findLastIndex(op=>op.code==='ResultRow');
 const read=ops[output-1];
 assert.equal(read.code,'Copy');
 assert.equal(read.p2,ops[output].p1);
 if(kind==='coroutine'){
  const resume=ops[output-2];
  assert.equal(resume.code,'Yield');
  const init=ops.find(op=>op.code==='InitCoroutine'&&op.p1===resume.p1);
  assert.equal(init.p2,output-2);
  return {kind,register:resume.p1,first:read.p1};
 }
 return {kind,register:read.p1};
}

function assertPublication(body,dest,row,width,publishes,label){
 // The native skip cases jump directly to arm advance, with no publication
 // or duplicate bookkeeping. Do not let a wrong recipient look like a skip.
 if(!publishes){assert.deepEqual(body,[],label);return;}
 const matches=body.map((op,i)=>({op,i})).filter(({op})=>{
  switch(dest.kind){
   case 'output':return op.code==='ResultRow';
   case 'set':return op.code==='IdxInsert'&&op.p1===dest.cursor;
   case 'mem':return op.code==='Copy'&&op.p2===dest.register;
   case 'exists':return op.code==='Integer'&&op.p2===dest.register;
   case 'coroutine':return op.code==='Yield'&&op.p1===dest.register;
  }
 });
 assert.equal(matches.length,1,`${label}: destination publication`);
 const [{op,i}]=matches;
 switch(dest.kind){
  case 'output':assert.deepEqual(op,{code:'ResultRow',p1:row,p2:width},label);break;
  case 'set':
   assert.deepEqual(op,{code:'IdxInsert',p1:dest.cursor,p2:op.p2,keyStart:row,keyCount:width,consumeRecord:true},label);
   assert.ok(Number.isInteger(op.p2)&&op.p2>0,label);
   assert.deepEqual(body[i-1],{code:'MakeRecord',p1:row,p2:width,p3:op.p2},label);
   break;
  case 'mem':assert.deepEqual(op,{code:'Copy',p1:row,p2:dest.register},label);break;
  case 'exists':assert.deepEqual(op,{code:'Integer',p1:1n,p2:dest.register},label);break;
  case 'coroutine':
   assert.deepEqual(op,{code:'Yield',p1:dest.register,p2:0},label);
   for(let j=0;j<width;j++)assert.deepEqual(body[i-width+j],{code:'Copy',p1:row+j,p2:dest.first+j},label);
   break;
 }
 return i;
}

function assertMergeBranches(ops,pc,dest,operator,sql){
 const cmp=ops[pc];
 const [startA,startB]=ops.slice(pc-2,pc);
 assert.equal(startA.code,'Yield',sql);
 assert.equal(startB.code,'Yield',sql);
 assert.notEqual(startA.p1,startB.p1,sql);
 if(dest.kind==='coroutine')assert.ok(![startA.p1,startB.p1].includes(dest.register),sql);
 const greaterGoto=ops.findIndex((op,i)=>i>cmp.greater&&op.code==='Goto'&&op.p2===pc);
 assert.ok(pc<cmp.less&&cmp.less<cmp.equal&&cmp.equal<cmp.greater&&cmp.greater<greaterGoto,sql);
 const eofA=greaterGoto+1;
 const branches=[
  ['less',cmp.less,cmp.equal,startA.p1,eofA,cmp.left,operator!=='INTERSECT'],
  ['equal',cmp.equal,cmp.greater,startA.p1,eofA,cmp.left,operator==='INTERSECT'],
  ['greater',cmp.greater,greaterGoto+1,startB.p1,startB.p2,cmp.right,operator==='UNION'],
 ];
 for(const [name,first,end,arm,eof,row,publishes] of branches){
  const label=`${sql}: ${name}`;
  assert.deepEqual(ops[end-2],{code:'Yield',p1:arm,p2:eof},label);
  assert.deepEqual(ops[end-1],{code:'Goto',p2:pc},label);
  const body=ops.slice(first,end-2);
  const publication=assertPublication(body,dest,row,cmp.count,publishes,label);
  if(operator==='UNION'&&name==='less'&&['mem','exists','coroutine'].includes(dest.kind)){
   // Y89's control: mask just the delivery opcode in a test-only view of
   // the finalized branch. Bookkeeping (and, for Yield, arm advance) stays.
   const without=body.filter((_,i)=>i!==publication);
   const oldOpcode={mem:'Copy',exists:'Integer',coroutine:'Yield'}[dest.kind];
   const oldWindow=ops.slice(cmp.less,cmp.greater+1).filter((_,i)=>i!==publication);
   assert.ok(oldWindow.some(op=>op.code===oldOpcode),label);
   assert.throws(()=>assertPublication(without,dest,row,cmp.count,true,label),/destination publication/);
  }
 }
}
for(const encoding of ['utf8','utf16le','utf16be']){
 test(`admitted non-ALL compounds use the same-builder merge in ${encoding}`,()=>{
  const storage=ImmutableStorage.open(fs.readFileSync(new URL(`../fixtures/generations/${generationId}/generated/subquery-${encoding}.db`,import.meta.url)));
  const db=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
  const compile=sql=>compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,db,db.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false).ops;
  for(const operator of ['UNION','EXCEPT','INTERSECT']){
   const compound=`SELECT 3 AS x ${operator} SELECT 3 ${operator} SELECT 1 ORDER BY 1`;
   for(const [sql,kind] of [
    [compound,'output'],[`SELECT (${compound})`,'mem'],[`SELECT 3 IN (${compound})`,'set'],
    [`SELECT EXISTS(${compound})`,'exists'],[`SELECT d.x FROM (${compound}) AS d`,'coroutine'],
   ]){
    const ops=compile(sql),comparisons=ops.flatMap((op,pc)=>op.code==='CompareJump'?[pc]:[]);
    assert.equal(comparisons.length,2,sql);
    const [inner,root]=comparisons;
    for(const pc of comparisons){
     assert.equal(ops[pc].count,1,sql);
     assert.deepEqual(ops[pc].permutation,[0],sql);
     assert.equal(ops[pc].keyInfo.encoding,db.encoding,sql);
    }
    const startA=ops[root-2];
    const initA=ops.find(op=>op.code==='InitCoroutine'&&op.p1===startA.p1);
    assert.ok(initA.p3<=inner&&inner<initA.p2,sql);
    assertMergeBranches(ops,inner,{kind:'coroutine',register:startA.p1,first:ops[root].left},operator,sql);
    assertMergeBranches(ops,root,rootRecipient(ops,kind),operator,sql);
   }
  }
  assert.ok(!compile('SELECT 1 UNION ALL SELECT 2').some(op=>op.code==='CompareJump'));
 });
}
