import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../../src/index.ts';

for(const encoding of ['utf8','utf16le','utf16be']){
 test(`positioned retained VALUES delivers to scalar Mem (${encoding})`,async()=>{
  const image=readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
  const db=await open(`data:application/octet-stream;base64,${image.toString('base64')}`,{limits:{maxPrivateEntries:1}});
  const source='FROM (VALUES(p.id),(9)) AS v';
  const rhs=`SELECT v.id ${source}`;
  const outer='FROM pairs p WHERE p.id<=3 ORDER BY p.id';
  const probe=(child,from=outer)=>`SELECT (${child}) AS result ${from}`;
  const overflow='abs(-9223372036854775808)';
  const later=`SELECT v.id FROM (VALUES(p.id),(${overflow})) v`;
  const run=async(sql,expected,bindings=[[],[]])=>{
   const st=db.prepare(sql).statement;
   try{
    const m=st.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['result',null,null,null,null],sql);
    assert.deepEqual(Array.from({length:st.parameterCount},(_,i)=>st.parameterName(i+1)),bindings[0].map((_,i)=>`?${i+1}`));
    for(const [cycle,binds] of bindings.entries()){
     binds.forEach((value,i)=>st.bind(i+1,value));
     for(const value of expected[cycle]??expected[0]){
      assert.equal(await st.step(),'row',sql);
      assert.equal(st.columnType(0),value===null?'null':typeof value==='string'?'text':'integer',sql);
      assert.equal(st.column(0),value,sql);
     }
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   }finally{st.finalize();}
  };
  try{
   const varying=[1n,2n,3n], empty=[null,null,null];
   await run(probe(rhs),[varying]);
   await run(probe(rhs+' WHERE v.id=p.id AND p.id<>2'),[[1n,null,3n]]);
   await run(probe("SELECT CASE v.id WHEN 1 THEN 'α' WHEN 3 THEN 'γ' END "+source),[['α',null,'γ']]);
   await run(probe('SELECT v.column1 FROM (VALUES(CASE WHEN p.id=2 THEN NULL ELSE p.id END),(9)) v'),[[1n,null,3n]]);
   await run(probe(rhs+' LIMIT ?1 OFFSET ?2'),[[9n,9n,9n],empty,varying,empty],[[9n,1n],[-5n,2n],[-5n,-1n],[0n,1n]]);
   await run(probe(later+' LIMIT 0'),[empty]);
   await run(probe(later),[varying]);
   await run(probe(`SELECT abs(CASE WHEN v.id=p.id THEN -9223372036854775808 ELSE v.id END) ${source} LIMIT 8 OFFSET 1`),[[9n,9n,9n]]);
   await run(probe(rhs,'FROM pairs p JOIN pairs q ON q.id=p.id WHERE p.id<=3 ORDER BY p.id'),[varying]);
   await run(`SELECT +q.id AS result FROM pairs p LEFT JOIN pairs q ON q.id=(${rhs}) WHERE p.id<=3 ORDER BY p.id`,[varying]);
   await run(probe(`SELECT (${rhs})`),[varying]);
   await run(probe('SELECT 9'),[[9n,9n,9n]]);
   for(const [sql,col] of [[probe(`SELECT v.column1 ${source} LIMIT 0`),'v.column1'],[probe('SELECT v.id FROM (VALUES(v.id),(9)) v'),'v.id']]){
    assert.throws(()=>db.prepare(sql),{kind:'sqlite',code:1,extendedCode:1,message:`no such column: ${col}`});
   }
   for(const sql of [probe(rhs+' ORDER BY v.id'),probe(rhs.replace('SELECT','SELECT DISTINCT')),probe(rhs.replace('(9)','(9) UNION ALL SELECT 1 ORDER BY 1')),probe(rhs+', pairs q'),`SELECT EXISTS(${rhs}) AS result ${outer}`]){
    assert.throws(()=>db.prepare(sql),{kind:'unsupported',message:'correlated retained VALUES producer is not implemented'});
   }
   const st=db.prepare(probe(later+' LIMIT 8 OFFSET ?1')).statement;
   try{
    for(let i=0;i<2;i++){
     st.bind(1,1n);
     let original;
     await assert.rejects(st.step(),e=>{original=e;return e.code===1&&e.extendedCode===1&&e.message==='integer overflow';});
     assert.throws(()=>st.reset(),e=>e===original);
     st.bind(1,0n);
     for(const value of varying){assert.equal(await st.step(),'row');assert.equal(st.columnInteger(0),value);}
     assert.equal(await st.step(),'done');st.reset();
    }
   }finally{st.finalize();}
  }finally{db.close();}
 });
}
