import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import ts from 'typescript';
import {open,JSQLiteError} from '../../src/index.ts';

// Native-first proc-c8092dc98217 (two occurrences), proc-763d167b1a0e (admitted single occurrence).
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`module CASE demand retains error order ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/cte-module-owner/${encoding}-corrected.sqlite`,import.meta.url));
 const prior=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/module-demand');}finally{globalThis.fetch=prior;}
 try{for(const offset of [0,1]){
  const s=db.prepare(`SELECT CASE WHEN a.key=0 THEN a.value ELSE json('broken') END FROM json_each('["kept","unused"]') AS a LIMIT 1 OFFSET ${offset}`).statement;
  try{for(let run=0;run<2;run++){
   if(offset===0){assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'text');assert.equal(s.column(0),'kept');assert.equal(await s.step(),'done');}
   else await assert.rejects(s.step(),error=>error.kind==='sqlite'&&error.code===1&&error.message==='malformed JSON');
   if(offset)assert.throws(()=>s.reset(),error=>error.kind==='sqlite'&&error.message==='malformed JSON');else s.reset();
  }}finally{s.finalize();}
 }}finally{db.close();}
});

test('public result diagnostics come from linked resolver, not window prewalk',async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/empty');}finally{globalThis.fetch=original;}
 try{
  for(const probability of ['1.','(1.)','1_0e-1']){const s=db.prepare(`SELECT likelihood(1,${probability})`).statement;try{assert.equal(await s.step(),'row');assert.equal(await s.step(),'done');}finally{s.finalize();}}
  for(const [sql,message] of [
   ['SELECT sum(1) AS a HAVING sum(a)','misuse of aliased aggregate a'],
   ['SELECT row_number() OVER () AS w ORDER BY sum(w)','misuse of aliased window function w'],
   ['SELECT sum(1) AS a HAVING sum(a)+unknown_function()','no such function: unknown_function'],
   ['SELECT sum(1) AS a WHERE a','misuse of aggregate: sum()'],
   ['SELECT missing_left IN (SELECT missing_right)','no such column: missing_right'],
   ['SELECT missing_left IN (SELECT 1,2)','no such column: missing_left'],
   ['SELECT (1,2) IN (SELECT missing_right)','no such column: missing_right'],
   ['SELECT 1 IN (SELECT 1,2)','sub-select returns 2 columns - expected 1'],
  ])assert.throws(()=>db.prepare(sql),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===message,sql);
  for(const expression of ['missing + row_number()','row_number() + missing'])assert.throws(()=>db.prepare(`SELECT ${expression}`),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message==='no such column: missing');
  for(const [expression,message] of [
   ['likelihood(1,2.0 ORDER BY missing)','ORDER BY may not be used with non-aggregate likelihood()'],
   ['likelihood(1,2.0) FILTER (WHERE 1)','FILTER may not be used with non-aggregate likelihood()'],
   ['likelihood(missing,2.0 ORDER BY 1)','no such column: missing'],
   ['likelihood(1,2.0 ORDER BY 1) OVER ()','ORDER BY may not be used with non-aggregate likelihood()'],
   ['LiKeLiHoOd(1,2.0)','second argument to LiKeLiHoOd() must be a constant between 0.0 and 1.0'],
   ['"Likelihood"(1,2.0)','second argument to Likelihood() must be a constant between 0.0 and 1.0'],
   ['[LIKELIHOOD](1,2.0)','second argument to LIKELIHOOD() must be a constant between 0.0 and 1.0'],
   ['`Likelihood`(1,2.0)','second argument to Likelihood() must be a constant between 0.0 and 1.0'],
   ['likelihood(1,+1.)','second argument to likelihood() must be a constant between 0.0 and 1.0'],
   ['likelihood(1,1)','second argument to likelihood() must be a constant between 0.0 and 1.0'],
   ['likelihood(1,(0.5 COLLATE binary))','second argument to likelihood() must be a constant between 0.0 and 1.0'],
   ['likelihood(missing,2.0)','no such column: missing'],
   ['likelihood(1,2.0)+unknown_function()','no such function: unknown_function'],
   ['likelihood(unknown_function(),2.0)','no such function: unknown_function'],
   ['likelihood(1,2.0)','second argument to likelihood() must be a constant between 0.0 and 1.0'],
   ['abs(1 ORDER BY missing) FILTER (WHERE 1)','FILTER may not be used with non-aggregate abs()'],
   ['abs(1,2 ORDER BY missing) OVER ()','ORDER BY may not be used with non-aggregate abs()'],
   ['abs(1,2) OVER ()','abs() may not be used as a window function'],
   ['abs(missing,2) OVER ()','no such column: missing'],
   ['sum(DISTINCT missing,1)','no such column: missing'],
   ['group_concat(DISTINCT missing,1)','no such column: missing'],
   ['group_concat(DISTINCT 1,2)+unknown_function()','no such function: unknown_function'],
   ['sum(DISTINCT 1,2)','wrong number of arguments to function sum()'],
   ['group_concat(DISTINCT 1,2)','DISTINCT aggregates must have exactly one argument'],
   ['sum(1,2 ORDER BY missing)','wrong number of arguments to function sum()'],
   ['abs(1 ORDER BY missing) OVER ()','ORDER BY may not be used with non-aggregate abs()'],
   ['row_number(1 ORDER BY missing)','wrong number of arguments to function row_number()'],
   ['row_number(ORDER BY missing)','misuse of window function row_number()'],
   ['sum(sum(1 ORDER BY missing)+unknown_function())','no such function: unknown_function'],
   ['abs(1 ORDER BY missing)','ORDER BY may not be used with non-aggregate abs()'],
   ['unknown_function(1 ORDER BY missing)','no such function: unknown_function'],
   ['sum(sum(1 ORDER BY missing))','misuse of aggregate function sum()'],
   ['abs(missing_arg ORDER BY missing_order)','no such column: missing_arg'],
   ['sum(missing_arg ORDER BY missing_order)','no such column: missing_order'],
   ['sum(missing_arg ORDER BY unknown_function())','no such function: unknown_function'],
   ['sum(1 ORDER BY missing_order)+unknown_function()','no such function: unknown_function'],
   ['sum(1 ORDER BY missing_order,unknown_function())','no such column: missing_order'],
   ['sum(1) OVER (PARTITION BY missing_left ORDER BY missing_right)','no such column: missing_right'],
   ['sum(1) OVER (PARTITION BY missing ORDER BY unknown_function())','no such function: unknown_function'],
   ['sum(1) FILTER (WHERE missing_filter) OVER (PARTITION BY missing_partition ORDER BY missing_order)','no such column: missing_filter'],
   ['sum(1) FILTER (WHERE missing)+unknown_function()','no such function: unknown_function'],
   ['sum(1) OVER (ORDER BY missing)+unknown_function()','no such function: unknown_function'],
   ['sum(1) OVER (PARTITION BY missing)+sum(1,2)','wrong number of arguments to function sum()'],
   ['sum(1) FILTER (WHERE missing+unknown_function())','no such column: missing'],
   ['sum(missing)+unknown_function()','no such function: unknown_function'],
   ['abs(missing)+unknown_function()','no such function: unknown_function'],
   ['sum(missing)+sum(1,2)','wrong number of arguments to function sum()'],
   ['abs(missing + unknown_function())','no such column: missing'],
   ['sum(unknown_function()+missing)','no such column: missing'],
   ['sum(sum(1) FILTER (WHERE missing) OVER ())','misuse of window function sum()'],
   ['sum(sum(1) FILTER (WHERE unknown_function()) OVER ())','misuse of window function sum()'],
   ['sum(sum(1) OVER (ORDER BY missing))','misuse of window function sum()'],
   ['sum(row_number() FILTER (WHERE missing) OVER ())','misuse of window function row_number()'],
   ['sum(1) FILTER (WHERE sum(1) + unknown_function())','no such function: unknown_function'],
   ['sum(1) FILTER (WHERE unknown_function() + sum(1))','misuse of aggregate function sum()'],
   ['sum(1) FILTER (WHERE sum(1) + missing)','no such column: missing'],
   ['sum(sum(1) + missing)','no such column: missing'],
   ['sum(sum(1) + unknown_function())','no such function: unknown_function'],
   ['sum(unknown_function() + sum(1))','misuse of aggregate function sum()'],
   ['sum(abs(sum(1)))','misuse of aggregate function sum()'],
   ['row_number() FILTER (WHERE missing) OVER ()','no such column: missing'],
   ['row_number() FILTER (WHERE row_number() OVER () + unknown_function()) OVER ()','FILTER clause may only be used with aggregate window functions'],
   ['row_number() FILTER (WHERE 1) OVER (ORDER BY missing)','no such column: missing'],
   ['row_number(unknown_function()) FILTER (WHERE missing) OVER ()','no such function: unknown_function'],
   ['abs(1) FILTER (WHERE missing) OVER ()','abs() may not be used as a window function'],
   ['sum(unknown_function()) OVER (ORDER BY missing)','no such function: unknown_function'],
   ['sum(row_number() OVER ()) OVER (ORDER BY missing)','misuse of window function row_number()'],
   ['sum(unknown_function()) FILTER (WHERE missing) OVER ()','no such column: missing'],
   ['sum(1) FILTER (WHERE row_number() OVER () + unknown_function()) OVER ()','no such function: unknown_function'],
   ['sum(1) OVER (ORDER BY row_number() OVER () + unknown_function())','no such function: unknown_function'],
   ['sum(row_number() OVER () + missing)','no such column: missing'],
   ['sum(row_number() OVER () + unknown_function())','no such function: unknown_function'],
   ['sum(unknown_function() + row_number() OVER ())','misuse of window function row_number()'],
   ['sum(abs(1) OVER ())','abs() may not be used as a window function'],
   ['sum(abs(missing) OVER ())','no such column: missing'],
   ['abs(unknown_function()) OVER ()','no such function: unknown_function'],
   ['abs(row_number()) OVER ()','misuse of window function row_number()'],
   ['unknown_function(abs(1) OVER ())','abs() may not be used as a window function'],
   ['abs(1,2) OVER ()','abs() may not be used as a window function'],
   ['unknown_function() OVER ()','no such function: unknown_function'],
   ['abs(1) OVER () + missing','no such column: missing'],
   ['abs(1) OVER ()','abs() may not be used as a window function'],
   ['abs(missing) OVER ()','no such column: missing'],
   ['row_number(missing)','no such column: missing'],
   ['row_number(1)','wrong number of arguments to function row_number()'],
   ['lag(missing)','no such column: missing'],
   ['row_number() + unknown_function()','no such function: unknown_function'],
   ['unknown_function() + row_number()','misuse of window function row_number()'],
   ['row_number() + rank(1)','wrong number of arguments to function rank()'],
   ['rank(1) + row_number()','misuse of window function row_number()'],
  ])assert.throws(()=>db.prepare(`SELECT ${expression}`),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===message);
  for(const [frame,message] of [
   ['RANGE BETWEEN 1 PRECEDING AND CURRENT ROW','RANGE with offset PRECEDING/FOLLOWING requires one ORDER BY expression'],
   ['ROWS BETWEEN 1 PRECEDING AND CURRENT ROW','FILTER clause may only be used with aggregate window functions'],
  ])assert.throws(()=>db.prepare(`SELECT row_number() FILTER (WHERE 1) OVER (${frame})`),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===message);
  assert.throws(()=>db.prepare('SELECT row_number()'),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.message==='misuse of window function row_number()');
 }finally{db.close();}
});

