import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';
// Independent ordered lexical consumer probes, not historical witness recovery.
const queries=[
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2 ORDER BY r.v LIMIT 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=99 ORDER BY r.v LIMIT 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=o.a ORDER BY r.v LIMIT 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT count(*),(SELECT r.v FROM rhs r ORDER BY r.v DESC LIMIT 1) FROM outer_rows o',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2.5) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 'SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2.5 ORDER BY r.v DESC LIMIT 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a',
 "SELECT o.a,(SELECT coalesce(sum(o.a),'NULL')||r.v FROM rhs r WHERE r.v='x' ORDER BY r.v COLLATE NOCASE LIMIT 1) FROM outer_rows o GROUP BY o.a ORDER BY o.a",
 'SELECT o.a,count(*) FROM outer_rows o GROUP BY o.a HAVING (SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2 ORDER BY r.v LIMIT 1)>3 ORDER BY o.a',
 'SELECT o.a,count(*) FROM outer_rows o GROUP BY o.a ORDER BY (SELECT sum(o.a)+r.v FROM rhs r WHERE r.v=2 ORDER BY r.v LIMIT 1) DESC,o.a',
 'SELECT count(*),(SELECT r.v FROM rhs r ORDER BY r.v DESC LIMIT 0) FROM outer_rows o',
 'SELECT count(*),(SELECT r.v FROM rhs r ORDER BY r.v DESC LIMIT -1) FROM outer_rows o',
 'SELECT o.a FROM outer_rows o ORDER BY (SELECT r.v FROM rhs r ORDER BY r.v DESC LIMIT 1),o.a',
 'SELECT o.a FROM outer_rows o ORDER BY (SELECT r.v FROM rhs r ORDER BY r.v DESC NULLS LAST LIMIT 1 OFFSET 1),o.a DESC NULLS FIRST',
];
const dir=mkdtempSync(join(tmpdir(),'ordered-lexical-red-'));
const python=(script,input,args=[])=>{const p=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL(script,import.meta.url)),process.env.SQLF_NATIVE_LIBRARY,...args],{input,encoding:'utf8',timeout:80000});assert.equal(p.status,0,p.stderr);return p.stdout};
python('correlated-in-fixture.py',undefined,[dir]);
for(const encoding of ['utf8','utf16le','utf16be']){
 const file=join(dir,`new-in-${encoding}.db`),bytes=readFileSync(file);
 const expected=JSON.parse(python('sqlf0004-native.py',JSON.stringify(queries.map(sql=>({file,sql})))));
 console.log('ordered lexical native FIRST',encoding,JSON.stringify(expected));
 test(`ordered scalar ${encoding} lexical admission guards`,{timeout:80000},async()=>{
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/guards.db');globalThis.fetch=old;
   for(const tail of ['LIMIT 0','LIMIT -1','LIMIT ?1','LIMIT 1 OFFSET 1'])assert.throws(()=>db.prepare(`SELECT o.a,(SELECT sum(o.a)+r.v FROM rhs r ORDER BY r.v ${tail}) FROM outer_rows o GROUP BY o.a`),/subquery shape/);
   assert.throws(()=>db.prepare('SELECT o.a,(SELECT sum(o.a)+sum(r.v) FROM rhs r ORDER BY r.v LIMIT 1) FROM outer_rows o GROUP BY o.a'),/mixed lexical/);
  }finally{globalThis.fetch=old;db?.closeDeferred()}
 });
 const bound='SELECT count(*),(SELECT r.v FROM rhs r WHERE r.v=?1 ORDER BY r.v DESC LIMIT ?2) FROM outer_rows o';
 const cycles=[[2,1],[99,1],[2,0],[2,-1],[null,1]];
 // Equivalent literal oracle: no claim of native binding-API parity.
 const lifecycle=JSON.parse(python('sqlf0004-native.py',JSON.stringify(cycles.map(([a,b])=>({file,sql:bound.replace('?1',a===null?'NULL':String(a)).replace('?2',b===null?'NULL':String(b))})))));
 test(`ordered scalar ${encoding} reset rebind clear`,{timeout:80000},async()=>{
  const old=globalThis.fetch;let db;
  try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/bound.db');globalThis.fetch=old;
   const s=db.prepare(bound).statement;
   try{for(const [i,[a,b]] of cycles.entries()){
    s.reset();s.clearBindings();if(a!==null)s.bind(1,BigInt(a));if(b!==null)s.bind(2,BigInt(b));
    const rows=[];while(await s.step()==='row')rows.push(Array.from({length:s.columnCount},(_,j)=>{const t=s.columnType(j),v=s.column(j);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v]}));
    assert.deepEqual(rows,lifecycle[i].rows);
   }}finally{s.finalize()}
  }finally{globalThis.fetch=old;db?.closeDeferred()}
 });
 for(const [i,sql] of queries.entries())test(`ordered scalar ${encoding} ${i}: ${sql}`,{timeout:80000},async()=>{
  const old=globalThis.fetch;let db;
  try{
   globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/ordered-lexical.db');globalThis.fetch=old;
   const s=db.prepare(sql).statement;
   try{
    const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
    const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,j)=>{const t=s.columnType(j),v=s.column(j);return[t,t==='integer'?String(v):t==='blob'?Buffer.from(v).toString('hex'):v]}));return out};
    const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},expected[i]);
   }finally{s.finalize()}
  }finally{globalThis.fetch=old;db?.closeDeferred()}
 });
}
