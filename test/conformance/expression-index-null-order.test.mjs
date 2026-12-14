import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import {openFixture} from './public-api-adapter.mjs';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {planWhere,resolvedWhereOrder,ROWID_NEEDED} from '../../src/internal/where-plan.ts';

// Pinned 3.53.4 where.c:5426, wherecode.c Case 4. For ASC/DESC physical
// direction respectively, native ASC NULLS LAST uses SeekGT/SeekLT and
// native DESC NULLS FIRST uses SeekLE/SeekGE, followed by an edge restart.
const rows={mixed:[['[0]','[1]',null,null],[null,null,'[1]','[0]']],
 onlynull:[[null,null],[null,null]],onlyvalue:[['[0]','[1]'],['[1]','[0]']],empty:[[],[]]};
const jsonArray=value=>value==null?'[null]':`[${value}]`;
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`${encoding}: explicit NULL partition ORDER`,async()=>{
 const bytes=readFileSync(new URL(`./fixtures/expression-index-null-order-${encoding}.db`,import.meta.url));
 const server=http.createServer((_,res)=>{res.writeHead(200,{'Content-Type':'application/vnd.sqlite3','Content-Length':bytes.length});res.end(bytes);});
 await new Promise((ok,err)=>server.listen(0,'127.0.0.1',ok).once('error',err));
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  const graph=loadSchemaGraph(db);
  for(const [table,ordered] of Object.entries(rows))for(const physicalDesc of [false,true])for(const nullFirst of [false,true]){
   const from=`FROM ${table} INDEXED BY ${table}_${physicalDesc?'desc':'asc'}`;
   const order=`ORDER BY json(a) ${nullFirst?'DESC NULLS FIRST':'ASC NULLS LAST'}`;
   const reverse=physicalDesc!==nullFirst;
   const expected=ordered[Number(nullFirst)],scalar=jsonArray(expected[1]);
   const cases=[
    [`SELECT a ${from} ${order}`,expected,1],
    [`SELECT a ${from} ${order} LIMIT 2 OFFSET 1`,expected.slice(1,3),1],
    [`SELECT json_array((SELECT json(a) ${from} ${order} LIMIT 1 OFFSET 1))`,[scalar],1],
    [`SELECT json_array((SELECT json(a) ${from} WHERE ${table}.id>=o.id ${order} LIMIT 1 OFFSET 1)) FROM o`,[scalar,table==='mixed'?'[[1]]':'[null]'],1],
   ];
   if(table==='mixed'){
    // R9: the rowid tail is physically ASC even on the DESC expression index.
    const suffix=`${order}, id ${reverse?'DESC':'ASC'}`,offset=nullFirst?2:0;
    const nullIds=reverse?[3n,1n]:[1n,3n];
    const ids=nullFirst?[...nullIds,4n,2n]:[2n,4n,...nullIds];
    cases.push(
     [`SELECT id ${from} ${suffix}`,ids,2],
     [`SELECT json_array((SELECT json(a) ${from} ${suffix} LIMIT 1 OFFSET ${offset}))`,[nullFirst?'[[1]]':'[[0]]'],2],
     [`SELECT json_array((SELECT json(a) ${from} WHERE mixed.id>=o.id ${suffix} LIMIT 1 OFFSET ${offset})) FROM o ORDER BY o.id`,nullFirst?['[[1]]','[[0]]']:['[[0]]','[[0]]'],2],
    );
   }
   for(const [sql,expectedRows,terms] of cases){
    const parsed=parseSql(sql).statement;
    const {ops}=compileTableSelect(parsed,graph,btreeFromConnection(db),100);
    const source=graph.findTable(table),physical=source.indexes.find(i=>i.name===`${table}_${physicalDesc?'desc':'asc'}`).physical;
    const indexes=ops.filter(op=>op.code==='OpenIndex');
    assert.equal(indexes.length,1,sql);
    const [opened]=indexes;
    assert.equal(opened.p1,physical.index.rootPage,sql);
    assert.equal(opened.physical,physical,sql);
    assert.ok(!ops.some(op=>op.code.startsWith('Sorter')),sql);
    const scan=ops.filter(op=>op.p1===opened.p2&&/^Index(?:Seek|Range|Last|Rewind|Next|Prev)/.test(op.code));
    assert.deepEqual(scan.map(op=>op.code),['IndexSeekPrefix',reverse?'IndexLast':'IndexRewind','IndexRangeEnd',reverse?'IndexPrev':'IndexNext'],sql);
    assert.equal(scan[0].keyInfo,physical.keyInfo,sql);
    assert.equal(scan[0].strict,!nullFirst,sql);
    assert.equal(scan[0].reverse,reverse,sql);
    assert.equal(scan[2].field,0,sql);
    assert.equal(ops[scan[3].p2].code,'IfPos',sql);
    const restart=ops[scan[0].p2];
    assert.equal(restart.code,'IfPos',sql);
    assert.equal(restart.p2,ops.indexOf(scan[1]),sql);
    assert.equal(restart.p3,1,sql);
    assert.equal(scan[2].p2,scan[0].p2,sql);
    if(sql.startsWith('SELECT a ')||sql.startsWith('SELECT id ')){
     const resolved=expandAndResolveSelect(parsed,graph);
     const path=(emits)=>planWhere(resolved,{neededColumns:[new Set([...source.columns,ROWID_NEEDED])],orderBy:resolvedWhereOrder(resolved,emits)}).path;
     assert.equal(path(false).orderTermsSatisfied,0,sql);
     const selected=path(true);
     assert.equal(selected.orderTermsSatisfied,terms,sql);
     assert.deepEqual(selected.loops[0].capability.nullPartition,{field:0,nullFirst,reverse},sql);
    }
    const stmt=db.prepare(sql).statement;
    try{for(let run=0;run<2;run++){
     const actual=[];
     while(await stmt.step()==='row')actual.push(stmt.column(0));
     assert.deepEqual(actual,expectedRows,`${sql}; run ${run}`);
     stmt.reset();
    }}finally{stmt.finalize();}
   }
  }
  for(const sql of [
   'SELECT a FROM mixed INDEXED BY mixed_asc ORDER BY json(a) COLLATE NOCASE ASC NULLS LAST',
   'SELECT a FROM mixed INDEXED BY mixed_asc ORDER BY json(a) ASC NULLS LAST, id DESC',
   'SELECT a FROM mixed INDEXED BY mixed_asc ORDER BY json(a) ASC NULLS LAST, +id ASC',
   'SELECT a FROM mixed INDEXED BY mixed_asc ORDER BY json(a) ASC NULLS LAST, id ASC NULLS LAST',
   "SELECT a FROM mixed INDEXED BY mixed_asc WHERE json(a)>'' ORDER BY json(a) ASC NULLS LAST",
  ]){
   const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
   assert.ok(ops.some(op=>op.code==='SorterData'),sql);
  }
 }finally{if(db)await db.close();await new Promise(ok=>server.close(ok));}
});