// Native 3.53.4 source-ID checked before migration: entry-r1/native.py.
test('compound entry preserves per-arm classification, types and atomic errors',async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/empty');}finally{globalThis.fetch=original;}
 try{
  for(const [sql,expected] of [
   ['SELECT 1 AS x UNION ALL SELECT count(*)',[['integer',1n],['integer',1n]]],
   ['SELECT count(*) AS x UNION ALL SELECT 1.5',[['integer',1n],['real',1.5]]],
   ['SELECT 1 AS x UNION ALL SELECT NULL',[['integer',1n],['null',null]]],
  ]){
   const s=db.prepare(sql).statement;
   try{assert.equal(s.columnMetadata(0).name,'x');for(let pass=0;pass<2;pass++){
    const rows=[];while(await s.step()==='row')rows.push([s.columnType(0),s.column(0)]);
    assert.deepEqual(rows,expected);assert.equal(await s.step(),'done');if(pass===0)s.reset();
   }}finally{s.finalize();}
  }
  for(const [sql,message] of [
   ['SELECT 1 UNION ALL SELECT missing LIMIT 0','no such column: missing'],
   ['SELECT 1 UNION ALL SELECT sum(count(*))','misuse of aggregate function count()'],
  ])assert.throws(()=>db.prepare(sql),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===message);
 }finally{db.close();}
});

