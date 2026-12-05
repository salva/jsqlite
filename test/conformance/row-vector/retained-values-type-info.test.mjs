import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../../src/index.ts';

for(const encoding of ['utf8','utf16le','utf16be']){
 test(`retained VALUES type-info follows name binding before destination admission (${encoding})`,async()=>{
  const image=readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
  const db=await open(`data:application/octet-stream;base64,${image.toString('base64')}`);
  const missing=(sql,name)=>assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,extendedCode:257,message:`no such collation sequence: ${name}`},sql);
  const column=(sql,name)=>assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,message:`no such column: ${name}`},sql);
  const fenced=sql=>assert.throws(()=>db.prepare(sql),{kind:'unsupported',code:null,message:'correlated retained VALUES producer is not implemented'},sql);
  const select=(expr,tail='')=>`SELECT ${expr} AS result${tail} FROM pairs p WHERE p.id<=3 ORDER BY p.id`;
  const inQuery=(rows,projection,bound)=>`2 IN (SELECT ${projection} FROM (VALUES${rows}) AS v${bound})`;
  const bad='(p.id COLLATE missing_collation),(9)';
  try{
   for(const bound of ['',' LIMIT 0']){
    const expr=inQuery(bad,'v.id',bound);
    missing(select(expr),'missing_collation');
    column(select(inQuery(bad,'v.column1',bound)),'v.column1');
    column(select(expr,', missing_outer'),'missing_outer');
    column(`SELECT ${expr} FROM pairs p WHERE missing_outer`,'missing_outer');
    missing(select(inQuery('(2 COLLATE missing_collation),(9)','v.column1',bound)),'missing_collation');
    for(const rows of ['(p.id COLLATE BINARY),(9)','(p.id COLLATE BINARY),(9 COLLATE missing_collation)','(p.id COLLATE BINARY),(9),(8 COLLATE missing_collation)','((p.id COLLATE missing_collation) COLLATE BINARY),(9)']){
     const st=db.prepare(select(inQuery(rows,'v.id',bound))).statement;
     try{
      for(const value of bound?[0n,0n,0n]:[0n,1n,0n]){
       assert.equal(await st.step(),'row');
       assert.equal(st.columnInteger(0),value);
      }
      assert.equal(await st.step(),'done');
     }finally{st.finalize();}
    }
    missing(select(inQuery('(p.id COLLATE BINARY),(9 COLLATE missing_collation),(8)','v.id',bound)),'missing_collation');
    missing(select(inQuery(bad,'v.id, v.id',bound)),'missing_collation');
    missing(select(`(SELECT v.id FROM (VALUES${bad}) AS v${bound})`),'missing_collation');
    missing(select(`EXISTS(SELECT v.id FROM (VALUES${bad}) AS v${bound})`),'missing_collation');
    missing(select(inQuery(`${bad} UNION ALL SELECT 1`,'v.id',bound)),'missing_collation');
    missing(select(`${inQuery('(p.id COLLATE one),(9)','v.id',bound)}, ${inQuery('(p.id COLLATE two),(9)','v.id',bound)}`),'two');
    for(const rows of ['(2 COLLATE missing_collation)','(2 COLLATE missing_collation),(9)']){
     missing(`SELECT v.column1 FROM (VALUES${rows}) AS v${bound}`,'missing_collation');
     column(`SELECT v.nope FROM (VALUES${rows}) AS v${bound}`,'v.nope');
    }
   }
   // A compound RHS with multiple prepared spans owns a generated FROM
   // source. Neither an unwrapped RHS nor a packed write payload owns it.
   for(const bound of ['',' LIMIT 0']){
    const rhs=(rows,left='(1)',projection='v.column1')=>inQuery(`${left} UNION ALL ${rows}`,projection,bound);
    const wrapped=rhs(`VALUES${bad}`);
    missing(select(wrapped),'missing_collation');
    column(select(wrapped,', missing_outer'),'missing_outer');
    column(select(rhs(`VALUES${bad}`,'(1)','v.missing_inner')),'v.missing_inner');
    missing(select(rhs(`VALUES${bad}`,'(1 COLLATE missing_prior),(8)')),'missing_prior');
    fenced(select(rhs('VALUES(p.id COLLATE BINARY),(9)')));
    fenced(select(rhs('VALUES(p.id COLLATE missing_collation)')));
    fenced(select(inQuery('(1),(9) UNION ALL SELECT p.id COLLATE missing_collation','v.column1',bound)));
    missing(select(rhs('VALUES(1 COLLATE missing_collation),(2)','(p.id),(abs(9))','v.id')),'missing_collation');
    fenced(select(rhs('VALUES(1),(2 COLLATE missing_collation)','(p.id),(abs(9))','v.id')));
    missing(`SELECT v.column1 FROM (VALUES(1) UNION ALL VALUES((SELECT id FROM pairs LIMIT 1) COLLATE missing_collation),(9)) AS v${bound}`,'missing_collation');
   }
   // The finite Output caller prebuilds its retained descriptor. A leaf
   // must not finish type info before the containing SELECT binds names.
   const from='FROM (VALUES((SELECT v.column1 FROM (VALUES(2 COLLATE unknown),(9)) AS v)),(9)) d';
   column(`SELECT missing_outer ${from}`,'missing_outer');
   missing(`SELECT d.column1 ${from}`,'unknown');
   const st=db.prepare('SELECT 42 AS recovery').statement;
   try{
    for(let i=0;i<2;i++){
     assert.equal(await st.step(),'row');
     assert.equal(st.columnType(0),'integer');
     assert.equal(st.column(0),42n);
     assert.equal(await st.step(),'done');
     st.reset();
    }
   }finally{st.finalize();}
  }finally{db.close();}
 });
}
