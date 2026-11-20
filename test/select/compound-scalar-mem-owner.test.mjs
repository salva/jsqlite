import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// Independent tiny fixture, public native/TS comparison; not a corpus witness.
const arm='SELECT r.v FROM rhs r JOIN outer_rows p ON p.a=1';
const correlated='SELECT r.v FROM rhs r JOIN outer_rows p ON p.a=o.a WHERE r.v>=o.a';
// review48 F1: the NULL/false initialization and the shared counters live
// outside individual arm scans. Skipping a qualified row must not run EList.
const f1=[
 "SELECT (SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 LIMIT 1 OFFSET 1)",
 "SELECT (SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 LIMIT 1 OFFSET 0)",
 "SELECT EXISTS(SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 LIMIT 1 OFFSET 0)",
 "SELECT 9 IN (SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 LIMIT 2 OFFSET 1),10 IN (SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 LIMIT 2 OFFSET 1),11 IN (SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid=1 UNION ALL SELECT 9 UNION ALL SELECT 10 UNION ALL SELECT 11 LIMIT 2 OFFSET 1)",
 "SELECT (SELECT CASE r.rowid WHEN 2 THEN abs(-9223372036854775808) ELSE 7 END FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid IN (2,3) UNION ALL SELECT 9 LIMIT 1 OFFSET 1)",
 "SELECT 9 IN (SELECT r.v FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid IN (2,3) UNION ALL SELECT 9 UNION ALL SELECT 11 LIMIT 2 OFFSET 1),11 IN (SELECT r.v FROM rhs r JOIN outer_rows p ON p.a=1 WHERE r.rowid IN (2,3) UNION ALL SELECT 9 UNION ALL SELECT 11 LIMIT 2 OFFSET 1)",
 "SELECT o.a,(SELECT (SELECT CASE WHEN r.rowid=1 THEN abs(-9223372036854775808) ELSE r.v END FROM rhs r JOIN outer_rows p ON p.a=o.a WHERE r.rowid=1 UNION ALL SELECT o.a LIMIT 1 OFFSET 1)) FROM outer_rows o ORDER BY o.a",
];
const queries=[
 ...f1,
 // A WHERE-rejected row does not spend OFFSET, nor does a skipped singleton
 // arm evaluate its EList before forwarding the remaining count.
 `SELECT (SELECT 0 WHERE 0 UNION ALL SELECT abs(-9223372036854775808) UNION ALL SELECT 9 LIMIT 1 OFFSET 1)`,
 ...['',' ORDER BY 1 DESC'].flatMap(order=>['',' LIMIT 0',' LIMIT -1 OFFSET 1',' LIMIT 2 OFFSET 99'].map(limit=>`SELECT o.a,(${arm} UNION ALL SELECT NULL${order}${limit}) FROM outer_rows o ORDER BY o.a`)),
 ...['',' ORDER BY 1 DESC'].map(order=>`SELECT o.a,(${correlated} UNION ALL SELECT o.a${order} LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a`),
 `SELECT o.a,(SELECT (${correlated} UNION ALL SELECT o.a LIMIT 1 OFFSET 1)) FROM outer_rows o ORDER BY o.a`,
 `SELECT o.a,count(*),(${correlated} UNION ALL SELECT o.a ORDER BY 1 DESC LIMIT 1 OFFSET 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a`,
 `SELECT o.a,(${arm} WHERE 0 UNION ALL SELECT NULL WHERE NULL) FROM outer_rows o ORDER BY o.a`,
 `SELECT x.a,(SELECT r.v FROM rhs r JOIN outer_rows p ON p.a=x.a UNION ALL SELECT x.a ORDER BY 1 DESC LIMIT -1 OFFSET 1) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x ORDER BY x.a`,
 `SELECT o.a,o.a IN (${arm} UNION ALL SELECT NULL LIMIT 2),EXISTS(SELECT r.v FROM rhs r UNION ALL SELECT NULL) FROM outer_rows o ORDER BY o.a`,
 `SELECT o.a,(SELECT r.v FROM rhs r ORDER BY r.v DESC),(SELECT 2 UNION ALL SELECT 3) FROM outer_rows o ORDER BY o.a`,
 `SELECT o.a,(SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 UNION ALL SELECT 9 LIMIT 0) FROM outer_rows o ORDER BY o.a`,
 `SELECT o.a,(SELECT abs(-9223372036854775808) FROM rhs r JOIN outer_rows p ON p.a=1 UNION ALL SELECT 9 ORDER BY 1 LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a`,
];
const dir=mkdtempSync(join(tmpdir(),'compound-mem-owner-'));
const py=(name,args,input)=>{const p=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL(name,import.meta.url)),...args],{input:input&&JSON.stringify(input),encoding:'utf8',timeout:80000});assert.equal(p.status,0,p.stderr);return p.stdout;};
py('distinct-scalar-fixture.py',[process.env.SQLF_NATIVE_LIBRARY,dir]);
for(const encoding of ['utf8','utf16le','utf16be']){
 const file=join(dir,`new-in-${encoding}.db`),bytes=readFileSync(file);
 const sql=`SELECT o.a,(${correlated} UNION ALL SELECT o.a ORDER BY 1 DESC LIMIT ?1 OFFSET ?2) FROM outer_rows o ORDER BY o.a`;
 const bindings=[['0','0'],['1','0'],['-1','1'],['2','99'],['-1','-1']];
 const expected=JSON.parse(py('sqlf0004-native.py',[process.env.SQLF_NATIVE_LIBRARY],queries.map((sql,i)=>({file,sql,...(i===1||i===queries.length-1?{error:true}:{})}))));
 const bound=JSON.parse(py('sqlf0004-native.py',[process.env.SQLF_NATIVE_LIBRARY],[{file,sql,bindings}]))[0];
 const compare=async(sql,expected,bindings)=>{
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/compound.db');globalThis.fetch=old;const s=db.prepare(sql).statement;
   const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,i)=>{const t=s.columnType(i),v=s.column(i);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v];}));return out;};
   try{for(const [i,pair] of (bindings??[[]]).entries()){s.reset();s.clearBindings();pair.forEach((v,j)=>s.bind(j+1,BigInt(v)));const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
    if(!bindings&&expected.rows.error){
      const overflow={code:1,message:'integer overflow'};
      await assert.rejects(()=>s.step(),overflow); // no row prefix
      await assert.rejects(()=>s.step(),overflow); // sticky until reset
      assert.throws(()=>s.reset(),overflow);
      await assert.rejects(()=>s.step(),overflow);assert.deepEqual(metadata,expected.metadata);assert.deepEqual(expected.rows,expected.reset);return;}
    const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},bindings?expected[i]:expected);}}finally{if(!bindings&&expected.rows.error)assert.throws(()=>s.finalize(),/integer overflow/);else s.finalize();}
  }finally{globalThis.fetch=old;db?.closeDeferred();}
 };
 for(const [i,sql] of queries.entries())test(`compound Mem ${encoding} ${i}: ${sql}`,()=>compare(sql,expected[i]));
 test(`compound Mem ${encoding} reset clear rebind`,()=>compare(sql,bound,bindings));
}
