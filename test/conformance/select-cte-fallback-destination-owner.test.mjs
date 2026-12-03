import assert from 'node:assert/strict';
import test from 'node:test';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {VdbeStatement} from '../../src/internal/vdbe.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';

const fixtureRoot=new URL('../fixtures/',import.meta.url);
const generation=new URL(`generations/${JSON.parse(readFileSync(new URL('CURRENT.json',fixtureRoot))).generationId}/`,fixtureRoot);
const catalog=JSON.parse(readFileSync(new URL('catalog.json',generation)));
function fixture(encoding){
 const entry=catalog.semantic.fixtures.find(e=>e.id===`subquery-${encoding}`);
 const body=readFileSync(new URL(entry.path,generation));
 assert.equal(body.length,entry.bytes);
 assert.equal(createHash('sha256').update(body).digest('hex'),entry.sha256);
 return body;
}

// Each case owns a new server and makes one fixture fetch. Advertise response
// connection closure before streaming starts: server.close() can otherwise race
// the HTTP response becoming idle and wait ~3 seconds per case. Do not destroy
// active sockets or weaken database/statement cleanup or the file watchdog.
async function startCaseFixtureServer(){
 const bridge=await startFixtureServer(path.resolve('test/fixtures'));
 bridge.server.prependListener('request',(_request,response)=>response.setHeader('Connection','close'));
 return bridge;
}

// Paired with pinned select-cte-fallback-destination-owner-native.py.
const windowBody='SELECT row_number() OVER (ORDER BY a) AS r FROM t1';
const distinct=(left,right,body=windowBody)=>`WITH l AS MATERIALIZED (${windowBody} LIMIT ${left}), q AS MATERIALIZED (${body} LIMIT ${right}) SELECT l.r FROM l CROSS JOIN q`;
const overflowBody=windowBody.replace(' FROM',', abs(-9223372036854775808) AS x FROM');
const repeatedBound=`WITH c AS MATERIALIZED (${windowBody} LIMIT ?1 OFFSET ?2) SELECT l.r FROM c l CROSS JOIN c r ORDER BY 1`;
const metadata=name=>({name,declaredType:null,database:null,table:null,origin:null});
const typedSql='WITH c AS MATERIALIZED (SELECT 7 AS i, 1.25 AS r, \'雪é\' AS t, x\'00ff\' AS b, NULL AS n FROM t1 LIMIT 2) SELECT l.i,l.r,l.t,l.b,l.n FROM c l CROSS JOIN c q ORDER BY 1';
for(const encoding of ['utf8','utf16le','utf16be'])test(`typed rowid records ${encoding}`,async()=>{
 const bridge=await startCaseFixtureServer();let db;
 try{
  fixture(encoding);
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${encoding}`));
  const s=db.prepare(typedSql).statement;
  try{
   assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),['i','r','t','b','n'].map(metadata));
   for(let cycle=0;cycle<2;cycle++){
    for(let i=0;i<4;i++){
     assert.equal(await s.step(),'row');
     assert.deepEqual(Array.from({length:s.columnCount},(_,j)=>[s.columnType(j),s.column(j)]),[['integer',7n],['real',1.25],['text','雪é'],['blob',new Uint8Array([0,255])],['null',null]]);
    }
    assert.equal(await s.step(),'done');if(cycle===0)s.reset();
   }
  }finally{s.finalize();}
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()));}
});
const cases=[
 {sql:'WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 2) SELECT l.r FROM c l JOIN c r ON (l.r)=(r.r) ORDER BY 1',names:['r'],rows:[[1n],[2n]]},
 {sql:'WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1) SELECT r FROM c ORDER BY 1',names:['r'],rows:[[1n],[2n],[3n],[4n]]},
 {sql:'WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 0) SELECT r FROM c ORDER BY 1',names:['r'],rows:[]},
 {sql:'WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 2 OFFSET 1) SELECT l.r FROM c l CROSS JOIN c r ORDER BY 1',names:['r'],rows:[[2n],[2n],[3n],[3n]]},
 {sql:'WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 2) SELECT x AS y FROM c ORDER BY 1',names:['y'],rows:[[1n],[1n]]},
 {sql:'WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 0) SELECT x AS y FROM c ORDER BY 1',names:['y'],rows:[]},
 {sql:'WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 1 OFFSET 2) SELECT x AS y FROM c ORDER BY 1',names:['y'],rows:[[3n]]},
 {sql:'WITH c AS MATERIALIZED (SELECT x FROM t2 LIMIT 2) SELECT l.x AS y FROM c l CROSS JOIN c r ORDER BY 1',names:['y'],rows:[[1n],[1n],[1n],[1n]]},
];
for(const encoding of ['utf8','utf16le','utf16be'])for(const {sql,names,rows} of cases)test(`derived compound destination ${encoding}: ${sql}`,async()=>{
 const bridge=await startCaseFixtureServer();let db;
 try{
  fixture(encoding);
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${encoding}`));
  const statement=db.prepare(sql).statement;
  try{
    assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i).name),names);
    if(sql.includes('row_number()'))assert.deepEqual(statement.columnMetadata(0),{name:'r',declaredType:null,database:null,table:null,origin:null});
    for(let iteration=0;iteration<2;iteration++){
     const actual=[];while(await statement.step()==='row')actual.push(Array.from({length:statement.columnCount},(_,i)=>[statement.columnType(i),statement.column(i)]));
     assert.deepEqual(actual,rows.map(row=>row.map(value=>['integer',value])));
     if(iteration===0)statement.reset();
    }
   }finally{statement.finalize()}
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()))}
});

