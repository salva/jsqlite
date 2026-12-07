import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';

const root=new URL('../fixtures/',import.meta.url);
const generation=JSON.parse(readFileSync(new URL('CURRENT.json',root))).generationId;
const image=readFileSync(new URL(`generations/${generation}/generated/subquery-utf8.db`,root));
const storage=ImmutableStorage.open(image),database=btreeFromStorage(storage);
const schema=loadSchemaGraph({[storageOwner]:storage});
const limits=[100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000}];
const windowCte='WITH q(x) AS MATERIALIZED (SELECT row_number() OVER (ORDER BY a) FROM t1)';
const compound='WITH q(x) AS MATERIALIZED (SELECT ?1 UNION ALL SELECT ?2) SELECT x FROM q';
const repeat=windowCte+' SELECT a.x,b.x FROM q a JOIN q b ON a.x=b.x';
const distinct=windowCte+', r(x) AS MATERIALIZED (SELECT 2) SELECT q.x,r.x FROM q JOIN r ON q.x=r.x';
const aggregate=windowCte+', r(x) AS MATERIALIZED (SELECT count(a) FROM t1) SELECT q.x,r.x FROM q JOIN r ON q.x=r.x';
const physical='WITH q(x) AS MATERIALIZED (SELECT t1.a FROM t1 CROSS JOIN t2) SELECT x FROM q';
const nested=compound.replace(') SELECT x FROM q',"), r AS MATERIALIZED (SELECT x FROM q) SELECT sum(x) AS x FROM r CROSS JOIN json_each('[1,2]')");
const node=sql=>lowerOrdinaryCtes(parseSql(sql).statement);
const digest=value=>createHash('sha256').update(JSON.stringify(value,(_key,v)=>typeof v==='bigint'?`${v}n`:v)).digest('hex');

function sharedOwner(){
 const builder=new SelectProgramBuilder();
 builder.reserveCursorsThrough(45);builder.range(6);builder.ops.push({code:'Integer',p1:99n,p2:1});
 const parameters={maximum:1,names:[':prior'],named:new Map([[':prior',1]])};
 return {builder,parameters,destination:{kind:'coroutine',register:2,first:3}};
}

// Full instruction operands/targets, metadata, limits, and parameter state.
// The bounded direct path (limited) retains its original signatures.
// 'shared' is a synthetic prefilled caller, not proof of public nested reach.
const snapshots={
 'compound:table':'961bec74de653ef3b6a9d4f4ed5735a64a5006f06830e45548045f97399f6594',
 'compound:shared':'2e4ebfd48b9095aa5bcab97bcad786cabfe2e5d0e7d7abc89314f8bca6e7eb38',
 'compound:select':'5a28241e0f8ce9c9bcb7500164399b2a20aa118de457fe4601673fd88630e404',
 'repeat:table':'b1abfec89910e574fefe84324279c088197fa78c94cd70147e828865cd5b3741',
 'repeat:shared':'557fa961671e11d0aba44c35853c016eb7c3d8d2356d64043eac9904c49d45ee',
 'repeat:select':'e908359af8243834263072410262309730d2f3c3d12085ca3cb7c031250dc376',
 'distinct:table':'1fd44a8ff6b0adae287bf324bff97663d3ac729975a0e17d2ee1ac28fd8cfae2',
 'distinct:shared':'5daf3119f452f073bdc66c4b9a24fd86a162a32983e1b4981d7082ae0eac7fd4',
 'distinct:select':'f4778c4d605d4c5e5f4f570c23b236a713fb61f97f732e652fa04ca59151b376',
 'aggregate:table':'bad95606bc77eed3fd2970b679873b78314798ba5f56a21c711cf95878302ba1',
 'aggregate:shared':'3cbf24231a93636f466f0704cc26353d1e8a8bf00114f18a967f6c57f53a40f8',
 'aggregate:select':'76855289c2bc13b3d87aca7dc69a188d8cc7ab4795457a65acfda8328dc71ce3',
 'physical:table':'535d98a14c04a36f91efafdfc63ebc039108269128f4c1a9a6eb67db9a576b3d',
 'physical:shared':'43becf501d392cd9fb5cbd2829cefc8064603f7573a5079ac0efd1351cfc4ded',
 'physical:select':'da25d682ef894bb657736768148afca04f4d4775f91f029d370154684d24e8f1',
 'limited:table':'8a77daff8c45b8c8bc0236e67d899fba9dfd1b6e1de535399e2b460e6215886c',
 'limited:shared':'aead8d41e31e934c4886442c604869d16b9c99b1654b772a22480cd64ac8bbe3',
 'limited:select':'cf9ddcd6a57f557c71939e4b657ca6c53ae90cb5351555ee8b1a5d8f910836da',
};

test('materialized fallback preserves complete published and prefilled caller programs',()=>{
 for(const [id,sql] of Object.entries({compound,repeat,distinct,aggregate,physical,limited:compound+' LIMIT 1'})){
  for(const entry of ['table','shared','select']){
   const owner=sharedOwner();
   const program=entry==='select'?compileSelect(node(sql),schema,database,database.encoding,...limits,false):
    compileTableSelect(node(sql),schema,database,...limits,entry==='shared'?owner:undefined);
   assert.equal(program.database,database);
   assert.deepEqual([program.maxRows,program.maxWorkUnits,program.maxResultBytes,program.privateStateLimits],limits);
   const {database:_,...signature}=program;
   if(entry==='shared'){
    assert.equal(program.ops,owner.builder.ops);
    assert.deepEqual(program.ops[0],{code:'Integer',p1:99n,p2:1});
    assert.ok(!program.ops.some(op=>op.code==='Halt'));
    assert.ok(program.ops.some(op=>op.code==='Yield'&&op.p1===2));
   }else{
    assert.ok(Object.isFrozen(program)&&Object.isFrozen(program.ops));
    assert.equal(program.ops.filter(op=>op.code==='Halt').length,1);
   }
   const key=`${id}:${entry}`;
   const hash=digest([signature,entry==='shared'?[owner.builder.cursors,owner.parameters.maximum,owner.parameters.names,[...owner.parameters.named]]:null]);
   assert.equal(hash,snapshots[key],key);
  }
 }
});

