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
const wrapped='SELECT txt COLLATE BINARY AS label,count(*) FROM t1';
const nestedRows=txt('a','B','c','D');
const wrapperCases=[
 [`${wrapped} GROUP BY 1 COLLATE NOCASE ORDER BY txt COLLATE NOCASE`,true],
 [`${wrapped} GROUP BY label COLLATE NOCASE ORDER BY txt COLLATE NOCASE`,true],
 [`${wrapped} GROUP BY txt COLLATE NOCASE ORDER BY label COLLATE NOCASE`,true],
 [`${wrapped} GROUP BY txt COLLATE NOCASE ORDER BY 1 COLLATE BINARY COLLATE NOCASE`,true],
 [`${wrapped} GROUP BY 1 COLLATE NOCASE ORDER BY 1 COLLATE nocase`,false],
 [`${wrapped} GROUP BY label COLLATE NOCASE ORDER BY label COLLATE nocase`,false],
];
const callerCases=[
 ['SELECT g,min(txt),min(txt COLLATE BINARY) FROM t1 GROUP BY g ORDER BY g',[[1n,'B','B'],[2n,'D','D']],[[a]],2],
 ['SELECT g,min(txt COLLATE BINARY),min(t1.txt COLLATE binary) FROM t1 GROUP BY g ORDER BY g',[[1n,'B','B'],[2n,'D','D']],[[a]],1],
 ['SELECT g,min(txt COLLATE BINARY) AS m FROM t1 GROUP BY g ORDER BY min(txt)',[[1n,'B'],[2n,'D']],[[a],[a]],2],
 ['SELECT g,min(txt COLLATE BINARY) AS m FROM t1 GROUP BY g ORDER BY min(t1.txt COLLATE binary)',[[1n,'B'],[2n,'D']],[[a],[a]],1],
];
const retainedComparator='SELECT label,count(*) FROM (SELECT txt AS label FROM t1 ORDER BY 1 COLLATE NOCASE LIMIT 4) d GROUP BY label ORDER BY label';
const retainedPrefixCases=[
 [retainedComparator,nestedRows,[[n]]],
 [`${retainedComparator} COLLATE BINARY LIMIT 2 OFFSET 1`,txt('D','a'),[[n],[a]]],
 ['SELECT DISTINCT count(*) AS n FROM (SELECT txt AS label FROM t1 ORDER BY 1 COLLATE NOCASE LIMIT 4) d GROUP BY label ORDER BY label',[[1n]],[[n]]],
 ['SELECT a,count(*) FROM (SELECT txt AS a,t1.txt AS b FROM t1 ORDER BY t1.txt LIMIT 4) d GROUP BY a ORDER BY a',txt('B','D','a','c'),[[a],[a]]],
 ['SELECT b,count(*) FROM (SELECT txt AS a,t1.txt AS b FROM t1 ORDER BY t1.txt LIMIT 4) d GROUP BY b ORDER BY b',txt('B','D','a','c'),[[a]]],
 ['SELECT label,count(*) FROM (SELECT txt COLLATE BINARY AS label FROM t1 ORDER BY t1.txt COLLATE binary LIMIT 4) d GROUP BY label COLLATE BINARY ORDER BY label COLLATE BINARY',txt('B','D','a','c'),[[a],[a]]],
];
const cases=[
 ...retainedPrefixCases,
 ...callerCases,
 ...wrapperCases.map(([sql,finalSort])=>[sql,nestedRows,finalSort?[[n],[n]]:[[n]]]),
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
 ['SELECT label,count(*) FROM (SELECT txt COLLATE BINARY AS label FROM t1 ORDER BY txt LIMIT 4) d GROUP BY label ORDER BY label',txt('B','D','a','c'),[[a],[a]]],
 ['SELECT label,count(*) FROM (SELECT txt COLLATE BINARY AS label FROM t1 ORDER BY t1.txt COLLATE binary LIMIT 4) d GROUP BY label ORDER BY label',txt('B','D','a','c'),[[a]]],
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
   if(sql===retainedPrefixCases[3][0]||sql===retainedPrefixCases[4][0]){
    const childInsert=ops.find(o=>o.code==='SorterInsert'&&o.p1===sorts[0].p1);
    const key=ops.find(o=>o.code==='Copy'&&o.p2===childInsert.keyStart);
    assert.equal(key?.p1,childInsert.payload+1,'child ORDER uses the last matching original result slot (b)');
    const insertPc=ops.indexOf(childInsert);
    assert.ok(ops.slice(0,insertPc).some(o=>o.code==='Column'&&o.p2===childInsert.payload+1),'ORDER demand keeps b populated even for GROUP a');
    const drainPc=ops.findIndex(o=>o.code==='SorterData'&&o.p1===sorts[0].p1);
    const yieldPc=ops.findIndex((o,i)=>i>drainPc&&o.code==='Yield');
    assert.ok(ops.slice(drainPc+1,yieldPc).some(o=>o.code==='Copy'&&o.p1===childInsert.payload+1),'b is emitted before coroutine yield');
    assert.equal(ops[yieldPc+1].code,'DecrJumpZero','child debits LIMIT after yield');
   }
   assert.deepEqual(sorts.map(o=>o.keyInfo.terms.map(t=>[t.collation,t.desc??false,t.nullsLarge??false])),keys,sql);
   for(const o of sorts){
    assert.ok(ops.some(x=>x.code==='SorterInsert'&&x.p1===o.p1),sql);
    assert.ok(ops.some(x=>x.code==='SorterSort'&&x.p1===o.p1),sql);
   }
   if(sql===retainedComparator){
    const pcs=code=>ops.flatMap((o,i)=>o.code===code?[i]:[]);
    const [compare]=pcs('CompareGroup'),finalized=pcs('AggFinal'),published=pcs('ResultRow');
    assert.deepEqual(ops[compare].keyInfo.terms.map(t=>t.collation),['binary'],sql);
    assert.equal(finalized.length,2,sql);assert.equal(published.length,2,sql);
    assert.ok(pcs('SorterSort')[0]<compare&&compare<finalized[0]&&finalized[0]<published[0]&&published[0]<finalized[1]&&finalized[1]<published[1],sql);
   }
   const caller=callerCases.find(([text])=>text===sql);
   if(caller){
    const steps=ops.filter(o=>o.code==='AggStep');
    assert.equal(steps.length,caller[3],sql);
    if(sorts.length===2){
     const inserts=ops.flatMap((o,i)=>o.code==='SorterInsert'&&o.p1===sorts[0].p1?[i]:[]);
     assert.equal(inserts.length,2,sql);
     for(const i of inserts){
      const copy=ops[i-1];
      assert.equal(copy.code,'Copy',sql);assert.equal(copy.p2,ops[i].keyStart,sql);
      if(steps.length===1)assert.equal(copy.p1,ops[i].payload+1,sql);
      else assert.ok(ops[i-2].code==='Copy'&&ops[i-2].p1===steps[1].p2&&ops[i-2].p2===copy.p1,sql);
     }
    }
   }
   const wrapperCase=wrapperCases.find(([text])=>text===sql);
   if(wrapperCase){
    assert.deepEqual(ops.filter(o=>o.code==='CompareGroup').map(o=>o.keyInfo.terms[0].collation),['nocase'],sql);
    const finalized=ops.flatMap((o,i)=>o.code==='AggFinal'?[i]:[]);
    assert.equal(finalized.length,2,sql);
    const rows=ops.flatMap((o,i)=>o.code==='ResultRow'?[i]:[]);
    if(wrapperCase[1]){
     const final=sorts[0].p1;
     const inserts=ops.flatMap((o,i)=>o.code==='SorterInsert'&&o.p1===final?[i]:[]);
     const drain=ops.findIndex(o=>o.code==='SorterSort'&&o.p1===final);
     assert.equal(inserts.length,2,sql);
     assert.ok(finalized[0]<inserts[0]&&inserts[0]<finalized[1]&&finalized[1]<inserts[1]&&inserts[1]<drain,sql);
     assert.equal(rows.length,1,sql);assert.ok(drain<rows[0],sql);
    }else{
     assert.equal(rows.length,2,sql);
     assert.ok(finalized[0]<rows[0]&&rows[0]<finalized[1]&&finalized[1]<rows[1],sql);
    }
   }
  }}finally{c.close();}
 }finally{globalThis.fetch=old;}
});