function program(sql){
 const storage=ImmutableStorage.open(fixture('utf8')),db=btreeFromStorage(storage);
 return compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),loadSchemaGraph({[storageOwner]:storage}),db,db.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false);
}

function tableRewinds(ops){
 const tables=new Set(ops.filter(op=>op.code==='OpenEphemeral'&&op.tableColumns>0).map(op=>op.p1));
 for(const op of ops)if(op.code==='OpenDup'&&tables.has(op.p2))tables.add(op.p1);
 return ops.flatMap((op,i)=>op.code==='Rewind'&&tables.has(op.p1)?[i]:[]);
}

function reader(ops,rewind){
 const [once,call]=ops.slice(rewind-2,rewind);
 assert.equal(once.code,'Once');assert.equal(once.p2,rewind);
 assert.equal(call.code,'Gosub');
 const entry=call.p2,guard=ops[entry],cursor=ops[rewind].p1;
 assert.equal(guard.code,'Once');assert.notEqual(guard.p1,once.p1);
 assert.deepEqual(ops[entry-1],{code:'Goto',p2:guard.p2+1});
 const open=ops[entry+1];
 assert.equal(open.code,'OpenEphemeral');assert.equal(open.p1,cursor);
 assert.ok(open.tableColumns>0);assert.equal(open.keyInfo,undefined);
 assert.deepEqual(ops[guard.p2],{code:'Return',p1:call.p1});
 const fill=ops.slice(entry,guard.p2);
 assert.ok(!fill.some(op=>['IdxInsert','EphemeralSort'].includes(op.code)&&op.p1===cursor));
 const insert=fill.findIndex(op=>op.code==='Insert'&&op.p1===cursor);
 assert.ok(insert>=2);
 assert.equal(fill[insert-2].code,'MakeRecord');assert.equal(fill[insert-2].p3,fill[insert].p2);
 assert.deepEqual(fill[insert-1],{code:'NewRowid',p1:cursor,p2:fill[insert].p3});
 assert.ok(ops.some(op=>op.code==='Next'&&op.p1===cursor&&op.p2===rewind+1));
 return {call,cursor,end:guard.p2};
}

