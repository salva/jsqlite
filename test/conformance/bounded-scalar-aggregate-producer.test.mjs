import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixtures=new URL('../fixtures/',import.meta.url);
const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',fixtures)));
// SQLite 3.53.4 expr.c scalar Mem; select.c flattening (9), tag-select-0482.
for(const [i,encoding] of ['utf8','utf16le','utf16be'].entries())test(`bounded retained scalar aggregate (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`generations/${generationId}/generated/subquery-${encoding}.db`,fixtures));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 let tape;
 const finish=SelectProgramBuilder.prototype.finish;
 t.mock.method(SelectProgramBuilder.prototype,'finish',function(){return tape=finish.call(this);});
 const db=await open('https://fixture.invalid/subquery.db');
 const prepare=sql=>{tape=undefined;return db.prepare(sql).statement;};
 const drain=async s=>{
  const rows=[];
  while(await s.step()==='row')rows.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),s.column(i)]));
  return rows;
 };
 const state=s=>{const a=privateAccounting(s);assert.equal(a.openCursors,0);return a.executedOps;};
 const rows=(type,value)=>[[[type,value]]];
 const nil=rows('null',null);
 const retained=(payload,limit)=>`(SELECT ${payload} FROM t1 ORDER BY a DESC LIMIT ${limit})`;
 const scalar=(agg,child,tail='')=>`SELECT (SELECT ${agg} FROM ${child} ${tail}) AS v`;
 try{
  const bounded=prepare(scalar("group_concat(a,'') AS n",retained('a','?1 OFFSET ?2'),'ORDER BY n LIMIT ?3'));
  try{
   const m=bounded.columnMetadata(0);
   assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['v',null,null,null,null]);
   const init=tape.find(op=>op.code==='InitCoroutine');
   assert.ok(init);
   const end=tape.findIndex(op=>op.code==='EndCoroutine'&&op.p1===init.p1);
   assert.ok(init.p3<end&&end<init.p2);
   const body=tape.slice(init.p3,end);
   const publish=body.findIndex(op=>op.code==='Yield'&&op.p1===init.p1);
   assert.ok(publish>=0);
   assert.equal(body[publish+1].code,'DecrJumpZero');
   assert.equal(body[publish+1].p2,end);
   const demand=tape.findIndex((op,pc)=>pc>=init.p2&&op.code==='Yield'&&op.p1===init.p1);
   assert.ok(demand>=init.p2);
   const step=tape.findIndex((op,pc)=>pc>demand&&op.code==='AggStep');
   const final=tape.findIndex((op,pc)=>pc>step&&op.code==='AggFinal');
   assert.ok(step>demand&&final>=tape[demand].p2&&step<tape[demand].p2);
   assert.ok(tape.slice(step+1,tape[demand].p2).some(op=>op.code==='Goto'&&op.p2===demand));
   assert.ok(!tape.some(op=>op.code==='Count'));
   for(const [bindings,expected,consumes,enters] of [
    [[2n,1n,9n],rows('text','53'),true,true],
    [[1n,0n,1n],rows('text','7'),true,true],
    [[0n,0n,1n],nil,false,true],
    [[2n,0n,0n],nil,false,false],
   ]){
    bindings.forEach((v,j)=>bounded.bind(j+1,v));
    assert.deepEqual(await drain(bounded),expected);
    const reached=state(bounded);
    for(const op of ['Yield','EndCoroutine','AggFinal'])assert.equal(reached.includes(op),enters,op);
    for(const op of ['OpenRead','AggStep'])assert.equal(reached.includes(op),consumes,op);
    bounded.reset();
   }
  }finally{bounded.finalize();}
  const throwing='(SELECT CASE WHEN a=3 THEN abs(-9223372036854775808) ELSE a END AS v FROM t1 ORDER BY a LIMIT 2)';
  for(const [aggregate,message,stepped] of [['sum(v)','integer overflow',true],["sum(CASE WHEN v=1 THEN json('not-json') ELSE v END)",'malformed JSON',false]]){
   const s=prepare(scalar(aggregate,throwing));
   try{
    await assert.rejects(s.step(),{code:1,message});
    const reached=state(s);
    assert.ok(reached.includes('Yield'));
    assert.equal(reached.includes('AggStep'),stepped);
    assert.ok(!reached.includes('ResultRow')&&!reached.includes('AggFinal'));
   }finally{assert.throws(()=>s.finalize(),{code:1,message});}
  }
  // where.c:7023–7037: base WHERE false/NULL breaks before the first
  // request, unlike row-dependent or volatile predicates.
  const failing='(SELECT abs(-9223372036854775808) AS x FROM t1 LIMIT 2)';
  for(const predicate of ['0','2=3','0/2=3','NULL','1','x IS NULL','random() IS NULL']){
   const skips=['0','2=3','0/2=3','NULL'].includes(predicate);
   // A referenced child projection prevents native unused-column pruning
   // in the positive controls. Keep the original count(*) witness unchanged.
   const s=prepare(scalar(skips||predicate==='x IS NULL'?'count(*)':'sum(x)',failing,`WHERE ${predicate}`));
   const m=s.columnMetadata(0);
   assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['v',null,null,null,null]);
   try{
    if(skips)assert.deepEqual(await drain(s),rows('integer',0n),predicate);
    else await assert.rejects(s.step(),{code:1,message:'integer overflow'});
    const reached=state(s);
    assert.ok(reached.includes('InitCoroutine'),predicate);
    for(const op of ['Yield','OpenRead','Function'])assert.equal(reached.includes(op),!skips,`${predicate}: ${op}`);
    for(const op of ['AggFinal','ResultRow'])assert.equal(reached.includes(op),skips,`${predicate}: ${op}`);
    assert.ok(!reached.includes('AggStep'),predicate);
   }finally{
    if(skips)s.finalize();
    else assert.throws(()=>s.finalize(),{code:1,message:'integer overflow'});
   }
  }
  // select.c tag-select-0440: requesting rows is not requesting unused slots.
  // The colUsed TOPBIT groups zero-based ordinals 63 and above. Exercise
  // the scalar aggregate, singleton reader and joined source installer.
  const overflow={code:1,message:'integer overflow'};
  const wide=Array.from({length:65},(_,i)=>i===63?'abs(-9223372036854775808) AS unused63':i===64?'s.a AS live64':`s.a AS c${i}`).join(', ');
  const wideChild=(order,joined=false)=>`(SELECT ${wide} FROM t1 AS s${joined?' CROSS JOIN t1 AS p ON p.a=s.a':''} ${order|| (joined?'ORDER BY 1':'')} LIMIT 2)`;
  for(const [route,query,low,finishes] of [
   ['scalar',(slot,order)=>scalar(`sum(${slot})`,wideChild(order)),[4n],['AggStep','AggFinal']],
   ['singleton',(slot,order)=>`SELECT d.${slot} AS v FROM ${wideChild(order,true)} AS d ORDER BY 1`,[1n,3n],[]],
   ['joined',(slot,order)=>`SELECT d.${slot}+0 AS v FROM ${wideChild(order)} AS d CROSS JOIN t1 AS p WHERE p.a=d.c0`,[1n,3n],[]],
  ]){
   for(const [slot,order,fails] of [
    ['live64','',true],['c62','',false],['unused63','',true],
    ['c62','ORDER BY 65',true],['c62','ORDER BY 63',false],
   ]){
    const sql=query(slot,order);
    const label=`${route}: ${slot} ${order}`;
    const s=prepare(sql);
    try{
     assert.equal(s.columnCount,1);
     const m=s.columnMetadata(0);
     const origin=route==='singleton'&&slot!=='unused63'?['INTEGER','main','t1','a']:[null,null,null,null];
     assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['v',...origin],label);
     const init=tape.find(op=>op.code==='InitCoroutine');
     assert.ok(init,label);
     const end=tape.findIndex(op=>op.code==='EndCoroutine'&&op.p1===init.p1);
     const publish=tape.findIndex((op,pc)=>pc>=init.p3&&pc<end&&op.code==='Yield'&&op.p1===init.p1);
     assert.ok(publish>=init.p3,label);
     assert.ok(tape.some((op,pc)=>pc>=init.p2&&op.code==='Yield'&&op.p1===init.p1),label);
     assert.equal(tape.slice(init.p3,publish).some(op=>op.code==='Function'),fails,label);
     for(let cycle=0;cycle<2;cycle++){
      if(fails)await assert.rejects(s.step(),overflow,label);
      else assert.deepEqual(await drain(s),low.map(v=>[['integer',v]]),label);
      const reached=state(s);
      for(const op of ['Yield','OpenRead'])assert.ok(reached.includes(op),`${label}: ${op}`);
      for(const op of [...finishes,'ResultRow'])assert.equal(reached.includes(op),!fails,`${label}: ${op}`);
      assert.equal(reached.includes('Function'),fails,label);
      if(cycle===0){
       if(fails)assert.throws(()=>s.reset(),overflow,label);
       else s.reset();
      }
     }
    }finally{
     if(fails)assert.throws(()=>s.finalize(),overflow,label);
     else s.finalize();
    }
   }
  }
  // Tag-select-0230: an outer sort makes the unbounded child's ORDER
  // irrelevant. Omit before flattening and before the retained-result mask.
  const ordinary=(slot,order,limit='2',join='')=>`SELECT d.${slot} AS v FROM (SELECT ${wide} FROM t1 AS s ORDER BY ${order}) d ${join} ORDER BY 1 LIMIT ${limit}`;
  const later=(slot,order,join)=>`SELECT d.${slot} AS v FROM t1 AS p ${join} (SELECT ${wide} FROM t1 AS s ORDER BY ${order}) d ON p.a=d.c0 ORDER BY 1 LIMIT 2`;
  for(const query of [ordinary,(slot,order)=>ordinary(slot,order,'2','CROSS JOIN t1 AS p ON p.a=d.c0'),
   (slot,order)=>later(slot,order,'CROSS JOIN'),(slot,order)=>later(slot,order,'LEFT JOIN')])
  for(const [slot,order] of [['live64','1'],['c62','1'],['c62','65'],['unused63','1']]){
   const s=prepare(query(slot,order));
   const fails=slot==='unused63';
   try{
    const m=s.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],fails?['v',null,null,null,null]:['v','INTEGER','main','t1','a']);
    if(fails)await assert.rejects(s.step(),overflow);
    else assert.deepEqual(await drain(s),[1n,3n].map(v=>[['integer',v]]));
    const reached=state(s);
    assert.ok(reached.includes('OpenRead'));
    assert.ok(!tape.some(op=>op.code==='InitCoroutine'));
    assert.equal(reached.includes('Function'),fails);
    assert.equal(reached.includes('ResultRow'),!fails);
   }finally{
    if(fails)assert.throws(()=>s.finalize(),overflow);
    else s.finalize();
   }
  }
  // A predicate on the transferred child belongs to LEFT match processing.
  // The computed projection must not run on the synthetic NULL row.
  for(const [child,on,expected,bounded] of [
   ['SELECT a, 17 AS v FROM t1 WHERE a=1 ORDER BY 2','p.a=d.a',[[1n,17n],[3n,null]],false],
   ['SELECT a, CAST(a AS TEXT) COLLATE NOCASE AS v FROM t1 WHERE a=1 ORDER BY 2','p.a=d.a',[[1n,'1'],[3n,null]],false],
   ['SELECT a, 17 AS v FROM t1 ORDER BY a DESC LIMIT 1','p.a=d.a',[[1n,null],[3n,null]],true],
  ]){
   const s=prepare(`SELECT p.a AS a,d.v AS v FROM t1 AS p LEFT JOIN (${child}) AS d ON ${on} ORDER BY p.a LIMIT 2`);
   try{
    const metadata=[0,1].map(i=>{const m=s.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];});
    assert.deepEqual(metadata,[['a','INTEGER','main','t1','a'],['v',null,null,null,null]]);
    for(let i=0;i<2;i++){
     assert.deepEqual(await drain(s),expected.map(row=>row.map(v=>[v===null?'null':typeof v==='string'?'text':'integer',v])));
     const reached=state(s);
     for(const op of ['NullRow','OpenRead','ResultRow'])assert.ok(reached.includes(op),op);
     assert.equal(reached.includes('IfNullRow'),!bounded);
     assert.equal(reached.includes('Gosub'),bounded);
     if(i===0)s.reset();
    }
   }finally{s.finalize();}
  }
  // NATURAL keys belong to the derived exports on either side of the join.
  const keys=[1n,3n,5n,7n];
  for(const [sql,exportName,expected,retainedOp] of [
   ['SELECT l.a,d.a FROM t1 l NATURAL LEFT JOIN (SELECT a FROM t1 WHERE a<5 ORDER BY a) d ORDER BY l.a','a',[[1n,1n],[3n,3n],[5n,null],[7n,null]],'OpenEphemeral'],
   ['SELECT l.a,d.a FROM t1 l NATURAL JOIN (SELECT a FROM t1 ORDER BY a) d ORDER BY l.a,d.a','a',keys.map(a=>[a,a]),'Yield'],
   ['SELECT l.a,d.b FROM t1 l NATURAL LEFT JOIN (SELECT a AS b FROM t1 ORDER BY a) d ORDER BY l.a,d.b','b',keys.map(a=>[a,null]),'OpenEphemeral'],
   ['SELECT d.a,l.a FROM (SELECT a FROM t1 ORDER BY a) d NATURAL LEFT JOIN t1 l ORDER BY d.a,l.a','a',keys.map(a=>[a,a]),'Yield'],
  ]){
   const s=prepare(sql);
   try{
    assert.deepEqual([0,1].map(i=>{const m=s.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];}),
     [['a','INTEGER','main','t1','a'],[exportName,'INTEGER','main','t1','a']]);
    assert.deepEqual(await drain(s),expected.map(row=>row.map(v=>[v===null?'null':'integer',v])));
    assert.ok(state(s).includes(retainedOp),sql);
   }finally{s.finalize();}
  }
  // A later explicit USING must also compare against the original left export.
  const usingPrefix=prepare('SELECT d.k,l.a FROM (SELECT b AS k, b AS a FROM t1 ORDER BY a) d CROSS JOIN t1 l USING(a) ORDER BY d.k,l.a');
  try{
   assert.deepEqual([0,1].map(i=>{const m=usingPrefix.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];}),
    [['k','INTEGER','main','t1','b'],['a','INTEGER','main','t1','a']]);
   assert.deepEqual(await drain(usingPrefix),[]);
   assert.ok(state(usingPrefix).includes('Yield'));
  }finally{usingPrefix.finalize();}
  for(const order of ['66','missing_column','no_such_function(a)']){
   assert.throws(()=>prepare(ordinary('live64',order)),{code:1},order);
  }
  for(const order of [':omitted','?']){
   const s=prepare(ordinary('live64',order,'?'));
   try{
    for(const limit of [2n,0n,1n]){
     s.bind(1,8n);s.bind(2,limit);
     assert.deepEqual(await drain(s),[1n,3n].slice(0,Number(limit)).map(v=>[['integer',v]]));
     assert.equal(state(s).includes('OpenRead'),limit!==0n);
     s.reset();
    }
   }finally{s.finalize();}
  }
  for(const [payload,tail,count] of [
   ['abs(-9223372036854775808) AS x','WHERE 1',2n],
   ['abs(-9223372036854775808) AS x','WHERE random() IS NULL',0n],
   ['abs(-9223372036854775808) AS x, a','WHERE a>1',1n],
  ]){
   const s=prepare(scalar('count(*)',`(SELECT ${payload} FROM t1 LIMIT 2)`,tail));
   try{
    const m=s.columnMetadata(0);
    assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['v',null,null,null,null]);
    assert.deepEqual(await drain(s),rows('integer',count));
    const reached=state(s);
    for(const op of ['Yield','OpenRead','AggFinal','ResultRow'])assert.ok(reached.includes(op),op);
    assert.equal(reached.includes('AggStep'),count!==0n);
    if(count!==0n)assert.ok(!reached.includes('Function'));
   }finally{s.finalize();}
  }
  for(const child of [
   '(SELECT abs(-9223372036854775808) AS x FROM t1 ORDER BY 1 LIMIT 2)',
   '(SELECT DISTINCT abs(-9223372036854775808) AS x FROM t1 LIMIT 2)',
  ]){
   const s=prepare(scalar('count(*)',child));
   try{
    await assert.rejects(s.step(),{code:1,message:'integer overflow'});
    const reached=state(s);
    assert.ok(reached.includes('Yield')&&reached.includes('Function'));
    assert.ok(!reached.includes('ResultRow'));
   }finally{assert.throws(()=>s.finalize(),{code:1,message:'integer overflow'});}
  }
  const unusedBinding=prepare(scalar('count(*)','(SELECT :unused AS x FROM t1 LIMIT ?2)','WHERE ?3'));
  try{
   for(const gate of [1n,0n,1n]){
    unusedBinding.bind(1,'ignored');unusedBinding.bind(2,2n);unusedBinding.bind(3,gate);
    assert.deepEqual(await drain(unusedBinding),rows('integer',gate*2n));
    assert.equal(state(unusedBinding).includes('Yield'),gate===1n);
    unusedBinding.reset();
   }
  }finally{unusedBinding.finalize();}
  assert.throws(()=>prepare(scalar('count(*)','(SELECT no_such_function(a) FROM t1 LIMIT 2)')),{code:1,message:/no such function/});
  const rebound=prepare(scalar('count(*)',retained('a','2'),'WHERE a>? AND ?'));
  try{
   for(const [threshold,gate,expected] of [[5n,0n,0n],[5n,1n,1n],[1n,null,0n],[1n,1n,2n]]){
    rebound.bind(1,threshold);rebound.bind(2,gate);
    assert.deepEqual(await drain(rebound),rows('integer',expected));
    assert.equal(state(rebound).includes('Yield'),gate===1n);
    rebound.reset();
   }
  }finally{rebound.finalize();}
  for(const sql of [scalar('count(*)',failing,'WHERE 2=3 AND missing_column'),scalar('count(*)','(SELECT missing_column FROM t1 LIMIT 2)','WHERE 0')]){
   assert.throws(()=>{const s=prepare(sql);s.finalize();},{code:1},sql);
  }
  const child=retained('a','2');
  for(const [sql,expected,demand] of [
   [scalar('count(*)',failing,'WHERE 2=3 GROUP BY x'),nil,false],
   [`SELECT a, (SELECT count(*) FROM ${child} AS i WHERE o.a>3 AND i.a>5) AS v FROM t1 AS o ORDER BY a`,[1n,3n,5n,7n].map(a=>[['integer',a],['integer',a>3n?1n:0n]]),true],
   [scalar('sum(v)',throwing,'LIMIT 0'),nil,false],
   [scalar('sum(a)',child,'LIMIT 1 OFFSET 1'),nil,true],
   [scalar("group_concat(a,'' ORDER BY a)",child),rows('text','57'),true],
   [scalar('sum(DISTINCT b) FILTER (WHERE a>5)',retained('a,b','2')),rows('integer',8n),true],
   [`SELECT EXISTS(SELECT sum(a) FROM ${child}) AS v`,rows('integer',1n),true],
   [`SELECT 12 IN (SELECT sum(a) FROM ${child}) AS v`,rows('integer',1n),true],
   [`SELECT a, (SELECT sum(i.a)+o.a FROM ${child} AS i) AS v FROM t1 o ORDER BY a`,[1n,3n,5n,7n].map(a=>[['integer',a],['integer',12n+a]]),true],
   [`SELECT sum(a) AS v FROM ${child}`,rows('integer',12n),true],
   ['WITH i AS MATERIALIZED (SELECT a FROM t1 ORDER BY a DESC LIMIT 2) SELECT sum(a) AS v FROM i',rows('integer',12n),false],
  ]){
   const s=prepare(sql);
   try{assert.deepEqual(await drain(s),expected,sql);assert.equal(state(s).includes('Yield'),demand,sql);}finally{s.finalize();}
  }
 }finally{db.close();}
});
