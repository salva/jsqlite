import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';

// Original CF05 D0/D1 fixture, not a replacement database. The enclosing
// physical correlated control catches child cursor zero clobbering its caller.
const queries = [
 // F1: ORDER-only scalar keys retain linked positioned source identity.
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a) DESC',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t WHERE t.a>0 ORDER BY (SELECT t.a) DESC',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT (SELECT t.a)) DESC',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a+1)*-1',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY t.a DESC',
 'SELECT a FROM t1 ORDER BY (SELECT t1.a) DESC',
 'SELECT a FROM t1 ORDER BY (SELECT (SELECT t1.a+1))*-1',
 'SELECT a FROM t1 ORDER BY (SELECT t1.a WHERE 0), a DESC',
 'SELECT (SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a+outer_t.a) DESC) FROM t1 outer_t',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a WHERE 0), t.a DESC',
 'SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t1.a FROM t1 ORDER BY a DESC LIMIT 1 OFFSET 1)+t.a DESC',
 'SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 2) t ORDER BY 1',
 'SELECT a FROM (SELECT a FROM t1 LIMIT 2) t ORDER BY 1',
 'SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t ORDER BY 1',
 'SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 2) t WHERE t.a>1',
 'SELECT t.a, t.a+1 FROM (SELECT a FROM t1 LIMIT 3) t WHERE t.a>1 ORDER BY 2 DESC, 1 LIMIT 1 OFFSET 1',
 'SELECT (SELECT t.a) FROM (SELECT a FROM t1 LIMIT 0) t ORDER BY 1 DESC',
 'SELECT t.a FROM (SELECT a FROM t1 WHERE a>1 ORDER BY a DESC LIMIT 2) t WHERE t.a<7 ORDER BY 1',
 'SELECT (SELECT t.a+outer_t.a FROM (SELECT a FROM t1 LIMIT 2) t LIMIT 1 OFFSET 1) FROM t1 outer_t',
 'SELECT (SELECT t.a FROM (SELECT a FROM t1 LIMIT 0) t) FROM t1 outer_t',
 'SELECT (SELECT (SELECT t.a)) FROM t1 t',
 'SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 2) t',
 'SELECT a FROM (SELECT a FROM t1 LIMIT 2) t',
 'SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t',
 'SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 0) t',
 'SELECT (SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t LIMIT 1 OFFSET 1)',
 'SELECT (SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t LIMIT 1 OFFSET 2)',
 'SELECT (SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t LIMIT 0)',
 'SELECT (SELECT (SELECT (SELECT t.a)) FROM (SELECT a FROM t1 LIMIT 2) t)',
 'SELECT (SELECT t.a+1 FROM (SELECT a FROM t1 LIMIT 2) t) FROM t1 outer_t',
 'SELECT (SELECT t.a+outer_t.a FROM (SELECT a FROM t1 LIMIT 2) t) FROM t1 outer_t',
];
const fixtures = [
 ['utf8','8bd51f684d531f99f7869ea5d9dd3d1f99488c24887055137f2dfe8f399a873c'],
 ['utf16le','0306bf9b00c44a780b34334ed9cf800f252df989fdc95a87b89ff6ad416aed45'],
 ['utf16be','c505412f30f61df28a9a7f3a52d53a107b9b11497216c6d6c3ab6c490836dad2'],
];
for (const [encoding, hash] of fixtures) test(`CF05 retained expression consumer ${encoding}`, {timeout:80000}, async()=>{
 const url=new URL(`../fixtures/generations/g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0/generated/subquery-${encoding}.db`,import.meta.url);
 const bytes=readFileSync(url);
 assert.equal(createHash('sha256').update(bytes).digest('hex'),hash);
 assert.ok(process.env.SQLF_NATIVE_LIBRARY,'explicit pinned SQLite 3.53.4 library required');
 const oracle=spawnSync('python3',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(queries.map(sql=>({file:fileURLToPath(url),sql}))),encoding:'utf8',timeout:80000,maxBuffer:4*1024*1024});
 assert.equal(oracle.status,0,oracle.stderr||String(oracle.error));
 const expected=JSON.parse(oracle.stdout),oldFetch=globalThis.fetch;let db;
 try{
  globalThis.fetch=async()=>new Response(bytes);
  db=await open('https://fixture.invalid/cf05.db');
  globalThis.fetch=oldFetch;
  for(const [index,sql] of queries.entries()){
   const statement=db.prepare(sql).statement;
   try{
    const metadata=Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i));
    const rows=async()=>{const result=[];while(await statement.step()==='row')result.push(Array.from({length:statement.columnCount},(_,i)=>{const type=statement.columnType(i),value=statement.column(i);return [type,type==='integer'?String(value):type==='blob'?Buffer.from(value).toString('hex'):value];}));return result;};
    const first=await rows();statement.reset();const reset=await rows();
    assert.deepEqual({metadata,rows:first,reset},expected[index],sql);
   }finally{statement.finalize();}
  }
  // The same retained producer must be restartable with new parameter values,
  // not a cached first execution's coroutine/Once state.
  const bound=db.prepare('SELECT (SELECT t.a+?1 FROM (SELECT a FROM t1 LIMIT 2) t LIMIT 1 OFFSET ?2)').statement;
  try{
   for(const [add,offset,value] of [[10n,0n,11n],[20n,1n,23n],[30n,2n,null]]){
    bound.bind(1,add);bound.bind(2,offset);
    assert.equal(await bound.step(),'row');assert.equal(bound.column(0),value);
    assert.equal(await bound.step(),'done');bound.reset();
   }
   bound.clearBindings();bound.bind(1,0n);bound.bind(2,0n);
   assert.equal(await bound.step(),'row');assert.equal(bound.column(0),1n);
  }finally{bound.finalize();}
  const ordered=db.prepare('SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT t.a*?1) DESC').statement;
  try{
   for(const [factor,values] of [[1n,[3n,1n]],[-1n,[1n,3n]]]){
    ordered.bind(1,factor);const actual=[];
    while(await ordered.step()==='row')actual.push(ordered.column(0));
    assert.deepEqual(actual,values);ordered.reset();
   }
   ordered.clearBindings();ordered.bind(1,1n);
   assert.equal(await ordered.step(),'row');assert.equal(ordered.column(0),3n);
  }finally{ordered.finalize();}
  assert.throws(()=>db.prepare('SELECT (SELECT missing.a) FROM (SELECT a FROM t1 LIMIT 2) t'),e=>e.kind==='sqlite'&&e.code===1&&e.message==='no such column: missing.a');
 }finally{globalThis.fetch=oldFetch;db?.closeDeferred();}
});
