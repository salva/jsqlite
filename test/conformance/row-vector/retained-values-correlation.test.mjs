import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../../src/index.ts';
import {loadSchemaGraph} from '../../../src/internal/schema.ts';
import {parseSql} from '../../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../../src/internal/resolve.ts';
import {analyzeWhere} from '../../../src/internal/where-plan.ts';

for(const encoding of ['utf8','utf16le','utf16be']){
 test(`positioned retained VALUES restarts the correlated IN Set (${encoding})`,async()=>{
  const image=readFileSync(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`,import.meta.url));
  const url=`data:application/octet-stream;base64,${image.toString('base64')}`;
  const db=await open(url);
  const rhs='SELECT v.id FROM (VALUES(p.id),(9)) AS v';
  const probe=(rhs,lhs='?1')=>`SELECT ${lhs} IN (${rhs}) AS result FROM pairs p WHERE p.id<=3 ORDER BY p.id`;
  const run=async(sql,cycles,binds=[])=>{
   const st=db.prepare(sql).statement;
   try{
    const m=st.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['result',null,null,null,null]);
    assert.equal(st.parameterCount,binds.length?1:0);
    if(binds.length)assert.equal(st.parameterName(1),'?1');
    for(const [i,expected] of cycles.entries()){
     if(binds.length)st.bind(1,binds[i]);
     for(const value of expected){assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.columnInteger(0),value);}
     assert.equal(await st.step(),'done');st.reset();
    }
   }finally{st.finalize();}
  };
  const hits=[0n,1n,0n],misses=[0n,0n,0n];
  try{
   await run(probe(rhs),[hits,[1n,0n,0n]],[2n,1n]);
   await run(probe(rhs+' ORDER BY v.id LIMIT 1','2'),[hits,hits]);
   await run(probe(rhs.replace('(9)','(abs(-9223372036854775808))')+' LIMIT 0','2'),[misses,misses]);
   await run(probe(rhs,"'2'"),[hits,hits]);
   await run(probe("SELECT v.column1 FROM (VALUES(CASE WHEN p.id=2 THEN 'A' ELSE 'b' END),('z')) AS v","'a' COLLATE NOCASE"),[hits,hits]);
   await run(probe(rhs,'2').replace('2 IN','(SELECT 2 IN').replace(' AS result',') AS result'),[hits,hits]);
   const bad=db.prepare(probe(rhs.replace('(9)','(abs(-9223372036854775808))'),'2')).statement;
   try{for(let i=0;i<2;i++){
    let original;
    await assert.rejects(bad.step(),e=>{original=e;return e.code===1&&e.extendedCode===1&&e.message==='integer overflow'});
    assert.throws(()=>bad.reset(),e=>e===original);
   }}finally{bad.finalize();}
   for(const sql of [probe(rhs.replace('(9)','(9) UNION ALL SELECT 1 ORDER BY 1'),'2'),probe(rhs+', pairs q','2')])
    assert.throws(()=>db.prepare(sql),{kind:'unsupported',message:'correlated retained VALUES producer is not implemented'});
   // The dependency can be in a later row; terminal metadata alone is also
   // insufficient when the dependency is in the first row. Keep the planner's
   // readiness mask distinct from the variable-SELECT flag.
   const schema=loadSchemaGraph(db);
   for(const child of [rhs,rhs.replace('v.id','v.column1').replace('(p.id),(9)','(9),(p.id)')]){
    const sql=`SELECT q.id FROM pairs p LEFT JOIN pairs q ON q.id IN (${child}) WHERE p.id<=3 ORDER BY p.id,q.id`;
    const plan=expandAndResolveSelect(parseSql(sql).statement,schema);
    const terms=analyzeWhere(plan).clause.terms;
    const term=terms.find(t=>t.origin.kind==='join-on'&&t.inSelectRhs);
    assert.ok(term?.inSelectRhs?.correlated);
    assert.equal(term.inSelectRhs.prereq,1n);
    assert.equal(term.prereqRight,1n);
    const st=db.prepare(sql).statement;
    try{for(let i=0;i<2;i++){
     const rows=[];while(await st.step()==='row')rows.push(st.columnInteger(0));
     assert.deepEqual(rows,[1n,2n,3n]);st.reset();
    }}finally{st.finalize();}
   }
  }finally{db.close();}
  const limited=await open(url,{limits:{maxPrivateEntries:1}});
  try{
   const st=limited.prepare(probe(rhs.replace('(9)','(coalesce(?1,p.id))'),'2')).statement;
   try{
    st.bind(1,1n);assert.equal(await st.step(),'row');assert.equal(st.columnInteger(0),0n);
    let original;
    await assert.rejects(st.step(),e=>{original=e;return e.kind==='limit'&&e.message==='private index entry limit'});
    assert.throws(()=>st.reset(),e=>e===original);
    st.bind(1,null);
    for(let i=0;i<2;i++){
     const rows=[];while(await st.step()==='row')rows.push(st.columnInteger(0));
     assert.deepEqual(rows,hits);st.reset();
    }
   }finally{st.finalize();}
  }finally{limited.close();}
 });
}

// q's indexed equality consumes the Set as a loop, rather than via InSet.
// A stale Set would revisit earlier q keys. p.b also forces the positioned
// WITHOUT ROWID reader to supply a column not mentioned by the outer EList.
test('selected indexed IN rebuilds retained VALUES for each WITHOUT ROWID outer row',async()=>{
 const image=readFileSync(new URL('../../fixtures/wr-wherei-expanded.db',import.meta.url));
 const db=await open(`data:application/octet-stream;base64,${image.toString('base64')}`);
 try{
  const sql="SELECT p.a,q.a FROM t1 p CROSS JOIN t2 q INDEXED BY i3 WHERE q.b IN (SELECT v.b FROM (VALUES(p.b),('z')) v) ORDER BY p.a";
  const st=db.prepare(sql).statement;
  try{
   assert.equal(st.parameterCount,0);
   for(let i=0;i<2;i++){
    const rows=[];
    while(await st.step()==='row'){
     assert.equal(st.columnType(0),'integer');assert.equal(st.columnType(1),'text');
     rows.push([st.column(0),st.column(1)]);
    }
    assert.deepEqual(rows,[[1n,'i'],[2n,'ii'],[3n,'iii'],[4n,'iv']]);
    st.reset();
   }
  }finally{st.finalize();}
 }finally{db.close();}
});
