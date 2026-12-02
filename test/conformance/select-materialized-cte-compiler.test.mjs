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

// C1072 full instruction operands/targets, metadata, limits, and parameter state.
// 'shared' is a synthetic prefilled caller, not proof of public nested reach.
const snapshots={
 'compound:table':'007685ff0418e69145198d4847492e14645fbf91379a828af5c4f990161a6e69',
 'compound:shared':'316929d23d75cf6a0a5d4753908f75fddbb3a1111f14dc6372eaa82e638c6ded',
 'compound:select':'cd912242a25478dccbc7273dccd7624af4206c4007beff50cebb95a54124b123',
 'repeat:table':'6353b8a4f3d4b9b4e3e8f8f94340fe2c344318dbcd17994a6dfbe13fad74abd7',
 'repeat:shared':'ffebb3d699bec5ebbf7b0c7ed2302ec9ee68e555eaee50761e484d6dbd3002b8',
 'repeat:select':'c0f1f53bd61ecf569c334a967ac7c5a49362c764eb775cf063d94437d866e684',
 'distinct:table':'b29d460a9ebf42600b8ef3a120b8ae671ec291e74a9b97d77e8589fa879ab5c0',
 'distinct:shared':'656df16582dd9f4f1b056dd94be0748cd2b6695d661c7191770127db72a3f172',
 'distinct:select':'2ad79892fe07d8585058c4a1f06648759e6f9a8642980d31fceab9526e7d7051',
 'aggregate:table':'910234682bd3ca04fc8afce916969a314a25ec71e0d5e257f0e1260ca816c2b9',
 'aggregate:shared':'45420a637005e7f2ef0e91e04016edc24d3b863ca354ea3e8e3748b23ef4c9b3',
 'aggregate:select':'e95482b0ffbcd45336b1cd4132c3bcdeecb2919522212a8828047b4f2fd2167a',
 'physical:table':'455a182f3ada14f9b6c7a98f1904e2d39c87065259be8f2469c27ce2f2f6014d',
 'physical:shared':'460504425cbde6047baaaa57313869b34835fcf8937d2b4ada740090da47507d',
 'physical:select':'8c9c74959bccc0077140be7800c99a4d6180ff1753aaefaaf95b833cd7af8259',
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
 // The outer aggregate opens an insertion-order table; the nested CTE opens
 // and fills a different cursor before copying rows into that destination.
 assert.deepEqual(program.ops.slice(0,2).map(o=>[o.code,o.p1,o.insertionOrder??false]),[
  ['OpenEphemeral',31,true],['OpenEphemeral',32,false],
 ]);
 assert.equal(digest(program),'487ac77341259b2b1b905a699ea46446e343a9bf9a90035fbb01d3efd645ca9f');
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