test('finalized repeated window: fill, setup reuse, separate reader call and output',()=>{
 const {ops}=program(cases[0].sql);
 const rewinds=tableRewinds(ops);
 const [left,right]=rewinds.slice(-2);
 const {call,cursor,end}=reader(ops,left),duplicate=ops[right].p1;
 assert.notEqual(duplicate,cursor);
 assert.deepEqual(ops.slice(end+1,left-2),[call,{code:'OpenDup',p1:duplicate,p2:cursor}]);
 assert.equal(ops[right-1].code,'Column');assert.equal(ops[right-1].p3,cursor);
 assert.equal(ops[right].p2,ops.findIndex(op=>op.code==='Next'&&op.p1===cursor));
 assert.ok(ops.some(op=>op.code==='Next'&&op.p1===duplicate&&op.p2===right+1));
 const terminal=ops.flatMap((op,i)=>['ResultRow','Halt'].includes(op.code)?[i]:[]);
 assert.equal(terminal.length,2);assert.ok(terminal[0]>right);
 assert.equal(terminal[1],ops.length-1);assert.equal(ops[left].p2,terminal[1]);
});

test('finalized distinct windows bypass both fills and enter the inner call only below the outer rewind',()=>{
 const {ops}=program(distinct(0,"'bad'"));
 const [left,right]=tableRewinds(ops).slice(-2);
 const a=reader(ops,left),b=reader(ops,right);
 assert.notEqual(a.cursor,b.cursor);assert.notEqual(a.call.p1,b.call.p1);
 assert.equal(a.end+1,b.call.p2-1);assert.equal(b.end+1,left-2);
 assert.equal(right,left+4);assert.equal(ops[left].p2,ops.length-1);
 assert.equal(ops[right].p2,ops.findIndex(op=>op.code==='Next'&&op.p1===a.cursor));
});

// Synthetic caller gate, not a public outer LIMIT: stop immediately before
// first reader demand. Setup still executes the live duplicate-fill call.
test('setup reuse can fail before the first reader is demanded',async()=>{
 for(const sql of [cases[0].sql.replace('LIMIT 2',"LIMIT 'bad'"),distinct(1,"'bad'")]){
  const compiled=program(sql),ops=[...compiled.ops];
  const firstReader=tableRewinds(ops).at(-2);
  assert.ok(firstReader>=2);assert.equal(ops[firstReader-2].code,'Once');
  ops[firstReader-2]={code:'Halt'};
  const stmt=new VdbeStatement({...compiled,ops},()=>{},()=>()=>{},()=>{});
  if(sql.startsWith('WITH c ')){
   const match=sqliteError(20,'datatype mismatch');
   await assert.rejects(stmt.step(),match);assert.throws(()=>stmt.finalize(),match);
  }else{
   try{assert.equal(await stmt.step(),'done');}finally{stmt.finalize();}
  }
 }
});

const reorderedJoin=`WITH l AS MATERIALIZED (
  SELECT row_number() OVER (ORDER BY a) AS r,
         abs(-9223372036854775808) AS x FROM t1 LIMIT 1000
), q AS MATERIALIZED (
  SELECT row_number() OVER (ORDER BY a) AS r FROM t1 LIMIT 1 OFFSET 100
)
SELECT l.r FROM l JOIN q ON l.r=q.r;`;
const overflow=[1,'integer overflow'];
const orderCases=[
 [reorderedJoin,[],undefined],
 [reorderedJoin.replace('l JOIN','l CROSS JOIN'),[],overflow],
 [reorderedJoin.replace('LIMIT 1000','LIMIT 1').replace('LIMIT 1 OFFSET','LIMIT 1000 OFFSET'),[],overflow],
 [reorderedJoin.replace('LIMIT 1000','LIMIT 1'),[],overflow],
 [reorderedJoin.replace('LIMIT 1000','LIMIT 1').replace('FROM l JOIN q','FROM q JOIN l'),[],undefined],
 [reorderedJoin.replace(' OFFSET 100',''),[],overflow],
 [reorderedJoin.replace('FROM t1 LIMIT 1000','FROM t1 WHERE a=1 LIMIT 1000').replace('LIMIT 1 OFFSET','LIMIT 2 OFFSET'),[],overflow],
];