test('public compound compilation owns enclosing builder and destination',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 // This is a construction contract, not a public row-equivalence assertion.
 // An entry-owned context must pass its builder/destination to real arm consumers.
 assert.match(entry,/new SelectProgramBuilder/);
 const branch=entry.slice(entry.indexOf('const boundedTableAggregateAll'),entry.indexOf('// select.c:sqlite3Select dispatches the compound before any arm'));
 assert.match(branch,/if \(boundedTableAggregateAll\) \{\s*try \{ linkedPlan = resolveOrdinaryUnionAll\(select, schema\); \}\s*catch \(error\) \{ if \(error instanceof NameResolutionError\) throw new JSQLiteError\("sqlite", error\.message, \{code:1, extendedCode:error\.extendedCode\}\); throw error; \}\s*\}/);
 assert.equal([...branch.matchAll(/catch\s*\(/g)].length,1);
 assert.match(branch,/compileCteUnionAll\(select,[^\n]*\{ builder, parameters, destination, \.\.\.\(linkedPlan \? \{ linkedPlan \} : \{\}\) \}\)/);
 assert.match(branch,/if \(compiled\) \{[\s\S]*?return Object\.freeze\(\{ ops: builder\.finish\(\), registers: builder\.registers[\s\S]*?\}\s*(?:\/\/[^\n]*\n\s*)*return compileTableSelect\(/);
 assert.ok(entry.indexOf('compileCteUnionAll(select')<entry.indexOf('const aggregate ='));
 const unionAll=fs.readFileSync(new URL('../../src/internal/select-union-all.ts',import.meta.url),'utf8');
 const arms=unionAll.slice(unionAll.indexOf('  function compileCteUnionAll('),unionAll.indexOf('  function emitDerivedUnionAll('));
 assert.match(arms,/owner\?\.builder\?\?new SelectProgramBuilder/);
 assert.match(arms,/owner\?\.destination\?\?\{kind:'output'\}/);
 assert.match(arms,/if\(owner\)return \{columns:columns!\}/);
});

test('ordered public entry carries parent destination into existing arm consumer',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 const ordered=entry.slice(entry.indexOf('// select.c:sqlite3Select dispatches the compound before any arm'),entry.indexOf('// Existing transient/window/set entry owners'));
 assert.match(ordered,/compileOrderedCteUnionAll\(select,[\s\S]*\{ builder, parameters, destination \}\)/);
 assert.match(ordered,/builder\.finish\(\)/);
 assert.doesNotMatch(ordered,/catch\s*\(/);
});

test('ordered entry preserves native cross-arm types, names and atomic errors',async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-utf8.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  for(const [suffix,expected] of [
   ['1.5',[['integer',1n],['real',1.5],['integer',3n],['integer',5n],['integer',7n]]],
   ['NULL',[['null',null],['integer',1n],['integer',3n],['integer',5n],['integer',7n]]],
  ]){
   const s=db.prepare(`SELECT a AS x FROM t1 UNION ALL SELECT ${suffix} ORDER BY 1`).statement;
   try{assert.equal(s.columnMetadata(0).name,'x');for(let pass=0;pass<2;pass++){
    const rows=[];while(await s.step()==='row')rows.push([s.columnType(0),s.column(0)]);
    assert.deepEqual(rows,expected);if(pass===0)s.reset();
   }}finally{s.finalize();}
  }
  for(const [sql,message] of [
   ['SELECT a FROM t1 UNION ALL SELECT missing ORDER BY 1','no such column: missing'],
   ['SELECT a FROM t1 UNION ALL SELECT 1 ORDER BY 2','1st ORDER BY term out of range - should be between 1 and 1'],
  ])assert.throws(()=>db.prepare(sql),e=>e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===message);
 }finally{db.close();}
});

test('recursive public queue branch consumes enclosing output context',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 const recursive=entry.slice(entry.indexOf('if (recursive)'),entry.indexOf('// select.c:sqlite3Select dispatches a compound'));
 // The same Parse-like context carries linked schema and seed database.
 // Require both forwarding and the producer consumption below.
 assert.match(recursive,/compileRecursiveCteSelect\(select,[\s\S]*\{\s*builder, parameters, destination, schema, database\s*\}/);
 assert.match(recursive,/builder\.finish\(\)/);
 const producer=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const queue=producer.slice(producer.indexOf('export function compileRecursiveCteSelect('),producer.indexOf('export function compileMultipleRecursiveCtes('));
 assert.match(queue,/shared\?\.builder\?\?new SelectProgramBuilder/);
 assert.match(queue,/shared\?\.parameters/);
 assert.match(queue,/shared\?\.destination/);
 assert.match(queue,/shared\?\.schema/);
 // select.c re-enters sqlite3Select(pParse,pSetup,&destQueue): the seed
 // must consume the same ops/allocation and database, not publish a child VM.
 assert.match(queue,/const ops=selectProgramBuilder\.ops,parameters:ParameterBuilder=shared\?\.parameters/);
 assert.match(queue,/compileTableSelectProducer\(setup,shared\.schema,shared\.database,[^\n]*\{builder:selectProgramBuilder,parameters,destination:queueDestination\}\)/);
 assert.match(queue,/compileScalarSelect\(setup,[^\n]*shared\?\.schema,shared\?\.database,[^\n]*\{builder:selectProgramBuilder,parameters,destination:queueDestination,emitRow:enqueue\}\)/);
 assert.match(queue,/shared\?\.database\?\{database:shared\.database\}/);
 assert.doesNotMatch(recursive,/catch\s*\(/);
});

test('recursive queue preserves REAL output and reset before entry migration',async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/empty');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare('WITH RECURSIVE q(x) AS (VALUES(1.5) UNION ALL SELECT x+1 FROM q WHERE x<3) SELECT x FROM q').statement;
  try{assert.equal(s.columnMetadata(0).name,'x');for(let pass=0;pass<2;pass++){
   const rows=[];while(await s.step()==='row')rows.push([s.columnType(0),s.column(0)]);
   assert.deepEqual(rows,[['real',1.5],['real',2.5],['real',3.5]]);assert.equal(await s.step(),'done');if(!pass)s.reset();
  }}finally{s.finalize();}
 }finally{db.close();}
});

