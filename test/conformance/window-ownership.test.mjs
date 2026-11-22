import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Pinned public-C observations, SourceID checked by window-ownership-native.py.
const native=JSON.parse(fs.readFileSync(new URL('./window-ownership-native.json',import.meta.url)));
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
test('resolved window key identity and ordinary expression destinations',async()=>{
 for(const encoding of ['utf8','utf16le','utf16be']){
  const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
  const previous=globalThis.fetch;let db;
  try{
   globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/window-ownership');
   for(const {sql,metadata,rows} of native){let statement;
    try{
     statement=db.prepare(sql).statement;assert.ok(statement,sql);
     assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),metadata,sql);
     for(let cycle=0;cycle<3;cycle++){
      if(cycle)statement.reset();const actual=[];
      assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),metadata,sql);
      let state;
      while((state=await statement.step())==='row')actual.push(Array.from({length:statement.columnCount},(_,i)=>({type:statement.columnType(i),value:statement.column(i)===null?null:String(statement.column(i))})));
      assert.equal(state,'done',sql);
      assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),metadata,sql);
      assert.deepEqual(actual,rows,`${encoding}: ${sql}`);
     }
    }finally{statement?.finalize();}
   }
   // Window children retain lazy CASE and first-error/reset/finalize ownership.
   const failing=db.prepare('SELECT a,(SELECT sum(abs(-9223372036854775808)) OVER () FROM t1 b WHERE b.a=t1.a) FROM t1 ORDER BY a').statement;
   try{
    for(let cycle=0;cycle<3;cycle++){
     if(cycle)assert.throws(()=>failing.reset(),{message:'integer overflow'});
     await assert.rejects(()=>failing.step(),{message:'integer overflow'});
    }
   }finally{assert.throws(()=>failing.finalize(),{message:'integer overflow'});}
   const control=db.prepare('SELECT 1').statement;
   try{assert.equal(await control.step(),'row');assert.equal(control.column(0),1n);}finally{control.finalize();}
  }finally{db?.close();globalThis.fetch=previous;}
 }
});

const invariants=JSON.parse(fs.readFileSync(new URL('./window-ownership-invariants.json',import.meta.url)));
for(const encoding of ['utf8','utf16le','utf16be']) test(`retained Window sorter returns its sorted projected values (${encoding})`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const previous=globalThis.fetch;let db;
 try{
  globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/window-ownership');
  for(const {sql,type,ranks,count,desc} of invariants){
   const stmt=db.prepare(sql).statement;
   assert.ok(stmt,sql);
   try{
    const metadata=['k','row_number() OVER (ORDER BY t1.a)'].map(name=>({name,declaredType:null,database:null,table:null,origin:null}));
    const readMetadata=()=>Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i));
    for(let cycle=0;cycle<12;cycle++){
     if(cycle)stmt.reset();
     const context=`${encoding} cycle ${cycle}: ${sql}`;
     assert.deepEqual(readMetadata(),metadata,context);
     const keys=[],seen=[];let state;
     while((state=await stmt.step())==='row'){
      assert.equal(stmt.columnType(0),type,context);
      assert.equal(stmt.columnType(1),'integer',context);
      keys.push(stmt.column(0));seen.push(Number(stmt.column(1)));
     }
     assert.equal(state,'done',context);
     assert.deepEqual(readMetadata(),metadata,context);
     assert.equal(keys.length,count??ranks.length,context);
     assert.ok(new Set(seen).size===seen.length&&seen.every(n=>n>=1&&n<=4),context);
     if(ranks)assert.deepEqual(seen.toSorted(),ranks,context);
     assert.ok(keys.slice(1).every((key,i)=>desc?keys[i]>=key:keys[i]<=key),context);
    }
   }finally{stmt.finalize();}
  }
 }finally{db?.close();globalThis.fetch=previous;}
});

