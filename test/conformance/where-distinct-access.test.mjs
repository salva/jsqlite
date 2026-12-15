import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {openFixture} from './public-api-adapter.mjs';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

const ordered = 'SELECT DISTINCT y,x COLLATE NOCASE FROM d';
const descending = 'SELECT DISTINCT x COLLATE NOCASE FROM d';
const forwardCoroutine = `SELECT q.x,a.k FROM (SELECT DISTINCT x COLLATE NOCASE AS x FROM d) q CROSS JOIN a`;
const explicitOrder = 'SELECT DISTINCT x COLLATE NOCASE FROM d ORDER BY 1';
const bounded = `${ordered} LIMIT 2 OFFSET 1`;
const constants = 'SELECT DISTINCT NULL FROM d WHERE payload IS NOT NULL';
const fallback = 'SELECT DISTINCT x FROM d';
const coroutine = 'SELECT v.y,v.x,a.k FROM v CROSS JOIN a';
const keys = [[3n,'beta'],[2n,'Beta'],[1n,'Alpha'],[2n,null]];

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) {
  test(`${encoding} implicit DISTINCT keys, physical proof and coroutine replay`, async t => {
    const bytes=readFileSync(new URL(`../fixtures/where-distinct/${encoding}.db`, import.meta.url));
    assert.equal(bytes.readUInt32BE(56),['UTF-8','UTF-16le','UTF-16be'].indexOf(encoding)+1);
    t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
    const db=await openFixture(new Request('https://fixture.invalid/distinct-access'));
    t.after(()=>db.close());
    const schema=loadSchemaGraph(db), btree=btreeFromConnection(db);
    for (const [sql,index,orderedKeys,rows,width] of [
      [ordered,'ix',true,keys,2],
      [descending,'ix',true,[['beta'],['Alpha'],[null]],1],
      [forwardCoroutine,'ix',true,[['beta'],['Alpha'],[null]].flatMap(key=>[[...key,1n],[...key,2n]]),2],
      [bounded,'ix',true,keys.slice(1,3),2],
      [constants,'ie',true,[[null]],1],
      [fallback,'ix',false,[['beta'],['Beta'],['Alpha'],['alpha'],[null]],1],
      [coroutine,'ix',true,keys.flatMap(key=>[[...key,1n],[...key,2n]]),3],
    ]) {
      const {ops}=compileTableSelect(parseSql(sql).statement,schema,btree,100);
      assert.deepEqual(ops.filter(op=>op.code==='OpenIndex').map(op=>op.physical.index.name),[index],sql);
      assert.equal(ops.some(op=>op.code==='Found'),!orderedKeys,sql);
      if(sql===descending||sql===forwardCoroutine){
        assert.ok(ops.some(op=>op.code==='IndexRewind'),sql);
        assert.ok(!ops.some(op=>op.code==='IndexLast'),sql);
      }
      if(sql===coroutine||sql===forwardCoroutine)assert.ok(ops.some(op=>op.code==='EndCoroutine'));
      if(sql===descending){
        const {ops:orderedOps}=compileTableSelect(parseSql(explicitOrder).statement,schema,btree,100);
        assert.ok(orderedOps.some(op=>op.code==='IndexLast'),explicitOrder);
      }
      if(sql===constants)assert.ok(ops.some(op=>op.code==='OpenRead'),'access needs the table payload');
      const {statement}=db.prepare(sql);
      try {
        if(sql===coroutine)assert.deepEqual([0,1,2].map(i=>statement.columnMetadata(i)),[
          {name:'y',declaredType:'INTEGER',database:'main',table:'d',origin:'y'},
          {name:'x',declaredType:null,database:null,table:null,origin:null},
          {name:'k',declaredType:'INTEGER',database:'main',table:'a',origin:'k'},
        ]);
        if(sql===coroutine){
          assert.equal(await statement.step(),'row');
          assert.deepEqual([0,1,2].map(i=>statement.column(i)),rows[0]);
          statement.reset(); // restart with a live previous key and suspended producer
        }
        for (let pass=0;pass<2;pass++) {
          if(pass)statement.reset();
          const actual=[];
          let rc;
          while((rc=await statement.step())==='row')actual.push(Array.from({length:width},(_,i)=>statement.column(i)));
          assert.equal(rc,'done');
          // No public ORDER BY promise. Keep selected-path order in the
          // physical controls, but compare the unordered fallback as a bag.
          assert.deepEqual(orderedKeys?actual:actual.sort(),orderedKeys?rows:[...rows].sort(),sql);
        }
      } finally {statement.finalize();}
    }
  });
}