test('scalar set entry passes enclosing builder parameters and destination to live composer',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 // Final zero-source owner, including UNION/INTERSECT/EXCEPT and VALUES,
 // must consume enclosing construction state, not publish a child Program.
 const scalar=entry.slice(entry.lastIndexOf('const produced = compileScalarSelect'));
 assert.match(scalar,/compileScalarSelect\(select,[\s\S]*\{\s*builder, parameters, emitRow, destination\s*\}/);
 assert.match(entry,/emitSelectDestination/);
 assert.match(scalar,/builder\.finish\(\)/);
});

test('scalar set parent preserves bindings representative types and atomic errors',async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/empty.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/empty');}finally{globalThis.fetch=original;}
 try{
  for(const [sql,values,expected] of [
   ['SELECT ?1 AS x UNION SELECT ?2 ORDER BY 1',[1n,1.0],[['real',1]]],
   ['SELECT NULL AS x UNION SELECT ?1 ORDER BY 1 LIMIT ?2 OFFSET ?3',[1.5,1n,1n],[['real',1.5]]],
   ['SELECT ?1 AS x INTERSECT SELECT ?2',[2n,2.0],[['integer',2n]]],
   ['SELECT ?1 AS x EXCEPT SELECT ?2',[2n,1n],[['integer',2n]]],
   ['VALUES(?1),(?2)',[null,1.5],[['null',null],['real',1.5]]],
  ]){
   const s=db.prepare(sql).statement;
   try{values.forEach((v,i)=>s.bind(i+1,v));for(let pass=0;pass<2;pass++){
    const rows=[];while(await s.step()==='row')rows.push([s.columnType(0),s.column(0)]);
    assert.deepEqual(rows,expected);assert.equal(await s.step(),'done');if(!pass)s.reset();
   }}finally{s.finalize();}
  }
  for(const [sql,message] of [
   ['SELECT 1 UNION SELECT missing LIMIT 0','no such column: missing'],
   ['SELECT 1 UNION SELECT 2 ORDER BY 2','1st ORDER BY term out of range - should be between 1 and 1'],
  ])assert.throws(()=>db.prepare(sql),e=>e.code===1&&e.message===message);
 }finally{db.close();}
});

test('ordinary aggregate entry consumes enclosing state rather than independent publication',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 const branch=entry.slice(entry.indexOf('if (aggregate && !window && !jsonTableAggregate)'),entry.indexOf('if (select.from.items.length || select.where)'));
 assert.match(branch,/compileAggregateSelect\(select,[\s\S]*\{\s*builder, ops: builder\.ops, parameters, destination\s*\}/);
 assert.match(branch,/builder\.finish\(\)/);
 assert.doesNotMatch(branch,/catch\s*\(/);
});

test('recursive aggregate entry supplies enclosing allocation and output to selected producer',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 assert.match(text,/compileRecursiveAggregateSelect\(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, \{ builder, parameters, destination \}\)/);
});

test('multiple recursive CTE entry supplies enclosing allocation and output to composer',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 assert.match(text,/compileMultipleRecursiveCtes\(select, encoding, maxWorkUnits, maxResultBytes, privateStateLimits, maxRows, \{ builder, parameters, destination, schema, database \}\)/);
 const producer=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=producer.indexOf('export function compileMultipleRecursiveCtes(');
 const composer=producer.slice(start,producer.indexOf('\nexport function ',start+1));
 assert.match(composer,/shared\?\.builder\?\?new SelectProgramBuilder/);
 assert.match(composer,/parameters:ParameterBuilder=shared\?\.parameters/);
 assert.match(composer,/builder:selectProgramBuilder,parameters,[^\n]*schema:shared\.schema[^\n]*database:shared\.database[^\n]*destination:\{kind:'sorter'/);
 assert.match(composer,/emitSelectDestination\(ops,shared\?\.destination/);
});

test('recursive window entry supplies enclosing allocation and output to rewrite owner',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 assert.match(text,/compileRecursiveWindowSelect\(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, \{ builder, parameters, destination \}\)/);
});

test('window lowering publishes late subroutine register high-water to enclosing allocation',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const block=text.slice(text.indexOf('export function compileWindowSelectLowering('),text.indexOf('export function compileRecursiveCteSelect('));
 assert.match(block,/let registers=Math\.max\(builder\.registers,/);
 const publication=block.lastIndexOf('owner.builder.registers=Math.max(owner.builder.registers,registers)');
 assert.ok(publication>block.indexOf('const endRowid=++registers'));
});

test('ordinary table window entry forwards enclosing state through actual table preparer',()=>{
 const entry=fs.readFileSync(new URL('../../src/internal/select-compiler.ts',import.meta.url),'utf8');
 const producer=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 assert.match(entry,/compileTableSelect\(select, schema, database, maxRows, maxWorkUnits, maxResultBytes, privateStateLimits, \{ builder, parameters, destination \}\)/);
 const table=producer.slice(producer.indexOf('export function compileTableSelect('));
 assert.match(table,/compileWindowSelectLowering\(expanded,database.encoding,database,maxWorkUnits,maxResultBytes,privateStateLimits,schema,undefined,shared\)/);
});

