import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {openFixture} from '../public-api-adapter.mjs';
import {parseSql} from '../../../src/internal/parse.ts';
import {openBtreeDatabase} from '../../../src/internal/btree.ts';
import {sourceFreeSchemaGraph} from '../../../src/internal/schema.ts';
import {compileSelect} from '../../../src/internal/select-compiler.ts';

for(const enc of ['utf8','utf16le','utf16be']) test(`prepared VALUES ${enc}`,async()=>{
 const body=fs.readFileSync(new URL(`../../fixtures/row-vector/pairs-${enc}.db`,import.meta.url));
 const server=http.createServer((_q,r)=>r.end(body));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 let db;
 try {
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  // False/NULL skips the positioned reader, not its enclosing destination.
  const badRows='(VALUES(abs(-9223372036854775808)),(1))';
  const membership=where=>`SELECT 1 IN (SELECT column1 FROM ${badRows} WHERE ${where}) AS result`;
  for(const [sql,slots,cycles] of [
   [membership('0'),0,[[null,[0n]],[null,[0n]]]],
   [membership('NULL'),0,[[null,[0n]],[null,[0n]]]],
   [membership('?1'),1,[[0n,[0n]],[1n,null]]],
   [membership('column1=0'),0,[[null,null],[null,null]]],
   [membership('(random() & 0)=1'),0,[[null,null]]],
   [membership('?1 ORDER BY column1 LIMIT 1 OFFSET 1'),1,[[0n,[0n]],[1n,null]]],
   [`SELECT column1+1 AS result FROM ${badRows} WHERE 0 UNION ALL SELECT 99`,0,[[null,[99n]],[null,[99n]]]],
   ['WITH x AS MATERIALIZED (SELECT abs(-9223372036854775808) AS v) SELECT v+1 AS result FROM x WHERE ?1',1,[[0n,[]],[1n,null]]],
   ['SELECT 1 IN (SELECT column1 FROM (VALUES(1),(2)) WHERE p.id=2 AND column1=1) AS result FROM pairs p ORDER BY id',0,[[null,[0n,1n,0n,0n]],[null,[0n,1n,0n,0n]]]],
  ]) {
   const st=db.prepare(sql).statement;
   try {
    assert.equal(st.columnMetadata(0).name,'result',sql);
    assert.equal(st.columnMetadata(0).declaredType,null,sql);
    assert.equal(st.parameterCount,slots,sql);
    for(const [bind,rows] of cycles) {
     if(slots){assert.equal(st.parameterName(1),'?1');st.bind(1,bind);}
     if(rows===null){
      let first;
      await assert.rejects(st.step(),error=>{first=error;return error.code===1&&error.message==='integer overflow';},sql);
      await assert.rejects(st.step(),error=>error===first,sql);
      assert.throws(()=>st.reset(),error=>error===first,sql);
     }else{
      for(const row of rows){
       assert.equal(await st.step(),'row',sql);
       assert.equal(st.columnType(0),'integer',sql);
       assert.equal(st.column(0),row,sql);
      }
      assert.equal(await st.step(),'done',sql);
      st.reset();
     }
    }
   } finally {st.finalize();}
  }
  assert.throws(()=>db.prepare('SELECT 1 IN (SELECT column1 FROM (VALUES(1),(missing)) WHERE 0)'),
   error=>error.code===1&&error.message==='no such column: missing');
  for(const [sql, rows] of [
   ["SELECT CAST('1' AS TEXT) IN (SELECT column1 FROM (VALUES(1),(2))) AS result", [1n]],
   ["SELECT CAST('1' AS TEXT) IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3)) AS result", [1n]],
   ["SELECT column1 IN (SELECT CAST('1' AS TEXT)) AS result FROM (VALUES(1),(2) UNION ALL SELECT 3)", [1n,0n,0n]],
   ["SELECT CAST('3' AS TEXT) IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3)) AS result", [1n]],
   ["SELECT 9 IN (SELECT column1 FROM (VALUES(1),(1),(NULL))) AS result", [null]],
   ["SELECT CAST(p.id AS TEXT) IN (SELECT column1 FROM (VALUES(0),(1) UNION ALL SELECT 3)) AS result FROM pairs p WHERE p.id=1", [1n]],
   ["SELECT 3 IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3) LIMIT 1 OFFSET 2) AS result", [1n]],
   ["SELECT EXISTS(SELECT 1 IN (SELECT abs(-9223372036854775808)) FROM (VALUES(1),(2))) AS result", [1n]],
   ["SELECT (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT abs(-9223372036854775808))) AS result", [1n]],
   ["SELECT NULL IN (SELECT column1 FROM (VALUES(1),(2)) LIMIT 0) AS result", [0n]],
  ]) {
   const st=db.prepare(sql).statement;
   try {
    assert.equal(st.parameterCount,0,sql);
    assert.deepEqual(st.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null},sql);
    for(let cycle=0;cycle<2;cycle++) {
     for(const value of rows) {
      assert.equal(await st.step(),'row',sql);
      assert.equal(st.columnType(0),value===null?'null':'integer',sql);
      assert.equal(st.column(0),value,sql);
     }
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   } finally {st.finalize();}
  }
  // Set must run past an early matching key; Mem and Exists above stop at
  // first delivery. Failures still use the enclosing statement's cleanup.
  const late=db.prepare("SELECT 1 IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT abs(-9223372036854775808)))").statement;
  try {
   let first;
   await assert.rejects(late.step(),error=>{first=error;return error.code===1&&error.message==='integer overflow';});
   await assert.rejects(late.step(),error=>error===first);
   assert.throws(()=>late.reset(),error=>error===first);
  } finally {late.finalize();}
  const early=db.prepare("SELECT column1 IN (SELECT CAST('1' AS TEXT)) FROM (VALUES(1),(2) UNION ALL SELECT 3)").statement;
  try {
   assert.equal(await early.step(),'row');
   assert.equal(early.column(0),1n);
  } finally {early.finalize();}
  const cancelled=db.prepare("SELECT 3 IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3))").statement;
  try {
   const controller=new AbortController();controller.abort();
   let first;
   await assert.rejects(cancelled.step({signal:controller.signal}),error=>{first=error;return error.kind==='cancelled';});
   assert.throws(()=>cancelled.reset(),error=>error===first);
  } finally {cancelled.finalize();}
  const limited=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`),{limits:{maxPrivateEntries:1}});
  try {
   const st=limited.prepare("SELECT 3 IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3))").statement;
   try {
    let first;
    await assert.rejects(st.step(),error=>{first=error;return error.kind==='limit';});
    assert.throws(()=>st.reset(),error=>error===first);
   } finally {st.finalize();}
  } finally {limited.closeDeferred();}
  const recovered=db.prepare('SELECT 42 AS recovery').statement;
  try {
   assert.equal(await recovered.step(),'row');
   assert.equal(recovered.column(0),42n);
   assert.equal(await recovered.step(),'done');
  } finally {recovered.finalize();}
  for(const [rhs,left,expected,withClause=''] of [
   ["VALUES('z'),('A' COLLATE NOCASE)","'a'",0n],
   ["VALUES(CURRENT_DATE),('A' COLLATE NOCASE)","'a'",0n],
   ["VALUES(random()),('A' COLLATE NOCASE)","'a'",1n],
   ["VALUES('z'),(CASE WHEN p.id=1 THEN 'A' END COLLATE NOCASE)","'a'",1n],
   ["VALUES('z'),(CAST(1 AS INTEGER))","'1'",0n],
   ["VALUES('z' COLLATE NOCASE),('A')","'a'",1n],
   ["VALUES(CAST('z' AS TEXT)),('A' COLLATE NOCASE)","'a'",1n],
   ["VALUES('z'),('A' COLLATE NOCASE)","'a'",1n,'WITH c AS (SELECT 1) '],
   ["VALUES('z'),((SELECT 'A') COLLATE NOCASE)","'a'",1n],
   ["VALUES('z'),(CASE WHEN 'a'='A' COLLATE NOCASE THEN 'a' ELSE 'z' END)","'a'",1n],
   ["VALUES('z'),('A'),(CASE WHEN p.id=1 THEN 'y' END COLLATE NOCASE)","'a'",1n],
   ["SELECT 'z' UNION ALL VALUES('z'),('A' COLLATE NOCASE)","'a'",0n],
   ["SELECT 'z' UNION VALUES('z'),('A' COLLATE NOCASE)","'a'",0n],
   ["VALUES('z'),('A' COLLATE NOCASE),(p.id) UNION SELECT 'z' COLLATE NOCASE","'a'",1n],
   ["VALUES('z'),('A' COLLATE NOCASE),(p.id) UNION ALL SELECT 'z' COLLATE NOCASE","'a'",1n],
   ["VALUES('z'),('A' COLLATE NOCASE) UNION ALL SELECT 'y' COLLATE NOCASE","'a'",1n],
   ["VALUES(CAST('z' AS TEXT)),('z'),('A' COLLATE NOCASE)","'a'",0n],
   ["VALUES('z'),('A' COLLATE NOCASE),(p.id),('z'),('A' COLLATE NOCASE)","'a'",0n],
  ]) {
   const sql=`${withClause}SELECT ${left} IN (${rhs}) AS result FROM pairs p WHERE id=1`;
   const st=db.prepare(sql).statement;
   try {
    assert.deepEqual(st.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    for(let run=0;run<2;run++) {
     assert.equal(await st.step(),'row',sql);
     assert.equal(st.columnType(0),'integer',sql);
     assert.equal(st.column(0),expected,sql);
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   } finally {st.finalize();}
  }
  // SQLite 3.53.4, pinned pairs fixtures: generated compound RHS versus
  // standalone raw fallback. The left column's implicit BINARY wins too.
  for(const [expression,expected,prefix=''] of [
   ["'a' IN (SELECT 'A' UNION ALL VALUES(CAST('z' AS TEXT)),('A' COLLATE NOCASE))",0n],
   ["'a' IN (SELECT 'A' UNION ALL VALUES('z'),(CASE WHEN random() IS NOT NULL THEN 'A' END COLLATE NOCASE))",0n],
   ["'a' IN (SELECT 'q' UNION ALL VALUES('z'),('q'),(CASE WHEN random() IS NOT NULL THEN 'A' END COLLATE NOCASE))",0n],
   ["'a' IN (VALUES('z'),('q'),(CASE WHEN random() IS NOT NULL THEN 'A' END COLLATE NOCASE))",1n],
   ["'a' IN (SELECT 'z' UNION ALL VALUES('z' COLLATE NOCASE),(random()),('A'),('q'))",1n],
   ["'a' IN (SELECT 'z' UNION ALL VALUES(CAST('z' AS TEXT) COLLATE NOCASE),('A' COLLATE BINARY))",1n],
   ["'a' COLLATE BINARY IN (SELECT 'z' UNION ALL VALUES(CAST('z' AS TEXT) COLLATE NOCASE),('A'))",0n],
   ["p.b IN (SELECT 'z' UNION ALL VALUES(CAST('z' AS TEXT) COLLATE NOCASE),('A' COLLATE BINARY))",0n],
   ["'a' IN (SELECT 'z' UNION VALUES(CAST('z' AS TEXT) COLLATE NOCASE),('A'))",1n],
   ["'1' IN (SELECT 9 UNION ALL VALUES(CAST(2 AS INTEGER)),(1))",1n],
   ["CAST('1' AS TEXT) IN (SELECT 'z' UNION ALL VALUES(CAST(2 AS TEXT)),(1))",0n],
   ["CAST('1' AS TEXT) IN (SELECT 'z' UNION ALL VALUES(1),(2))",1n],
   ["CAST('1' AS TEXT) IN (SELECT 'z' UNION ALL VALUES(1))",1n],
   // A retained FROM column with no affinity must not become a BLOB operand
   // when exposed through a scalar SELECT and compared with an affine RHS.
   ["(SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3)) IN (SELECT CAST('1' AS TEXT))",1n],
   ["'1' IN (SELECT 9 UNION ALL VALUES(NULL),(CAST(1 AS INTEGER)),(2))",null],
   ["'1' IN (SELECT 9 UNION ALL VALUES(NULL),(CAST(1 AS INTEGER)),(2))",1n,'WITH c AS (SELECT 1) '],
  ]) {
   const sql=`${prefix}SELECT ${expression} AS result${expression.startsWith('p.b')?' FROM pairs p WHERE id=1':''}`;
   const st=db.prepare(sql).statement;
   try {
    assert.deepEqual(st.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    for(let run=0;run<2;run++) {
     assert.equal(await st.step(),'row',sql);
     assert.equal(st.columnType(0),expected===null?'null':'integer',sql);
     assert.equal(st.column(0),expected,sql);
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   } finally {st.finalize();}
  }
  for(const [expression,expected] of [
   ["(VALUES('1'),(CAST(p.id AS INTEGER))) = 1",1n],
   ["(VALUES('1'),(CAST(1 AS INTEGER))) = 1",0n],
   ["(0,(VALUES('1'),(CAST(p.id AS INTEGER)))) = (0,1)",1n],
   ["CASE WHEN (VALUES('1'),(CAST(p.id AS INTEGER))) BETWEEN 1 AND 1 THEN 1 ELSE 0 END",1n],
   ["(VALUES('A' COLLATE NOCASE),('z')) IN (VALUES('a'),('y'))",0n],
   ["EXISTS(VALUES(1),(abs(-9223372036854775808)))",1n],
  ]) {
   const sql=`SELECT ${expression} AS result FROM pairs p WHERE id=1`;
   const st=db.prepare(sql).statement;
   try {
    assert.deepEqual(st.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    for(let run=0;run<2;run++) {
     assert.equal(await st.step(),'row',sql);
     assert.equal(st.columnType(0),'integer',sql);
     assert.equal(st.column(0),expected,sql);
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   } finally {st.finalize();}
  }
  for(const expression of [
   "'a' IN (VALUES('a'),(abs(-9223372036854775808)))",
   "'a' IN (SELECT 'a' UNION ALL VALUES('z' COLLATE NOCASE),(abs(-9223372036854775808)),('A'),('q'))",
   "EXISTS(VALUES(abs(-9223372036854775808)),(1))",
   "EXISTS(SELECT 1 WHERE 0 UNION ALL VALUES(abs(-9223372036854775808)),(1))",
  ]) {
   const st=db.prepare(`SELECT ${expression} AS result FROM pairs WHERE id=1`).statement;
   try {
    let failure;
    await assert.rejects(st.step(),error=>{failure=error;return error.code===1&&error.message==='integer overflow';});
    await assert.rejects(st.step(),error=>error===failure);
    assert.throws(()=>st.reset(),error=>error===failure);
   } finally {st.finalize();}
  }
  for(const [sql,expected] of [
   ["SELECT (VALUES('a'),(abs(-9223372036854775808))) AS result FROM pairs WHERE id=1",'a'],
   ["SELECT (SELECT 'a' UNION ALL VALUES(CAST('z' AS TEXT)),(abs(-9223372036854775808))) AS result",'a'],
   // The generated column's default BINARY precedes the later arm's NOCASE.
   ["SELECT (SELECT 'zz' UNION ALL VALUES(CAST('A' AS TEXT)),('b') UNION SELECT 'a' COLLATE NOCASE) AS result",'A'],
  ]) {
   const mem=db.prepare(sql).statement;
   try {
    assert.deepEqual(mem.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    for(let i=0;i<2;i++){
     assert.equal(await mem.step(),'row',sql);
     assert.equal(mem.columnType(0),'text',sql);
     assert.equal(mem.column(0),expected,sql);
     assert.equal(await mem.step(),'done',sql);
     mem.reset();
    }
   } finally {mem.finalize();}
  }
  for(const expression of ["(VALUES('a'),(p.missing))","EXISTS(VALUES(1),(p.missing))"]){
   assert.throws(()=>db.prepare(`SELECT ${expression} FROM pairs p WHERE id=1`),
    error=>error.code===1&&error.message==='no such column: p.missing');
  }
  const correlated=db.prepare("SELECT 'a' IN (VALUES('z'),(CASE WHEN p.id=1 THEN 'A' ELSE 'y' END COLLATE NOCASE)) AS result FROM pairs p ORDER BY id").statement;
  try {
   for(let run=0;run<2;run++) {
    for(const expected of [1n,0n,0n,0n]) {
     assert.equal(await correlated.step(),'row');
     assert.equal(correlated.columnType(0),'integer');
     assert.equal(correlated.column(0),expected);
    }
    assert.equal(await correlated.step(),'done');
    correlated.reset();
   }
  } finally {correlated.finalize();}
  for(const [expression,expected] of [
   ["'a' IN (VALUES('z'),((SELECT 'A') COLLATE NOCASE))",1n],
   ["'a' IN (SELECT 'z' UNION VALUES('z'),('a'))",1n],
   ["'a' IN (SELECT 'z' UNION VALUES('z'),('A' COLLATE NOCASE))",0n],
   ["EXISTS(VALUES('z'),('a') EXCEPT SELECT 'z')",1n],
  ]){
   const nested=db.prepare(`SELECT (SELECT ${expression}) AS result`).statement;
   try {
    assert.deepEqual(nested.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    assert.equal(await nested.step(),'row');
    assert.equal(nested.columnType(0),'integer');
    assert.equal(nested.column(0),expected);
    assert.equal(await nested.step(),'done');
   } finally {nested.finalize();}
  }
  const nestedExists=db.prepare('SELECT (SELECT EXISTS(VALUES(abs(-9223372036854775808)),(1))) AS result').statement;
  try {
   let first;
   await assert.rejects(()=>nestedExists.step(),error=>{first=error;return error.code===1&&error.message==='integer overflow';});
   assert.throws(()=>nestedExists.reset(),error=>error===first);
  } finally {nestedExists.finalize();}
  // expr.c sqlite3CodeRhsOfIN / sqlite3ExprCodeIN: packing and probing
  // must use the same per-field affinity, including an actual BLOB conflict.
  const bt=openBtreeDatabase(body),schema=sourceFreeSchemaGraph(db);
  const {ops:guardOps}=compileSelect(parseSql(membership('?1')).statement,schema,bt,bt.encoding,10000,10000000,16777216,{maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456},false);
  const pull=guardOps.findIndex((op,i)=>op.code==='Yield'&&guardOps[i-1]?.code==='InitCoroutine'&&guardOps[i-1].p1===op.p1);
  const guardProbe=guardOps.findIndex(op=>op.code==='InSet');
  const insert=guardOps.findIndex(op=>op.code==='IdxInsert'&&op.p1===guardOps[guardProbe]?.p1);
  assert.ok(pull>0&&pull<insert&&insert<guardProbe);
  const guard=guardOps.slice(0,pull-1).find(op=>op.code==='IfNot'&&op.whenTrue===false&&guardOps[op.p2]?.code==='Goto'&&guardOps[op.p2].p2>insert&&guardOps[op.p2].p2<=guardProbe);
  assert.ok(guard,'pre-loop guard skips the first pull and population, not membership');
  assert.equal(guard.jumpIfNull,true);
  for(const [rhs,affinity,sites] of [["VALUES(1),(2)",'text',2],["VALUES(CAST(2 AS TEXT)),(1)",'blob',3]]){
   const sql=`SELECT CAST('1' AS TEXT) IN (SELECT 'z' UNION ALL ${rhs}) AS result`;
   const {ops}=compileSelect(parseSql(sql).statement,schema,bt,bt.encoding,10000,10000000,16777216,{maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456},false);
   const probes=ops.filter(op=>op.code==='InSet');
   assert.equal(probes.length,1,sql);
   assert.deepEqual(probes[0].affinities,[affinity],sql);
   const inserts=ops.flatMap((op,i)=>op.code==='IdxInsert'&&op.p1===probes[0].p1?[i]:[]);
   assert.equal(inserts.length,sites,sql);
   for(const i of inserts){
    assert.equal(ops[i-1].code,'MakeRecord',sql);
    assert.equal(ops[i-1].p1,ops[i].keyStart,sql);
    assert.deepEqual(ops[i-2],{code:'Affinity',p1:ops[i].keyStart,affinity},sql);
   }
  }
  const retainedSql="SELECT CAST('3' AS TEXT) IN (SELECT column1 FROM (VALUES(1),(2) UNION ALL SELECT 3)) AS result";
  const program=compileSelect(parseSql(retainedSql).statement,schema,bt,bt.encoding,10000,10000000,16777216,{maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456},false);
  const probeAt=program.ops.findIndex(op=>op.code==='InSet'),probe=program.ops[probeAt];
  assert.deepEqual(probe.affinities,['text']);
  const insertAt=program.ops.findIndex(op=>op.code==='IdxInsert'&&op.p1===probe.p1);
  assert.ok(insertAt>1&&insertAt<probeAt);
  assert.equal(program.ops[insertAt-2].code,'Affinity');
  assert.equal(program.ops[insertAt-2].affinity,'text');
  assert.equal(program.ops[insertAt-1].code,'MakeRecord');
  const nestedVectorSql='SELECT ((?1 IN (VALUES(1),(2))),2) IN (SELECT column1,column2 FROM (VALUES(1,2),(2,3) UNION ALL SELECT 3,4)) AS result';
  const {ops:nestedOps}=compileSelect(parseSql(nestedVectorSql).statement,schema,bt,bt.encoding,10000,10000000,16777216,{maxEntries:100000,maxKeyBytes:16777216,maxBytes:268435456},false);
  // The outer Set is built first; the nested probe supplies field 0 of
  // the live two-field key, rather than a value inside the outer Once.
  const nestedProbes=nestedOps.flatMap((op,index)=>op.code==='InSet'?[{op,index}]:[]);
  assert.equal(nestedProbes.length,2);
  const [lhs,outer]=nestedProbes;
  assert.equal(lhs.op.count,1);
  assert.equal(outer.op.count,2);
  assert.notEqual(lhs.op.p1,outer.op.p1);
  const outerInsert=nestedOps.findIndex(op=>op.code==='IdxInsert'&&op.p1===outer.op.p1);
  assert.ok(outerInsert>=0&&outerInsert<lhs.index);
  const outerOnce=nestedOps.findIndex(op=>op.code==='Once');
  assert.ok(outerOnce>=0&&outerOnce<outerInsert);
  assert.ok(nestedOps[outerOnce].p2>outerInsert&&nestedOps[outerOnce].p2<=lhs.index);
  assert.ok(nestedOps.slice(lhs.index+1,outer.index).some(op=>op.code==='Copy'&&op.p1===lhs.op.output&&op.p2===outer.op.key));
  for(const [sql,binds,rows] of [
   ['SELECT (2 IN (VALUES(1),(2))) IN (SELECT column1 FROM (VALUES(1),(2))) AS result', [null,null], [1n,1n]],
   [nestedVectorSql, [2n,3n], [1n,0n]],
   ['SELECT (p.id IN (VALUES(1),(2))) IN (SELECT column1 FROM (VALUES(1),(2))) AS result FROM pairs p WHERE p.id=1', [null,null], [1n,1n]],
  ]){
   const statement=db.prepare(sql).statement;
   try {
    assert.deepEqual(statement.columnMetadata(0),{name:'result',declaredType:null,database:null,table:null,origin:null});
    for(const [i,bind] of binds.entries()){
     if(bind!==null)statement.bind(1,bind);
     assert.equal(await statement.step(),'row',sql);
     assert.equal(statement.columnType(0),'integer',sql);
     assert.equal(statement.column(0),rows[i],sql);
     assert.equal(await statement.step(),'done',sql);
     statement.reset();
    }
   } finally {statement.finalize();}
  }
  const boundVector=db.prepare("SELECT (CAST(?1 AS TEXT),CAST(?2 AS INTEGER)) IN (SELECT 'z',9 UNION ALL VALUES(1,'02'),(2,'03')) AS result").statement;
  try {
   for(const [lhs,expected] of [[1n,1n],[2n,0n]]){
    boundVector.bind(1,lhs);
    boundVector.bind(2,2n);
    assert.equal(await boundVector.step(),'row');
    assert.equal(boundVector.columnType(0),'integer');
    assert.equal(boundVector.column(0),expected);
    assert.equal(await boundVector.step(),'done');
    boundVector.reset();
   }
  } finally {boundVector.finalize();}
  const bound=db.prepare('SELECT ?1 IN (VALUES(0),(?2)) AS result FROM pairs WHERE id=1').statement;
  try {
   for(const [rhs,expected] of [[1n,1n],[2n,0n]]){
    bound.bind(1,1n);
    bound.bind(2,rhs);
    assert.equal(await bound.step(),'row');
    assert.equal(bound.columnType(0),'integer');
    assert.equal(bound.column(0),expected);
    assert.equal(await bound.step(),'done');
    bound.reset();
   }
  } finally {bound.finalize();}
 } finally {await db?.close(); await new Promise(resolve=>server.close(resolve));}
});
