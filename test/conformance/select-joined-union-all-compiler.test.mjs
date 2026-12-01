import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {createJoinedUnionAllCompiler} from '../../src/internal/select-joined-union-all.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';

const sql='WITH c(a) AS MATERIALIZED (SELECT 2) SELECT x.a AS a FROM t1 x JOIN c ON c.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1';
const adjacent='SELECT x.a AS a FROM t1 x JOIN t1 y ON y.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1';
const root=new URL('../fixtures/',import.meta.url);
const generation=JSON.parse(readFileSync(new URL('CURRENT.json',root))).generationId;
const image=readFileSync(new URL(`generations/${generation}/generated/subquery-utf8.db`,root));
const storage=ImmutableStorage.open(image),database=btreeFromStorage(storage);
const schema=loadSchemaGraph({[storageOwner]:storage});
const limits=[100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000}];
const node=query=>lowerOrdinaryCtes(parseSql(query).statement);
const digest=value=>createHash('sha256').update(JSON.stringify(value,(_key,v)=>typeof v==='bigint'?`${v}n`:v)).digest('hex');
const metadata={name:'a',declaredType:'INTEGER',database:'main',table:'t1',origin:'a'};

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

// Full operand/target tapes from C1064 (including relative locations and shared variable assignment).
test('joined ALL sorter preserves enclosing and standalone programs',()=>{
 const cases=[
  [sql,['acefc7d4a601cf79c6070d86d9e2ab8dda85be478529dcff8a6e02e6f9c50b23','1e8c29176235170d9cdefcecf506e540589cedbcc9e891cddf25282393bc41fc']],
  [sql+' DESC NULLS FIRST',['b4f9697a5e22e9e93295ea04e328e386f1c70574767ce05ab631ce7eb2b6abbe','f70102bc91df3d4f5a78d7c503381ff5e51087eec2be6da6bf6e2dbbc070101f']],
  [sql.replace('SELECT ?2','SELECT NULL UNION ALL SELECT ?2 UNION ALL SELECT ?2')+' NULLS LAST',['08d9016dca39eab2660393b709a6a78efb6247fdbd9d2b098678c52a2d25713c','89924f0ed9c5dcfead9aad672e8d5363a5d64b9c36be906927583ef80cab401f']],
  [sql.replace('ORDER BY 1','ORDER BY 1 COLLATE nocase'),['acefc7d4a601cf79c6070d86d9e2ab8dda85be478529dcff8a6e02e6f9c50b23','1e8c29176235170d9cdefcecf506e540589cedbcc9e891cddf25282393bc41fc']],
  [adjacent,['336beed2ca42e627d792e4295ca8113248c26ca2a4582f3108eb8951646acfbe','1111ade59ee34bf8e4a7e20a182bde22c972de369f31744ac97d9e5f010b488d','9952e140240ed4dc3c6ec78e340dde56dd922cfba7974b23cb9f78010a538bce']],
 ];
 for(const [query,[table,shared,select=table]] of cases){
  for(const entry of ['table','shared','select']){
   const {program:p,builder}=compile(query,entry);
   const {ops,registers,encoding,columns,parameters,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits}=p;
   const signature=digest({ops,registers,encoding,columns,parameters,maxRows,maxWorkUnits,maxResultBytes,privateStateLimits});
   assert.equal(signature,{table,shared,select}[entry],`${entry}: ${query}`);
   if(query===sql){
    assert.deepEqual(columns,[metadata]);
    assert.equal(ops.filter(op=>op.code==='Halt').length,entry==='shared'?0:1);
    assert.equal(ops.find(op=>op.code==='SorterSort').emptyJump,entry==='shared'?ops.length:ops.length-1);
    if(entry==='shared')assert.equal(ops,builder.ops);else assert.ok(Object.isFrozen(ops));
   }
  }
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
test('joined ALL owner can publish a standalone program',()=>{
 let decoded=0;
 const compile=createJoinedUnionAllCompiler(
  ()=>({kind:'literal',value:++decoded===1?1n:9n}),
  (expression,ops,allocate,parameters)=>{
   assert.deepEqual(parameters.names,[':left']);
   const output=allocate();ops.push({code:'Integer',p1:expression.value,p2:output});return output;
  },
  (left,plan,db,...args)=>{
   const {builder,ops,parameters,destination}=args.at(-1);
   assert.equal(db,database);
   assert.equal(left.hasCompound,false);
   assert.equal(plan.sources.length,2);
   assert.equal(ops,builder.ops);
   assert.deepEqual(destination,{kind:'sorter',cursor:ops[0].p1});
   parameters.maximum=1;parameters.names.push(':left');parameters.named.set(':left',1);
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
 assert.deepEqual(p.ops.map(op=>op.code),['SorterOpen','Integer','SorterInsert','SorterSort','SorterData','ResultRow','SorterNext','Halt']);
 assert.equal(p.ops[3].emptyJump,7);
 assert.equal(p.ops[6].p2,4);
 assert.ok([p,p.ops,p.columns,p.columns[0],p.parameters,p.parameters[0]].every(Object.isFrozen));
});

test('public normal adjacent lifecycle and inherited joined fallback error',async()=>{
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
  const bad=db.prepare(sql).statement;
  for(const [key,value] of Object.entries(metadata))assert.equal(bad.columnMetadata(0)[key],value);
  bad.bind(1,10n);bad.bind(2,9n);
  // Inherited C1064 fixture failure, NOT native parity or successful target execution.
  const inherited=e=>e.code===11&&e.extendedCode===11&&e.message==='page number outside database';
  await assert.rejects(bad.step(),inherited);
  assert.throws(()=>bad.finalize(),inherited);
  const reuse=db.prepare('SELECT 99').statement;
  try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}
  finally{reuse.finalize();}
 }finally{try{db?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}}
});