test('window setup allocates partition and constant registers through enclosing Parse builder',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const setup=text.slice(text.indexOf('  for(const layer of compileLayers){'),text.indexOf('    // window.c:windowCheckValue'));
 assert.match(setup,/builder\.register\(\)/);
 assert.doesNotMatch(setup,/\+\+registers/);
 assert.match(setup,/builder\.registers=Math\.max\(builder\.registers,registers\)/);
 assert.match(setup,/registers=builder\.registers/);
});

test('window frame bound expression producer allocates on enclosing builder',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const frame=text.slice(text.indexOf('    const boundRegisters:'),text.indexOf('    // window.c:sqlite3WindowCodeInit checks eExclude'));
 assert.match(frame,/compileExpressionTree\(expressionFromReduction\(value.expr.reduction\),ops,\(\)=>builder\.register\(\),parameters\)/);
 assert.doesNotMatch(frame,/\+\+registers/);
 assert.match(frame,/registers=builder\.registers/);
});

test('window application state uses enclosing register and cursor owners',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const application=text.slice(text.indexOf('    let regStartRowid:'),text.indexOf('    const owner=layer.windows[0]?.window;'));
 assert.match(application,/regStartRowid=builder\.register\(\);regEndRowid=builder\.register\(\)/);
 assert.match(application,/applicationCursor=builder\.cursor\(\)/);
 assert.doesNotMatch(application,/\+\+registers|nextApplicationCursor\+\+/);
 assert.match(text,/builder\.reserveCursorsThrough\(nextApplicationCursor-1\)/);
 assert.match(application,/registers=builder\.registers/);
 assert.match(application,/nextApplicationCursor=Math\.max\(nextApplicationCursor,builder\.cursors\)/);
});

test('window input record rowid and peer ranges allocate on enclosing builder',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const buffer=text.slice(text.indexOf('    // window.c allocates regNew[nInput]'),text.indexOf('    setup.push(Object.freeze({compatibleGroup:layer.compatibleGroup'));
 assert.match(buffer,/builder\.range\(/);
 assert.match(buffer,/regRecord=builder\.register\(\),regRowid=builder\.register\(\)/);
 assert.doesNotMatch(buffer,/\+\+registers/);
 assert.match(buffer,/width\?builder\.range\(width\):builder\.registers\+1/);
 assert.match(buffer,/registers=builder\.registers/);
});

test('window source and rewritten producer coroutine destinations share register owner',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const coroutines=text.slice(text.indexOf('  const sourceCoroutine='),text.indexOf('  const sorterCursors=',text.indexOf('  const sourceCoroutine=')));
 assert.match(coroutines,/sourceCoroutine=builder\.register\(\)/);
 assert.match(coroutines,/producerCoroutines=compileLayers\.map\(\(\)=>builder\.register\(\)\)/);
 assert.doesNotMatch(coroutines,/\+\+registers/);
 assert.match(coroutines,/registers=builder\.registers/);
});

test('window positioned source and buffer expressions allocate on enclosing builder',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const producer=text.slice(text.indexOf('  // Source coroutine. Nested source scans'),text.indexOf('    const emitProducerBinding='));
 const binding=text.slice(text.indexOf('    const emitProducerBinding='),text.indexOf('    const emitProducerBinding=')+6500);
 assert.doesNotMatch(producer,/compileExpressionTree[^\n]*\(\)=>\+\+registers/);
 assert.doesNotMatch(binding,/compileExpressionTree[^\n]*\(\)=>\+\+registers/);
 assert.match(binding,/compileExpressionTree[^\n]*\(\)=>builder\.register\(\)/);
});

test('window retained output rows and peer ranges share enclosing allocation owner',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const lowering=text.slice(text.indexOf('function compileWindowSelectLowering'),text.indexOf('function compileWindowSelectLowering')+100000);
 assert.doesNotMatch(lowering,/const outputSave=registers\+1;registers\+=/);
 assert.doesNotMatch(lowering,/const previousPeer=registers\+1;registers\+=/);
 assert.doesNotMatch(lowering,/const (endSave|startSave)=registers\+1;registers\+=/);
 assert.match(lowering,/const outputSave=state\.inputRegisters\.length\?builder\.range\(state\.inputRegisters\.length\):builder\.registers\+1;registers=builder\.registers/);
});

test('window root projection and consumer limit use enclosing register owner',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=text.indexOf('  const outputStart=emitsRows&&needsPayload?');
 assert.ok(start>=0);
 const projection=text.slice(start,text.indexOf('  if(emitsRows){const rootState=',start));
 assert.doesNotMatch(projection,/registers\+=outputEntries\.length/);
 assert.doesNotMatch(projection,/computeLimitRegisters[^\n]*\(\)=>\+\+registers/);
 assert.match(projection,/outputStart=emitsRows&&needsPayload\?builder\.range\(outputEntries\.length\):0/);
 assert.match(projection,/computeLimitRegisters[^\n]*\(\)=>builder\.register\(\)/);
 assert.match(projection,/registers=builder\.registers/);
});

test('window root ordered projection key and sorter consume enclosing allocation owner',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=text.indexOf('  const outputStart=emitsRows&&needsPayload?');
 assert.ok(start>=0);
 const output=text.slice(start,text.indexOf('  if(owner){owner.builder.',start));
 assert.doesNotMatch(output,/const keyStart=registers\+1;registers\+=outerOrderEntries\.length/);
 assert.match(output,/const outerSorter=[^\n]*builder\.cursor\(\)/);
 assert.match(text,/reserveCursorsThrough\(Math\.max\(nextApplicationCursor,\.\.\.sorterCursors\)\)/);
 assert.match(output,/nextApplicationCursor=Math\.max\(nextApplicationCursor,builder\.cursors\)/);
 assert.match(output,/keyStart=builder\.range\(outerOrderEntries\.length\);registers=builder\.registers/);
});

