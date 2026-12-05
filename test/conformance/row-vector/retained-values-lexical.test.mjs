import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../../src/index.ts';

for(const encoding of ['utf8','utf16le','utf16be']){
 test(`retained VALUES expansion precedes lexical binding (${encoding})`,async()=>{
  const image=readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
  const db=await open(`data:application/octet-stream;base64,${image.toString('base64')}`);
  const raw='(VALUES(p.id),(9))', all='(VALUES(p.id),(9) UNION ALL SELECT 1)';
  const probe=(projection,child)=>`SELECT 2 IN (SELECT ${projection} FROM ${child}) AS result FROM pairs p WHERE p.id<=3 ORDER BY p.id`;
  const rejects=(sql,kind,code,message)=>assert.throws(()=>db.prepare(sql),{kind,code,message},sql);
  const missing=(sql,name)=>rejects(sql,'sqlite',1,`no such column: ${name}`);
  const run=async(sql,cycles,binds=[])=>{
   const st=db.prepare(sql).statement;
   try{
    const m=st.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['result',null,null,null,null],sql);
    assert.equal(st.parameterCount,binds[0]?.length??0,sql);
    for(let i=1;i<=st.parameterCount;i++)assert.equal(st.parameterName(i),`?${i}`);
    for(const [i,expected] of cycles.entries()){
     binds[i]?.forEach((value,j)=>st.bind(j+1,value));
     for(const value of expected){
      assert.equal(await st.step(),'row',sql);
      assert.equal(st.columnType(0),'integer',sql);
      assert.equal(st.columnInteger(0),value,sql);
     }
     assert.equal(await st.step(),'done',sql);
     st.reset();
    }
   }finally{st.finalize();}
  };
  try{
   missing(probe('column1',raw),'column1');
   missing('SELECT 1 IN (SELECT column1 FROM (VALUES(p.id),(9) UNION ALL SELECT 1)) AS result FROM pairs AS p','column1');
   missing(probe('missing',raw),'missing');
   missing(probe('v.column1',`${raw} AS v`),'v.column1');
   missing(probe('v.column1',`${all} AS v`),'v.column1');
   // Later raw ELists bind too, but do not determine the FROM names.
   missing(probe('v.id','(VALUES(9),(p.id)) AS v'),'v.id');
   // A valid lexical name is not admission to a correlated compound FROM producer.
   rejects(probe('v.id',`${all} AS v`),'unsupported',null,'correlated retained VALUES producer is not implemented');
   await run(probe('v.id',`${raw} AS v`),[[0n,1n,0n],[0n,1n,0n]]);
   await run(probe('v.column1','(VALUES(9),(p.id)) AS v'),[[0n,1n,0n],[0n,1n,0n]]);
   await run(probe('1',raw),[[0n,0n,0n],[0n,0n,0n]]);
   // In contrast, the containing SELECT may reference the enclosing row.
   await run(probe('p.id','(VALUES(3),(9))'),[[0n,1n,0n],[0n,1n,0n]]);
   await run(probe('v.column1','(VALUES(2),(9)) AS v'),[[1n,1n,1n],[1n,1n,1n]]);
   await run('SELECT (SELECT v.column1 FROM (VALUES(2),(9)) AS v) AS result',[[2n],[2n]]);
   await run('SELECT EXISTS(SELECT v.column1 FROM (VALUES(2),(9)) AS v) AS result',[[1n],[1n]]);
   missing('SELECT EXISTS(SELECT v.column1 FROM (VALUES(p.id),(9)) AS v) AS result FROM pairs p','v.column1');
   rejects('SELECT (SELECT v.id FROM (VALUES(p.id),(9)) AS v) AS result FROM pairs p','unsupported',null,'correlated retained VALUES producer is not implemented');
   // The containing SELECT alias is not visible from inside its FROM child.
   missing('SELECT EXISTS(SELECT v.id FROM (VALUES(v.id),(9)) AS v) AS result FROM pairs p','v.id');
   await run('SELECT ?1 IN (SELECT v.column1 FROM (VALUES(3),(1) UNION ALL SELECT 2 ORDER BY 1 LIMIT ?2 OFFSET ?3) AS v) AS result',[[1n],[0n]],[[2n,1n,1n],[2n,1n,0n]]);
  }finally{db.close();}
 });

 test(`retained VALUES declaration follows the terminal prepared EList (${encoding})`,async()=>{
  const image=readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
  const db=await open(`data:application/octet-stream;base64,${image.toString('base64')}`);
  const attributed=['INTEGER','main','pairs','id'],unattributed=[null,null,null,null];
  const scalar='(SELECT id FROM pairs LIMIT 1)';
  try{
   for(const [child,metadata,rows] of [
    [`VALUES(CAST(1 AS INTEGER)),(${scalar})`,attributed,[1n,1n]],
    [`VALUES(${scalar}),(9)`,unattributed,[1n,9n]],
    [`VALUES(7) UNION ALL SELECT 8 UNION ALL VALUES(${scalar}),(9)`,unattributed,[7n,8n]],
    [`VALUES(7) UNION ALL SELECT ${scalar} ORDER BY 1 LIMIT 2`,attributed,[1n,7n]],
    ['VALUES(3),(1)',unattributed,[3n,1n]],
   ]){
    const sql=`SELECT v.column1 FROM (${child}) v LIMIT ?1`;
    const st=db.prepare(sql).statement;
    try{
     const m=st.columnMetadata(0);
     assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['column1',...metadata],sql);
     assert.equal(st.parameterCount,1);
     assert.equal(st.parameterName(1),'?1');
     for(const count of [2,1]){
      st.bind(1,BigInt(count));
      for(const row of rows.slice(0,count)){
       assert.equal(await st.step(),'row',sql);
       assert.equal(st.columnType(0),'integer',sql);
       assert.equal(st.columnInteger(0),row,sql);
      }
      assert.equal(await st.step(),'done',sql);
      st.reset();
     }
    }finally{st.finalize();}
   }
  }finally{db.close();}
 });
}
