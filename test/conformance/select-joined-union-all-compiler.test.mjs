import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {BtreeDatabase,btreeFromStorage} from '../../src/internal/btree.ts';
import {EphemeralTableCursor,PrivateStateByteBudget} from '../../src/internal/private-state.ts';
import {assertRowidTableFill} from './rowid-table-fill-control.mjs';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {createJoinedUnionAllCompiler} from '../../src/internal/select-joined-union-all.ts';
import {emitSelectDestination,SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect,VdbeStatement} from '../../src/internal/vdbe.ts';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';

const sql='WITH c(a) AS MATERIALIZED (SELECT 2) SELECT x.a AS a FROM t1 x JOIN c ON c.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1';
const adjacent='SELECT x.a AS a FROM t1 x JOIN t1 y ON y.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1';
const root=new URL('../fixtures/',import.meta.url);
const generation=JSON.parse(readFileSync(new URL('CURRENT.json',root))).generationId;
const catalog=JSON.parse(readFileSync(new URL(`generations/${generation}/catalog.json`,root)));
const fixtureImage=id=>{
 const entry=catalog.semantic.fixtures.find(item=>item.id===id);
 const bytes=readFileSync(new URL(`generations/${generation}/${entry.path}`,root));
 assert.equal(bytes.length,entry.bytes);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),entry.sha256);
 return bytes;
};
const image=fixtureImage('subquery-utf8');
const storage=ImmutableStorage.open(image),database=btreeFromStorage(storage);
const schema=loadSchemaGraph({[storageOwner]:storage});
const limits=[100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000}];
const node=query=>lowerOrdinaryCtes(parseSql(query).statement);
const digest=value=>createHash('sha256').update(JSON.stringify(value,(_key,v)=>typeof v==='bigint'?`${v}n`:v)).digest('hex');
const metadata={name:'a',declaredType:'INTEGER',database:'main',table:'t1',origin:'a'};
const nonempty=sql.replace('SELECT 2','VALUES(1),(3),(7)');
const bounded=nonempty.split(' UNION ALL ')[0]+' ORDER BY 1 LIMIT ?2 OFFSET ?3';

for(const encoding of ['utf8','utf16le','utf16be'])test(`public joined materialization (${encoding})`,async()=>{
 fixtureImage(`subquery-${encoding}`);
 const bridge=await startFixtureServer(root.pathname);
 const request=()=>new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${encoding}`);
 let db,demand;
 try{
  db=await openFixture(request());
  for(const [query,cases] of [
   [sql,[[[10n,9n],[9n]],[[0n,null],[null]],[[10n,9n],[9n]]]],
   [nonempty,[[[10n,2n],[1n,2n,3n,7n]],[[4n,3n],[1n,3n,3n]],[[1n,null],[null]]]],
   [bounded,[[[10n,1n,1n],[3n]],[[10n,0n,0n],[]],[[4n,-1n,0n],[1n,3n]]]],
  ]){
   const s=db.prepare(query).statement;
   try{
    for(const [key,value] of Object.entries(metadata))assert.equal(s.columnMetadata(0)[key],value);
    for(const [bindings,expected] of cases){
     bindings.forEach((value,i)=>s.bind(i+1,value));
     const rows=[];let state;
     while((state=await s.step())==='row')rows.push([s.columnType(0),s.column(0)]);
     assert.equal(state,'done');
     assert.deepEqual(rows,expected.map(value=>[value===null?'null':'integer',value]));
     s.reset();
    }
   }finally{s.finalize();}
  }
  const reuse=db.prepare('SELECT 99').statement;
  try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}
  finally{reuse.finalize();}
  demand=await openFixture(request(),{limits:{maxRows:1}});
  const stmt=demand.prepare(nonempty).statement;
  try{
   stmt.bind(1,10n);stmt.bind(2,2n);
   assert.equal(await stmt.step(),'row');assert.equal(stmt.column(0),1n);
   await assert.rejects(stmt.step(),e=>e.kind==='limit');
  }finally{assert.throws(()=>stmt.finalize(),e=>e.kind==='limit');}
 }finally{try{demand?.close();db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}}
});

test('public joined fill and reader use one ephemeral runtime cursor',async()=>{
 const bridge=await startFixtureServer(root.pathname);
 const trace=[],restore=[];
 const observe=(prototype,key,record)=>{
  const original=prototype[key];
  restore.push(()=>{prototype[key]=original;});
  prototype[key]=function(...args){record(this,...args);return original.apply(this,args);};
 };
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-utf8`));
  const s=db.prepare(nonempty).statement;
  try{
   observe(BtreeDatabase.prototype,'pageBytes',(_self,page)=>trace.push(['page',page]));
   observe(EphemeralTableCursor.prototype,'insert',(cursor,rowid)=>trace.push(['insert',cursor,rowid]));
   for(const action of ['first','field','next','close']){
    observe(EphemeralTableCursor.prototype,action,cursor=>trace.push([action,cursor]));
   }
   s.bind(1,10n);s.bind(2,2n);
   const rows=[];while(await s.step()==='row')rows.push(s.column(0));
   assert.deepEqual(rows,[1n,2n,3n,7n]);
  }finally{s.finalize();}
  const inserts=trace.filter(([action])=>action==='insert');
  assert.deepEqual(inserts.map(([, ,rowid])=>rowid),[1n,2n,3n]);
  const [,reader]=inserts[0];
  assert.deepEqual(trace.filter(([,cursor])=>cursor===reader).map(([action])=>action),
   ['insert','insert','insert','first','field','field','next','field','field','next','field','field','next','close']);
  assert.ok(trace.some(([action,page])=>action==='page'&&page===2));
  assert.ok(!trace.some(([action,page])=>action==='page'&&page===0));
 }finally{
  restore.reverse().forEach(fn=>fn());
  try{db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}
 }
});