test('late bounded peer exclusion scan consumes shared registers and labels',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=text.indexOf('    if(sharedBoundedPeerExclusion){');
 assert.ok(start>=0);
 const body=text.slice(start,text.indexOf('    const sharedSliding=',start));
 assert.doesNotMatch(body,/\+\+registers/);
 assert.match(body,/builder\.jump\(finish/);
 assert.match(body,/builder\.mark\(next\)/);
 assert.match(body,/registers=builder\.registers/);
 assert.doesNotMatch(body,/\(ops\[(?:seek|beforeStart|beyond|peer!|identitySkip)[^\n]*as/);
});

function lateDrainBodies(text){
 // Parse executable branches, not a spelling of their guards. In particular,
 // EXCLUDE fullscan must remain disjoint from the ordinary sliding drain.
 const source=ts.createSourceFile('vdbe.ts',text,ts.ScriptTarget.Latest,true);
 const bodies=new Map();
 function visit(node){
  if(ts.isIfStatement(node)&&ts.isBlock(node.thenStatement)){
   const terms=[];
   function term(expr){
    if(ts.isBinaryExpression(expr)&&expr.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken){term(expr.left);term(expr.right)}
    else terms.push(expr.getText(source));
   }
   term(node.expression);
   for(const [owner,expected] of [
    ['sharedSliding',['sharedSliding','!sharedBoundedPeerExclusion','!pendingEndRows']],
    ['sharedFollowing',['sharedFollowing','!pendingEndRows']]
   ])if(terms.includes(owner)){
    assert.deepEqual([...terms].sort(),[...expected].sort(),`${owner} admission`);
    assert.ok(!bodies.has(owner),`${owner} has one executable drain`);
    // The declaration and branch must belong to the same lowering block.
    assert.ok(ts.isBlock(node.parent)&&node.parent.statements.some(statement=>
     ts.isVariableStatement(statement)&&statement.declarationList.declarations.some(d=>d.name.getText(source)===owner)),`${owner} caller ownership`);
    bodies.set(owner,node.thenStatement.getText(source));
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(source);
 assert.equal(bodies.size,2,'independent sliding and following drains');
 return bodies;
}
function assertLateDrainLabels(body){
 assert.doesNotMatch(body,/\(ops\[(?:filterJump|skip|done|ready)/);
 assert.match(body,/builder\.jump\(afterStep,/);
 assert.match(body,/builder\.mark\(afterStep\)/);
 assert.match(body,/builder\.jump\(done,/);
 assert.match(body,/builder\.mark\(done\)/);
}
test('late sliding and following drains consume shared control labels',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 for(const body of lateDrainBodies(text).values())assertLateDrainLabels(body);
});
test('late drain observer rejects missing shared ownership independently',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 for(const [owner,body] of lateDrainBodies(text)){
  for(const label of ['afterStep','done']){
   const marker=`builder.mark(${label})`;
   assert.equal(body.split(marker).length,2,`${owner} unique ${label} boundary`);
   const mutated=text.replace(body,body.replace(marker,`ops.push({code:"Noop"})`));
   const drains=lateDrainBodies(mutated);
   assert.throws(()=>assertLateDrainLabels(drains.get(owner)),assert.AssertionError);
   const other=owner==='sharedSliding'?'sharedFollowing':'sharedSliding';
   assertLateDrainLabels(drains.get(other));
  }
 }
});

test('joined producer owns ordered and direct destination exits through shared labels',()=>{
 const text=fs.readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const start=text.indexOf('function compileInnerTableSelect(select:SelectNode,expanded:');
 const end=text.indexOf('\n/** wherecode.c Case5:',start);
 assert.ok(start>=0&&end>start);
 const body=text.slice(start,end);
 assert.doesNotMatch(body,/const outputLimitStops:number\[\]=\[\]/);
 assert.doesNotMatch(body,/\(ops\[sortAt\] as \{emptyJump:number\}\)/);
});

test('ordinary physical output owns drain and scan continuation before publication',()=>{
 const read=name=>{
  const text=fs.readFileSync(new URL(`../../src/internal/${name}`,import.meta.url),'utf8');
  return ts.createSourceFile(name,text,ts.ScriptTarget.Latest,true);
 };
 const body=(source,name)=>{
  const owner=source.statements.find(s=>ts.isFunctionDeclaration(s)&&s.name?.text===name);
  assert.ok(owner?.body,`${name} has a construction body`);
  return owner.body.getText(source).replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g,'').replace(/\s/g,'').replace(/'/g,'"');
 };
 const ordered=(source,...steps)=>{
  let after=0;
  for(const step of steps){
   const at=source.indexOf(step,after);
   assert.ok(at>=0,`missing or out of order: ${step}`);
   after=at+step.length;
  }
 };
 const vdbe=read('vdbe.ts');
 const importDecl=vdbe.statements.find(s=>ts.isImportDeclaration(s)&&s.moduleSpecifier.text==='./select-physical-delivery.ts');
 const bindings=importDecl?.importClause?.namedBindings;
 assert.ok(bindings&&ts.isNamedImports(bindings),'ordinary delivery is imported from its owning module');
 for(const name of ['emitPhysicalScanRow','emitPhysicalSortTail']){
  assert.ok(bindings.elements.some(e=>!e.isTypeOnly&&!e.propertyName&&e.name.text===name),`caller imports ${name}`);
 }
 const caller=body(vdbe,'compileTableSelectProducer');
 const delivery=read('select-physical-delivery.ts');
 const row=body(delivery,'emitPhysicalScanRow'), tail=body(delivery,'emitPhysicalSortTail');
 // Source ownership; relational-private-lifecycle tests the resolved targets and executed close.
 ordered(caller,'constbuilder=shared?.builder??newSelectProgramBuilder<Op>()','constops=builder.ops',
  'producerExit=builder.label(),scanNext=builder.label(),sortTail=builder.label()',
  'constdelivery={sorterCursor,resultStart,count:projected.length,limit,producerExit,publish:()=>emitSelectDestination(ops,destination,resultStart,projected.length)}',
  'emitPhysicalScanRow(builder,delivery,{scanNext,direct:!keyInfo,','builder.mark(scanNext)',
  'if(continuation.kind==="ordinary")sqlite3WhereEnd(ops,continuation.scan,continuation.scan.loopStart);else{',
  'if(continuation.covering)rewriteCase5CommonReads(ops,',
  'ops.push({code:"Return",p1:continuation.returnRegister});(ops[continuation.skipBody]as{p2:number}).p2=ops.length;',
  'constexit=emitPhysicalSortTail(builder,delivery,sortTail)','(ops[limit.ifZero]as{p2:number}).p2=exit');
 ordered(row,'const{ops}=builder','builder.jump(scanNext,{code:"SorterAdmit",','slot:admittedSlot,jump:0},(op,pc)=>({...op,jump:pc}asOp))',
  'builder.jump(scanNext,{code:"Found",','ops.push({code:"SorterInsert",','{admittedSlot}',
  'if(direct){','builder.jump(scanNext,{code:"IfPos",','publish();','builder.jump(producerExit,{code:"DecrJumpZero",');
 ordered(tail,'const{ops}=builder','builder.mark(sortTail)','builder.jump(producerExit,{code:"SorterSort",p1:sorterCursor,emptyJump:0}',
  'builder.mark(drain)','builder.jump(drainNext,{code:"IfPos",','ops.push({code:"SorterData",p1:sorterCursor,','publish();',
  'builder.jump(producerExit,{code:"DecrJumpZero",','builder.mark(drainNext);builder.jump(drain,{code:"SorterNext",',
  'builder.mark(producerExit);constexit=ops.length;','ops.push({code:"PrivateCursorClose",p1:sorterCursor});','returnexit;');
 for(const owner of [caller,row,tail]){
  assert.doesNotMatch(owner,/\.splice\(/,'delivery must not splice a temporary tape into the live builder');
  assert.doesNotMatch(owner,/(?:scanContinue|scanNext)(?::number)?=-1\b/,'scan continuation must be a caller label, not a sentinel');
 }
});

// selectInnerLoop SRT_Exists omits EList evaluation, not name resolution.
for(const encoding of ['utf8','utf16le','utf16be'])test(`no-FROM EXISTS keeps LIMIT admission separate from projection (${encoding})`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  assert.throws(()=>db.prepare('SELECT EXISTS(SELECT missing LIMIT 0)'),e=>e instanceof JSQLiteError&&e.code===1&&e.message==='no such column: missing');
  for(const [limit,offset,expected] of [[0,0,0n],[1,0,1n],[-1,0,1n],[1,1,0n]]){
   const s=db.prepare(`SELECT EXISTS(SELECT json('broken') LIMIT ${limit} OFFSET ${offset}) AS hit`).statement;
   try{for(let pass=0;pass<2;pass++){
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
    assert.equal(await s.step(),'done');if(pass===0)s.reset();
   }}finally{s.finalize();}
  }
  // A suppressed EList does not suppress name resolution of LIMIT.
  assert.throws(()=>db.prepare("SELECT EXISTS(SELECT json('broken') LIMIT missing)"),e=>e instanceof JSQLiteError&&e.code===1&&e.message==='no such column: missing');
 }finally{db.close();}
});

// expr.c:sqlite3CodeSubselect initializes the result on each execution;
// its scalar LIMIT is X<>0 with OFFSET retained, not a cached prepare value.
for(const encoding of ['utf8','utf16le','utf16be'])test(`parameterized no-FROM subquery results reinitialize after reset (${encoding})`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare('SELECT (SELECT ?1 LIMIT ?2 OFFSET ?3) AS value, EXISTS(SELECT json(\'broken\') LIMIT ?2 OFFSET ?3) AS hit').statement;
  try{
   for(const [value,limit,offset,type,expected,hit] of [
    [17n,1n,0n,'integer',17n,1n],
    [23n,0n,0n,'null',null,0n],
    [1.5,-2n,0n,'real',1.5,1n],
    ['hidden',1n,1n,'null',null,0n],
    ['restored',1n,0n,'text','restored',1n],
   ]){
    s.bind(1,value);s.bind(2,limit);s.bind(3,offset);
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),type);assert.equal(s.column(0),expected);
    assert.equal(s.columnType(1),'integer');assert.equal(s.column(1),hit);assert.equal(await s.step(),'done');s.reset();
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// select.c computeLimitRegisters: OFFSET retains MustBeInt even when a
// scalar/Exists LIMIT is normalized to X<>0 by sqlite3CodeSubselect.
for(const encoding of ['utf8','utf16le','utf16be'])test(`subquery OFFSET mismatch resets before valid rebind (${encoding})`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  for(const exists of [false,true]){
   const s=db.prepare(exists?"SELECT EXISTS(SELECT json('broken') LIMIT 1 OFFSET ?1)":"SELECT (SELECT 41 LIMIT 1 OFFSET ?1)").statement;
   try{
    for(const invalid of [1.5,'not-an-integer',null]){
     s.bind(1,invalid);let saved;
     await assert.rejects(()=>s.step(),e=>{saved=e;return e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===20&&e.message==='datatype mismatch';});
     assert.throws(()=>s.reset(),e=>e===saved);
     // Integral numeric TEXT must pass the same Mem affinity path, not
     // leave the prior error or subquery result cached across reset.
     s.bind(1,'0');assert.equal(await s.step(),'row');
     assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),exists?1n:41n);
     assert.equal(await s.step(),'done');s.reset();
     s.bind(1,1n);assert.equal(await s.step(),'row');
     assert.equal(s.columnType(0),exists?'integer':'null');assert.equal(s.column(0),exists?0n:null);
     assert.equal(await s.step(),'done');s.reset();
    }
   }finally{s.finalize();}
  }
 }finally{db.close();}
});

// json.c:jsonEachFilter distinguishes a missing/SQL-NULL root (no rows)
// from an existing array containing JSON null (one SQL-NULL row).
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON root rebind preserves empty versus NULL destinations in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT
   (SELECT value FROM json_each(?1,?2)),
   EXISTS(SELECT json('broken') FROM json_each(?1,?2)),
   7 IN (SELECT value FROM json_each(?1,?2))`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++)for(const [root,values,types] of [
    ['$.a',[7n,1n,1n],['integer','integer','integer']],
    ['$.missing',[null,0n,0n],['null','integer','integer']],
    ['$.b',[null,1n,null],['null','integer','null']],
    [null,[null,0n,0n],['null','integer','integer']],
    ['$.a',[7n,1n,1n],['integer','integer','integer']],
   ]){
    s.bind(1,'{"a":[7],"b":[null]}');s.bind(2,root);
    assert.equal(await s.step(),'row');
    for(let i=0;i<3;i++){assert.equal(s.columnType(i),types[i]);assert.equal(s.column(i),values[i]);}
    assert.equal(await s.step(),'done');s.reset();
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// jsonEachBestIndex omits only selected hidden equalities; other equalities
// and visible predicates must survive physical input/root selection as residuals.
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON narrowing retains contradictory hidden residuals in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT EXISTS(SELECT json('broken') FROM json_each(?1,?2)
   WHERE json=?3 AND root=?4 AND value=?5)`).statement;
  try{
   const input='{"a":[7],"b":[8]}';
   for(let cycle=0;cycle<2;cycle++)for(const [otherJson,otherRoot,value,expected] of [
    [input,'$.a',7n,1n],
    [input,'$.b',8n,0n],
    ['{"a":[7]}','$.a',7n,0n],
    [input,'$.a',8n,0n],
    [input,null,7n,0n],
    [input,'$.a',7n,1n],
   ]){
    for(const [i,v] of [input,'$.a',otherJson,otherRoot,value].entries())s.bind(i+1,v);
    assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
    assert.equal(await s.step(),'done');s.reset();
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// jsonEachFilter parses input before testing a NULL root. EXISTS skips its
// projection, not source admission; reset must recover the same statement.
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON malformed input precedes NULL root in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT EXISTS(SELECT json('broken') FROM json_each(?1,?2))`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++){
    s.bind(1,'broken');s.bind(2,null);let saved;
    await assert.rejects(()=>s.step(),e=>{saved=e;return e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message==='malformed JSON';});
    assert.throws(()=>s.reset(),e=>e===saved);
    for(const [root,expected] of [[null,0n],['$',1n]]){
     s.bind(1,'[7]');s.bind(2,root);
     assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
     assert.equal(await s.step(),'done');s.reset();
    }
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// jsonEachFilter returns for SQL NULL input before validating root syntax;
// non-NULL input parses first, then validates the path (even under EXISTS).
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON input admission orders invalid root errors in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT EXISTS(SELECT json('broken') FROM json_each(?1,?2))`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++){
    for(const [input,root,expected] of [[null,'bad-root',0n],['broken','bad-root','malformed JSON'],['[7]','bad-root',"bad JSON path: 'bad-root'"],['[7]','$',1n],[null,'bad-root',0n]]){
     s.bind(1,input);s.bind(2,root);
     if(typeof expected==='string'){
      let saved;
      await assert.rejects(()=>s.step(),e=>{saved=e;return e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message===expected;});
      assert.throws(()=>s.reset(),e=>e===saved);
     }else{
      assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
      assert.equal(await s.step(),'done');s.reset();
     }
    }
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// select.c computeLimitRegisters jumps around the source for zero count;
// OFFSET suppresses rows only after Filter, so it cannot suppress parse errors.
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON LIMIT zero bypasses Filter but OFFSET does not in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT EXISTS(SELECT json('broken') FROM json_each(?1) LIMIT ?2 OFFSET ?3)`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++){
    for(const [input,limit,offset,expected] of [
     ['broken',0n,0n,0n],
     ['broken',1n,100n,'error'],
     ['[7]',1n,1n,0n],
     ['[7]',1n,0n,1n],
     ['broken',0n,0n,0n],
    ]){
     s.bind(1,input);s.bind(2,limit);s.bind(3,offset);
     if(expected==='error'){
      let saved;
      await assert.rejects(s.step(),e=>{saved=e;return e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message==='malformed JSON';});
      assert.throws(()=>s.reset(),e=>e===saved);
     }else{
      assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
      assert.equal(await s.step(),'done');s.reset();
     }
    }
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// selectInnerLoop elides only Exists EList, not WHERE evaluation. In
// particular, a false/NULL predicate must not publish Exists=1, and a
// predicate error must survive reset even though the projection is elided.
for(const encoding of ['utf8','utf16le','utf16be'])test(`linked JSON EXISTS predicate errors survive projection elision in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT EXISTS(SELECT json('broken projection') FROM json_each(?1) WHERE json(value) = '7')`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++){
    for(const [input,expected] of [['["broken"]','error'],['[7]',1n],['[8]',0n],['[null]',0n],['[]',0n],['[7]',1n]]){
     s.bind(1,input);
     if(expected==='error'){
      let saved;
      await assert.rejects(()=>s.step(),e=>{
       saved=e;return e instanceof JSQLiteError&&e.kind==='sqlite'&&e.code===1&&e.message==='malformed JSON';
      });
      assert.throws(()=>s.reset(),e=>e===saved);
     }else{
      assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected);
      assert.equal(await s.step(),'done');s.reset();
     }
    }
   }
  }finally{s.finalize();}
 }finally{db.close();}
});

// EP_VarSelect must recompute and initialize Exists for each positioned
// parent row, not merely once per reset. Nonmatching rows follow a true
// result in the same execution; NULL entries cannot manufacture a match.
for(const encoding of ['utf8','utf16le','utf16be'])test(`correlated JSON EXISTS reinitializes between parent rows in ${encoding}`,async()=>{
 const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const original=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/subquery');}finally{globalThis.fetch=original;}
 try{
  const s=db.prepare(`SELECT o.a FROM t1 AS o WHERE EXISTS(SELECT json('broken projection') FROM json_each(?1) AS i WHERE i.value=o.a)`).statement;
  try{
   for(let cycle=0;cycle<2;cycle++){
    for(const [input,expected] of [
     ['[1,null,5]',[1n,5n]],
     ['[3,null,7]',[3n,7n]],
     ['[]',[]],
    ]){
     s.bind(1,input);
     for(let row=0;row<expected.length;row++){
      assert.equal(await s.step(),'row');
      assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),expected[row]);
     }
     assert.equal(await s.step(),'done');s.reset();
    }
   }
  }finally{s.finalize();}
 }finally{db.close();}
});
