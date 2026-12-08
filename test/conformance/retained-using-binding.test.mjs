import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixtures=new URL('../fixtures/',import.meta.url);
const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',fixtures)));
const a={name:'a',declaredType:'INTEGER',database:'main',table:'t1',origin:'a'};
const merged={name:'a',declaredType:null,database:null,table:null,origin:null};
const metadata=s=>Array.from({length:s.columnCount},(_,i)=>Object.fromEntries(Object.keys(a).map(k=>[k,s.columnMetadata(i)[k]??null])));
const typed=rows=>rows.map(row=>row.map(v=>v===null?['null',null]:typeof v==='string'?['text',v]:['integer',BigInt(v)]));
const prefix='FROM t1 p CROSS JOIN (SELECT a FROM t1 ORDER BY a) d ON d.a=p.a+2';
const full='FROM (SELECT a FROM t1 WHERE a<5) p FULL JOIN (SELECT a FROM t1 WHERE a>=5) d USING(a) LEFT JOIN t1 l USING(a)';

// SQLite 3.53.4: select.c sqlite3ProcessJoin and resolve.c lookupName have
// different ownership of USING equality and ordinary unqualified names.
for(const [i,encoding] of ['utf8','utf16le','utf16be'].entries())test(`retained USING binding (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`generations/${generationId}/generated/subquery-${encoding}.db`,fixtures));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const db=await open('https://fixture.invalid/subquery.db');
 const drain=async s=>{
  const rows=[];let phase;
  while((phase=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,j)=>[s.columnType(j),s.column(j)]));
  assert.equal(phase,'done');assert.equal(privateAccounting(s).openCursors,0);
  return rows;
 };
 try{
  for(const [sql,columns,rows] of [
   ['SELECT d.a,l.a FROM (SELECT a AS a FROM t1 ORDER BY a) d CROSS JOIN t1 l USING(a) ORDER BY d.a,l.a',[a,a],[[1,1],[3,3],[5,5],[7,7]]],
   ['SELECT d.k,l.a FROM (SELECT b AS k, b AS a FROM t1 ORDER BY a) d CROSS JOIN t1 l USING(a) ORDER BY d.k,l.a',[{...a,name:'k',origin:'b'},a],[]],
   ['SELECT d.a,l.a FROM t1 p CROSS JOIN (SELECT a FROM t1 ORDER BY a) d ON p.a=d.a NATURAL JOIN t1 l ORDER BY d.a,l.a',[a,a],[[1,1],[3,3],[7,7]]],
   [`SELECT p.a,d.a,l.a ${prefix} LEFT JOIN t1 l USING(a) ORDER BY p.a`,[a,a,a],[[1,3,1],[3,5,3],[5,7,5]]],
   ["SELECT l.a FROM (SELECT (CAST(a AS TEXT)||'X') COLLATE NOCASE AS a FROM t1 ORDER BY a) p CROSS JOIN (SELECT CAST(a AS TEXT)||'Y' AS a FROM t1 ORDER BY a) d ON substr(p.a,1,1)=substr(d.a,1,1) JOIN (SELECT CAST(a AS TEXT)||'x' AS a FROM t1 ORDER BY a) l USING(a) ORDER BY l.a",[merged],[['1x'],['3x'],['5x'],['7x']]],
   [`SELECT p.a,d.a,l.a ${prefix} JOIN t1 l USING(a) ORDER BY p.a`,[a,a,a],[[1,3,1],[3,5,3],[5,7,5]]],
   ['SELECT p.a,d.a,l.a FROM t1 p JOIN (SELECT a FROM t1 ORDER BY a) d USING(a) LEFT JOIN t1 l USING(a) ORDER BY p.a',[a,a,a],[[1,1,1],[3,3,3],[5,5,5],[7,7,7]]],
   [`SELECT p.a,d.a,l.a,a ${full} ORDER BY a`,[a,a,a,merged],[[1,null,1,1],[3,null,3,3],[null,5,5,5],[null,7,7,7]]],
   ['SELECT *,p.*,d.* FROM (SELECT a FROM t1 WHERE a<5) p FULL JOIN (SELECT a FROM t1 WHERE a>=5) d USING(a) ORDER BY a',[merged,merged,a],[[1,1,null],[3,3,null],[5,5,5],[7,7,7]]],
   ['SELECT p.a,d.a,a FROM (SELECT a FROM t1 WHERE a<5 ORDER BY a) p RIGHT JOIN (SELECT a FROM t1 WHERE a>=5 ORDER BY a) d USING(a) ORDER BY a',[a,a,a],[[null,5,5],[null,7,7]]],
  ]){
   const s=db.prepare(sql).statement;
   try{assert.deepEqual(metadata(s),columns,sql);assert.deepEqual(await drain(s),typed(rows),sql)}finally{s.finalize()}
  }
  for(const [sql,message] of [
   [`SELECT a ${prefix}`, 'ambiguous column name: a'],
   [`SELECT a ${prefix} LEFT JOIN t1 l USING(a)`, 'ambiguous column name: a'],
   [`SELECT p.a ${prefix} LEFT JOIN t1 l USING(a) RIGHT JOIN t1 r ON l.a=r.a`, 'ambiguous reference to a in USING()'],
   [`SELECT p.a ${prefix} LEFT JOIN t1 l USING(missing)`, 'cannot join using column missing - column not present in both tables'],
   [`SELECT p.a ${prefix} NATURAL JOIN t1 l USING(a)`, 'a NATURAL join may not have an ON or USING clause'],
  ])assert.throws(()=>db.prepare(sql),{code:1,message},sql);
  const s=db.prepare(`SELECT p.a,d.a,l.a,a ${full} WHERE a>? ORDER BY a`).statement;
  try{
   assert.deepEqual(metadata(s),[a,a,a,merged]);
   s.bind(1,2n);assert.deepEqual(await drain(s),typed([[3,null,3,3],[null,5,5,5],[null,7,7,7]]));
   s.reset();s.bind(1,6n);assert.deepEqual(await drain(s),typed([[null,7,7,7]]));
  }finally{s.finalize()}
 }finally{db.close()}
});
