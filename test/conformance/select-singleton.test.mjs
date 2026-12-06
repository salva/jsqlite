import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {compileScalarSelect, DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';

const bad='abs(-9223372036854775808)';
const cases=[
 [`SELECT ${bad} AS v LIMIT 1 OFFSET 1`,[]],
 [`SELECT DISTINCT ${bad} AS v LIMIT 1 OFFSET 1`,'integer overflow'],
 [`SELECT ${bad} AS v WHERE NULL`,[]],
 [`SELECT ${bad} AS v WHERE 0`,[]],
 [`SELECT ${bad} AS v WHERE 1 LIMIT 0 OFFSET NULL`,[]],
 ['SELECT 1 AS v WHERE 1 LIMIT NULL','datatype mismatch'],
 ['SELECT 1 AS v WHERE 1 LIMIT 1 OFFSET 1.5','datatype mismatch'],
 [`SELECT (SELECT ${bad} LIMIT 1 OFFSET 1) AS v, 7 AS next`,[[null,7n]]],
 // Nested DISTINCT overflow uses a different producer; retained in the trace below.
 ['SELECT (SELECT DISTINCT 9 LIMIT 1 OFFSET 1) AS v, 7 AS next',[[null,7n]]],
 [`SELECT EXISTS(SELECT ${bad}+?3 LIMIT 1) AS v, :next AS next`,[[1n,null]]],
 ['SELECT EXISTS(SELECT missing+?3) AS v',{prepare:'no such column: missing'}],
 ['SELECT 1 IN (SELECT 1 WHERE NULL) AS v, 7 AS next',[[0n,7n]]],
 ['SELECT 1 IN (SELECT 1 WHERE 1) AS v, 7 AS next',[[1n,7n]]],
 ['SELECT 1 AS v UNION ALL SELECT 2 WHERE 1 UNION ALL SELECT 3 LIMIT 1 OFFSET 1',[[2n]]],
 ["SELECT 1 AS v, 1.0 AS real, 'hé' AS text, x'00ff' AS blob, NULL AS nil WHERE 1",[[1n,1,'hé',new Uint8Array([0,255]),null]]],
];
const fixtureRoot=new URL('../fixtures/',import.meta.url);
const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',fixtureRoot),'utf8'));
const fixtures=['storage-p4096','storage-p4096-utf16le','storage-p4096-utf16be'];
const load=fixture=>readFileSync(new URL(`generations/${generationId}/generated/${fixture}.db`,fixtureRoot));
const rows=async s=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,i)=>s.column(i)));return out};

for(const fixture of fixtures)test(`singleton destinations and continuation: ${fixture}`,async()=>{
 const bytes=load(fixture);
 const original=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);
 let db;
 try{
  db=await open('https://fixture.invalid/singleton.db');
  for(const [sql,expected] of cases){
   if(expected.prepare){assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,message:expected.prepare});continue;}
   const s=db.prepare(sql).statement;
   const names=Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i));
   assert.equal(names[0].name,'v',sql);
   if(typeof expected==='string'){
    const error={kind:'sqlite',code:expected==='datatype mismatch'?20:1,message:expected};
    await assert.rejects(rows(s),error);assert.throws(()=>s.reset(),error);
    await assert.rejects(rows(s),error);assert.throws(()=>s.finalize(),error);
   }else{
    assert.deepEqual(await rows(s),expected,sql);s.reset();
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),names);
    assert.deepEqual(await rows(s),expected,sql);s.finalize();
   }
  }
  const s=db.prepare('SELECT EXISTS(SELECT ?3 WHERE :gate LIMIT ?5 OFFSET ?6) AS v, :next AS next').statement;
  assert.deepEqual(Array.from({length:s.parameterCount},(_,i)=>s.parameterName(i+1)),[null,null,'?3',':gate','?5','?6',':next']);
  s.bind(':gate',1n);s.bind(5,1n);s.bind(6,0n);s.bind(':next','next');
  assert.deepEqual(await rows(s),[[1n,'next']]);s.reset();s.bind(6,1n);
  assert.deepEqual(await rows(s),[[0n,'next']]);s.reset();s.clearBindings();
  await assert.rejects(rows(s),{kind:'sqlite',code:20,message:'datatype mismatch'});
  assert.throws(()=>s.finalize(),{kind:'sqlite',code:20});
  const limited=db.prepare('SELECT 1 AS v WHERE 1').statement;
  await assert.rejects(limited.step({maxWorkUnits:0}),{kind:'limit'});
  // A failed execution must not leave the connection busy.
  try{limited.finalize();}catch(error){assert.equal(error.kind,'limit');}
  const after=db.prepare('SELECT 2 AS v').statement;
  assert.deepEqual(await rows(after),[[2n]]);after.finalize();
 }finally{db?.closeDeferred();globalThis.fetch=original;}
});

