import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import {openFixture,privateAccounting} from './public-api-adapter.mjs';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {SorterCursor} from '../../src/internal/private-state.ts';

// Pinned 3.53.4 EXPLAIN: true-order lanes use MakeRecord / IdxInsert and
// Sort / Column on the same ephemeral cursor. The other lanes scan the
// selected index, with a seek and edge restart for explicit NULL placement.
const scalarMeta={name:'v',declaredType:null,database:null,table:null,origin:null};
const idMeta={name:'id',declaredType:'INTEGER',database:'main',table:'o',origin:'id'};
const encodings=['UTF-8','UTF-16le','UTF-16be'];
for(const encoding of encodings)for(const family of ['j','mixed'])test(`${encoding}: ${family} ORDER record vs live value`,async()=>{
 const index=family==='j'?'j_json':'mixed_asc';
 const bytes=readFileSync(new URL(`./fixtures/expression-index-${family==='j'?'order':'null-order'}-${encoding}.db`,import.meta.url));
 const server=http.createServer((_,res)=>{res.writeHead(200,{'Content-Type':'application/vnd.sqlite3','Content-Length':bytes.length});res.end(bytes);});
 await new Promise((ok,err)=>server.listen(0,'127.0.0.1',ok).once('error',err));
 let db;
 const insert=SorterCursor.prototype.insertBounded, admitted=SorterCursor.prototype.insertAdmitted, data=SorterCursor.prototype.data;
 let writes=[],reads=[];
 SorterCursor.prototype.insertBounded=function(key,payload,...args){writes.push([this,payload[0].subtypeValue()]);return insert.call(this,key,payload,...args);};
 SorterCursor.prototype.insertAdmitted=function(key,payload,...args){writes.push([this,payload[0].subtypeValue()]);return admitted.call(this,key,payload,...args);};
 SorterCursor.prototype.data=function(){const payload=data.call(this);reads.push([this,payload[0].subtypeValue()]);return payload;};
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  const graph=loadSchemaGraph(db), physical=graph.findTable(family).indexes.find(i=>i.name===index).physical;
  // Both R9 suffix witnesses exercise the same live-value and selected-slot
  // assertions as the single-term partition, including the linked re-entry.
  for(const linked of [false,true])for(const path of family==='j'?['sort','consume']:['sort','consume','partition','suffix-desc','suffix-asc']){
   const order=path==='sort'?(family==='j'?'id ASC':'id DESC'):path==='consume'?'json(a) DESC':path==='suffix-asc'?'json(a) ASC NULLS LAST, id ASC':`json(a) DESC NULLS FIRST${path==='suffix-desc'?', id DESC':''}`;
   const offset=path==='partition'||path==='suffix-desc'?2:0;
   const sql=`SELECT ${linked?'o.id,':''}json_array((SELECT json(a) FROM ${family} INDEXED BY ${index}${linked?` WHERE ${family}.id>=o.id`:''} ORDER BY ${order} LIMIT 1 OFFSET ${offset})) AS v${linked?' FROM o ORDER BY o.id':''}`;
   const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
   const opened=ops.filter(op=>op.code==='OpenIndex');
   assert.equal(opened.length,1,sql);
   assert.equal(opened[0].physical,physical,sql);
   assert.equal(opened[0].p1,family==='j'?3:4,sql);
   const movement=ops.filter(op=>op.p1===opened[0].p2&&/^Index(?:Seek|Range|Last|Rewind|Next|Prev)/.test(op.code)).map(op=>op.code);
   assert.deepEqual(movement,path==='sort'?['IndexRewind','IndexNext']:path==='consume'?['IndexLast','IndexPrev']:path==='suffix-asc'?['IndexSeekPrefix','IndexRewind','IndexRangeEnd','IndexNext']:['IndexSeekPrefix','IndexLast','IndexRangeEnd','IndexPrev'],sql);
   const sorts=ops.filter(op=>op.code.startsWith('Sorter'));
   if(path==='sort'){
    const [open]=sorts.filter(op=>op.code==='SorterOpen');
    assert.ok(open?.orderRecord,sql);
    assert.ok(sorts.every(op=>op.p1===open.p1),sql);
    for(const code of ['SorterInsert','SorterSort','SorterData'])assert.ok(sorts.some(op=>op.code===code),sql);
    assert.equal(ops[ops.findIndex(op=>op.code==='SorterData')-1].code,'IfPos',sql);
    // A linked owned scan closes before yielding; the standalone path may
    // instead leave statement-owned cleanup to Halt/reset.
    if(linked)assert.ok(ops.some(op=>op.code==='PrivateCursorClose'&&op.p1===open.p1),sql);
   }else assert.deepEqual(sorts,[],sql);
   const values=path==='suffix-asc'?(linked?[0,0]:[0]):linked?(family==='j'||path==='partition'||path==='suffix-desc'?[1,0]:[1,1]):[1];
   const expected=values.map((n,i)=>[...(linked?[['integer',BigInt(i+1)]]:[]),['text',path==='sort'?`["[${n}]"]`:`[[${n}]]`]]);
   const stmt=db.prepare(sql).statement;
   const metadata=()=>Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i));
   const row=()=>Array.from({length:stmt.columnCount},(_,i)=>[stmt.columnType(i),stmt.column(i)]);
   try{
    // Reset from a suspended row as well as running to DONE twice.
    assert.equal(await stmt.step(),'row',sql);assert.deepEqual(row(),expected[0],sql);stmt.reset();
    for(let i=0;i<2;i++){
     writes=[];reads=[];
     assert.deepEqual(metadata(),linked?[idMeta,scalarMeta]:[scalarMeta],sql);
     for(const want of expected){assert.equal(await stmt.step(),'row',sql);assert.deepEqual(row(),want,sql);}
     assert.equal(await stmt.step(),'done',sql);
     if(path==='sort'){
      assert.ok(writes.length>=expected.length&&writes.some(([,sub])=>sub===74)&&writes.every(([,sub])=>sub===74||sub===0),sql);
      assert.equal(reads.length,expected.length,sql);
      assert.ok(reads.every(([cursor,sub])=>sub===0&&writes.some(([owner])=>owner===cursor)),sql);
     }else {assert.deepEqual(writes,[],sql);assert.deepEqual(reads,[],sql);}
     stmt.reset();
    }
   }finally{stmt.finalize();}
  }
  // Terminal ORDER belongs to the merge. Only its physical leaf can decide
  // whether to stage records, and the singleton must never enter a sorter.
  for(const [suffix,move,text] of [
   ['COLLATE nocase DESC LIMIT 1 OFFSET 1',['IndexRewind','IndexNext'],family==='j'?['["[1]"]','["[0]"]']:['["[1]"]','["[1]"]']],
   ['COLLATE nocase LIMIT 1',['IndexRewind','IndexNext'],family==='j'?['["[0]"]','["[0]"]']:['[null]','[null]']],
   ['DESC LIMIT 1',['IndexLast','IndexPrev'],['[[9]]','[[9]]']],
   ...(family==='mixed'?[['DESC NULLS FIRST LIMIT 1',['IndexSeekPrefix','IndexLast','IndexPrev'],['[null]','[null]']]]:[]),
  ]){
   const sql=`SELECT o.id,json_array((SELECT json(a) FROM ${family} INDEXED BY ${index} WHERE ${family}.id>=o.id UNION ALL SELECT json('[9]') ORDER BY 1 ${suffix})) AS v FROM o ORDER BY o.id`;
   const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
   const indexes=ops.filter(op=>op.code==='OpenIndex');
   assert.equal(indexes.length,1,sql);assert.equal(indexes[0].physical,physical,sql);
   assert.deepEqual(ops.filter(op=>op.p1===indexes[0].p2&&/^Index(?:Seek|Last|Rewind|Next|Prev)/.test(op.code)).map(op=>op.code),move,sql);
   const sorts=ops.filter(op=>op.code.startsWith('Sorter')), staged=move[0]==='IndexRewind';
   if(staged){
    assert.ok(ops.some(op=>op.code==='Column'&&op.p3===indexes[0].p2&&op.p1===0),sql);
    const opens=sorts.filter(op=>op.code==='SorterOpen');assert.equal(opens.length,1,sql);
    assert.ok(opens[0].orderRecord&&sorts.every(op=>op.p1===opens[0].p1),sql);
    for(const code of ['SorterInsert','SorterSort','SorterData'])assert.ok(sorts.some(op=>op.code===code),sql);
    const admit=sorts.find(op=>op.code==='SorterAdmit');
    assert.ok(admit?.capacity&&sorts.find(op=>op.code==='SorterInsert').admittedSlot===admit.slot,sql);
   }else assert.deepEqual(sorts,[],sql);
   const stmt=db.prepare(sql).statement;
   const checkRow=async i=>{
    assert.equal(await stmt.step(),'row',sql);
    assert.deepEqual(Array.from({length:2},(_,j)=>[stmt.columnType(j),stmt.column(j)]),[['integer',BigInt(i+1)],['text',text[i]]],sql);
    const accounting=privateAccounting(stmt);
    assert.equal(accounting.openCursors,1,sql);
    // Live expression/result registers remain charged at suspension, but no
    // arm store or scan may survive the scalar merge's common exit.
    assert.equal(accounting.ownedBytes,accounting.memBytes,sql);
   };
   try{
    await checkRow(0);stmt.reset();
    for(let i=0;i<2;i++){
     writes=[];reads=[];
     assert.deepEqual([stmt.columnMetadata(0),stmt.columnMetadata(1)],[idMeta,scalarMeta],sql);
     await checkRow(0);await checkRow(1);assert.equal(await stmt.step(),'done',sql);
     assert.equal(privateAccounting(stmt).openCursors,0,sql);
     if(staged){
      // The physical first arm packs its already-plain indexed expression.
      // The separate scalar sort above still proves live-to-record subtype loss.
      assert.ok(writes.length&&reads.length>=2,sql);
      assert.ok(writes.every(([,s])=>s===0),sql);
      assert.ok(reads.every(([cursor,s])=>s===0&&writes.some(([owner])=>owner===cursor)),sql);
     }
     else {assert.deepEqual(writes,[],sql);assert.deepEqual(reads,[],sql);}
     stmt.reset();
    }
   }finally{stmt.finalize();}
  }
  // Public compound Output also binds terminal ORDER to the physical leaf.
  // Its visible text does not reveal whether the leaf reloaded a record.
  for(const [suffix,move,value] of [
   ['COLLATE nocase DESC',['IndexRewind','IndexNext'],'[1]'],
   ['DESC',['IndexLast','IndexPrev'],'[1]'],
   ...(family==='mixed'?[['DESC NULLS FIRST',['IndexSeekPrefix','IndexLast','IndexPrev'],null]]:[]),
  ]){
   const sql=`SELECT json(a) FROM ${family} INDEXED BY ${index} UNION ALL SELECT json('[9]') ORDER BY 1 ${suffix} LIMIT 1 OFFSET 1`;
   const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
   const [opened]=ops.filter(op=>op.code==='OpenIndex');
   assert.equal(opened.physical,physical,sql);
   assert.deepEqual(ops.filter(op=>op.p1===opened.p2&&/^Index(?:Seek|Last|Rewind|Next|Prev)/.test(op.code)).map(op=>op.code),move,sql);
   const sorts=ops.filter(op=>op.code.startsWith('Sorter')), staged=move[0]==='IndexRewind';
   assert.equal(sorts.filter(op=>op.code==='SorterOpen').length,Number(staged),sql);
   if(staged){
    assert.ok(ops.some(op=>op.code==='Column'&&op.p3===opened.p2&&op.p1===0),sql);
    assert.ok(sorts[0].orderRecord&&sorts.every(op=>op.p1===sorts[0].p1),sql);
   }
   else assert.deepEqual(sorts,[],sql);
   const stmt=db.prepare(sql).statement;
   try{
    for(let i=0;i<2;i++){
     writes=[];reads=[];
     assert.deepEqual(stmt.columnMetadata(0),{...scalarMeta,name:'json(a)'},sql);
     assert.equal(await stmt.step(),'row',sql);
     assert.equal(stmt.columnType(0),value===null?'null':'text',sql);
     assert.equal(stmt.column(0),value,sql);
     assert.equal(await stmt.step(),'done',sql);
     assert.equal(privateAccounting(stmt).openCursors,0,sql);
     if(staged){
      assert.ok(writes.length&&writes.every(([,s])=>s===0)&&reads.length,sql);
      assert.ok(reads.every(([cursor,s])=>s===0&&writes.some(([owner])=>owner===cursor)),sql);
     }
     else assert.deepEqual([writes,reads],[[],[]],sql);
     stmt.reset();
    }
   }finally{stmt.finalize();}
  }
  if(family==='j'){
   // Native visits id=2 first in j_json, admits it, and rejects id=1
   // before loading its invalid result-only JSON. Reverse the comparison
   // and the later malformed candidate is admitted and must fail.
   for(const [input,direction,fails] of [['x0','DESC',false],['0x','ASC',true]]){
    const expr=`json(substr('${input}',id,1))`;
    const sql=`SELECT ${expr} AS v,id FROM j INDEXED BY j_json UNION ALL SELECT ${expr},id FROM j INDEXED BY j_json WHERE id<0 ORDER BY 2 ${direction} LIMIT 1`;
    const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
    const at=ops.findIndex(op=>op.code==='SorterAdmit');
    const insert=ops.findIndex(op=>op.code==='SorterInsert');
    assert.ok(at>=0&&insert>at&&ops[at].jump>insert,sql);
    assert.ok(ops.slice(at+1,insert).some(op=>op.code==='Function'),sql);
    const stmt=db.prepare(sql).statement;
    try{
     for(let i=0;i<2;i++){
      if(fails)await assert.rejects(stmt.step(),{code:1,message:'malformed JSON'});
      else{
       assert.equal(await stmt.step(),'row',sql);
       assert.deepEqual([stmt.columnType(0),stmt.column(0),stmt.columnType(1),stmt.column(1)],['text','0','integer',2n],sql);
       assert.equal(await stmt.step(),'done',sql);
      }
      assert.equal(privateAccounting(stmt).openCursors,0,sql);
      if(fails)assert.throws(()=>stmt.reset(),{code:1,message:'malformed JSON'});
      else stmt.reset();
     }
    }finally{stmt.finalize();}
   }
  }
 }finally{
  SorterCursor.prototype.insertBounded=insert;SorterCursor.prototype.insertAdmitted=admitted;SorterCursor.prototype.data=data;
  if(db)await db.close();await new Promise(ok=>server.close(ok));
 }
});
