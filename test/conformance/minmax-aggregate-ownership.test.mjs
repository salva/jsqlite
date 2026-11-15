import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Pinned native GROUP BY classifier controls: proc-514b4ef64405.
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`scalar min/max preserve argument aggregate ownership ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/cte-module-owner/${encoding}-corrected.sqlite`,import.meta.url));
 const prior=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/minmax-aggregate');}finally{globalThis.fetch=prior;}
 try{
  for(const exclusion of ['', ' EXCLUDE CURRENT ROW']){
   const sql=`SELECT min(rootpage) OVER (ORDER BY rowid ROWS BETWEEN 1 PRECEDING AND CURRENT ROW${exclusion}),max(rootpage) OVER (ORDER BY rowid ROWS BETWEEN 1 PRECEDING AND CURRENT ROW${exclusion}) FROM sqlite_schema ORDER BY rowid`;
   const expected=exclusion?[[null,null],[2n,2n],[3n,3n],[4n,4n],[5n,5n]]:[[2n,2n],[2n,3n],[3n,4n],[4n,5n],[0n,5n]];
   const st=db.prepare(sql).statement;
   try{for(let pass=0;pass<2;pass++){
    const rows=[];while(await st.step()==='row'){
     rows.push([st.column(0),st.column(1)]);
     for(let i=0;i<2;i++)assert.equal(st.columnType(i),st.column(i)===null?'null':'integer');
    }
    assert.deepEqual(rows,expected);st.reset();
   }}finally{st.finalize();}
  }
  // expr.c constant walker/run-once: parameters are constant per entry,
  // not per statement lifetime. Reset/rebinding invalidates Once state.
  for(const expression of ['CASE WHEN ?1 THEN -7 ELSE -9 END','?1 BETWEEN 1 AND 3','?1 IN (1,3,5)']){
   const st=db.prepare(`SELECT abs(${expression})`).statement;
   try{for(const value of [1n,0n]){
    st.bind(1,value);assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');
    assert.equal(st.column(0),expression.startsWith('CASE')?(value===1n?7n:9n):value);
    assert.equal(await st.step(),'done');st.reset();
   }}finally{st.finalize();}
  }
  for(const fn of ['min','max'])for(const expr of [`${fn}(sum(1),0)`,`${fn}(0,${fn}(sum(1),2))`])
   assert.throws(()=>db.prepare(`SELECT 1 GROUP BY ${expr}`),error=>error.message==='aggregate functions are not allowed in the GROUP BY clause');
  for(const fn of ['min','max'])
   assert.throws(()=>db.prepare(`SELECT 1 FROM sqlite_schema ORDER BY ${fn}(sum(1),0)`),error=>error.message==='misuse of aggregate: sum()');
  for(const [expression,message] of [['sum(missing)','no such column: missing'],['sum(1,2)','wrong number of arguments to function sum()'],['unknown(1)','no such function: unknown']])
   assert.throws(()=>db.prepare(`SELECT 1 ORDER BY ${expression}`),error=>error.message===message);
  for(const expression of ['sum(1)','min(sum(1),0)','max(sum(1),0)','min(0,max(sum(1),2))']){
   const st=db.prepare(`SELECT 1 ORDER BY ${expression}`).statement;
   try{assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),1n);assert.equal(await st.step(),'done');}finally{st.finalize();}
  }
  for(const [fn,value] of [['min',1n],['max',2n]]){
   const st=db.prepare(`SELECT ${fn}(2,1) GROUP BY ${fn}(2,1)`).statement;
   try{assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),value);assert.equal(await st.step(),'done');}finally{st.finalize();}
  }
 }finally{db.close();}
});
