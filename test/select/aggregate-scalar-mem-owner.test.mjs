import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// Independently authored lexical scalar/Mem controls, not historical witnesses.
const queries=[
 'SELECT o.a,(SELECT r.v FROM rhs r WHERE r.v>=o.a ORDER BY r.v DESC LIMIT -1 OFFSET 1) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT r.v FROM rhs r WHERE r.v=99 ORDER BY r.v) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT r.v FROM rhs r ORDER BY r.v COLLATE nocase DESC NULLS LAST, r.rowid LIMIT 0) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT r.v FROM rhs r ORDER BY r.v COLLATE nocase ASC NULLS LAST, r.rowid LIMIT -1 OFFSET 2) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT r.v FROM rhs r ORDER BY r.v DESC NULLS FIRST,r.rowid LIMIT 1 OFFSET 9) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT r.v FROM rhs r WHERE r.v=o.a ORDER BY r.v,r.rowid) FROM outer_rows o JOIN rhs x ON x.v=o.a ORDER BY o.a',
 'SELECT x.a,(SELECT r.v FROM rhs r WHERE r.v>=x.a ORDER BY r.v,r.rowid) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x ORDER BY x.a',
 'SELECT o.a,(SELECT (SELECT sum(o.a) FROM rhs s) FROM rhs r WHERE r.v=99) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT (SELECT sum(o.a) FROM rhs s LIMIT 0) FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT (SELECT sum(o.a) FROM rhs s WHERE s.v=2.5) FROM rhs r WHERE r.v=2.5) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT (SELECT sum(o.a) FROM rhs s) FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT (SELECT count(o.a) FROM rhs s WHERE s.v=99) FROM rhs r WHERE r.v=o.a) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT sum(o.a),(SELECT (SELECT sum(o.a) FROM rhs s) FROM rhs r WHERE r.v=2) FROM outer_rows o',
 'SELECT o.a,(SELECT count(*) FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT count(r.v) FROM rhs r WHERE r.v=o.a),(SELECT sum(r.v) FROM rhs r WHERE r.v=o.a) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT count(*),(SELECT count(*) FROM rhs r WHERE r.v=99),(SELECT sum(r.v) FROM rhs r WHERE r.v=99) FROM outer_rows o',
 'SELECT o.a,count(*) FROM outer_rows o GROUP BY o.a HAVING (SELECT count(r.v) FROM rhs r)>0 ORDER BY (SELECT sum(r.v) FROM rhs r),o.a',
 'SELECT count(*),(SELECT min(r.v COLLATE nocase) FROM rhs r),(SELECT max(r.v) FROM rhs r) FROM outer_rows o',
 'SELECT count(*),(SELECT sum(r.v) FROM rhs r LIMIT 0),(SELECT count(*) FROM rhs r LIMIT -1) FROM outer_rows o',
 'SELECT sum((SELECT count(*) FROM rhs r)) FROM outer_rows o',
 'SELECT count(*) FILTER (WHERE (SELECT sum(r.v) FROM rhs r WHERE r.v=o.a)>0) FROM outer_rows o',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r WHERE r.v=o.a) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r WHERE r.v=99) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r LIMIT 0) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r LIMIT -1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT sum(o.a),(SELECT sum(o.a) FROM rhs r WHERE r.v=2) FROM outer_rows o',
 'SELECT o.a,count(*) FROM outer_rows o GROUP BY o.a HAVING (SELECT sum(o.a) FROM rhs r WHERE r.v=2)>1 ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a) FROM rhs r WHERE r.v=2) FROM outer_rows o WHERE o.a IS NULL GROUP BY o.a',
 'SELECT count(*),(SELECT v FROM rhs ORDER BY v DESC LIMIT 1 OFFSET 1) FROM outer_rows',
 'SELECT count(*),(SELECT v FROM rhs WHERE v=99) FROM outer_rows',
 'SELECT count(*),(SELECT sum(v) FROM rhs) FROM outer_rows',
 'SELECT x.a,(SELECT sum(x.a) FROM rhs r WHERE r.v=2) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x GROUP BY x.a ORDER BY x.a',
 'SELECT o.a,count(*) FROM outer_rows o GROUP BY o.a ORDER BY (SELECT sum(o.a) FROM rhs r WHERE r.v=2) DESC',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2.5) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 "SELECT o.a,(SELECT sum(o.a) FROM rhs r WHERE r.v COLLATE nocase='X') FROM outer_rows o GROUP BY o.a ORDER BY o.a",
 'SELECT count(*) FILTER (WHERE (SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT 1)>1) FROM outer_rows o',
];
const dir=mkdtempSync(join(tmpdir(),'lexical-mem-'));
test('ordinary ordered physical Mem dispatch precedes residual preparation',()=>{
 const source=readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const body=source.slice(source.indexOf('function resolvedScalarSubqueryEmitter'),source.indexOf('function jsonColumnDemand'));
 const route=body.slice(0,body.indexOf('const localCursors='));
 // Mem and Exists use the same linked plan for admission and dispatch.
 // Demand tests distinguish this route from residual cursor assembly.
 assert.match(route,/const linked=expression\.resolved\?\?nestedPlans\.get\(expression\.select\)\?\.plan;/);
 assert.match(route,/if\(expression\.kind==='scalar-subquery'&&ordinaryPhysicalScalar\(expression\.select,linked\)&&\s*\(expression\.select\.hasOrderBy\|\|\(expression\.exists&&expression\.select\.hasDistinct\)\)\)\s*return compileWideSubquery\(expression,linked,/);
});
test('aggregate scalar production has no private accumulator scan',()=>{
 const source=readFileSync(new URL('../../src/internal/vdbe.ts',import.meta.url),'utf8');
 const body=source.slice(source.indexOf(' const compileAggregateSubquery='),source.indexOf('\n type Entry=',source.indexOf(' const compileAggregateSubquery=')));
 assert.match(body,/return delegatedScalar\(expression\)/);
 assert.match(body,/return compileWideSubquery\(expression,nestedPlan/);
 assert.doesNotMatch(body,/code:'(?:Once|OpenRead|Rewind|AggStep|AggFinal|Next)'/);
});
const python=(script,input,args=[])=>{const p=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL(script,import.meta.url)),process.env.SQLF_NATIVE_LIBRARY,...args],{input,encoding:'utf8',timeout:80000});assert.equal(p.status,0,p.stderr);return p.stdout};
python('correlated-in-fixture.py',undefined,[dir]);
for(const encoding of ['utf8','utf16le','utf16be']){
 const file=join(dir,`new-in-${encoding}.db`),bytes=readFileSync(file);
 const oracle=sqls=>JSON.parse(python('sqlf0004-native.py',JSON.stringify(sqls.map(sql=>({file,sql})))));
 const expected=oracle(queries);
 console.log('lexical Mem native first',encoding,JSON.stringify(expected.map(x=>x.rows)));
 const run=async(sql,check)=>{const old=globalThis.fetch;let db;try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/lexical.db');globalThis.fetch=old;const s=db.prepare(sql).statement;try{await check(s)}finally{s.finalize()}}finally{globalThis.fetch=old;db?.closeDeferred()}};
 const rows=async s=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,i)=>{const t=s.columnType(i),v=s.column(i);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v]}));return out};
 for(const [i,sql] of queries.entries())test(`lexical Mem ${encoding} ${i}: ${sql}`,{timeout:80000},()=>run(sql,async s=>{const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));const first=await rows(s);s.reset();assert.deepEqual({metadata,rows:first,reset:await rows(s)},expected[i])}));
 test(`lexical Mem ${encoding} admission guards`,{timeout:80000},async()=>{
  for(const sql of ['SELECT o.a,(SELECT sum(o.a)+sum(r.v) FROM rhs r) FROM outer_rows o GROUP BY o.a','SELECT o.a,(SELECT sum(o.a) FROM rhs r LIMIT 1 OFFSET 1) FROM outer_rows o GROUP BY o.a']){
   await run('SELECT 1',async()=>{const old=globalThis.fetch;let db;try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/refusal.db');globalThis.fetch=old;assert.throws(()=>db.prepare(sql),/mixed lexical|subquery shape/)}finally{globalThis.fetch=old;db?.closeDeferred()}});
  }
 });
 test(`ordinary ordered Mem ${encoding} reset rebind clear`,{timeout:80000},async()=>{
  const sql='SELECT o.a,(SELECT r.v FROM rhs r WHERE r.v>=o.a ORDER BY r.v DESC,r.rowid LIMIT ?1 OFFSET ?2) FROM outer_rows o ORDER BY o.a';
  const values=[[1n,0n],[-1n,1n],[0n,0n],[1n,9n]];
  // Native and public TS reuse one statement with reset/clear/rebind.
  const expected=JSON.parse(python('sqlf0004-native.py',JSON.stringify([{file,sql,bindings:values.map(pair=>pair.map(String))}])))[0];
  await run(sql,async s=>{for(const [i,[a,b]] of values.entries()){s.reset();s.clearBindings();s.bind(1,a);s.bind(2,b);const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));const first=await rows(s);s.reset();assert.deepEqual({metadata,rows:first,reset:await rows(s)},expected[i])}});
 });
 test(`lexical Mem ${encoding} reset rebind clear`,{timeout:80000},async()=>{
  const sql='SELECT o.a,(SELECT sum(o.a) FROM rhs r WHERE r.v=?1 LIMIT ?2) FROM outer_rows o GROUP BY o.a ORDER BY o.a',values=[[2n,1n],[99n,1n],[2n,0n],[2n,-1n]];
  // Native equivalent literals, not native binding API parity.
  const expected=oracle(values.map(([a,b])=>sql.replace('?1',String(a)).replace('?2',String(b))));
  await run(sql,async s=>{for(const [i,[a,b]] of values.entries()){s.reset();s.clearBindings();s.bind(1,a);s.bind(2,b);assert.deepEqual(await rows(s),expected[i].rows)}});
 });
}
