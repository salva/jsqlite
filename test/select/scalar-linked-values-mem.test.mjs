import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {open} from '../../src/index.ts';
import {openBtreeDatabase} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {sourceFreeSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {compileScalarSelect} from '../../src/internal/vdbe.ts';

const overflow='abs(-9223372036854775808)';
const linked=(n)=>`SELECT (VALUES(CAST(7 AS INTEGER))${`,(CAST(${overflow} AS INTEGER))`.repeat(n-1)}) AS v`;
const limits={maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456};

for(const encoding of ['UTF-8','UTF-16le','UTF-16be']){
 test(`${encoding}: linked scalar VALUES to Mem emits only the first projection`,async(t)=>{
  const image=readFileSync(new URL(`../fixtures/sqlf0004/${encoding}.db`,import.meta.url));
  t.mock.method(globalThis,'fetch',async()=>new Response(image));
  const db=await open('https://finite-values.invalid/db');
  const bt=openBtreeDatabase(image),schema=sourceFreeSchemaGraph(db);
  for(const compile of [
   sql=>compileScalarSelect(parseSql(sql).statement,bt.encoding),
   sql=>compileSelect(parseSql(sql).statement,schema,bt,bt.encoding,10000,10000000,16777216,limits,false),
  ]){
   const first=compile(linked(2));
   assert.equal(first.ops.filter(op=>op.code==='Cast').length,1);
   for(const n of [2,8,32]){
    const p=compile(linked(n));
    assert.deepEqual(p.ops,first.ops);
    assert.equal(p.registers,first.registers);
   }
   const mixed=compile(`SELECT (VALUES(CAST(7 AS INTEGER)),(${overflow}),(${overflow}))`);
   assert.equal(mixed.ops.filter(op=>op.code==='Function').length,2);
   // The database-backed producer retains the prepared span after the prefix.
   if(mixed.database)assert.equal(mixed.ops.filter(op=>op.code==='InitCoroutine').length,1);
   const full=compile(`VALUES(CAST(7 AS INTEGER)),(CAST(${overflow} AS INTEGER))`);
   assert.equal(full.ops.filter(op=>op.code==='Function').length,1);
  }
  const prepare=sql=>db.prepare(sql).statement;
  const scalar=prepare(linked(32));
  for(let i=0;i<2;++i){
   if(i)scalar.reset();
   assert.equal(await scalar.step(),'row');
   assert.equal(scalar.columnType(0),'integer');
   assert.equal(scalar.column(0),7n);
   assert.equal(await scalar.step(),'done');
  }
  scalar.finalize();
  const bad=prepare(`SELECT (VALUES(CAST(${overflow} AS INTEGER)),(CAST(7 AS INTEGER)))`);
  await assert.rejects(bad.step(),{code:1,message:'integer overflow'});
  assert.throws(()=>bad.reset(),{code:1,message:'integer overflow'});
  await assert.rejects(bad.step(),{code:1,message:'integer overflow'});
  assert.throws(()=>bad.finalize(),{code:1,message:'integer overflow'});
  const bound=prepare('SELECT (VALUES(CAST(?1 AS INTEGER)),(CAST(:dead AS INTEGER)),(CAST(?4 AS INTEGER)))');
  assert.deepEqual(Array.from({length:bound.parameterCount},(_,i)=>bound.parameterName(i+1)),['?1',':dead',null,'?4']);
  for(const n of [17n,-5n]){
   bound.bind(1,n);bound.bind(':dead',99n);bound.bind(4,88n);
   assert.equal(await bound.step(),'row');assert.equal(bound.column(0),n);
   assert.equal(await bound.step(),'done');bound.reset();
  }
  bound.finalize();
  for(const [row,message] of [
   ['8,9','all VALUES must have the same number of terms'],
   ['CAST(missing AS INTEGER)','no such column: missing'],
   ['CAST(unrecognized_fn(8) AS INTEGER)','no such function: unrecognized_fn'],
  ]){
   const sql=`SELECT (VALUES(CAST(7 AS INTEGER)),(${row}))`;
   for(const prepare of [sql=>compileScalarSelect(parseSql(sql).statement,bt.encoding),sql=>db.prepare(sql)])assert.throws(()=>prepare(sql),{code:1,message});
  }
  // SQLite resolves the entire chain but does not run scalar-expression
  // codegen checks for an EList that multiSelectValues never reaches.
  const unusedVector=prepare('SELECT (VALUES(CAST(7 AS INTEGER)),((1,2)))');
  assert.equal(await unusedVector.step(),'row');assert.equal(unusedVector.column(0),7n);
  assert.equal(await unusedVector.step(),'done');unusedVector.finalize();
  // Resolution still sees the entire list. Only emitted ELists consume
  // nested SELECT arity and require the aggregate call's codegen owner.
  for(const [expr,message] of [
   ['(SELECT 1,2)','sub-select returns 2 columns - expected 1'],
   ['1 IN (SELECT 1,2)','sub-select returns 2 columns - expected 1'],
   ['sum(1)','misuse of aggregate: sum()'],
   ['CAST(sum(1) AS INTEGER)','misuse of aggregate: sum()'],
  ]){
   const earlier=`SELECT (VALUES((${expr})),(CAST(7 AS INTEGER)))`;
   const later=`SELECT (VALUES(CAST(7 AS INTEGER)),((${expr})))`;
   assert.throws(()=>compileScalarSelect(parseSql(earlier).statement,bt.encoding),{code:1,message});
   assert.throws(()=>db.prepare(earlier),{code:1,message});
   compileScalarSelect(parseSql(later).statement,bt.encoding);
   const stmt=prepare(later);
   assert.equal(await stmt.step(),'row');assert.equal(stmt.columnType(0),'integer');assert.equal(stmt.column(0),7n);
   assert.equal(await stmt.step(),'done');stmt.finalize();
  }
  // Cross fresh NameContexts in scalar, IN, derived and compound producer positions.
  for(const expr of ['(SELECT (SELECT 1,2))','(SELECT 1 IN (SELECT 1,2))','1 IN (SELECT (SELECT 1,2))',
   '(SELECT x FROM (SELECT (SELECT 1,2) AS x))','(SELECT 1 UNION ALL SELECT (SELECT 1,2))']){
   const selected=`SELECT (VALUES((${expr})),(CAST(7 AS INTEGER))) AS v`;
   const elided=`SELECT (VALUES(CAST(7 AS INTEGER)),((${expr}))) AS v`;
   for(const compile of [sql=>compileScalarSelect(parseSql(sql).statement,bt.encoding),sql=>db.prepare(sql)]){
    assert.throws(()=>compile(selected),{code:1,message:'sub-select returns 2 columns - expected 1'});
   }
   compileScalarSelect(parseSql(elided).statement,bt.encoding);
   const stmt=prepare(elided);
   assert.deepEqual([stmt.columnMetadata(0).name,stmt.columnMetadata(0).declaredType],['v',null]);
   for(let cycle=0;cycle<2;cycle++){
    assert.equal(await stmt.step(),'row');assert.equal(stmt.columnType(0),'integer');assert.equal(stmt.column(0),7n);
    assert.equal(await stmt.step(),'done');stmt.reset();
   }
   stmt.finalize();
  }
  assert.throws(()=>db.prepare('SELECT (VALUES(CAST(7 AS INTEGER)),((SELECT missing,2)))'),{code:1,message:'no such column: missing'});
  assert.throws(()=>db.prepare('SELECT (VALUES(CAST(7 AS INTEGER)),(1 IN (SELECT (SELECT missing,2)))) AS v'),{code:1,message:'no such column: missing'});
  const deepBound=prepare('SELECT (VALUES(CAST(?1 AS INTEGER)),(1 IN (SELECT (SELECT :dead,?4)))) + ? AS v');
  assert.deepEqual(Array.from({length:deepBound.parameterCount},(_,i)=>deepBound.parameterName(i+1)),['?1',':dead',null,'?4',null]);
  for(const n of [17n,-5n]){
   deepBound.bind(1,n);deepBound.bind(':dead',99n);deepBound.bind(4,88n);deepBound.bind(5,2n);
   assert.equal(await deepBound.step(),'row');assert.equal(deepBound.columnType(0),'integer');assert.equal(deepBound.column(0),n+2n);
   assert.equal(await deepBound.step(),'done');deepBound.reset();
  }
  deepBound.finalize();
  const full=prepare(`VALUES(CAST(7 AS INTEGER)),(CAST(${overflow} AS INTEGER))`);
  assert.equal(await full.step(),'row');assert.equal(full.column(0),7n);
  await assert.rejects(full.step(),{code:1,message:'integer overflow'});
  assert.throws(()=>full.finalize(),{code:1,message:'integer overflow'});
  const set=prepare(`SELECT 7 IN (VALUES(CAST(7 AS INTEGER)),(CAST(${overflow} AS INTEGER)))`);
  await assert.rejects(set.step(),{code:1,message:'integer overflow'});
  assert.throws(()=>set.finalize(),{code:1,message:'integer overflow'});
  const exists=prepare(`SELECT EXISTS(VALUES(CAST(7 AS INTEGER)),(CAST(${overflow} AS INTEGER)))`);
  assert.equal(await exists.step(),'row');assert.equal(exists.column(0),1n);exists.finalize();
 });
}
