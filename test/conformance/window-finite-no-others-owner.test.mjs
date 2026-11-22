import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {compileWindowSelectLowering} from '../../src/internal/vdbe.ts';

const table={kind:'table',name:'t',tableName:'t',rootPage:2,sql:'',columns:[{name:'i',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[],nRowLogEst:200};
const schema={tables:new Map([['t',table]])};
for(const bounds of ['1 FOLLOWING AND 2 FOLLOWING','2 PRECEDING AND 1 PRECEDING']){
 for(const explicit of [false,true])test(`${bounds}: ${explicit?'explicit application':'implicit control'}`,()=>{
  const sql=`SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN ${bounds}${explicit?' EXCLUDE NO OTHERS':''}) FROM t ORDER BY i DESC`;
  const {program:{ops}}=compileWindowSelectLowering(expandAndResolveSelect(parseSql(sql).statement,schema),'utf-8',{encoding:'utf-8'});
  const pcs=code=>ops.flatMap((op,pc)=>op.code===code?[pc]:[]);
  if(!explicit){
   assert.equal(pcs('EphemeralSeekRowid').length,0);
   for(const code of ['AggValue','AggInverse','EphemeralDelete'])assert.ok(pcs(code).length,code);
   return;
  }
  const app=ops.filter(op=>op.code==='OpenDup').at(-1);
  const next=pcs('SorterNext')[0];
  const seeks=pcs('EphemeralSeekRowid');
  assert.ok(seeks.some(pc=>pc<next)&&seeks.some(pc=>pc>next),'normal and flush applications');
  assert.equal(pcs('AggValue').length,0);
  assert.equal(pcs('AggInverse').length,0);
  for(const seek of seeks){
   assert.equal(ops[seek].p1,app.p1);
   assert.equal(ops[seek+2].code,'IfRegisterGt');
   assert.equal(ops[seek+3].code,'EphemeralData');
   const handoff=pcs('Yield').find(pc=>pc>seek);
   assert.ok(pcs('AggFinal').some(pc=>pc>seek&&pc<handoff));
  }
  assert.ok(pcs('EphemeralDelete').some(pc=>pc>seeks[0]&&pc<next));
  const eof=pcs('EndCoroutine').at(-1);
  assert.equal(ops[eof-1].code,'ClearEphemeral');
 });
}
