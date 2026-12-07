import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {EphemeralTableCursor} from '../../src/internal/private-state.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {privateAccounting} from './public-api-adapter.mjs';
import {assertRowidTableFill} from './rowid-table-fill-control.mjs';

const fixtures=new URL('../fixtures/',import.meta.url);
const {generationId}=JSON.parse(readFileSync(new URL('CURRENT.json',fixtures)));

// SQLite 3.53.4 select.c 0488/0484 and where.c materialized reader entry.
// Public API execution, with test-only probes on the existing table cursor.
for(const [i,encoding] of ['utf8','utf16le','utf16be'].entries())test(`explicit MATERIALIZED aggregate input (${encoding})`,async t=>{
 const bytes=readFileSync(new URL(`generations/${generationId}/generated/subquery-${encoding}.db`,fixtures));
 assert.equal(bytes.readUInt32BE(56),i+1);
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 const events=[];
 for(const name of ['insert','first','duplicate','field']){
  const method=EphemeralTableCursor.prototype[name];
  t.mock.method(EphemeralTableCursor.prototype,name,function(...args){events.push([name,this]);return method.apply(this,args);});
 }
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
 const clean=s=>assert.equal(privateAccounting(s).openCursors,0);
 const integer=n=>['integer',n];
 const explicit='WITH cx(x) AS MATERIALIZED';
 const overflow='SELECT CASE WHEN a=7 THEN abs(-9223372036854775808) ELSE a END FROM t1';
 const cases=[
  [`${explicit} (SELECT a FROM t1) SELECT count(*) FROM cx`,[[integer(4n)]],4],
  [`${explicit} (SELECT a FROM t1 ORDER BY a DESC) SELECT group_concat(x,'') FROM cx`,[[['text','7531']]],4],
  [`${explicit} (SELECT a FROM t1) SELECT sum(x) FROM cx WHERE x>1`,[[integer(15n)]],4],
  [`${explicit} (SELECT a FROM t1 WHERE 0) SELECT count(*) FROM cx`,[[integer(0n)]],0],
  [`${explicit} (${overflow}) SELECT sum(x) FROM cx LIMIT 0`,[],null],
  [`${explicit} (${overflow}) SELECT sum(x) FROM cx WHERE 0`,[[['null',null]]],null],
 ];
 try{
  for(const [sql,rows,count] of cases){
   events.length=0;
   const s=prepare(sql);
   try{
    const open=tape.findIndex(op=>op.code==='OpenEphemeral'&&op.tableColumns===1);
    const entry=open-1,once=tape[entry],cursor=tape[open]?.p1;
    assert.equal(once?.code,'Once',sql);
    assert.equal(tape[once.p2].code,'Return');
    assertRowidTableFill(tape,open,once.p2,1);
    const reader=tape.findIndex(op=>op.code==='Rewind'&&op.p1===cursor);
    assert.equal(tape[reader-1]?.code,'Gosub');
    assert.equal(tape[reader-1].p2,entry);
    assert.ok(!tape.some(op=>op.code==='InitCoroutine'||op.code==='Count'));
    assert.deepEqual(await drain(s),rows,sql);
    if(count===null)assert.deepEqual(events,[],sql);
    else{
     assert.equal(events.slice(0,count).filter(([name])=>name==='insert').length,count,sql);
     assert.equal(events[count][0],'first',sql);
     assert.equal(events.filter(([name])=>name==='insert').length,count,sql);
     assert.ok(events.every(([,handle])=>handle===events[0][1]),sql);
    }
    clean(s);
   }finally{s.finalize();}
  }
  for(const consumer of ["sum(CASE WHEN x=1 THEN json('not-json') ELSE x END) FROM cx",'sum(x) FROM cx WHERE x=1']){
   events.length=0;
   const s=prepare(`${explicit} (${overflow}) SELECT ${consumer}`);
   try{
    await assert.rejects(s.step(),{code:1,message:'integer overflow'});
    assert.deepEqual(events.map(([name])=>name),['insert','insert','insert']);
    assert.ok(!privateAccounting(s).executedOps.includes('AggStep'));
    clean(s);
   }finally{assert.throws(()=>s.finalize(),{code:1,message:'integer overflow'});}
  }
  events.length=0;
  const reused=prepare(`${explicit} (SELECT a FROM t1 ORDER BY a DESC LIMIT 2) SELECT sum(a.x+b.x) FROM cx a CROSS JOIN cx b`);
  try{
   assert.deepEqual(await drain(reused),[[integer(48n)]]);
   assert.deepEqual(events.slice(0,3).map(([name])=>name),['insert','insert','first']);
   assert.equal(events.filter(([name])=>name==='insert').length,2);
   assert.ok(events.some(([name])=>name==='duplicate'));
   const original=events[0][1];
   assert.ok(events.filter(([name])=>name==='insert'||name==='duplicate').every(([,cursor])=>cursor===original));
   assert.ok(events.some(([name,cursor])=>name==='first'&&cursor!==original));
   clean(reused);
  }finally{reused.finalize();}
  const bound=prepare(`${explicit} (SELECT a FROM t1 ORDER BY a DESC LIMIT ?2 OFFSET ?1) SELECT x AS k,sum(x) AS n FROM cx GROUP BY x ORDER BY k DESC LIMIT ?3 OFFSET ?4`);
  try{
   const m=bound.columnMetadata(0);
   assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['k','INTEGER','main','t1','a']);
   for(const [bindings,rows,count] of [
    [[1n,3n,1n,1n],[[integer(3n),integer(3n)]],3],
    [[0n,2n,2n,0n],[[integer(7n),integer(7n)],[integer(5n),integer(5n)]],2],
   ]){
    events.length=0;
    bindings.forEach((v,j)=>bound.bind(j+1,v));
    assert.deepEqual(await drain(bound),rows);
    assert.equal(events.filter(([name])=>name==='insert').length,count);
    clean(bound);
    bound.reset();
   }
  }finally{bound.finalize();}
  const enclosed=prepare(`SELECT * FROM (${explicit} (SELECT a FROM t1) SELECT sum(x) AS s FROM cx LIMIT 1)`);
  try{assert.deepEqual(await drain(enclosed),[[integer(16n)]]);clean(enclosed);}finally{enclosed.finalize();}
  events.length=0;
  const reentered=prepare(`SELECT outer_t.a, (${explicit} (SELECT a FROM t1) SELECT sum(x)+outer_t.a FROM cx) AS n FROM t1 AS outer_t ORDER BY outer_t.a`);
  try{
   assert.deepEqual(await drain(reentered),[1n,3n,5n,7n].map(a=>[integer(a),integer(16n+a)]));
   assert.deepEqual(events.slice(0,5).map(([name])=>name),['insert','insert','insert','insert','first']);
   assert.equal(events.filter(([name])=>name==='insert').length,4);
   assert.equal(events.filter(([name])=>name==='first').length,4);
   assert.ok(events.every(([,handle])=>handle===events[0][1]));
   clean(reentered);
  }finally{reentered.finalize();}
  for(const from of ["WITH cx AS (SELECT a FROM t1 ORDER BY a DESC) SELECT group_concat(a,'') FROM cx","WITH cx AS NOT MATERIALIZED (SELECT a FROM t1 ORDER BY a DESC) SELECT group_concat(a,'') FROM cx","SELECT group_concat(a,'') FROM (SELECT a FROM t1 ORDER BY a DESC)"]){
   events.length=0;
   const s=prepare(from);
   try{assert.deepEqual(await drain(s),[[['text','7531']]]);assert.ok(privateAccounting(s).executedOps.includes('Yield'));assert.deepEqual(events,[]);clean(s);}finally{s.finalize();}
  }
 }finally{db.close();}
});
