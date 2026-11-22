import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {compileWindowSelectLowering} from '../../src/internal/vdbe.ts';

const table={kind:'table',name:'t',tableName:'t',rootPage:2,sql:'',columns:[{name:'i',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[],nRowLogEst:200};
const schema={tables:new Map([['t',table]])};
const frames=['ROWS BETWEEN 1 PRECEDING AND CURRENT ROW','GROUPS BETWEEN CURRENT ROW AND CURRENT ROW','ROWS BETWEEN 1 PRECEDING AND 1 FOLLOWING'];
for(const frame of frames){
 for(const explicit of [false,true])test(`${frame}: ${explicit?'explicit application':'implicit control'}`,()=>{
  const sql=`SELECT i,sum(i) OVER (ORDER BY i ${frame}${explicit?' EXCLUDE NO OTHERS':''}) FROM t ORDER BY i`;
  const {program:{ops}}=compileWindowSelectLowering(expandAndResolveSelect(parseSql(sql).statement,schema),'utf-8',{encoding:'utf-8'});
  if(!explicit){
   assert.ok(ops.some(op=>op.code==='AggValue'&&op.name==='sum'));
   if(frame.startsWith('ROWS'))assert.ok(ops.some(op=>op.code==='AggInverse')&&ops.some(op=>op.code==='EphemeralDelete'));
   return;
  }
  const application=ops.filter(op=>op.code==='OpenDup').at(-1).p1;
  const seeks=ops.flatMap((op,pc)=>op.code==='EphemeralSeekRowid'&&op.p1===application?[pc]:[]);
  const sorterNext=ops.findIndex(op=>op.code==='SorterNext');
  assert.equal(seeks.length,2,'normal and EOF each apply a frame');
  assert.ok(seeks[0]<sorterNext&&seeks[1]>sorterNext);
  for(const pc of seeks){
   const [seek,rowid,end,data]=ops.slice(pc,pc+4);
   assert.equal(rowid.code,'EphemeralRowid');assert.equal(rowid.p1,application);
   assert.equal(end.code,'IfRegisterGt');assert.equal(end.left,rowid.p2);assert.equal(end.jump,seek.jump);
   assert.equal(data.code,'EphemeralData');assert.equal(data.p1,application);
   const step=ops.slice(pc+4,seek.jump).find(op=>op.code==='AggStep');
   assert.deepEqual(ops.slice(seek.jump,seek.jump+3).map(op=>op.code),['AggFinal','Copy','Null']);
   assert.equal(ops[seek.jump].p1,step.p2);
   const ready=ops.findIndex((op,i)=>i>seek.jump&&op.code==='Yield');
   assert.equal(ops[ready-1].code,'Integer');assert.equal(ops[ready-1].p1,1n);
  }
  assert.ok(!ops.some(op=>op.code==='AggValue'||op.code==='AggInverse'));
  assert.ok(ops.slice(seeks[0],sorterNext).some(op=>op.code==='EphemeralDelete'));
 });
}
