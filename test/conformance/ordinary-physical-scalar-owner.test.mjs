import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase} from '../../src/internal/btree.ts';
import {SorterCursor} from '../../src/internal/private-state.ts';

// SQLite 3.53.4, source id bf7c7f30031888f4e796e429ab3978879485813aaca6f641c7b33e4e09459bcc.
// Native C API records compared identical across these three committed images.
const read=name=>readFileSync(new URL(name,import.meta.url));
const cases=JSON.parse(read('./ordinary-physical-scalar-oracle.json'));
const {generationId}=JSON.parse(read('../fixtures/CURRENT.json'));
const onlyOuterScan=['mem-false','mem-consumed','mem-tie','mem-invariant','exists-distinct'];

for(const enc of ['utf8','utf16le','utf16be'])test(`ordinary physical scalar SELECT demand/lifetime (${enc})`,async t=>{
 let statement, events=[], scans=[];
 const scan=BtreeDatabase.prototype.tableScanCursor;
 t.mock.method(BtreeDatabase.prototype,'tableScanCursor',function(root){
  scans.push(root);
  return scan.call(this,root);
 });
 for(const method of ['first','next','data','close']){
  const original=SorterCursor.prototype[method];
  t.mock.method(SorterCursor.prototype,method,function(...args){
   const {executedOps}=statement.privateAccounting();
   const value=original.apply(this,args);
   events.push({cursor:this,method,empty:value===false,local:executedOps.includes('PrivateCursorClose'),halt:executedOps.includes('Halt')});
   return value;
  });
 }
 const bytes=read(`../fixtures/generations/${generationId}/generated/subquery-${enc}.db`);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open(`https://fixture.invalid/ordinary-scalar-${enc}`);
 try{
  for(const [name,sql,expected] of cases){
   if(expected[0].prepare){
    assert.throws(()=>db.prepare(sql),e=>e.code===expected[0].prepare&&e.message===expected[0].message,name);
    continue;
   }
   statement=db.prepare(sql).statement;
   try{
    const meta=Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i));
    let priorSorter;
    for(const target of expected){
     const {bind}=target, label=`${name} (${bind})`;
     events=[];scans=[];
     statement.clearBindings();bind.forEach((v,i)=>statement.bind(i+1,v));
     const rows=[],atRow=[];
     let rc=101,message=null,reset=0;
     try{
      while(await statement.step()==='row'){
       atRow.push({accounting:statement.privateAccounting(),events:events.length});
       rows.push(meta.map((_,i)=>{const type=statement.columnType(i);return [type,type==='integer'?String(statement.columnInteger(i)):statement.column(i)];}));
      }
     }catch(e){if(!e.code)throw e;rc=e.code;message=e.message;}
     const a=statement.privateAccounting(), ops=a.executedOps;
     assert.equal(a.openCursors,0,label);assert.equal(a.ownedBytes,0,label);
     const closes=events.filter(e=>e.method==='close');
     assert.equal(new Set(closes.map(e=>e.cursor)).size,closes.length,label);
     if(onlyOuterScan.includes(name))for(const {accounting} of atRow)assert.equal(accounting.openCursors,1,label);
     if(name==='mem-false'){
      assert.ok(ops.indexOf('SorterOpen')>=0&&ops.indexOf('SorterOpen')<ops.indexOf('MustBeInt'),label);
      assert.equal(scans.length,1,`false/zero/error must not open child access: ${label}`);
      assert.deepEqual(events.map(e=>e.method),bind[1]==='0'?['first','close']:['close'],label);
      if(bind[1]==='0')assert.equal(events[0].empty,true,label);
      assert.equal(closes[0].local,rc===101,label);assert.equal(closes[0].halt,false,label);
     }
     if(name==='mem-tie'&&bind[1]==='1'){
      assert.deepEqual(events.map(e=>e.method),['first','next','data','close'],label);
      assert.equal(new Set(events.map(e=>e.cursor)).size,1,label);
      assert.ok(closes[0].local&&!closes[0].halt,label);
      assert.equal(atRow[0].events,events.length,label);
     }
     if(name==='mem-consumed'){
      assert.ok(!ops.includes('SorterOpen'),label);
      if(rc===101&&bind[0]==='1')assert.ok(ops.includes('Last')&&ops.includes('Prev'),label);
     }
     if(name==='exists-distinct'){
      assert.ok(!['OpenEphemeral','Found','IdxInsert','SorterOpen','Function'].some(op=>ops.includes(op)),label);
      if(bind[1]!=='0')assert.ok(ops.includes('IfPos')&&ops.includes('Next'),label);
      assert.ok(ops.indexOf('ScanCursorClose')<ops.indexOf('ResultRow')&&ops.includes('ScanCursorClose'),label);
     }
     if(name==='mem-invariant'||name==='wide-mem'||name==='mem-correlated-join'){
      const correlated=name==='mem-correlated-join';
      assert.equal(closes.length,correlated?4:1,label);
      assert.ok(closes.every(e=>e.local&&!e.halt),label);
      assert.ok(atRow.every(({accounting,events:n},i)=>accounting.openCursors===(correlated?2:1)&&events.slice(0,n).filter(e=>e.method==='close').length===(correlated?i+1:1)),label);
      assert.notEqual(closes[0].cursor,priorSorter,label);
      priorSorter=closes[0].cursor;
     }
     if(name==='mem-positioned'||name==='exists-positioned')assert.ok(ops.includes('InitCoroutine')&&ops.includes('Yield'),label);
     const numEvents=events.length;
     try{statement.reset()}catch(e){reset=e.code;}
     assert.equal(events.length,numEvents,`reset double close: ${label}`);
     assert.deepEqual({bind,meta,rows,rc,message,reset},target,label);
    }
   }finally{statement.finalize();statement=undefined;}
  }
 }finally{db.close();}
});
