import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// NEW independent source-derived EXISTS controls, not historical corpus reconstruction.
const queries=[
 'SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r WHERE r.v>=o.a) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r LIMIT 0) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r LIMIT 1 OFFSET 9) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),EXISTS(SELECT abs(-9223372036854775808) FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a)) FROM outer_rows o',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT 0)) FROM outer_rows o',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT 1 OFFSET 9)) FROM outer_rows o',
 'SELECT o.a,EXISTS(SELECT r.v FROM rhs r WHERE r.v>=o.a) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT 1 OFFSET 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r JOIN rhs s ON s.v=r.v WHERE r.v=o.a)) FROM outer_rows o',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r JOIN rhs s ON s.v=r.v WHERE r.v=o.a LIMIT 0)) FROM outer_rows o',
 'SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r WHERE o.a=2 LIMIT -1 OFFSET -1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT x.a,count(*),EXISTS(SELECT r.v FROM rhs r WHERE r.v=x.a) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x GROUP BY x.a ORDER BY x.a',
 "SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v COLLATE nocase='X' AND o.a=2)) FROM outer_rows o",
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a AND r.v>2)) FROM outer_rows o',
 'SELECT count(*) FILTER (WHERE EXISTS(SELECT r.v FROM rhs r WHERE CASE WHEN r.v IS NULL THEN 1 ELSE abs(-9223372036854775808) END)) FROM outer_rows o',
];
const fixtureDir=process.env.CF_EXISTS_FIXTURE_DIR??mkdtempSync(join(tmpdir(),'new-exists-owner-'));
if(!process.env.CF_EXISTS_FIXTURE_DIR){
 const generated=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('correlated-in-fixture.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY,fixtureDir],{encoding:'utf8',timeout:80000});
 assert.equal(generated.status,0,generated.stderr);
}
for(const encoding of ['utf8','utf16le','utf16be']){
 const file=`${fixtureDir}/new-in-${encoding}.db`,bytes=readFileSync(file);
 const native=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(queries.map(sql=>({file,sql}))),encoding:'utf8',timeout:80000});
 assert.equal(native.status,0,native.stderr);const expected=JSON.parse(native.stdout);
 console.log('NEW EXISTS native-first',encoding,JSON.stringify(expected.map(x=>x.rows)));
 for(const [i,sql] of queries.entries())test(`NEW EXISTS ${encoding} branch ${i}: ${sql}`,{timeout:80000},async()=>{
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/new-exists.db');globalThis.fetch=old;
   const s=db.prepare(sql).statement;
   try{const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
    const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,j)=>{const t=s.columnType(j),v=s.column(j);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v]}));return out};
    const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},expected[i]);
   }finally{s.finalize();}
  }finally{globalThis.fetch=old;db?.closeDeferred();}
 });
 test(`NEW EXISTS ${encoding} reset rebind clear`,{timeout:80000},async()=>{
  const sql='SELECT o.a,count(*),EXISTS(SELECT r.v FROM rhs r WHERE r.v=o.a LIMIT ?1 OFFSET ?2) FROM outer_rows o GROUP BY o.a ORDER BY o.a';
  const values=[[0n,0n],[1n,0n],[1n,9n],[-1n,-1n]];
  // Native equivalent literal clauses, not native binding-API parity.
  const native=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(values.map(([a,b])=>({file,sql:sql.replace('?1',String(a)).replace('?2',String(b))}))),encoding:'utf8',timeout:80000});
  assert.equal(native.status,0,native.stderr);const expected=JSON.parse(native.stdout);
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/exists-bind.db');globalThis.fetch=old;
   const s=db.prepare(sql).statement;
   try{for(const [i,[a,b]] of values.entries()){
    s.reset();s.clearBindings();s.bind(1,a);s.bind(2,b);
    const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,j)=>[s.columnType(j),s.columnType(j)==='integer'?String(s.column(j)):s.column(j)]));
    assert.deepEqual(out,expected[i].rows);
   }}finally{s.finalize();}
  }finally{globalThis.fetch=old;db?.closeDeferred();}
 });
}