const reentry=`WITH l AS MATERIALIZED (${windowBody} LIMIT 1000), q AS MATERIALIZED (${windowBody} LIMIT 2) SELECT q.r AS r, l.r AS s FROM q CROSS JOIN l`;

function assertReentryRows(rows){
 // Canonicalize row order only. Strict equality still checks BigInt values,
 // column positions and multiplicity; columnType is checked when reading.
 const expected=[1n,2n].flatMap(q=>[1n,2n,3n,4n].map(l=>[q,l]));
 const compare=(a,b)=>a<b?-1:a>b?1:0;
 const byColumns=([aq,al],[bq,bl])=>compare(aq,bq)||compare(al,bl);
 assert.deepEqual(rows.toSorted(byColumns),expected.toSorted(byColumns));
}

test('finalized selected levels keep source bindings, bypass inner demand, and re-enter inner positioning',()=>{
 for(const [sql,cursors] of [[reorderedJoin,[41,31]],[orderCases[1][0],[31,41]],[reentry,null]]){
  const {ops}=program(sql);
  const [outer,inner]=tableRewinds(ops).slice(-2);
  const a=reader(ops,outer),b=reader(ops,inner);
  if(cursors)assert.deepEqual([a.cursor,b.cursor],cursors);
  assert.equal(ops[outer].p2,ops.length-1);
  const outerNext=ops.findIndex(op=>op.code==='Next'&&op.p1===a.cursor);
  assert.equal(ops[inner].p2,outerNext);
  assert.equal(ops[outerNext].p2,outer+1);
  const loads=ops.slice(outer+1,inner-2);
  assert.equal(loads.length,ops[a.call.p2+1].tableColumns);
  assert.ok(loads.every((op,field)=>op.code==='Column'&&op.p1===field&&op.p3===a.cursor));
 }
});

