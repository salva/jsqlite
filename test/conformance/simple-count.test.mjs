// Capture with capture-simple-count.py against the pinned normal and DEBUG
// libraries in SIMPLE_COUNT_ORACLE_DIR (see guide). No native runtime dependency.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {createServer} from 'node:http';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {BtreeDatabase} from '../../src/internal/btree.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const dir=process.env.SIMPLE_COUNT_ORACLE_DIR;
test('pinned native and public exact Count, including failed and reusable statement paths',{skip:!dir},async()=>{
 const read=name=>readFileSync(join(dir,name));
 const native=JSON.parse(read('native.json'));
 const retainedOrder=['derived_order','derived_bounded_order','cte_bounded_order','required_aggregate_order'];
 const omittedOrder=['derived_redundant_order','cte_redundant_order','scalar_redundant_order'];
 const traces=new Map(read('native-trace.txt').toString().split(/^CASE /m).slice(1).map(block=>{
  const [label,...lines]=block.split('\n');
  const counts=lines.flatMap((line,i)=>{
   const count=/^\s*\d+ Count\s+(\d+)\s+\d+\s+0\s/.exec(line);
   if(!count)return [];
   const opened=lines.slice(0,i).reverse().map(s=>/^\s*\d+ OpenRead\s+(\d+)\s+(\d+)\s+\d+\s+(\S+)/.exec(s)).find(o=>o?.[1]===count[1]);
   assert(opened,label);
   return [{root:Number(opened[2]),kind:opened[3].startsWith('k(')?'index':'table'}];
  });
  return [label,{counts,coroutine:lines.some(line=>/^\s*\d+ InitCoroutine\s/.test(line))}];
 }));
 const fixtures=new Map(Object.entries(native).map(([enc,n])=>{
  const bytes=read(`${enc}.db`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),n.sha256);
  return [enc,bytes];
 }));
 // Damage a reached final-right child, not the index root or catalog.
 const corruptRoots=new Map();
 for(const [enc,fixture] of fixtures){
  const corrupt=Buffer.from(fixture);
  const root=native[enc].cases.complete.counts[0].root;
  assert.equal(corrupt[(root-1)*512],2);
  const child=corrupt.readUInt32BE((root-1)*512+8);
  assert(child>1&&child!==root);
  corrupt[(child-1)*512]=0;
  corruptRoots.set(enc,corrupt);
 }
 for(const [enc,corrupt] of corruptRoots)fixtures.set(`corrupt-${enc}`,corrupt);
 const server=createServer((req,res)=>{
  const bytes=fixtures.get(req.url.slice(1));
  if(!bytes){res.writeHead(404).end();return;}
  res.writeHead(200,{'Content-Length':bytes.length,'Content-Type':'application/octet-stream'}).end(bytes);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const connect=enc=>open(`http://127.0.0.1:${server.address().port}/${enc}`);
 let emitted=[],reached=[],checks=0,abort;
 const finish=SelectProgramBuilder.prototype.finish,count=BtreeDatabase.prototype.countEntries;
 SelectProgramBuilder.prototype.finish=function(...args){
  const ops=finish.apply(this,args);
  for(let i=0;i<ops.length;i++)if(ops[i].code==='Count'){
   const op=ops[i],before=ops[i-1],after=ops[i+1];
   assert.equal(before.code,'OpenRead');assert.equal(before.p2,op.p1);
   assert.equal(after.code,'CloseCountRead');assert.equal(after.p1,op.p1);
   emitted.push({root:before.p1,kind:before.countKind});
  }
  return ops;
 };
 BtreeDatabase.prototype.countEntries=function(root,kind,control){
  reached.push({root,kind});
  return count.call(this,root,kind,{checkpoint(units){
   if(++checks===4)abort?.abort('during Count');
   return control.checkpoint(units);
  }});
 };
 const noRow=s=>assert.throws(()=>s.column(0));
 const clean=s=>assert.equal(privateAccounting(s).openCursors,0);
 try{
  for(const [enc,n] of Object.entries(native)){
   const db=await connect(enc);
   try{
    for(const [key,w] of Object.entries(n.cases)){
     const label=`${enc} ${key}`;
     emitted=[];reached=[];
     const s=db.prepare(w.sql).statement;
     try{
      const expected=w.counts.map(({root,kind})=>({root,kind}));
      // Nested builder snapshots can repeat a program fragment. The final
      // program dispatch and native reached sequence are asserted separately.
      assert.deepEqual(emitted.filter((x,i)=>emitted.findIndex(y=>y.root===x.root&&y.kind===x.kind)===i),expected,label);
      assert.equal(privateAccounting(s).emittedOps.includes('Count'),expected.length>0,label);
      assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),w.cols,label);
      const rows=[];
      while(await s.step()==='row'){
       if(reached.length)assert(privateAccounting(s).executedOps.includes('CloseCountRead'),label);
       rows.push(Array.from({length:s.columnCount},(_,i)=>{
        const type=s.columnType(i),value=s.column(i);
        if(type==='integer')assert.equal(typeof value,'bigint',label);
        return {type,value:type==='integer'?String(value):value};
       }));
      }
      assert.deepEqual(rows,w.rows,label);
      const trace=traces.get(label);
      assert(trace,label);
      assert.deepEqual(reached,trace.counts,label);
      const {executedOps}=privateAccounting(s);
      if(retainedOrder.includes(key)||omittedOrder.includes(key)){
       const retained=retainedOrder.includes(key);
       assert.equal(trace.coroutine,retained,label);
       assert.equal(executedOps.includes('InitCoroutine'),retained,label);
      }
      assert.equal(executedOps.includes('Count'),reached.length>0,label);
      if(expected.length)assert(!executedOps.includes('AggStep')&&!executedOps.includes('AggFinal'),label);
      clean(s);noRow(s);
     }finally{s.finalize();}
    }
    for(const {sql,code,message} of Object.values(n.errors))
     assert.throws(()=>db.prepare(sql),{kind:'sqlite',code,message});
    for(const source of ['t','(SELECT * FROM t)','cx']){
     const prefix=source==='cx'?'WITH cx AS (SELECT * FROM t) ':'';
     const s=db.prepare(`${prefix}SELECT count(*) FROM ${source} LIMIT :n OFFSET :o`).statement;
     try{
      s.bind(':n',0n);s.bind(':o',0n);reached=[];
      assert.equal(await s.step(),'done');assert.deepEqual(reached,[]);clean(s);noRow(s);
      s.reset();s.bind(':n',1n);s.bind(':o',1n);reached=[];
      assert.equal(await s.step(),'done');assert.equal(reached.length,1,source);clean(s);noRow(s);
      s.reset();s.bind(':o',0n);checks=0;abort=new AbortController();
      await assert.rejects(s.step({signal:abort.signal}),{kind:'cancelled'});
      assert.equal(checks,4);clean(s);noRow(s);
      assert.throws(()=>s.reset(),{kind:'cancelled'});abort=undefined;
      checks=0;
      await assert.rejects(s.step({maxWorkUnits:20}),{kind:'limit'});
      assert(checks>4);clean(s);noRow(s);
      assert.throws(()=>s.reset(),{kind:'limit'});
      for(let run=0;run<2;run++){
       assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),120n);
       clean(s);assert.equal(await s.step(),'done');s.reset();
      }
     }finally{s.finalize();}
    }
   }finally{db.close();}
   console.log(`${enc}: ${Object.keys(n.cases).length} oracle cases plus reuse/cancellation/limit`);
  }
  for(const enc of Object.keys(native)){
   const db=await connect(`corrupt-${enc}`);
   try{
    const s=db.prepare('SELECT count(*) FROM t').statement;
    try{
     checks=0;
     await assert.rejects(s.step(),{kind:'sqlite',code:11});
     assert(checks>4);clean(s);noRow(s);
     assert.throws(()=>s.reset(),{kind:'sqlite',code:11});
    }finally{s.finalize();}
    const intact=db.prepare('SELECT count(*) FROM t NOT INDEXED').statement;
    try{assert.equal(await intact.step(),'row');assert.equal(intact.column(0),120n);clean(intact);}finally{intact.finalize();}
   }finally{db.close();}
  }
 }finally{
  SelectProgramBuilder.prototype.finish=finish;
  BtreeDatabase.prototype.countEntries=count;
  await new Promise(resolve=>server.close(resolve));
 }
});