test('public joined fill charges packed rows and refunds after a rejected append',async()=>{
 const bridge=await startFixtureServer(root.pathname);
 const reserve=PrivateStateByteBudget.prototype.reserve;
 const insert=EphemeralTableCursor.prototype.insert;
 const charges=[],attempts=[];let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-utf8`),{limits:{maxPrivateEntries:1}});
  PrivateStateByteBudget.prototype.reserve=function(bytes,message){
   const before=this.usedBytes;
   const result=reserve.call(this,bytes,message);
   if(message==='ephemeral table exceeds total byte limit')charges.push({budget:this,bytes,delta:this.usedBytes-before,packed:this.snapshot().recordBytes});
   return result;
  };
  EphemeralTableCursor.prototype.insert=async function(rowid,record,control){
   const attempt={rowid,bytes:record.byteLength,completed:false};attempts.push(attempt);
   await insert.call(this,rowid,record,control);attempt.completed=true;
  };
  const stmt=db.prepare(nonempty).statement;
  stmt.bind(1,10n);stmt.bind(2,2n);
  await assert.rejects(stmt.step(),e=>e.kind==='limit'&&e.message.includes('ephemeral table exceeds entry limit'));
  assert.throws(()=>stmt.finalize(),e=>e.kind==='limit');
  assert.deepEqual(attempts.map(({rowid,completed})=>[rowid,completed]),[[1n,true],[2n,false]]);
  assert.equal(charges.length,1);
  const [{budget,bytes,delta,packed}]=charges;
  assert.equal(bytes,attempts[0].bytes+8);assert.equal(delta,bytes);
  // Other packed registers can coexist with this fill's payload.
  assert.ok(packed>=attempts[0].bytes);
  const {ownedBytes,chargedBytes,refundedBytes}=budget.snapshot();
  assert.equal(ownedBytes,0);assert.equal(chargedBytes,refundedBytes);
  const reuse=db.prepare('SELECT 99').statement;
  try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);}finally{reuse.finalize();}
 }finally{
  PrivateStateByteBudget.prototype.reserve=reserve;
  EphemeralTableCursor.prototype.insert=insert;
  try{db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}
 }
});

function compile(query,entry){
 const select=node(query),builder=new SelectProgramBuilder();
 builder.reserveCursorsThrough(7);builder.range(4);builder.ops.push({code:'Integer',p1:99n,p2:1});
 const parameters={maximum:1,names:[':prior'],named:new Map([[':prior',1]])};
 const shared={builder,parameters,destination:{kind:'coroutine',register:2,first:3}};
 try {
  const program=entry==='select'?compileSelect(select,schema,database,database.encoding,...limits,false):
   compileTableSelect(select,schema,database,...limits,entry==='shared'?shared:undefined);
  return {program,builder};
 } catch(error) {
  assert.deepEqual(builder.ops,[{code:'Integer',p1:99n,p2:1}]);
  assert.equal(builder.registers,4);assert.equal(builder.cursors,8);
  assert.deepEqual(parameters.names,[':prior']);
  throw error;
 }
}

// Physical-only arms preserve the full pre-repair operand/target tapes.
test('joined ALL sorter preserves enclosing and standalone programs',()=>{
 const cases=[
  [adjacent,['336beed2ca42e627d792e4295ca8113248c26ca2a4582f3108eb8951646acfbe','1111ade59ee34bf8e4a7e20a182bde22c972de369f31744ac97d9e5f010b488d','9952e140240ed4dc3c6ec78e340dde56dd922cfba7974b23cb9f78010a538bce']],
 ];
 for(const [query,[table,shared,select=table]] of cases){
  for(const entry of ['table','shared','select']){
   const {program:p,builder}=compile(query,entry);
   const {ops,registers,encoding,columns,parameters,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits}=p;
   const signature=digest({ops,registers,encoding,columns,parameters,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
   assert.equal(signature,{table,shared,select}[entry],`${entry}: ${query}`);
  }
 }
});

test('joined ALL installs the retained fill before the selected reader',()=>{
 const cases=[sql,sql+' DESC NULLS FIRST',sql.replace('SELECT ?2','SELECT NULL UNION ALL SELECT ?2 UNION ALL SELECT ?2')+' NULLS LAST',sql.replace('ORDER BY 1','ORDER BY 1 COLLATE nocase')];
 for(const query of cases)for(const entry of ['table','shared','select']){
  const {program:p,builder}=compile(query,entry),{ops}=p;
  assert.deepEqual(p.columns,[metadata]);
  const fills=ops.flatMap((op,i)=>op.code==='OpenEphemeral'?[i]:[]);
  assert.equal(fills.length,1);
  const [fill]=fills,cursor=ops[fill].p1;
  const ret=ops.findIndex((op,i)=>i>fill&&op.code==='Return');
  assert.equal(ops[fill-2].code,'Goto');assert.equal(ops[fill-2].p2,ret+1);
  assert.equal(ops[fill-1].code,'Once');assert.equal(ops[fill-1].p2,ret);
  assertRowidTableFill(ops,fill,ret,1);
  const call=ops.findIndex(op=>op.code==='Gosub'&&op.p1===ops[ret].p1&&op.p2===fill-1);
  assert.ok(call>ret);
  assert.ok(ops.slice(call+1).some(op=>op.code==='Rewind'&&op.p1===cursor));
  assert.ok(ops.slice(call+1).some(op=>op.code==='Column'&&op.p3===cursor&&op.p1===0));
  assert.ok(ops.slice(call+1).some(op=>op.code==='Next'&&op.p1===cursor));
  assert.ok(ops.some(op=>op.code==='OpenRead'&&op.p1===2));
  assert.ok(!ops.some(op=>op.code==='OpenRead'&&(op.p1===0||op.p2===cursor)));
  assert.equal(ops.filter(op=>op.code==='Halt').length,entry==='shared'?0:1);
  const sort=ops.find(op=>op.code==='SorterSort');
  const arm=ops.findLast(op=>op.code==='InitCoroutine'&&op.p3<fill);
  assert.ok(arm);
  assert.equal(ops[sort.emptyJump].code,'EndCoroutine');
  assert.equal(ops[sort.emptyJump].p1,arm.p1);
  if(entry==='shared'){
   assert.equal(ops,builder.ops);
   assert.ok(ops.some(op=>op.code==='Yield'&&op.p1===2));
  }else assert.ok(Object.isFrozen(ops));
 }
});

test('joined ALL decline and compiler diagnostics preserve the shared prefix',()=>{
 const decline='complex compound table arms are not implemented';
 for(const entry of ['table','shared','select']){
  for(const [query,message,code] of [
   [sql.replace('ORDER BY 1','ORDER BY a'),decline,null],
   [sql.replace('ORDER BY 1','ORDER BY TRUE'),decline,null],
   [sql+' LIMIT 1',decline,null],
   [sql.replace('ORDER BY 1','ORDER BY 2'),decline,null],
   [sql.replace('x.a AS a','x.missing AS a'),'no such column: x.missing',1],
   [adjacent.replace('ORDER BY 1','ORDER BY 2'),'1st ORDER BY term out of range - should be between 1 and 1',1],
  ])assert.throws(()=>compile(query,entry),e=>e.message===message&&e.code===code&&e.extendedCode===code);
 }
});

// No SQL caller can reach the no-owner fallback through positioned VALUES.
// Exercise that publication contract directly with a physical-row emitter double.
test('joined ALL owner can publish a standalone program',async()=>{
 let decoded=0;
 const compile=createJoinedUnionAllCompiler(
  ()=>({kind:'literal',value:++decoded===1?1n:9n}),
  (expression,ops,allocate,parameters)=>{
   assert.deepEqual(parameters.names,[':left']);
   const output=allocate();ops.push({code:'Integer',p1:expression.value,p2:output});return output;
  },
  (left,plan,sourceSchema,db,...args)=>{
   assert.equal(sourceSchema,schema);
   const {builder,ops,parameters,destination}=args.at(-1);
   assert.equal(db,database);
   assert.equal(left.hasCompound,false);
   assert.equal(plan.sources.length,2);
   assert.equal(ops,builder.ops);
   assert.equal(destination.kind,'sorter');
   assert.deepEqual(destination.keys.indexes,[0]);
   assert.ok(ops.some(op=>op.code==='SorterOpen'&&op.p1===destination.cursor));
   parameters.maximum=1;parameters.names.push(':left');parameters.named.set(':left',1);
   const first=builder.range(1);
   for(const value of [12n,9n,1n]){
    ops.push({code:'Integer',p1:value,p2:first});
    emitSelectDestination(ops,destination,first,1);
   }
  },
 );
 const query=sql.replace('SELECT ?2','SELECT 9');
 const args=[schema,database,...limits];
 assert.equal(compile(node(query+' LIMIT 1'),...args),undefined);
 assert.equal(decoded,0);
 const p=compile(node(query),...args);
 assert.equal(decoded,2);
 assert.equal(p.database,database);
 assert.deepEqual(p.columns,[metadata]);
 assert.deepEqual(p.parameters,[{name:':left'}]);
 assert.deepEqual([p.maxRows,p.maxWorkUnits,p.maxResultBytes,p.privateStateLimits],limits);
 const inits=p.ops.filter(op=>op.code==='InitCoroutine');
 const [left,right]=inits;
 assert.equal(inits.length,2);
 const leftOps=p.ops.slice(left.p3,left.p2),rightOps=p.ops.slice(right.p3,right.p2);
 assert.equal(leftOps.filter(op=>op.code==='SorterOpen').length,1);
 assert.deepEqual(rightOps.map(op=>op.code),['Integer','Copy','Yield','EndCoroutine']);
 assert.ok(p.ops.slice(right.p2).some(op=>op.code==='CompareJump'));
 assert.equal(p.ops.filter(op=>op.code==='SorterOpen').length,1);
 assert.equal(p.ops.at(-2).code,'PrivateCursorClose');
 assert.equal(p.ops.at(-1).code,'Halt');
 const stmt=new VdbeStatement(p,()=>{},()=>()=>{},()=>{});
 try{
  assert.equal(stmt.parameterCount,1);assert.equal(stmt.parameterName(1),':left');
  for(let run=0;run<2;run++){
   const rows=[];
   while(await stmt.step()==='row')rows.push([stmt.columnType(0),stmt.column(0)]);
   assert.deepEqual(rows,[1n,9n,9n,12n].map(value=>['integer',value]));
   assert.equal(stmt.privateAccounting().openCursors,0);
   if(run===0)stmt.reset();
  }
 }finally{stmt.finalize();}
 assert.ok([p,p.ops,p.columns,p.columns[0],p.parameters,p.parameters[0]].every(Object.isFrozen));
});

test('public adjacent physical join lifecycle',async()=>{
 const bridge=await startFixtureServer(root.pathname);
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-utf8`));
  const good=db.prepare(adjacent+' DESC NULLS FIRST').statement;
  try{
   for(const [bound,tail,expected] of [[3,null,[null,1n]],[0,9n,[9n]],[10,2n,[7n,5n,3n,2n,1n]],[10,3n,[7n,5n,3n,3n,1n]]]){
    good.bind(1,BigInt(bound));good.bind(2,tail);
    const rows=[];while(await good.step()==='row')rows.push([good.columnType(0),good.column(0)]);
    assert.deepEqual(rows,expected.map(value=>[value===null?'null':'integer',value]));
    good.reset();
   }
  }finally{good.finalize();}
  const reuse=db.prepare('SELECT 99').statement;
  try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}
  finally{reuse.finalize();}
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}}
});