const sqliteError=(code,message)=>error=>error.kind==='sqlite'&&error.code===code&&error.message===message;
for(const encoding of ['utf8','utf16le','utf16be']) test(`CTE fill demand, error precedence and reset: ${encoding}`,async()=>{
 fixture(encoding);
 const bridge=await startCaseFixtureServer();let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${encoding}`));
  for(const [sql,rows,error] of [
   ...orderCases,
   [distinct(0,"'bad'"),[]], [distinct(1,"'bad'"),[],[20,'datatype mismatch']],
   [distinct(0,1),[]], [distinct(1,1),[1n]],
   [distinct(0,1,overflowBody),[]], [distinct(1,1,overflowBody),[],[1,'integer overflow']],
   [distinct("'bad'",1,overflowBody),[],[20,'datatype mismatch']],
   [cases[0].sql.replace('LIMIT 2','LIMIT 0'),[]],
   [cases[0].sql.replace('LIMIT 2',"LIMIT 'bad'"),[],[20,'datatype mismatch']],
  ]){
   const s=db.prepare(sql).statement;
   assert.equal(s.columnCount,1);assert.deepEqual(s.columnMetadata(0),metadata('r'));
   if(error){
    const match=sqliteError(...error);
    await assert.rejects(s.step(),match);assert.throws(()=>s.reset(),match);
    await assert.rejects(s.step(),match);assert.throws(()=>s.finalize(),match);
   }else{
    try{await integerRows(s,rows);s.reset();await integerRows(s,rows);}finally{s.finalize();}
   }
  }
  const both=db.prepare(reentry).statement;
  try{
   assert.deepEqual([both.columnMetadata(0),both.columnMetadata(1)],[metadata('r'),metadata('s')]);
   for(let iteration=0;iteration<2;iteration++){
    const rows=[];let state;
    while((state=await both.step())==='row'){
     assert.deepEqual([both.columnType(0),both.columnType(1)],['integer','integer']);
     rows.push([both.column(0),both.column(1)]);
    }
    assert.equal(state,'done');
    assertReentryRows(rows);
    if(iteration===0)both.reset();
   }
  }finally{both.finalize();}
  const s=db.prepare(repeatedBound).statement;
  try{
   assert.deepEqual(s.columnMetadata(0),metadata('r'));
   for(const [count,offset,rows] of [[2n,1n,[2n,2n,3n,3n]],[0n,0n,[]],[1n,4n,[]],['bad',0n,null],[1n,0n,[1n]]]){
    s.bind(1,count);s.bind(2,offset);
    if(rows===null){const match=sqliteError(20,'datatype mismatch');await assert.rejects(s.step(),match);assert.throws(()=>s.reset(),match);}
    else{await integerRows(s,rows);s.reset();}
   }
  }finally{s.finalize();}
  const reusable=db.prepare('SELECT 99 AS r').statement;
  try{await integerRows(reusable,[99n]);}finally{reusable.finalize();}
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()));}}
});
async function integerRows(s,rows){
 const actual=[];let state;
 while((state=await s.step())==='row')actual.push([s.columnType(0),s.column(0)]);
 assert.equal(state,'done');assert.deepEqual(actual,rows.map(value=>['integer',value]));
}

test('forced CTE child missing identifier stays lexical before empty LIMIT',async()=>{
 const bridge=await startCaseFixtureServer();let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-utf8`));
  assert.throws(()=>db.prepare('WITH c AS MATERIALIZED (SELECT missing AS x FROM t2 LIMIT 0) SELECT x FROM c ORDER BY 1'),error=>error.kind==='sqlite'&&error.code===1&&/no such column/.test(error.message));
  assert.throws(()=>db.prepare('WITH c AS MATERIALIZED (SELECT row_number() OVER (ORDER BY missing) AS x FROM t2 LIMIT 0) SELECT x FROM c ORDER BY 1'),error=>error.kind==='sqlite'&&error.code===1&&/no such column/.test(error.message));
  const reusable=db.prepare('SELECT 1').statement;try{assert.equal(await reusable.step(),'row');assert.equal(reusable.columnInteger(0),1n);assert.equal(await reusable.step(),'done');}finally{reusable.finalize();}
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()))}
});

for(const encoding of ['utf8','utf16le','utf16be'])test(`materialized cursor ownership ${encoding} rebinds LIMIT and NULL input`,async()=>{
 const bridge=await startCaseFixtureServer();let db;let statement;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${encoding}`));
  statement=db.prepare('WITH c AS MATERIALIZED (SELECT ?1 AS x FROM t1 LIMIT ?2 OFFSET ?3) SELECT x FROM c ORDER BY 1').statement;
  assert.equal(statement.columnCount,1);
  assert.deepEqual(statement.columnMetadata(0),{name:'x',declaredType:null,database:null,table:null,origin:null});
  for(const [values,expected] of [ [[4n,2n,0n],[4n,4n]],[[null,2n,1n],[null,null]],[[9n,0n,0n],[]],[[7n,1n,3n],[7n]],[[8n,2n,4n],[]],[[5n,2n,0n],[5n,5n]] ]){
   values.forEach((value,index)=>statement.bind(index+1,value));const rows=[];
   while(await statement.step()==='row'){assert.equal(statement.columnType(0),values[0]===null?'null':'integer');rows.push(statement.column(0));}
   assert.deepEqual(rows,expected);statement.reset();
  }
 }finally{statement?.finalize();db?.closeDeferred();await new Promise((resolve,reject)=>bridge.server.close(error=>error?reject(error):resolve()))}
});
