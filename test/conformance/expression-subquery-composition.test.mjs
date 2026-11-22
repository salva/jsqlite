import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import test from 'node:test';
import {openFixture,privateAccounting} from './public-api-adapter.mjs';

const root=path.resolve('test/fixtures');
const current=JSON.parse(fs.readFileSync(path.join(root,'CURRENT.json'),'utf8'));
const generated=path.join(root,'generations',current.generationId,'generated');
async function serve(encoding){const body=fs.readFileSync(path.join(generated,`subquery-${encoding}.db`));const server=http.createServer((_q,r)=>{r.writeHead(200,{'Content-Length':body.length});r.end(body)});await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));return server;}
async function rows(statement){const out=[];while(await statement.step()==='row')out.push(Array.from({length:statement.columnCount},(_,i)=>statement.column(i)));return out;}
for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} module AggInfo keeps lazy values and independent rowid`,async()=>{
 const server=await serve(encoding);let db,s;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  s=db.prepare("SELECT sum(CASE WHEN key=1 THEN value ELSE 0 END),min(rowid),max(rowid) FROM json_each('[10,20,30]')").statement;
  for(let run=0;run<2;run++){assert.deepEqual(await rows(s),[[20n,0n,2n]]);s.reset();}
 }finally{try{s?.finalize();}finally{try{db?.close();}finally{await new Promise(resolve=>server.close(resolve));}}}
});
for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} vector SELECT BETWEEN retains consumer width`,async()=>{
 const server=await serve(encoding);let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const [expression,value] of [
   ['(SELECT 1,2) BETWEEN (0,9) AND (2,0)',1n],
   ['(SELECT 1,2) NOT BETWEEN (0,9) AND (2,0)',0n],
   ['(SELECT 1,2) BETWEEN (1,3) AND (2,0)',0n],
   ['(SELECT 1,NULL) BETWEEN (1,0) AND (1,9)',null],
  ]){
   const s=db.prepare(`SELECT ${expression}`).statement;
   try{for(let run=0;run<2;run++){assert.deepEqual(await rows(s),[[value]]);s.reset();}}finally{s.finalize();}
  }
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} scalar VALUES preserves first-row type and offset`,async()=>{
 const server=await serve(encoding);let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const [sql,value] of [
   ['SELECT (VALUES(1),(2.5))',1n],
   ['SELECT (SELECT * FROM (VALUES(1),(2.5)) LIMIT 1 OFFSET 1)',2.5],
   ['SELECT (VALUES(NULL),(2.5))',null],
   ['SELECT (VALUES(7),((SELECT name FROM sqlite_master LIMIT 1)))',7n],
  ]){
   const s=db.prepare(sql).statement;
   try{const m=s.columnMetadata(0);assert.deepEqual([m.declaredType,m.database,m.table,m.origin],sql.includes('sqlite_master')?['TEXT','main','sqlite_master','name']:[null,null,null,null]);for(let run=0;run<2;run++){assert.deepEqual(await rows(s),[[value]]);s.reset();}}finally{s.finalize();}
  }
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
});

async function admitted(db){const s=db.prepare('SELECT 1').statement;try{assert.deepEqual(await rows(s),[[1n]]);}finally{s.finalize();}}

for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} compound ORDER does not equate independent SELECT syntax`,async()=>{
 const server=await serve(encoding);let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const expression of ['(SELECT 1)','EXISTS(SELECT 1)','1 IN (SELECT 1)']){
   for(let run=0;run<2;run++)assert.throws(()=>db.prepare(`SELECT ${expression} UNION ALL SELECT 2 ORDER BY ${expression}`),error=>error.kind==='sqlite'&&error.message==='1st ORDER BY term does not match any column in the result set');
   await admitted(db);
  }
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));}}
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} independent and correlated scalar aggregates keep destinations isolated`,async()=>{
 const server=await serve(encoding);let db,s;try{db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  s=db.prepare('SELECT a,(SELECT count(*) FROM t2 WHERE x=t1.a),(SELECT max(y) FROM t2 WHERE x=t1.a) FROM t1 WHERE t1.a>=1 ORDER BY a').statement;
  assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i).name),['a','(SELECT count(*) FROM t2 WHERE x=t1.a)','(SELECT max(y) FROM t2 WHERE x=t1.a)']);
  assert.deepEqual(await rows(s),[[1n,2n,12n],[3n,1n,33n],[5n,0n,null],[7n,0n,null]]);s.reset();assert.deepEqual(await rows(s),[[1n,2n,12n],[3n,1n,33n],[5n,0n,null],[7n,0n,null]]);s.finalize();s=undefined;
  s=db.prepare('SELECT a,(SELECT count(*) FROM t2 WHERE x=t1.a)+(SELECT count(*) FROM t2 WHERE x=t1.a) FROM t1 WHERE t1.a=1').statement;
  assert.deepEqual(await rows(s),[[1n,4n]],'qualified outer binding composes across independent aggregate children');s.finalize();s=undefined;await admitted(db);
  // Joined callers route scalar aggregates through the SELECT aggregate owner.
  s=db.prepare('SELECT t1.a,(SELECT count(*) FROM t2 i WHERE i.x=t1.a) FROM t1 JOIN t2 ON x=a ORDER BY t1.a').statement;
  assert.deepEqual(await rows(s),[[1n,2n],[1n,2n],[3n,1n]]);
  s.reset();assert.deepEqual(await rows(s),[[1n,2n],[1n,2n],[3n,1n]]);
  s.finalize();s=undefined;await admitted(db);
 }finally{try{s?.finalize();}finally{try{db?.close();}finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}}}
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} aggregate correlated EXISTS honors inner equality join, reset, limits, and cleanup`,async()=>{
 const cases=[
  ['SELECT count(*) FROM t1 o WHERE EXISTS(SELECT 1 FROM t2 i JOIN t2 j ON j.x=i.x WHERE i.x=o.a)',2n],
  // The shared correlated loop must retain the inner NULL that matches o.c.
  ['SELECT count(*) FROM t1 o WHERE EXISTS(SELECT 1 FROM t2 i JOIN t2 j ON j.x=i.x WHERE i.z IS o.c)',1n],
 ];
 const server=await serve(encoding);
 const request=()=>new Request(`http://127.0.0.1:${server.address().port}/db`);
 let db,s;
 const finalize=()=>{const owned=s;s=undefined;owned?.finalize();};
 const expectPrepareLimit=(sql,options)=>{
  // Retain an unexpected handle for cleanup without letting finalize satisfy the assertion.
  assert.throws(()=>{s=db.prepare(sql,options).statement;},{kind:'limit',message:'SQL parser exceeds maxWorkUnits'});
 };
 const expectCount=async(expected)=>{
  assert.equal(s.columnCount,1);
  assert.deepEqual(s.columnMetadata(0),{name:'count(*)',declaredType:null,database:null,table:null,origin:null});
  assert.equal(await s.step(),'row');
  assert.equal(s.columnType(0),'integer');
  assert.equal(s.column(0),expected);
  assert.equal(await s.step(),'done');
 };
 const exhaust=async(maxWorkUnits)=>{
  let primary;
  await assert.rejects(s.step({maxWorkUnits}),error=>{
   primary=error;
   return error.kind==='limit'&&error.message==='statement exceeds maxWorkUnits';
  });
  return primary;
 };
 let failed=false;
 try{
  db=await openFixture(request(),{limits:{maxWorkUnits:0}});
  for(const [sql] of cases)expectPrepareLimit(sql);
  // The submitted SQL fallback admits source-free prepare, not cold schema parsing.
  s=db.prepare('SELECT 1').statement;
  assert.ok(s);
  finalize();
  db.close();db=undefined; // ordinary close detects a leaked prepare handle

  db=await openFixture(request());
  for(const [sql,expected] of cases){
   expectPrepareLimit(sql,{maxWorkUnits:0});
   s=db.prepare(sql).statement;
   await expectCount(expected);s.reset();await expectCount(expected);
   finalize();await admitted(db);

   s=db.prepare(sql).statement;
   // TS-specific mid-execution witness, not a native or portable unit count.
   const midLoop=await exhaust(18);
   const {executedOps,openCursors}=privateAccounting(s);
   assert.ok(executedOps.includes('Binary'),'correlated WHERE comparison was reached');
   assert.ok(!executedOps.includes('AggStep'),'outer aggregate has not consumed a row');
   assert.equal(openCursors,0);
   assert.throws(()=>s.reset(),error=>error===midLoop);
   await expectCount(expected);
   finalize();

   s=db.prepare(sql).statement;
   const entry=await exhaust(0);
   assert.deepEqual(privateAccounting(s).executedOps,[]);
   assert.throws(finalize,error=>error===entry);
   await admitted(db);
  }
 }catch(error){failed=true;throw error;}
 finally{
  // Cleanup must not replace a primary assertion or a saved step error.
  const cleanupErrors=[];
  for(const cleanup of [finalize,()=>db?.close(),
   ()=>new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()))]){
   try{await cleanup();}catch(error){cleanupErrors.push(error);}
  }
  if(!failed&&cleanupErrors.length)throw cleanupErrors[0];
 }
});

