import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {open} from '../../src/index.ts';
const queries=[
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<4 ORDER BY 1 DESC LIMIT 3) SELECT n+1 FROM c WHERE n>1 ORDER BY n DESC',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c WHERE 0',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c LIMIT 0',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<4) SELECT (SELECT n+10) FROM c WHERE n IN (2,3) ORDER BY n DESC LIMIT 1 OFFSET 1',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<4) SELECT DISTINCT n%2 FROM c ORDER BY 1',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<4 LIMIT 3 OFFSET 1) SELECT n FROM c WHERE n>2 ORDER BY n DESC LIMIT 1',
 'WITH RECURSIVE c(n) AS (SELECT a FROM t1 WHERE 0 UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c WHERE n>0 ORDER BY n',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n,x.k FROM c JOIN (SELECT 10 AS k) x ON n<3 ORDER BY n DESC',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (SELECT a FROM t1 UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (SELECT a FROM t1 WHERE 0 UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION SELECT n FROM c) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT x.n+1 FROM c x WHERE x.n<4 LIMIT 3 OFFSET 1) SELECT n FROM c LIMIT 1 OFFSET 1',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<4 ORDER BY 1 DESC LIMIT 3) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1),(3) UNION SELECT n+1 FROM c WHERE n<4) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT CASE WHEN n<3 THEN n+1 ELSE NULL END FROM c WHERE n IS NOT NULL) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n IN (1,2)) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3 UNION ALL SELECT n+2 FROM c WHERE n<2) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM c WHERE n<3) SELECT c.n,t1.a FROM c JOIN t1 ON t1.a=c.n',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT (SELECT n+1) FROM c WHERE n<3) SELECT n FROM c',
];
for(const encoding of ['utf8','utf16le','utf16be'])test(`CF04 positioned Current ${encoding}`,{timeout:80000},async()=>{
 const url=new URL(`../fixtures/generations/g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0/generated/subquery-${encoding}.db`,import.meta.url);
 const bytes=readFileSync(url);
 const hashes={utf8:'8bd51f684d531f99f7869ea5d9dd3d1f99488c24887055137f2dfe8f399a873c',utf16le:'0306bf9b00c44a780b34334ed9cf800f252df989fdc95a87b89ff6ad416aed45',utf16be:'c505412f30f61df28a9a7f3a52d53a107b9b11497216c6d6c3ab6c490836dad2'};
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hashes[encoding]);
 assert.ok(process.env.SQLF_NATIVE_LIBRARY);
 const native=spawnSync('python3',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(queries.map(sql=>({file:fileURLToPath(url),sql}))),encoding:'utf8',timeout:80000});
 assert.equal(native.status,0,native.stderr);const expected=JSON.parse(native.stdout);
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/cf04.db');globalThis.fetch=old;
 for(const [i,sql] of queries.entries()){
 const s=db.prepare(sql).statement;
 try{const metadata=Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j));
 const rows=async()=>{const out=[];while(await s.step()==='row')out.push(Array.from({length:s.columnCount},(_,j)=>{const type=s.columnType(j),v=s.column(j);return[type,type==='integer'?String(v):type==='blob'?Buffer.from(v).toString('hex'):v]}));return out};
 const first=await rows();s.reset();assert.deepEqual({metadata,rows:first,reset:await rows()},expected[i],sql);
 }finally{s.finalize();}}
 const bound=db.prepare('WITH RECURSIVE c(n) AS (VALUES(?1) UNION ALL SELECT n+1 FROM c WHERE n<?2) SELECT n FROM c').statement;
 try{for(const [start,end,values] of [[1n,3n,[1n,2n,3n]],[5n,5n,[5n]]]){bound.bind(1,start);bound.bind(2,end);const rows=[];while(await bound.step()==='row')rows.push(bound.column(0));assert.deepEqual(rows,values);bound.reset();}bound.clearBindings();bound.bind(1,2n);bound.bind(2,2n);assert.equal(await bound.step(),'row');assert.equal(bound.column(0),2n);}finally{bound.finalize();}
 for(const sql of [
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT sum(n) FROM c) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT row_number() OVER () FROM c) SELECT n FROM c',
 'WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT a.n FROM c a,c b) SELECT n FROM c',
 ])assert.throws(()=>db.prepare(sql),e=>e.kind==='sqlite'&&e.code===1);
 assert.throws(()=>db.prepare('WITH RECURSIVE c(n) AS (VALUES(1) UNION ALL SELECT wrong.n+1 FROM c WHERE n<3) SELECT n FROM c'),e=>e.kind==='sqlite'&&e.code===1);
 }finally{globalThis.fetch=old;db?.closeDeferred();}
});