test('mixed JSON aggregate reads a filled table from a nested retained producer',()=>{
 const {database:owner,...program}=compileSelect(node(nested),schema,database,database.encoding,...limits,false);
 assert.equal(owner,database);
 const ops=program.ops;
 const fills=ops.flatMap((guard,entry)=>{
  const open=ops[entry+1];
  if(guard.code!=='Once'||open?.code!=='OpenEphemeral'||open.tableColumns!==1)return [];
  const end=guard.p2;
  assert.deepEqual(ops[entry-1],{code:'Goto',p2:end+1});
  const call=ops.findIndex(o=>o.code==='Gosub'&&o.p2===entry);
  assert.ok(call>end);
  assert.deepEqual(ops[end],{code:'Return',p1:ops[call].p1});
  const rewind=ops.findIndex((o,i)=>i>call&&o.code==='Rewind'&&o.p1===open.p1);
  assert.ok(rewind>call);
  const body=ops.slice(rewind+1,ops[rewind].p2);
  assert.ok(body.some(o=>o.code==='Column'&&o.p3===open.p1));
  assert.deepEqual(body.at(-1),{code:'Next',p1:open.p1,p2:rewind+1});
  assert.ok(ops.slice(entry,end).some(o=>o.code==='Insert'&&o.p1===open.p1));
  assert.ok(!ops.some(o=>['EphemeralSort','IdxInsert'].includes(o.code)&&o.p1===open.p1));
  return [{entry,end,rewind,cursor:open.p1}];
 });
 assert.equal(fills.length,2);
 const [outer,inner]=fills;
 assert.notEqual(outer.cursor,inner.cursor);
 assert.ok(outer.entry<inner.entry&&inner.rewind<outer.end);
 assert.ok(ops.findIndex(o=>o.code==='AggStep')>outer.rewind);
 assert.deepEqual(ops.filter(o=>['ResultRow','Halt'].includes(o.code)).map(o=>o.code),['ResultRow','Halt']);
});

test('fallback resolver diagnostics precede the atomic temporary WHERE rejection',()=>{
 for(const [sql,match] of [
  [compound+' WHERE x=2',e=>e.kind==='unsupported'&&e.unsupportedClassification==='temporary'&&e.message==='outer WHERE on this materialized CTE consumer is not implemented'],
  [compound.replace('SELECT x FROM q','SELECT nope FROM q')+' WHERE x=2',e=>e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message==='no such column: nope'],
 ]){
  const owner=sharedOwner();
  assert.throws(()=>compileTableSelect(node(sql),schema,database,...limits,owner),match);
  assert.deepEqual(owner.builder.ops,[{code:'Integer',p1:99n,p2:1}]);
  assert.equal(owner.builder.cursors,46);assert.equal(owner.builder.registers,6);
  assert.deepEqual(owner.parameters,{maximum:1,names:[':prior'],named:new Map([[':prior',1]])});
 }
});

const column=(declaredType=null,database=null,table=null,origin=null)=>({name:'x',declaredType,database,table,origin});
test('public fallback rows, metadata, lifecycle and row limits',async()=>{
 const bridge=await startFixtureServer(root.pathname);
 const request=()=>new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-utf8`);
 let db,bounded;
 try{
  db=await openFixture(request());
  for(const [sql,meta,rows,bindings] of [
   [compound+' ORDER BY 1',[column()],[[1n],[2n]],[1n,2n]],
   [repeat,[column(),column()],[[1n,1n],[2n,2n],[3n,3n],[4n,4n]]],
   [distinct,[column(),column()],[[2n,2n]]],
   [aggregate,[column(),column()],[[4n,4n]]],
   [physical,[column('INTEGER','main','t1','a')],[1n,3n,5n,7n].flatMap(n=>Array.from({length:4},()=>[n]))],
   [nested,[column()],[[6n]],[1n,2n]],
   [compound+' LIMIT 1',[column()],[[2n]],[2n,1n]],
   ['SELECT 99 AS x',[column()],[[99n]]],
  ]){
   const stmt=db.prepare(sql).statement;
   try{
    bindings?.forEach((value,i)=>stmt.bind(i+1,value));
    assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),meta,sql);
    for(let i=0;i<2;i++){
     const actual=[];
     for(let state;(state=await stmt.step())!=='done';){
      assert.equal(state,'row');actual.push(Array.from({length:stmt.columnCount},(_,j)=>{assert.equal(stmt.columnType(j),'integer');return stmt.columnInteger(j);}));
     }
     assert.deepEqual(actual,rows,sql);
     if(i===0)stmt.reset();
    }
   }finally{stmt.finalize();}
  }
  bounded=await openFixture(request(),{limits:{maxRows:1}});
  const stmt=bounded.prepare(windowCte+' SELECT x FROM q').statement;
  try{
   assert.equal(await stmt.step(),'row');
   assert.equal(stmt.columnInteger(0),1n);
   await assert.rejects(stmt.step(),e=>e.kind==='limit'&&e.message==='statement exceeds maxRows');
  }finally{assert.throws(()=>stmt.finalize(),e=>e.kind==='limit');}
 }finally{try{db?.close();bounded?.close();}finally{await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));}}
});