// pragma.c declares eponymous columns before select.c analyzes AggInfo.
// The correlated Filter must feed that same aggregate owner on every outer row.
for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} correlated metadata module feeds grouped AggInfo and resets`,async()=>{
 const server=await serve(encoding);let db,s;try{db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  s=db.prepare("SELECT p.name,count(*) AS n FROM t1 JOIN pragma_table_info(CASE WHEN t1.a>0 THEN 't1' ELSE 'missing' END) p GROUP BY p.name ORDER BY p.name").statement;
  assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),[
   {name:'name',declaredType:null,database:'main',table:'pragma_table_info',origin:'name'},
   {name:'n',declaredType:null,database:null,table:null,origin:null}]);
  for(let run=0;run<3;run++){assert.deepEqual(await rows(s),[['a',4n],['b',4n],['c',4n]]);if(run<2)s.reset();}
  s.finalize();s=undefined;await admitted(db);
 }finally{try{s?.finalize();}finally{try{db?.close();}finally{await new Promise(resolve=>server.close(resolve));}}}
});

// select.c:selectInnerLoop excludes EList execution for SRT_Exists, including
// the joined no-SrcItem fallback (ORDER BY selects that lowering route).
for(const encoding of ['utf8','utf16le','utf16be'])test(`public ${encoding} joined no-source EXISTS skips values but validates projection`,async()=>{
 const server=await serve(encoding);let db,s;try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  const prefix='SELECT t1.a, EXISTS(',suffix=') FROM t1 JOIN t2 ON x=a';
  const cases=[
   ["SELECT json('bad') ORDER BY 1",[[1n,1n],[1n,1n],[3n,1n]]],
   ["SELECT json('bad') WHERE t1.a=1 ORDER BY 1",[[1n,1n],[1n,1n],[3n,0n]]],
   ["SELECT json('bad') ORDER BY 1 LIMIT 0",[[1n,0n],[1n,0n],[3n,0n]]],
   ["SELECT json('bad') ORDER BY 1 LIMIT 1 OFFSET 1",[[1n,0n],[1n,0n],[3n,0n]]],
   ["SELECT json('bad') UNION ALL SELECT json('bad') LIMIT 1 OFFSET 1",[[1n,1n],[1n,1n],[3n,1n]]],
   ["SELECT json('bad') UNION ALL SELECT json('bad') LIMIT 1 OFFSET 2",[[1n,0n],[1n,0n],[3n,0n]]],
   ["SELECT json('bad') WHERE 0 UNION ALL SELECT json('bad')",[[1n,1n],[1n,1n],[3n,1n]]],
  ];
  for(const [child,expected] of cases){s=db.prepare(prefix+child+suffix).statement;assert.deepEqual(await rows(s),expected);s.reset();assert.deepEqual(await rows(s),expected);s.finalize();s=undefined;}
  assert.throws(()=>db.prepare(prefix+'SELECT missing_column ORDER BY 1 LIMIT 0'+suffix),e=>e.kind==='sqlite'&&/no such column/.test(e.message));
  s=db.prepare("SELECT t1.a,(SELECT json('bad') ORDER BY 1) FROM t1 JOIN t2 ON x=a").statement;
  await assert.rejects(()=>rows(s),e=>e.kind==='sqlite'&&/malformed JSON/.test(e.message));
  try{s.finalize();}catch(e){assert.match(e.message,/malformed JSON/);}s=undefined;await admitted(db);
 }finally{try{s?.finalize();}finally{try{db?.close();}finally{await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}}}
});
