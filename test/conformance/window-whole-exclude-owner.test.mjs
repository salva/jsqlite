import test from 'node:test';
import assert from 'node:assert/strict';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {compileWindowSelectLowering} from '../../src/internal/vdbe.ts';
import {open} from '../../src/index.ts';
import {EphemeralIndexCursor} from '../../src/internal/private-state.ts';
import fs from 'node:fs';
import http from 'node:http';
import {privateAccounting} from './public-api-adapter.mjs';

const table={kind:'table',name:'t',tableName:'t',rootPage:2,sql:'',columns:[{name:'i',declaredType:'INTEGER',affinity:'integer',collation:null}],indexes:[],withoutRowid:false,primaryKey:[],storageKey:[],nRowLogEst:200};
const schema={tables:new Map([['t',table]])};
for(const exclusion of ['', ' EXCLUDE NO OTHERS', ' EXCLUDE GROUP'])test(`whole ROWS frame owner: ${exclusion||'implicit'}`,()=>{
 const sql=`SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING${exclusion}) FROM t ORDER BY i`;
 const {program}=compileWindowSelectLowering(expandAndResolveSelect(parseSql(sql).statement,schema),'utf-8',{encoding:'utf-8'});
 if(!exclusion){
  assert.ok(program.ops.some(op=>op.code==='AggValue'&&op.name==='sum'));
  assert.ok(program.ops.some(op=>op.code==='EphemeralDelete'));
 }else{
  const application=program.ops.filter(op=>op.code==='OpenDup').at(-1).p1;
  const {ops}=program;
  const rewind=ops.findIndex(op=>op.code==='EphemeralRewind'&&op.p1===application);
  assert.ok(rewind>=0,'explicit EXCLUDE scans the application cursor');
  const next=ops.findIndex((op,pc)=>pc>rewind&&op.code==='EphemeralNext'&&op.p1===application);
  assert.equal(ops[next].p2,rewind+1,'application loop returns to the payload read');
  assert.equal(ops[rewind].p2,next+1,'empty application cursor still reaches finalization');
  const body=ops.slice(rewind+1,next);
  assert.equal(body.some(op=>op.code==='CompareGroup'),exclusion===' EXCLUDE GROUP');
  const step=body.find(op=>op.code==='AggStep'&&op.name==='sum');
  assert.ok(step,'application loop drives sum');
  assert.equal(ops[next+1].code,'AggFinal');
  assert.equal(ops[next+1].p1,step.p2);
  const handoff=ops.findIndex((op,pc)=>pc>next&&op.code==='Yield');
  assert.ok(handoff>next+1&&ops[handoff+1].code==='Goto');
  assert.ok(ops[handoff+1].p2<rewind,'resume returns to the next output row, not the old scan');
  assert.ok(!ops.some(op=>op.code==='EphemeralDelete'));
 }
});

test('whole EXCLUDE scan resumes per row and tears down mid-scan without replay',async()=>{
 const bytes=fs.readFileSync(new URL('../fixtures/aggregate-window/typed.db',import.meta.url));
 const server=http.createServer((req,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const first=EphemeralIndexCursor.prototype.first,next=EphemeralIndexCursor.prototype.next,now=Date.now;
 let db,stmt,application,active=false,rewinds=0,advances=0,interrupt;
 EphemeralIndexCursor.prototype.first=function(){
  const found=first.call(this);
  if(active){application??=this;if(this===application)rewinds++;}
  return found;
 };
 EphemeralIndexCursor.prototype.next=function(){
  const found=next.call(this);
  if(this===application){advances++;interrupt?.();}
  return found;
 };
 const fresh=()=>{application=undefined;rewinds=0;advances=0;};
 const released=()=>{const a=privateAccounting(stmt);assert.equal(a.ownedBytes,0);assert.equal(a.openCursors,0);assert.equal(a.chargedBytes,a.refundedBytes);};
 try{
  db=await open(new Request(`http://127.0.0.1:${server.address().port}/fixture`));
  stmt=db.prepare('SELECT i,sum(i) OVER (ORDER BY i ROWS BETWEEN UNBOUNDED PRECEDING AND UNBOUNDED FOLLOWING EXCLUDE NO OTHERS) FROM t WHERE i>?1 ORDER BY i').statement;
  stmt.bind(1,0n);active=true;
  for(let i=1;i<=3;i++){
   assert.equal(await stmt.step(),'row');assert.equal(stmt.column(0),BigInt(i));assert.equal(stmt.column(1),6n);
   assert.equal(rewinds,i);assert.equal(advances,i*3);
   const a=privateAccounting(stmt);assert.ok(a.ownedBytes>0);assert.ok(a.executedOps.includes('AggFinal'));
  }
  assert.equal(await stmt.step(),'done');released();stmt.reset();
  const controller=new AbortController(),reason=new Error('after first application Next');
  fresh();interrupt=()=>controller.abort(reason);let saved;
  await assert.rejects(stmt.step({signal:controller.signal}),error=>{saved=error;return error.kind==='cancelled'&&error.cause===reason;});
  assert.equal(rewinds,1);assert.equal(advances,1);released();
  await assert.rejects(stmt.step(),error=>error===saved);assert.equal(advances,1);
  assert.throws(()=>stmt.reset(),error=>error===saved);
  // Advance the VM's deadline clock only after the scan has begun.
  fresh();let expired=false;Date.now=()=>expired?1_001:1_000;
  interrupt=()=>{expired=true;};
  try{
   await assert.rejects(stmt.step({timeoutMs:1}),error=>{saved=error;return error.kind==='timeout';});
   assert.equal(rewinds,1);assert.equal(advances,1);released();
   assert.throws(()=>stmt.reset(),error=>error===saved);
  }finally{Date.now=now;}
  fresh();interrupt=undefined;stmt.bind(1,1n);
  assert.equal(await stmt.step(),'row');assert.equal(stmt.column(0),2n);assert.equal(stmt.column(1),5n);
  assert.equal(rewinds,1);assert.equal(advances,2);
  stmt.finalize();released();stmt=undefined;
 }finally{
  EphemeralIndexCursor.prototype.first=first;EphemeralIndexCursor.prototype.next=next;
  stmt?.finalize();db?.closeDeferred();await new Promise(r=>server.close(r));
 }
});
