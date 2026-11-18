import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// Independent finite controls for CodeSubselect -> singleton DISTINCT UNIQUE.
const queries=[
 'SELECT o.a,(SELECT DISTINCT abs(-9223372036854775808) LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT DISTINCT o.a ORDER BY 1) FROM outer_rows o ORDER BY o.a',
 "SELECT o.a,(SELECT DISTINCT NULL),(SELECT DISTINCT 2.5),(SELECT DISTINCT 'é' COLLATE nocase),(SELECT DISTINCT x'0078') FROM outer_rows o ORDER BY o.a",
 'SELECT o.a,(SELECT DISTINCT o.a LIMIT 1 OFFSET 1) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT DISTINCT o.a WHERE 0),EXISTS(SELECT DISTINCT o.a WHERE NULL) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT DISTINCT o.a LIMIT 0),EXISTS(SELECT DISTINCT abs(-9223372036854775808) ORDER BY 1) FROM outer_rows o ORDER BY o.a',
 'SELECT o.a,(SELECT DISTINCT (SELECT DISTINCT o.a ORDER BY 1) ORDER BY 1) FROM outer_rows o ORDER BY o.a',
 'SELECT x.a,(SELECT DISTINCT x.a ORDER BY 1) FROM (SELECT a FROM outer_rows ORDER BY a LIMIT 9) x ORDER BY x.a',
 'SELECT o.a,count(*),(SELECT DISTINCT o.a ORDER BY 1),EXISTS(SELECT DISTINCT o.a LIMIT 1 OFFSET 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT DISTINCT r.v FROM rhs r WHERE r.v>=o.a LIMIT 1 OFFSET 1),EXISTS(SELECT DISTINCT r.v FROM rhs r WHERE r.v=o.a) FROM outer_rows o ORDER BY o.a',
 "SELECT o.a,(SELECT DISTINCT r.v COLLATE nocase FROM rhs r WHERE r.v COLLATE nocase='X' LIMIT -1 OFFSET 1) FROM outer_rows o ORDER BY o.a",
 'SELECT o.a,o.a IN (SELECT r.v FROM rhs r) FROM outer_rows o ORDER BY o.a',
];
const dir=mkdtempSync(join(tmpdir(),'distinct-owner-'));
const py=(name,args,input)=>{const p=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL(name,import.meta.url)),...args],{input:input&&JSON.stringify(input),encoding:'utf8',timeout:80000});assert.equal(p.status,0,p.stderr);return p.stdout;};
py('distinct-scalar-fixture.py',[process.env.SQLF_NATIVE_LIBRARY,dir]);
for(const encoding of ['utf8','utf16le','utf16be']){
 const file=join(dir,`new-in-${encoding}.db`),bytes=readFileSync(file);
 const sql='SELECT o.a,(SELECT DISTINCT o.a LIMIT ?1 OFFSET ?2),EXISTS(SELECT DISTINCT o.a LIMIT ?1 OFFSET ?2) FROM outer_rows o ORDER BY o.a';
 const bindings=[['0','0'],['1','0'],['-1','1'],['2','9'],['-1','-1']];
 // All native execution precedes public TS for this encoding; actual same-statement bindings.
 const expected=JSON.parse(py('sqlf0004-native.py',[process.env.SQLF_NATIVE_LIBRARY],queries.map((sql,i)=>({file,sql,...(i===0?{error:true}:{})}))));
 const bound=JSON.parse(py('sqlf0004-native.py',[process.env.SQLF_NATIVE_LIBRARY],[{file,sql,bindings}]))[0];
 const compare=async(sql,expected,bindings)=>{
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/distinct.db');globalThis.fetch=old;const s=db.prepare(sql).statement;
   const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,i)=>{const t=s.columnType(i),v=s.column(i);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v];}));return out;};
   try{for(const [i,pair] of (bindings??[[]]).entries()){s.reset();s.clearBindings();pair.forEach((v,j)=>s.bind(j+1,BigInt(v)));const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
    if(!bindings&&expected.rows.error){await assert.rejects(rows,/integer overflow/);assert.throws(()=>s.reset(),/integer overflow/);await assert.rejects(rows,/integer overflow/);assert.deepEqual(metadata,expected.metadata);assert.equal(expected.rows.error,'integer overflow');assert.deepEqual(expected.rows,expected.reset);return;}
    const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},bindings?expected[i]:expected);}}finally{if(!bindings&&expected.rows.error)assert.throws(()=>s.finalize(),/integer overflow/);else s.finalize();}
  }finally{globalThis.fetch=old;db?.closeDeferred();}
 };
 for(const [i,sql] of queries.entries())test(`DISTINCT ${encoding} ${i}: ${sql}`,()=>compare(sql,expected[i]));
 test(`DISTINCT ${encoding} same-statement reset clear rebind`,()=>compare(sql,bound,bindings));
}
