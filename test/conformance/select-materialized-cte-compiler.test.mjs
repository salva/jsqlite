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
 'compound:table':'3df389d8bd7e3113c52c568f5b3b5d441c465599544168ecf525d00c288dadb9',
 'compound:shared':'25dc399302490d5064452731151ecf2eecfb51e91e2efea7b849587f7a95aebd',
 'compound:select':'38d2bb5d47bc383d5f214b301e6035210039d65a11250fa6f795e95e0d05ab6b',
 'repeat:table':'3dc7d55868afd4f68a8637cc5e9e300919ec589babb838167cff420cf65eabb5',
 'repeat:shared':'5b675b849baa3903cf41aaa2c566028438178a9d0c7aeebf39b8cefeb5702f26',
 'repeat:select':'4c4d5cae9e38ec98dc62a649878bfc6f2a541b63d35f6c2aa33043e0416a89f5',
 'distinct:table':'ab8b0ef40efeacbdf86448ff9e21b714938dd2fe1e81b50c7b63b1a9d71afbe2',
 'distinct:shared':'c447a8c2f13dbe0cfb5732d069d196794b2b776614cf26a6e9cf152361b38ff8',
 'distinct:select':'6ad13b4171a265165e519a52bf9a61443d98f5e5f77ca2faef8fec49c0d81d33',
 'aggregate:table':'4d2fb44a3ae6cb7e20f73f8e1953722075c4fa9298238683469c11034c71f534',
 'aggregate:shared':'0a3dcf1cea05ab2065efe1f2a08b7efc09e5868af8d1a67a6803072acf8baa52',
 'aggregate:select':'5b120e5dcd4b2cf979cf39ea4bfc5d5f8cbd8a0de79604031e450520204171af',
 'physical:table':'0b30432ca3d55381e9801f0d6a560508f6ef6086fee39871c9e725402f4c26a5',
 'physical:shared':'f5b5d101a89c44b324455c91322ac36bc6f03812b5ecd3b2cc2d3250bc130273',
 'physical:select':'c344ca35229d2874542693414ee5a41120d54d17e6a6a4251cc383ad915a543f',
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

test('mixed JSON aggregate uses the materialized fallback in its real ephemeral destination',()=>{
 const {database:owner,...program}=compileSelect(node(nested),schema,database,database.encoding,...limits,false);
 assert.equal(owner,database);
 const ops=program.ops;
 assert.equal(ops[0].code,'OpenEphemeral');assert.equal(ops[0].insertionOrder,true);
 const destination=ops[0].p1;
 const guard=ops[2],fill=ops[3];
 assert.equal(guard.code,'Once');assert.equal(fill.code,'OpenEphemeral');
 assert.notEqual(fill.p1,destination);
 assert.deepEqual(ops[1],{code:'Goto',p2:guard.p2+1});
 const call=ops[guard.p2+2];
 assert.equal(call.code,'Gosub');assert.equal(call.p2,2);
 assert.deepEqual(ops[guard.p2],{code:'Return',p1:call.p1});
 assert.deepEqual(ops[guard.p2+3],{code:'EphemeralRewind',p1:fill.p1,p2:ops.findIndex(o=>o.code==='EphemeralSort'&&o.p1===destination)});
 assert.ok(ops.slice(3,guard.p2).some(o=>o.code==='IdxInsert'&&o.p1===fill.p1));
 assert.ok(ops.slice(guard.p2+4,ops[guard.p2+3].p2).some(o=>o.code==='IdxInsert'&&o.p1===destination));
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