function compile(sql,fixture){
 const storage=ImmutableStorage.open(load(fixture)),schema=loadSchemaGraph({[storageOwner]:storage}),db=btreeFromStorage(storage);
 return compileSelect(parseSql(sql).statement,schema,db,db.encoding,100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
}

test('singleton bytecode keeps ordinary OFFSET before EList and DISTINCT OFFSET before delivery',()=>{
 for(const [sql] of cases.slice(0,2)){
  const {ops}=compile(sql,fixtures[0]);
  const offset=ops.findIndex(op=>op.code==='IfPos'),row=ops.findIndex(op=>op.code==='ResultRow');
  const entry=ops[0].p2;
  assert.equal(ops[0].code,'Goto');assert.ok(entry>1&&offset<row);
  const enterBody=ops.findIndex((op,i)=>i>=entry&&op.code==='Goto'&&op.p2===1);
  assert.ok(enterBody>=entry);
  assert.equal(offset<enterBody,!sql.includes('DISTINCT'));
  assert.equal(ops[ops[offset].p2].code,'Halt');
  assert.equal(ops.at(-1).code,'Halt');
 }
});

test('standalone singleton owns Halt and targets it from every row exclusion gate',()=>{
 const {ops,columns,parameters}=compileScalarSelect(parseSql('SELECT ?3 AS v WHERE :gate LIMIT ?5 OFFSET ?6').statement,'UTF-8');
 const halt=ops.length-1;
 assert.equal(ops[halt].code,'Halt');
 assert.equal(ops.filter(op=>op.code==='Halt').length,1);
 const gates=ops.filter(op=>['IfNot','IfPos','DecrJumpZero'].includes(op.code));
 assert.deepEqual(gates.map(op=>op.code),['IfNot','IfNot','IfPos','DecrJumpZero']);
 for(const op of gates) assert.equal(op.p2,halt,op.code);
 assert.deepEqual(columns.map(column=>column.name),['v']);
 assert.deepEqual(parameters.map(parameter=>parameter.name),[null,null,'?3',':gate','?5','?6']);
});

// Optional full finalized-program trace for an exact-revision differential.
if(process.env.JSQLITE_SINGLETON_TRACE){
 const {writeFileSync}=await import('node:fs');
 const trace=fixtures.flatMap(fixture=>[...cases.map(([sql])=>sql),
  `SELECT (SELECT DISTINCT ${bad} LIMIT 1 OFFSET 1) AS v`,
  'SELECT EXISTS(SELECT ?3 WHERE :gate LIMIT ?5 OFFSET ?6) AS v, :next AS next',
 ].map(sql=>{
  try{
   const {database,...program}=compile(sql,fixture);
   return {fixture,sql,program};
  }catch(e){return {fixture,sql,error:Object.fromEntries(['name','message','kind','code','extendedCode','unsupportedClassification'].map(k=>[k,e[k]]))};}
 }));
 writeFileSync(process.env.JSQLITE_SINGLETON_TRACE,JSON.stringify(trace,(_,v)=>typeof v==='bigint'?{$integer:String(v)}:v,2));
}