for(const encoding of ['utf8','utf16le','utf16be']) test(`window prepare diagnoses the consuming clauses without publishing a handle (${encoding})`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const previous=globalThis.fetch;let db;
 try{
  globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/window-prepare');
  for(const [sql,message] of [
   ['SELECT lag(x) FILTER (WHERE missing IS true) OVER () FROM (SELECT x AS true,x FROM (SELECT a AS x FROM t1) AS a)','no such column: missing'],
   ['SELECT lag(x) FILTER (WHERE missing IS false) OVER () FROM (SELECT x AS false,x FROM (SELECT a AS x FROM t1) AS a)','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE row_number() OVER ()) OVER () FROM t1','misuse of window function row_number()'],
   ['SELECT lag(a) FILTER (WHERE missing) OVER (ORDER BY rank() OVER ()) FROM t1','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE row_number() OVER ()) OVER (w) FROM t1 WINDOW w AS (ORDER BY a)','misuse of window function row_number()'],
   ['SELECT lag(missing) OVER w FROM t1 WINDOW w AS (ORDER BY other)','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE missing LIKE other) OVER () FROM t1','no such column: other'],
   ['SELECT lag(a) FILTER (WHERE missing NOT LIKE other) OVER () FROM t1','FILTER clause may only be used with aggregate window functions'],
   ['SELECT lag(a) FILTER (WHERE a -> missing) OVER () FROM t1','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE missing IS NULL) OVER () FROM t1','no such column: missing'],
   ['SELECT sum(a) FILTER (WHERE missing IS other) OVER () FROM t1','no such column: other'],
   ['SELECT sum(a) FILTER (WHERE missing IS NOT other) OVER () FROM t1','no such column: other'],
   ['SELECT sum(a) FILTER (WHERE missing IS (other COLLATE nocase)) OVER () FROM t1','no such column: other'],
   ['SELECT sum(a) FILTER (WHERE missing IS (other+1)) OVER () FROM t1','no such column: missing'],
   ['SELECT sum(a) FILTER (WHERE missing+other) OVER () FROM t1','no such column: missing'],
   ['SELECT sum(a) FILTER (WHERE missing IS TRUE) OVER () FROM t1','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE missing IS other) OVER () FROM t1','no such column: other'],
   ['SELECT lag(a) FILTER (WHERE missing+other) OVER () FROM t1','FILTER clause may only be used with aggregate window functions'],
   ['SELECT lag(a) FILTER (WHERE missing IS (true COLLATE binary)) OVER () FROM t1','no such column: missing'],
   ['SELECT lag(a) FILTER (WHERE missing IS a) OVER () FROM t1','FILTER clause may only be used with aggregate window functions'],
  ])assert.throws(()=>db.prepare(sql),{message},sql);
  assert.throws(()=>db.prepare('SELECT q.true FROM (SELECT a AS true FROM t1) AS q'),{message:'no such column: q.true'});
  for(const [sql,name] of [
   ['SELECT a AS true FROM t1 ORDER BY a LIMIT 1','true'],
   ['SELECT q.column1 FROM (SELECT a AS true FROM t1 LIMIT 2) AS q ORDER BY q.column1 LIMIT 1','column1'],
   ['WITH q(false) AS (SELECT a FROM t1 LIMIT 2) SELECT q.column1 FROM q ORDER BY q.column1 LIMIT 1','column1'],
  ]){
   const statement=db.prepare(sql).statement;
   try{
    assert.equal(statement.columnMetadata(0).name,name,sql);
    assert.equal(await statement.step(),'row',sql);
    assert.equal(statement.columnType(0),'integer',sql);
    assert.equal(await statement.step(),'done',sql);
   }finally{statement.finalize();}
  }
  db.prepare('SELECT sum(a) OVER (w RANGE 1 PRECEDING) FROM t1 WINDOW w AS (ORDER BY a)').statement.finalize();
 }finally{
  globalThis.fetch=previous;
  db?.close(); // close() would reject a leaked unfinalized statement.
 }
});
