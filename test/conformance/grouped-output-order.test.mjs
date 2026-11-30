import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';

const bytes=readFileSync(new URL('review77-agginfo/physical.db',import.meta.url));
const storage=ImmutableStorage.open(bytes),graph=loadSchemaGraph({[storageOwner]:storage}),db=btreeFromStorage(storage);
// Pinned 3.53.4 on the unchanged Review77 image. Compare actual sorter
// opens in program order; native uses an ephemeral btree for bounded ORDER.
const a=['binary',false,false],d=['binary',true,false],n=['nocase',false,false],dn=['binary',true,true];
const txt=(...values)=>values.map(v=>[v,1n]);
const desc=[[5n,2n],[-2n,1n],[null,1n]];
const child='FROM (SELECT c0 FROM t1 ORDER BY c0 DESC LIMIT 4) d GROUP BY c0 ORDER BY c0';
const cases=[
 ['SELECT g,txt,count(*) FROM t1 GROUP BY g,txt ORDER BY txt,g',[[1n,'B',1n],[2n,'D',1n],[1n,'a',1n],[2n,'c',1n]],[[a,a],[a,a]]],
 ['SELECT txt,count(*) FROM t1 GROUP BY txt ORDER BY txt COLLATE NOCASE',txt('a','B','c','D'),[[n],[a]]],
 ['SELECT min(txt),count(*) FROM t1 GROUP BY txt ORDER BY txt COLLATE NOCASE',txt('a','B','c','D'),[[n],[a]]],
 ['SELECT txt AS label,count(*) FROM t1 GROUP BY txt ORDER BY label COLLATE NOCASE LIMIT 2 OFFSET 1',txt('B','c'),[[n],[a]]],
 ['SELECT txt COLLATE NOCASE AS label,count(*) FROM t1 GROUP BY txt COLLATE NOCASE ORDER BY label COLLATE BINARY',txt('B','D','a','c'),[[a],[n]]],
 ['SELECT txt,count(*) FROM t1 GROUP BY txt ORDER BY 1 COLLATE NOCASE',txt('a','B','c','D'),[[n],[a]]],
 ['SELECT txt,count(*) FROM t1 GROUP BY (1 COLLATE NOCASE) ORDER BY 1 COLLATE NOCASE',txt('a','B','c','D'),[[n]]],
 ['SELECT txt AS label,count(*) FROM t1 GROUP BY label COLLATE NOCASE ORDER BY label COLLATE NOCASE',txt('a','B','c','D'),[[n]]],
 ['SELECT CASE g WHEN 1 THEN \'A\' ELSE \'a\' END AS label,count(*) FROM t1 GROUP BY 1 COLLATE NOCASE ORDER BY 1 COLLATE NOCASE',[['A',4n]],[[n]]],
 ['SELECT txt,count(*) FROM t1 GROUP BY 1 COLLATE NOCASE ORDER BY 1',txt('B','D','a','c'),[[a],[n]]],
 ['SELECT txt AS c0,count(*) FROM t1 GROUP BY txt ORDER BY c0',txt('B','D','a','c'),[[a]]],
 ['SELECT txt AS c0,count(*) FROM t1 GROUP BY t1.c0,txt ORDER BY t1.c0,txt',txt('D','c','B','a'),[[a,a]]],
 ['SELECT count(*) FROM t1 GROUP BY c0 ORDER BY t1.c0 DESC',[[2n],[1n],[1n]],[[d]]],
 ['SELECT c0,count(*) FROM t1 GROUP BY c0 ORDER BY c0 DESC NULLS LAST LIMIT 1 OFFSET 1',[[-2n,1n]],[[d]]],
 ['SELECT c0,count(*) FROM t1 GROUP BY c0 ORDER BY c0 DESC NULLS FIRST LIMIT 2',[[null,1n],[5n,2n]],[[dn],[d]]],
 [`SELECT c0,count(*) ${child}`,desc,[[d]]],
 [`SELECT c0,count(*) ${child} DESC`,desc,[[d]]],
 [`SELECT c0,count(*) ${child} DESC NULLS FIRST LIMIT 2`,[[null,1n],[5n,2n]],[[d],[dn]]],
 ['SELECT c0,count(*) FROM (SELECT c0,g FROM t1 ORDER BY g DESC LIMIT 4) d GROUP BY c0 ORDER BY c0 DESC',desc,[[d],[d]]],
];

test('grouped ORDER values, KeyInfo and actual producer selection',async()=>{
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);
 try{
  const c=await open('https://fixture.invalid/group-order.db');
  try{for(const [sql,expected,keys] of cases){
   const s=c.prepare(sql).statement;
   try{
    const rows=[];let step;
    while((step=await s.step())==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>s.columnType(i)==='integer'?BigInt(s.column(i)):s.column(i)));
    assert.equal(step,'done',sql);assert.deepEqual(rows,expected,sql);
   }finally{s.finalize();}
   const {ops}=compileSelect(parseSql(sql).statement,graph,db,db.encoding,100,10_000_000,1_000_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
   const sorts=ops.filter(o=>o.code==='SorterOpen');
   assert.deepEqual(sorts.map(o=>o.keyInfo.terms.map(t=>[t.collation,t.desc??false,t.nullsLarge??false])),keys,sql);
   for(const o of sorts)assert.ok(ops.some(x=>x.code==='SorterSort'&&x.p1===o.p1),sql);
  }}finally{c.close();}
 }finally{globalThis.fetch=old;}
});
