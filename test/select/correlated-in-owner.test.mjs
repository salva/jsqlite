import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// NEW source-derived controls, independent tiny locally authored fixture.
// Not the unidentified historical R63 witness or packed-membership inputs.
const queries=[
 'SELECT o.a,count(*),2 IN (SELECT o.a FROM rhs) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),2 NOT IN (SELECT o.a FROM rhs) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),NULL IN (SELECT o.a FROM rhs LIMIT 0) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),2 IN (SELECT r.v FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),9 IN (SELECT r.v FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,2 IN (SELECT o.a FROM rhs) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT 2 IN (SELECT o.a FROM rhs)) FROM outer_rows o ORDER BY o.a',
 'SELECT x.a,2 IN (SELECT x.a FROM rhs) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x ORDER BY x.a',
 'SELECT o.a,count(*),o.a IN (SELECT r.v FROM rhs r WHERE o.a=2) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,count(*),2.5 IN (SELECT r.v FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 "SELECT o.a,count(*),'X' COLLATE nocase IN (SELECT r.v FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a",
 "SELECT o.a,count(*),x'78' IN (SELECT r.v FROM rhs r) FROM outer_rows o GROUP BY o.a ORDER BY o.a",
 'SELECT o.a,count(*),2 IN (SELECT r.v FROM rhs r ORDER BY r.v LIMIT 1 OFFSET 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
];
const fixtureDir=process.env.CF_IN_FIXTURE_DIR??mkdtempSync(join(tmpdir(),'new-in-owner-'));
if(!process.env.CF_IN_FIXTURE_DIR){
 const generated=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('correlated-in-fixture.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY,fixtureDir],{encoding:'utf8',timeout:80000});
 assert.equal(generated.status,0,generated.stderr);
}
for(const encoding of ['utf8','utf16le','utf16be'])test(`NEW aggregate IN owner ${encoding}`,{timeout:80000},async()=>{
 const file=`${fixtureDir}/new-in-${encoding}.db`,bytes=readFileSync(file);
 const native=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(queries.map(sql=>({file,sql}))),encoding:'utf8',timeout:80000});
 assert.equal(native.status,0,native.stderr);const expected=JSON.parse(native.stdout);
 console.log('native-first complete',encoding,JSON.stringify(expected.map(x=>x.rows)));
 const boundSql='SELECT o.a,count(*),?1 IN (SELECT r.v FROM rhs r WHERE o.a=?2) FROM outer_rows o GROUP BY o.a ORDER BY o.a';
 const inputs=[[2n,2n],[9n,1n],[null,null]];
 const boundNative=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(inputs.map(values=>({file,sql:boundSql.replace('?1',values[0]===null?'NULL':String(values[0])).replace('?2',values[1]===null?'NULL':String(values[1]))}))),encoding:'utf8',timeout:80000});
 assert.equal(boundNative.status,0,boundNative.stderr);const boundExpected=JSON.parse(boundNative.stdout);
 console.log('native-first bound literals',encoding);
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/new-in.db');globalThis.fetch=old;
 for(const [i,sql] of queries.entries()){
  const s=db.prepare(sql).statement;
  try{const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
   const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,j)=>{const type=s.columnType(j),v=s.column(j);return [type,type==='integer'?String(v):type==='blob'?Buffer.from(v).toString('hex'):v]}));return out};
   const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},expected[i],sql);
   console.log('public match',encoding,i);
  }finally{s.finalize();}
 }
 const bound=db.prepare(boundSql).statement;
 try{for(const [i,values] of inputs.entries()){
  bound.reset();bound.clearBindings();if(values[0]!==null){bound.bind(1,values[0]);bound.bind(2,values[1]);}
  const out=[];while(await bound.step()==='row')out.push(Array.from({length:bound.columnCount},(_,j)=>[bound.columnType(j),bound.columnType(j)==='integer'?String(bound.column(j)):bound.column(j)]));
  assert.deepEqual(out,boundExpected[i].rows);
 }}finally{bound.finalize();}
 }finally{globalThis.fetch=old;db?.closeDeferred();}
});
