import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parseSql} from '../../src/internal/parse.ts';
import {compileScalarSelect} from '../../src/internal/vdbe.ts';
import {openBtreeDatabase} from '../../src/internal/btree.ts';
import {open} from '../../src/index.ts';
import {SorterCursor} from '../../src/internal/private-state.ts';
test('unordered mixed ALL recursively produces prior groups into sequential tails',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of [
  'SELECT 2 UNION SELECT 1 UNION ALL SELECT 3',
  'SELECT 2 EXCEPT SELECT 1 UNION ALL SELECT 3',
  'SELECT 2 INTERSECT SELECT 2 UNION ALL SELECT 3 UNION ALL SELECT 4',
 ])for(const query of [`SELECT (${rhs})`,`SELECT EXISTS(${rhs})`]){
  const p=compileScalarSelect(parseSql(query).statement,encoding);
  assert.equal(p.ops.filter(op=>op.code==='CompareJump').length,1,query);
  assert.equal(p.ops.filter(op=>op.code==='SorterOpen').length,0,query);
  assert.ok(p.ops.filter(op=>op.code==='InitCoroutine').length>=3,query);
  for(const code of ['OpenEphemeral','EphemeralSort','EphemeralRewind','SetDelete','SetRetainIntersection'])assert.equal(p.ops.filter(op=>op.code===code).length,0,query);
 }
});
const sql='SELECT (SELECT 2 UNION ALL SELECT 1 ORDER BY 1)';

function typedRow(statement){
 return Array.from({length:statement.columnCount},(_,j)=>{
  const type=statement.columnType(j),value=statement.column(j);
  return [type,typeof value==='bigint'?value.toString():value instanceof Uint8Array?Buffer.from(value).toString('hex'):value];
 });
}

async function drain(statement,first){
 const rows=[];
 let state=first??await statement.step();
 while(state==='row'){
  rows.push(typedRow(statement));
  state=await statement.step();
 }
 assert.equal(state,'done');
 return rows;
}

// Stop the real append at its first checkpoint, after reserve and before
// growth. In particular, bounded/admitted sorts still delegate their first
// append to insert(). Never wait solely for an insertion that may not run.
async function checkFirstInsertion(active,query,expectedRows,{expectInsert,heldBytes}={}){
 const insert=SorterCursor.prototype.insert,abort=new AbortController();
 let enter,release,held=false,pending;
 const entered=new Promise(resolve=>{enter=resolve;});
 const gate=new Promise(resolve=>{release=resolve;});
 SorterCursor.prototype.insert=function(key,payload,control){
  return insert.call(this,key,payload,{...control,async checkpoint(cost){
   if(!held){held=true;enter();await gate;}
   return control.checkpoint(cost);
  }});
 };
 try{
  pending=active.step({signal:abort.signal});
  const first=await Promise.race([entered.then(()=>null),pending]);
  if(expectInsert!==undefined)assert.equal(first===null,expectInsert,query);
  if(first===null){
   const live=active.privateAccounting();
   assert.ok(live.sorterRows>0,query);
   if(heldBytes!==undefined)assert.equal(live.ownedBytes,heldBytes,query);
   assert.throws(()=>active.reset(),e=>e.kind==='misuse',query);
   await assert.rejects(active.step(),e=>e.kind==='misuse',query);
   abort.abort('scalar-merge-stop');
   release();
   let saved;
   await assert.rejects(pending,e=>{saved=e;return e.kind==='cancelled';},query);
   await assert.rejects(active.step(),e=>e===saved,query);
   const halted=active.privateAccounting();
   assert.equal(halted.ownerId,live.ownerId,query);
   assert.equal(halted.ownedBytes,0,query);
   assert.equal(halted.refundedBytes,halted.chargedBytes,query);
   assert.equal(halted.openCursors,0,query);
   assert.throws(()=>active.reset(),e=>e===saved,query);
   const reset=active.privateAccounting();
   assert.equal(reset.ownedBytes,0,query);
   assert.equal(reset.openCursors,0,query);
  }else if(expectInsert===false){
   // Release before draining so an unexpected later insertion fails rather
   // than hanging; hold the observer in place until the final DONE.
   release();
   assert.deepEqual(await drain(active,first),expectedRows,query);
   assert.equal(held,false,query);
   assert.equal(active.privateAccounting().sorterRows,0,query);
   assert.ok(!active.privateAccounting().executedOps.includes('SorterInsert'),query);
   active.reset();
  }else{
   release();
   assert.deepEqual(await drain(active,first),expectedRows,query);
   return false;
  }
 }finally{
  release();
  if(pending)await pending.catch(()=>{}); // settle before restoring/finalizing on assertion failure
  SorterCursor.prototype.insert=insert;
 }
 assert.deepEqual(await drain(active),expectedRows,query);
 return held;
}

function readNativeCases(cases){
 assert.ok(process.env.SQLF_NATIVE_LIBRARY,'explicit pinned native library required');
 const oracle=spawnSync('python3',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(cases),encoding:'utf8',timeout:80000,maxBuffer:8*1024*1024});
 assert.ifError(oracle.error);
 assert.equal(oracle.status,0,oracle.stderr);
 const expected=JSON.parse(oracle.stdout);
 assert.equal(expected.length,cases.length);
 return expected;
}
test('Exists ALL drops ORDER before sequential production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const order of ['', ' ORDER BY 1'])for(const limit of ['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2']){
  const query=`SELECT EXISTS(SELECT 2 UNION ALL SELECT 1${order}${limit})`;
  const p=compileScalarSelect(parseSql(query).statement,encoding);
  for(const code of ['SorterOpen','SorterInsert','SorterSort','InitCoroutine','CompareJump'])assert.equal(p.ops.filter(op=>op.code===code).length,0,query);
  assert.ok(p.ops.some(op=>op.code==='Once'),query);
 }
});
test('unordered ALL and VALUES IN cache initialization with sequential production',()=>{
 for(const file of ['UTF-8.db','UTF-16le.db','UTF-16be.db']){
  const db=openBtreeDatabase(readFileSync(new URL(`../fixtures/sqlf0004/${file}`,import.meta.url)));
  for(const rhs of ['SELECT 2 UNION ALL SELECT 1','SELECT 2 UNION ALL SELECT 1 LIMIT 0','SELECT 2 UNION ALL SELECT 1 LIMIT 1 OFFSET 1','VALUES(2),(1)']){
   const query=`SELECT 1 IN (${rhs})`,p=compileScalarSelect(parseSql(query).statement,db.encoding,undefined,undefined,undefined,undefined,db);
   const once=p.ops.findIndex(op=>op.code==='Once'),init=p.ops.findIndex(op=>op.code==='OpenEphemeral');
   assert.ok(once>=0&&once<init,query);
   assert.ok(p.ops[once].p2>init,query);
   assert.equal(p.ops[p.ops[once].p2].code==='InSet'||p.ops.slice(p.ops[once].p2).some(op=>op.code==='InSet'),true,query);
   assert.equal(p.ops.filter(op=>op.code==='OpenEphemeral').length,1,query);
   assert.equal(p.ops.filter(op=>op.code==='SorterOpen').length,0,query);
   const coroutine=p.ops.findIndex(op=>op.code==='InitCoroutine');
   if(rhs.startsWith('VALUES')){
    // SQLite's packed multi-row VALUES feeds Set through its coroutine.
    // Assert the consumer rather than requiring the obsolete inline EList.
    assert.ok(coroutine>init&&coroutine<p.ops[once].p2,query);
    const cursor=p.ops[init].p1;
    assert.ok(p.ops.slice(coroutine,p.ops[once].p2).some(op=>op.code==='IdxInsert'&&op.p1===cursor),query);
   }else assert.equal(coroutine,-1,query);
  }
 }
});
test('ordered ALL IN transfers production, retaining only the final RHS set',()=>{
 for(const file of ['UTF-8.db','UTF-16le.db','UTF-16be.db']){
  const database=openBtreeDatabase(readFileSync(new URL(`../fixtures/sqlf0004/${file}`,import.meta.url)));
  for(const limit of ['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2']){
   const query=`SELECT 1 IN (SELECT 2 UNION ALL SELECT 1 ORDER BY 1${limit})`;
   const p=compileScalarSelect(parseSql(query).statement,database.encoding,undefined,undefined,undefined,undefined,database);
   for(const [code,count] of [['InitCoroutine',2],['EndCoroutine',2],['CompareJump',1],['SorterOpen',0],['OpenEphemeral',1],['InSet',1]])assert.equal(p.ops.filter(op=>op.code===code).length,count,query);
   assert.ok(p.ops.findIndex(op=>op.code==='Once')<p.ops.findIndex(op=>op.code==='OpenEphemeral'));
  }
  const control=compileScalarSelect(parseSql('SELECT 1 IN (SELECT 2 UNION ALL SELECT 1)').statement,database.encoding,undefined,undefined,undefined,undefined,database);
  assert.equal(control.ops.filter(op=>op.code==='InitCoroutine'||op.code==='SorterOpen').length,0);
 }
});
test('source-free non-ALL IN composes merge into the final Set destination',()=>{
 for(const file of ['UTF-8.db','UTF-16le.db','UTF-16be.db']){
 const database=openBtreeDatabase(readFileSync(new URL(`../fixtures/sqlf0004/${file}`,import.meta.url)));
 for(const op of ['UNION','EXCEPT','INTERSECT'])for(const order of ['',' ORDER BY 1'])for(const limit of ['',' LIMIT 1 OFFSET 1']){
 const query=`SELECT 1 IN (SELECT 2 ${op} SELECT 1${order}${limit})`;
 const p=compileScalarSelect(parseSql(query).statement,database.encoding,undefined,undefined,undefined,undefined,database);
 for(const [code,count] of [['InitCoroutine',2],['EndCoroutine',2],['CompareJump',1],['SorterOpen',0],['OpenEphemeral',1],['InSet',1]])assert.equal(p.ops.filter(op=>op.code===code).length,count,query);
 assert.ok(p.ops.findIndex(op=>op.code==='Once')<p.ops.findIndex(op=>op.code==='OpenEphemeral'));
 }
 }
});
test('source-free ordered scalar ALL uses the shared A/B coroutine merge',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const existsQuery of ['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 1 OFFSET 1'].map(limit=>`SELECT EXISTS(SELECT 2 ${op} SELECT 1${order}${limit})`)))){
  const p=compileScalarSelect(parseSql(existsQuery).statement,encoding);
  for(const [code,count] of [['InitCoroutine',2],['EndCoroutine',2],['CompareJump',1],['SorterOpen',0],['OpenEphemeral',0]])assert.equal(p.ops.filter(op=>op.code===code).length,count,existsQuery);
 }
 for(const query of [sql,...['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 1 OFFSET 1'].map(limit=>`SELECT (SELECT 2 ${op} SELECT 1${order}${limit})`)))]){
  const p=compileScalarSelect(parseSql(query).statement,encoding);
  const count=code=>p.ops.filter(op=>op.code===code).length;
  assert.equal(count('InitCoroutine'),2);assert.equal(count('EndCoroutine'),2);
  assert.ok(count('Yield')>=4);assert.equal(count('CompareJump'),1);
  assert.equal(count('SorterOpen'),0); // these source-free callbacks yield directly
  assert.equal(count('OpenEphemeral'),0);
 }
 }
 for(const control of ['SELECT (SELECT 2 UNION ALL SELECT 1)','SELECT (VALUES(2),(1))']){
  const p=compileScalarSelect(parseSql(control).statement,'utf-8');
  assert.equal(p.ops.filter(op=>op.code==='InitCoroutine'||op.code==='SorterOpen').length,0);
 }
});
test('mixed terminal-set expression compounds compose recursive prior producers',()=>{
 for(const rhs of ['SELECT 2 UNION ALL SELECT 1 UNION SELECT 3','SELECT 2 UNION SELECT 1 EXCEPT SELECT 2','SELECT 2 EXCEPT SELECT 1 INTERSECT SELECT 2','SELECT 2 UNION SELECT 1 INTERSECT SELECT 2']){
  for(const query of [`SELECT (${rhs})`,`SELECT EXISTS(${rhs})`]){
   const p=compileScalarSelect(parseSql(query).statement,'utf-8');
   assert.equal(p.ops.filter(op=>op.code==='InitCoroutine').length,4,query);
   assert.equal(p.ops.filter(op=>op.code==='CompareJump').length,2,query);
   assert.equal(p.ops.filter(op=>['OpenEphemeral','EphemeralSort','SetDelete','SetRetainIntersection'].includes(op.code)).length,0,query);
  }
 }
});
test('ordered mixed trailing ALL reaches recursive producers',()=>{
 for(const op of ['UNION','EXCEPT','INTERSECT']){
  const query=`SELECT (SELECT 2 ${op} SELECT 1 UNION ALL SELECT 3 ORDER BY 1 DESC LIMIT 1 OFFSET 1)`;
  const p=compileScalarSelect(parseSql(query).statement,'utf-8');
  assert.equal(p.ops.filter(op=>op.code==='InitCoroutine').length,4,query);
  assert.equal(p.ops.filter(op=>op.code==='CompareJump').length,2,query);
  assert.equal(p.ops.filter(op=>op.code==='OpenEphemeral').length,0,query);
 }
});
test('ordered merge distinguishes direct leaf supply, zero demand and suspended insertion',async()=>{
 const fixtures=new URL('../fixtures/sqlf0004/',import.meta.url);
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',fixtures)));
 const direct='SELECT rowid,(SELECT i.rowid FROM t0 AS i WHERE i.rowid=t0.rowid UNION ALL SELECT j.rowid FROM t0 AS j WHERE j.rowid=2 ORDER BY 1 DESC) FROM t0 LIMIT 4';
 const points="SELECT 'a' COLLATE NOCASE AS x, i.rowid AS y FROM t0 i WHERE i.rowid=2 UNION SELECT 'A', j.rowid FROM t0 j WHERE j.rowid=2 ORDER BY 1 DESC";
 const cases=manifest.flatMap(m=>[
  [direct,false],
  [points,false],
  [points+' LIMIT 1 OFFSET 1',false],
  [`WITH d AS MATERIALIZED (${points.replace(' UNION ',' UNION ALL ')}) SELECT x,y FROM d`,false],
  [direct.replace('UNION ALL','UNION'),false],
  [sql,false],
  ['SELECT 1 IN (SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT 1 OFFSET 1)',false],
  [direct.replace('ORDER BY 1 DESC','ORDER BY 1 DESC LIMIT 0'),false],
  [direct.replace('i.rowid FROM t0 AS i WHERE i.rowid=t0.rowid','-i.rowid FROM t0 AS i WHERE i.rowid<=t0.rowid'),true],
 ].map(([sql,expectInsert])=>({file:fileURLToPath(new URL(m.path,fixtures)),sql,expectInsert})));
 const expected=readNativeCases(cases);
 const previous=globalThis.fetch;
 try{
  for(const [i,{file,sql,expectInsert}] of cases.entries()){
   globalThis.fetch=async()=>new Response(readFileSync(file));
   const db=await open('https://ordered-all.invalid/db');
   try{
    const active=db.prepare(sql).statement;
    try{
     assert.deepEqual(Array.from({length:active.columnCount},(_,j)=>active.columnMetadata(j)),expected[i].metadata,sql);
     const ops=active.privateAccounting().emittedOps;
     assert.ok(ops.includes('CompareJump'),sql);
     if(sql.startsWith('SELECT rowid,'))assert.ok(ops.includes('SeekRowid'),sql);
     assert.equal(ops.includes('SorterOpen'),expectInsert,sql);
     assert.equal(ops.includes('SorterInsert'),expectInsert,sql);
     await checkFirstInsertion(active,sql,expected[i].rows,{expectInsert,heldBytes:expectInsert?16:undefined});
     active.reset();
     assert.deepEqual(await drain(active),expected[i].reset,sql);
    }finally{active.finalize();}
   }finally{await db.closeDeferred();}
  }
 }finally{globalThis.fetch=previous;}
});

test('ordered set leaves bind appended keys after star expansion',async()=>{
 const fixtures=new URL('../fixtures/sqlf0004/',import.meta.url);
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',fixtures)));
 const point='SELECT * FROM t0 WHERE rowid=1 UNION SELECT * FROM t0 WHERE rowid=2 ORDER BY 1';
 const range=point.replace('rowid=1','rowid<=3');
 const mixed='SELECT :tag AS marker,i.*,i.rowid AS rid FROM t0 i WHERE i.rowid<=?2 UNION SELECT :tag,j.*,j.rowid FROM t0 j WHERE j.rowid=?3 ORDER BY marker DESC NULLS LAST,rid DESC LIMIT ?4 OFFSET ?5';
 const queries=[{sql:point,sorts:0},{sql:range,sorts:1},{sql:point+' LIMIT 0',sorts:0},
  {sql:point.replaceAll('SELECT *','SELECT t0.*'),sorts:0},
  {sql:range.replace(' UNION ',' INTERSECT ')+' LIMIT 1',sorts:1},
  {sql:range.replace(' UNION ',' EXCEPT ')+' LIMIT 1 OFFSET 1',sorts:1},
  {sql:mixed,sorts:1,bindings:[[7,3,2,2,1],[9,4,3,0,1],[5,4,3,1,2]]},
 ];
 const cases=manifest.flatMap(m=>queries.map(q=>({...q,file:fileURLToPath(new URL(m.path,fixtures))})));
 const expected=readNativeCases(cases);
 const previous=globalThis.fetch;
 try{
  for(const [index,{file,sql,sorts,bindings}] of cases.entries()){
   globalThis.fetch=async()=>new Response(readFileSync(file));
   const db=await open('https://ordered-set.invalid/db');
   try{
    const statement=db.prepare(sql).statement;
    try{
     assert.equal(statement.privateAccounting().emittedOps.filter(op=>op==='SorterOpen').length,sorts,sql);
     if(bindings){
      assert.deepEqual(Array.from({length:statement.parameterCount},(_,i)=>statement.parameterName(i+1)),[':tag','?2','?3','?4','?5']);
      assert.equal(statement.parameterIndex(':tag'),1);
     }
     for(const [i,values] of (bindings??[[]]).entries()){
      values.forEach((value,j)=>statement.bind(j===0?':tag':j+1,BigInt(value)));
      const oracle=bindings?expected[index][i]:expected[index];
      assert.deepEqual(Array.from({length:statement.columnCount},(_,j)=>statement.columnMetadata(j)),oracle.metadata,sql);
      assert.deepEqual(await drain(statement),oracle.rows,sql);
      statement.reset();
      assert.deepEqual(await drain(statement),oracle.reset,sql);
      statement.reset();
     }
    }finally{statement.finalize();}
   }finally{await db.closeDeferred();}
  }
 }finally{globalThis.fetch=previous;}
});

test('ordered scalar ALL public/native typed rows metadata reset and errors',async t=>{
 const fixtures=new URL('../fixtures/sqlf0004/',import.meta.url);
 const manifest=JSON.parse(readFileSync(new URL('manifest.json',fixtures)));
 const queries=[sql,
  // D285: ordered trailing ALL was rejected before the shared merge gate.
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' LIMIT 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1'].flatMap(limit=>{
   const rhs=`SELECT 2 ${op} SELECT 1 UNION ALL SELECT 3 ORDER BY 1 DESC${limit}`;
   return [`SELECT (${rhs})`,`SELECT 2 IN(${rhs})`,`SELECT EXISTS(${rhs})`];
  })),
  "SELECT 'A' IN(SELECT 'a' COLLATE nocase EXCEPT SELECT 'b' UNION ALL SELECT 'A' ORDER BY 1 COLLATE binary DESC LIMIT 2)",
  'SELECT (SELECT NULL INTERSECT SELECT NULL UNION ALL SELECT 2.0 ORDER BY 1 DESC LIMIT 1 OFFSET 1)',
  ...['SELECT 2 UNION ALL SELECT 1 UNION SELECT 3','SELECT 2 UNION SELECT 1 EXCEPT SELECT 2','SELECT 2 EXCEPT SELECT 1 INTERSECT SELECT 2','SELECT 2 UNION SELECT 1 INTERSECT SELECT 2','SELECT 2 INTERSECT SELECT 2 UNION ALL SELECT 1'].flatMap(rhs=>[`SELECT (${rhs})`,`SELECT 2 IN(${rhs})`,`SELECT EXISTS(${rhs})`]),
  'SELECT (SELECT 2 UNION ALL SELECT 1 UNION SELECT 3 ORDER BY 1 DESC LIMIT 1 OFFSET 1)',
  'SELECT 1 IN(SELECT 2 UNION ALL SELECT 1 UNION SELECT 3 LIMIT 0)',
  'SELECT rowid,rowid IN(SELECT t0.rowid UNION ALL SELECT NULL INTERSECT SELECT 2) FROM t0 LIMIT 4',
  'SELECT (SELECT 2.0 UNION ALL SELECT NULL UNION SELECT 1 ORDER BY 1 DESC LIMIT 1 OFFSET 1)',
  "SELECT 'a ' IN(SELECT 'a' COLLATE nocase UNION ALL SELECT 'A' EXCEPT SELECT 'a ' COLLATE rtrim ORDER BY 1 COLLATE binary)",
  // Converted descriptors must retain the enclosing NameContext in every arm.
  ...['EXCEPT','INTERSECT','UNION'].flatMap(op=>[
   `SELECT rowid,rowid IN(SELECT t0.rowid ${op} SELECT 2 ORDER BY 1 COLLATE binary DESC LIMIT 2) FROM t0 LIMIT 4`,
   `SELECT rowid,rowid IN(SELECT 2 ${op} SELECT t0.rowid ORDER BY 1 COLLATE binary DESC LIMIT 2) FROM t0 LIMIT 4`,
   `SELECT rowid,rowid IN(SELECT t0.rowid ${op} SELECT 2 ORDER BY 1 COLLATE binary DESC LIMIT 0) FROM t0 LIMIT 4`,
  ]),
  // Mixed singleton/table arms use the same destination and limit owner.
  ...[
  ...[false,true].flatMap(reverse=>['UNION','EXCEPT','INTERSECT','UNION ALL'].flatMap(op=>['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 0'].flatMap(limit=>{
    const arms=['SELECT t0.rowid WHERE t0.rowid<>2','SELECT i.rowid FROM t0 i WHERE i.rowid=2'];
    if(reverse)arms.reverse();
    const rhs=`${arms[0]} ${op} ${arms[1]}${order}${limit}`;
    return [`SELECT rowid,(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,EXISTS(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,rowid IN(${rhs}) FROM t0 LIMIT 4`];
  })))),
  'SELECT rowid,(SELECT NULL WHERE 0 UNION ALL SELECT i.rowid FROM t0 i WHERE i.rowid=t0.rowid LIMIT 1 OFFSET 0) FROM t0 LIMIT 4',
  'SELECT rowid,EXISTS(SELECT abs(-9223372036854775808) WHERE 0 UNION ALL SELECT i.rowid FROM t0 i WHERE i.rowid=t0.rowid) FROM t0 LIMIT 4',
  ...[false,true].flatMap(reverse=>['UNION','EXCEPT','INTERSECT','UNION ALL'].flatMap(op=>{
    const arms=["SELECT NULL WHERE t0.rowid=2","SELECT 'A' COLLATE nocase FROM t0 i WHERE i.rowid=t0.rowid"];
    if(reverse)arms.reverse();
    const rhs=`${arms[0]} ${op} ${arms[1]} ORDER BY 1 LIMIT -1 OFFSET 0`;
    return [`SELECT rowid,(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,'a' IN(${rhs}) FROM t0 LIMIT 4`];
  })),
  'SELECT rowid,(SELECT t0.rowid WHERE 0 EXCEPT SELECT i.rowid FROM t0 i WHERE i.rowid=2 UNION ALL SELECT NULL WHERE t0.rowid<>2) FROM t0 LIMIT 4',
  ],
  // Linked physical table arms share the upstream SELECT/merge destinations.
  ...['UNION','EXCEPT','INTERSECT','UNION ALL'].flatMap(op=>['',' ORDER BY 1 DESC'].flatMap(order=>['',' LIMIT 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1'].flatMap(limit=>{
    const rhs=`SELECT i.rowid FROM t0 AS i WHERE i.rowid=t0.rowid ${op} SELECT j.rowid FROM t0 AS j WHERE j.rowid=2${order}${limit}`;
    return [`SELECT rowid,(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,EXISTS(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,rowid IN(${rhs}) FROM t0 LIMIT 4`];
  }))),
  ...['UNION','EXCEPT','INTERSECT','UNION ALL'].flatMap(op=>{
    const rhs=`SELECT CASE WHEN i.rowid=2 THEN NULL ELSE 'a' END COLLATE nocase FROM t0 AS i WHERE i.rowid=t0.rowid ${op} SELECT 'A' FROM t0 AS j WHERE j.rowid=2 ORDER BY 1 LIMIT -1 OFFSET 0`;
    return [`SELECT rowid,(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,EXISTS(${rhs}) FROM t0 LIMIT 4`,`SELECT rowid,'A' IN(${rhs}) FROM t0 LIMIT 4`];
  }),
  'SELECT rowid,(SELECT i.rowid FROM t0 i WHERE i.rowid=t0.rowid EXCEPT SELECT j.rowid FROM t0 j WHERE j.rowid=2 UNION ALL SELECT NULL FROM t0 k WHERE k.rowid=1) FROM t0 LIMIT 4',
  // Linked source-free WHERE arms filter before compound destinations.
  'SELECT rowid,(SELECT t0.rowid WHERE t0.rowid<>2 UNION SELECT NULL) FROM t0 LIMIT 4',
  'SELECT rowid,EXISTS(SELECT t0.rowid WHERE t0.rowid<>2 UNION SELECT NULL WHERE 0) FROM t0 LIMIT 4',
  ...['UNION ALL','UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' ORDER BY 1 DESC'].flatMap(order=>['',' LIMIT 0',' LIMIT -1 OFFSET 1'].flatMap(limit=>[
    `SELECT rowid,(SELECT t0.rowid WHERE t0.rowid<>2 ${op} SELECT NULL WHERE NULL${order}${limit}) FROM t0 LIMIT 4`,
    `SELECT rowid,EXISTS(SELECT t0.rowid WHERE t0.rowid<>2 ${op} SELECT NULL WHERE NULL${order}${limit}) FROM t0 LIMIT 4`,
    `SELECT rowid,rowid IN(SELECT t0.rowid WHERE t0.rowid<>2 ${op} SELECT NULL WHERE NULL${order}${limit}) FROM t0 LIMIT 4`,
  ]))),
  "SELECT rowid,(SELECT abs(-9223372036854775808) WHERE 0 UNION SELECT t0.rowid WHERE 'a'='A' COLLATE nocase) FROM t0 LIMIT 4",
  "SELECT rowid,EXISTS(SELECT abs(-9223372036854775808) WHERE t0.rowid<>2 UNION ALL SELECT 9 WHERE NULL) FROM t0 LIMIT 4",
  'SELECT rowid,(SELECT t0.rowid WHERE 0 EXCEPT SELECT 2 WHERE 1 UNION ALL SELECT NULL WHERE 1) FROM t0 LIMIT 4',
  // Physical outer scalar consumers share the linked compound producer.
  'SELECT rowid,(SELECT t0.rowid UNION ALL SELECT 1 EXCEPT SELECT 2) FROM t0 LIMIT 4',
  'SELECT rowid,(SELECT t0.rowid UNION SELECT NULL LIMIT 0) FROM t0 LIMIT 4',
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' ORDER BY 1 DESC'].flatMap(order=>['',' LIMIT 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 2'].flatMap(limit=>[
   `SELECT rowid,(SELECT t0.rowid ${op} SELECT 2${order}${limit}) FROM t0 LIMIT 4`,
   `SELECT rowid,EXISTS(SELECT t0.rowid ${op} SELECT 2${order}${limit}) FROM t0 LIMIT 4`,
   `SELECT rowid,rowid IN(SELECT t0.rowid ${op} SELECT 2${order}${limit}) FROM t0 LIMIT 4`,
  ]))),
  ...['UNION ALL SELECT 1 EXCEPT SELECT 2','EXCEPT SELECT 2 UNION ALL SELECT NULL','UNION SELECT NULL INTERSECT SELECT NULL'].map(tail=>`SELECT rowid,(SELECT t0.rowid ${tail}) FROM t0 LIMIT 4`),
  "SELECT rowid,(SELECT 1.5 UNION SELECT t0.rowid ORDER BY 1 DESC) FROM t0 LIMIT 4",
  "SELECT rowid,(SELECT x'01' EXCEPT SELECT t0.rowid UNION ALL SELECT NULL LIMIT 1 OFFSET 1) FROM t0 LIMIT 4",
  "SELECT rowid,(SELECT 'a' COLLATE nocase UNION SELECT 'A' ORDER BY 1 COLLATE binary DESC LIMIT 1 OFFSET 1) FROM t0 LIMIT 4",
  'SELECT rowid,(SELECT 2 UNION SELECT 1) FROM t0 LIMIT 4',
  // Recursive pPrior + sequential ALL: limits are shared, not reapplied per arm.
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' UNION ALL SELECT NULL'].flatMap(tail=>['',' LIMIT 0',' LIMIT 1 OFFSET 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1'].flatMap(limit=>{
   const rhs=`SELECT 2 ${op} SELECT 2 UNION ALL SELECT 3${tail}${limit}`;
   return [`SELECT (${rhs})`,`SELECT EXISTS(${rhs})`,`SELECT 3 IN(${rhs})`];
  }))),
  'SELECT rowid,rowid IN(SELECT t0.rowid EXCEPT SELECT 2 UNION ALL SELECT NULL LIMIT -1 OFFSET 0) FROM t0 LIMIT 4',
  "SELECT 'A' COLLATE binary IN(SELECT 'a' COLLATE nocase UNION SELECT 'A' UNION ALL SELECT 'b')",
  "SELECT (SELECT NULL INTERSECT SELECT NULL UNION ALL SELECT 1.5 LIMIT 1 OFFSET 1)",
  "SELECT x'01' IN(SELECT x'01' EXCEPT SELECT 1.0 UNION ALL SELECT NULL)",
  // Prepared ORDER COLLATE output is a derived column, not raw RHS COLLATE.
  ...['EXCEPT','INTERSECT','UNION'].flatMap(op=>['', ' COLLATE nocase', ' COLLATE rtrim'].flatMap(lhs=>['',' LIMIT 0'].map(limit=>`SELECT rowid,'a '${lhs} IN(SELECT 'a' COLLATE nocase ${op} SELECT 'a ' COLLATE rtrim ORDER BY 1 COLLATE binary DESC${limit||' LIMIT 2'}) FROM t0 LIMIT 4`))),
  "SELECT rowid,'a ' IN(SELECT 'a' COLLATE nocase EXCEPT SELECT 'a ' COLLATE rtrim ORDER BY 1 DESC LIMIT 2) FROM t0 LIMIT 4",
  "SELECT rowid,'a ' IN(SELECT 'a' COLLATE nocase UNION ALL SELECT 'a ' COLLATE rtrim ORDER BY 1 COLLATE binary DESC LIMIT 1) FROM t0 LIMIT 4",
  ...['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2'].map(limit=>`SELECT rowid,rowid IN(SELECT 1 UNION ALL SELECT 2${limit}) FROM t0 LIMIT 4`),
  'SELECT rowid,rowid IN(SELECT t0.rowid UNION ALL SELECT 2) FROM t0 LIMIT 4',
  'SELECT rowid,rowid IN(SELECT t0.rowid UNION ALL SELECT 2 LIMIT 1 OFFSET 1) FROM t0 LIMIT 4',
  'SELECT rowid,rowid IN(SELECT NULL UNION ALL SELECT 2) FROM t0 LIMIT 4',
  'SELECT rowid,NULL IN(SELECT NULL UNION ALL SELECT 2 LIMIT 0) FROM t0 LIMIT 4',
  'SELECT rowid,rowid NOT IN(SELECT NULL UNION ALL SELECT 2) FROM t0 LIMIT 4',
  'SELECT rowid,rowid IN(SELECT 1 UNION SELECT 2 ORDER BY 1 DESC LIMIT 1) FROM t0 LIMIT 4',
  ...[' LIMIT 0',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1'].map(limit=>`SELECT rowid,rowid IN(SELECT 1 UNION ALL SELECT t0.rowid ORDER BY 1 DESC${limit}) FROM t0 LIMIT 4`),
  'SELECT rowid,rowid IN(SELECT 1 UNION ALL SELECT t0.rowid ORDER BY 1 DESC LIMIT 1) FROM t0 LIMIT 4',
  'SELECT rowid,(SELECT 1 UNION ALL SELECT 2) FROM t0 LIMIT 4',
  "SELECT rowid,'A' IN(SELECT 'a' UNION ALL SELECT 'b' COLLATE nocase) FROM t0 LIMIT 4",
  "SELECT rowid,x'01' IN(SELECT x'01' UNION ALL SELECT 1.5) FROM t0 LIMIT 4",
  ...['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2'].map(limit=>`SELECT 1 IN (SELECT 2 UNION ALL SELECT 1${limit})`),
  'SELECT 1 IN (VALUES(2),(1))',
  'SELECT 9 NOT IN (SELECT NULL UNION ALL SELECT 1)',
  'SELECT NULL IN (SELECT NULL UNION ALL SELECT 1 LIMIT 0)',
  "SELECT x'01' IN (SELECT x'01' UNION ALL SELECT 1.5)",
  "SELECT 'A' IN (SELECT 'a' COLLATE nocase UNION ALL SELECT 'b')",
  "SELECT 'A' IN (SELECT 'a' UNION ALL SELECT 'b' COLLATE nocase)",
  "SELECT 'A' COLLATE binary IN (SELECT 'a' UNION ALL SELECT 'b' COLLATE nocase)",
  "SELECT '1' IN (SELECT 2 UNION ALL SELECT CAST(1 AS NUMERIC))",
  "SELECT '1' IN (SELECT CAST(1 AS NUMERIC) UNION ALL SELECT 2)",
  "SELECT 'A' IN (VALUES('a' COLLATE binary),('b' COLLATE nocase))",
  ...['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2'].map(limit=>`SELECT EXISTS(SELECT 2 UNION ALL SELECT 1${order}${limit})`)),
  "SELECT EXISTS(VALUES(2),(1))",
  "SELECT EXISTS(SELECT json_extract('bad',char(36)) UNION ALL SELECT 1 ORDER BY 1)",
  "SELECT EXISTS(SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT 0 OFFSET json_extract('bad',char(36)))",
  ...['',' LIMIT 0',' LIMIT 1',' LIMIT 1 OFFSET 1',' LIMIT -1 OFFSET 1',' LIMIT 1 OFFSET 2'].map(limit=>`SELECT 1 IN (SELECT 2 UNION ALL SELECT 1 ORDER BY 1${limit})`),
  "SELECT 9 NOT IN (SELECT NULL UNION ALL SELECT 1 ORDER BY 1 NULLS LAST)",
  "SELECT NULL IN (SELECT NULL UNION ALL SELECT 1 ORDER BY 1 LIMIT 0)",
  "SELECT x'01' IN (SELECT x'01' UNION ALL SELECT 1.5 ORDER BY 1 DESC)",
  "SELECT 'A' IN (SELECT 'a' COLLATE nocase UNION ALL SELECT 'b' ORDER BY 1 COLLATE binary)",
  "SELECT 'A' COLLATE nocase IN (SELECT 'a' COLLATE binary UNION ALL SELECT 'b' ORDER BY 1 DESC LIMIT 1 OFFSET 1)",
  "SELECT '1' IN (SELECT CAST(1 AS NUMERIC) UNION ALL SELECT '2' ORDER BY 1)",
  "SELECT 1 IN (SELECT CAST('1' AS TEXT) UNION ALL SELECT 2 ORDER BY 1)",
  "SELECT 2 IN (SELECT 2 UNION ALL SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT 1 OFFSET 1)",
  "SELECT 1 IN (VALUES(2),(1) UNION ALL SELECT 3 ORDER BY 1)",
  "SELECT 1 IN (SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT -1 OFFSET 5)",
  // D269: converted outer SELECT descriptors versus raw rightmost pEList.
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>['',' ORDER BY 1',' ORDER BY 1 COLLATE binary',' ORDER BY 1 COLLATE binary DESC LIMIT 2'].flatMap(order=>[
   `SELECT 'A' IN (SELECT 'a' COLLATE nocase ${op} SELECT 'b'${order})`,
   `SELECT 'a ' IN (SELECT 'a' COLLATE nocase ${op} SELECT 'a ' COLLATE rtrim${order})`,
   `SELECT '1' IN (SELECT CAST(1 AS NUMERIC) ${op} SELECT '2'${order})`,
   `SELECT 1 IN (SELECT CAST('1' AS TEXT) ${op} SELECT 2${order})`,
   `SELECT 'A' COLLATE binary IN (SELECT 'a' COLLATE nocase ${op} SELECT 'b'${order})`,
   `SELECT NULL NOT IN (SELECT 'a' COLLATE nocase ${op} SELECT NULL${order})`
  ])),
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>[
   ...['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 1 OFFSET 1'].map(limit=>`SELECT 1 IN (SELECT 2 ${op} SELECT 1${order}${limit})`)),
   `SELECT 1 IN (SELECT 1 ${op} SELECT 1.0)`,
   `SELECT 9 IN (SELECT NULL ${op} SELECT 1)`,
   `SELECT NULL IN (SELECT 2 ${op} SELECT 1 LIMIT 0)`,
   `SELECT 9 NOT IN (SELECT NULL ${op} SELECT 1)`,
   `SELECT 'A' COLLATE nocase IN (SELECT 'a' ${op} SELECT 'A' ORDER BY 1 COLLATE binary LIMIT 1 OFFSET 1)`,
   `SELECT x'01' IN (SELECT x'01' ${op} SELECT 1.5 ORDER BY 1 DESC)`,
   `SELECT 2 IN (SELECT 2 ${op} SELECT 2 ${op} SELECT 1 LIMIT -1 OFFSET 1)`,
   `SELECT CAST('1' AS TEXT) IN (SELECT 1 ${op} SELECT 2 LIMIT 2)`,
   `SELECT 'A' IN (SELECT 'a' COLLATE nocase ${op} SELECT 'b')`,
   `SELECT 'A' IN (SELECT 'b' ${op} SELECT 'a' COLLATE nocase)`,
   `SELECT 1 IN (SELECT '1' ${op} SELECT CAST('2' AS NUMERIC))`,
   `SELECT 'a' COLLATE binary IN (SELECT 'A' COLLATE nocase ${op} SELECT 'b')`,
   `SELECT CAST('1' AS NUMERIC) IN (SELECT '1' ${op} SELECT '2')`]),
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>[
   ...['',' ORDER BY 1'].flatMap(order=>['',' LIMIT 1 OFFSET 1'].map(limit=>`SELECT EXISTS(SELECT 2 ${op} SELECT 1${order}${limit})`)),
   `SELECT EXISTS(SELECT 1 ${op} SELECT 1.0 LIMIT -1 OFFSET 1)`,
   `SELECT EXISTS(SELECT NULL ${op} SELECT NULL)`,
   `SELECT EXISTS(SELECT 'a' COLLATE nocase ${op} SELECT 'A' ORDER BY 1 COLLATE binary LIMIT 1 OFFSET 1)`,
   `SELECT EXISTS(SELECT x'01' ${op} SELECT 1.5 ORDER BY 1 DESC)`,
   `SELECT EXISTS(SELECT 2 ${op} SELECT 2 ${op} SELECT 1 LIMIT -1 OFFSET 1)`,
   `SELECT EXISTS(SELECT 2 ${op} SELECT 1 LIMIT 0)`]),
  ...['UNION','EXCEPT','INTERSECT'].flatMap(op=>[
   `SELECT (SELECT 2 ${op} SELECT 1)`,
   `SELECT (SELECT 2 ${op} SELECT 1 LIMIT 1 OFFSET 1)`,
   `SELECT (SELECT 1 ${op} SELECT 1.0)`,
   `SELECT (SELECT NULL ${op} SELECT NULL)`,
   `SELECT (SELECT 'a' COLLATE nocase ${op} SELECT 'A')`,
   `SELECT (SELECT x'01' ${op} SELECT 1.5)`,
   `SELECT (SELECT 2 ${op} SELECT 2 ${op} SELECT 1 LIMIT -1 OFFSET 1)`,
   `SELECT (SELECT 2 ${op} SELECT 1 LIMIT 0)`]),
  ...['EXCEPT','INTERSECT'].flatMap(op=>[
   `SELECT (SELECT 2 ${op} SELECT 1 ORDER BY 1)`,
   `SELECT (SELECT 2 ${op} SELECT 1 ORDER BY 1 LIMIT 1 OFFSET 1)`,
   `SELECT (SELECT 1 ${op} SELECT 1.0 ORDER BY 1)`,
   `SELECT (SELECT NULL ${op} SELECT NULL ORDER BY 1 NULLS LAST)`,
   `SELECT (SELECT 'a' COLLATE nocase ${op} SELECT 'A' ORDER BY 1)`,
   `SELECT (SELECT 'a' ${op} SELECT 'A' ORDER BY 1 COLLATE nocase)`,
   `SELECT (SELECT x'01' ${op} SELECT 1.5 ORDER BY 1 DESC)`,
   `SELECT (SELECT 2 ${op} SELECT 2 ${op} SELECT 1 ORDER BY 1 LIMIT -1 OFFSET 1)`,
   `SELECT (SELECT 2 ${op} SELECT 1 ORDER BY 1 LIMIT 0)`]),
  'SELECT (SELECT 2 UNION SELECT 1 ORDER BY 1)',
  'SELECT (SELECT 2 UNION SELECT 1 ORDER BY 1 LIMIT 1 OFFSET 1)',
  'SELECT (SELECT 1 UNION SELECT 1.0 ORDER BY 1 LIMIT -1 OFFSET 1)',
  'SELECT (SELECT NULL UNION SELECT NULL ORDER BY 1)',
  "SELECT (SELECT 'a' COLLATE nocase UNION SELECT 'A' ORDER BY 1)",
  "SELECT (SELECT 'a' UNION SELECT 'A' ORDER BY 1 COLLATE nocase LIMIT 1 OFFSET 1)",
  "SELECT (SELECT x'01' UNION SELECT 1.5 ORDER BY 1 DESC)",
  'SELECT (SELECT 2 UNION SELECT 1 UNION SELECT 1 ORDER BY 1 LIMIT 0)',
  'SELECT (SELECT 2 UNION SELECT 1 UNION SELECT 1 ORDER BY 1 LIMIT 1 OFFSET 1)',
  'SELECT (SELECT 2 UNION ALL SELECT 1 UNION ALL SELECT 3 ORDER BY 1 DESC LIMIT 9 OFFSET 1)',
  'SELECT (SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT 0)',
  'SELECT (SELECT NULL UNION ALL SELECT 1 ORDER BY 1 NULLS LAST)',
  "SELECT (SELECT 'a' COLLATE nocase UNION ALL SELECT 'B' ORDER BY 1 DESC)",
  "SELECT (SELECT x'01' UNION ALL SELECT 1.5 ORDER BY 1)",
  'SELECT (SELECT 2 UNION ALL SELECT 1 ORDER BY 1 LIMIT -1 OFFSET 5)',
  'SELECT (SELECT 2 UNION ALL SELECT 1)', 'SELECT (VALUES(2),(1))'];
 const cases=manifest.flatMap(m=>queries.map(sql=>({file:fileURLToPath(new URL(m.path,fixtures)),sql})));
 const expected=readNativeCases(cases);
 assert.equal(cases.length,2814,'original SQL/encoding workload');
 let insertions=0;
 for(const [i,{file,sql}] of cases.entries()){
  const previous=globalThis.fetch;let db,s;
  try{
   globalThis.fetch=async()=>new Response(readFileSync(file));db=await open('https://ordered-all.invalid/db');s=db.prepare(sql).statement;
   for(let cycle=0;cycle<2;cycle++){
    assert.deepEqual(Array.from({length:s.columnCount},(_,j)=>s.columnMetadata(j)),expected[i].metadata,sql);
   assert.deepEqual(await drain(s),expected[i][cycle?'reset':'rows'],sql);s.reset();
   }
   s.finalize();s=undefined;
   const active=db.prepare(sql).statement;
   try{if(await checkFirstInsertion(active,sql,expected[i].rows))insertions++;}
   finally{active.finalize();}
   const limited=db.prepare(sql).statement;try{await assert.rejects(limited.step({maxWorkUnits:0}),e=>e.kind==='limit');assert.throws(()=>limited.reset(),e=>e.kind==='limit');assert.equal(await limited.step(),'row');}finally{limited.finalize();}
   if(sql.includes(' FROM t0 LIMIT 4')){
    const bad=db.prepare("SELECT rowid,rowid IN(SELECT 1 UNION ALL SELECT 2 LIMIT json_extract('bad',char(36))) FROM t0 LIMIT 4").statement;
    try{const error=e=>e.kind==='sqlite'&&e.code===1&&e.message==='malformed JSON';await assert.rejects(()=>bad.step(),error);assert.throws(()=>bad.reset(),error);await assert.rejects(()=>bad.step(),error);assert.throws(()=>bad.reset(),error);}finally{bad.finalize();}
   }
   const operator=sql.includes(' EXCEPT ')?'EXCEPT':sql.includes(' INTERSECT ')?'INTERSECT':sql.includes(' UNION SELECT ')?'UNION':'UNION ALL';
   const badOrder=sql.includes('ORDER BY')?' ORDER BY 1':'';
   const bad=db.prepare(sql.includes(' IN (')||sql.includes(' NOT IN (')?`SELECT 1 IN (SELECT json_extract('bad',char(36)) ${operator} SELECT 1${badOrder})`:sql.includes('EXISTS(')?`SELECT EXISTS(SELECT 1 ${operator} SELECT 1${badOrder} LIMIT json_extract('bad',char(36)))`:`SELECT (SELECT json_extract('bad',char(36)) ${operator} SELECT 1${badOrder})`).statement;
   try{const error=e=>e.kind==='sqlite'&&e.code===1&&e.message==='malformed JSON';await assert.rejects(()=>bad.step(),error);assert.throws(()=>bad.reset(),error);await assert.rejects(()=>bad.step(),error);assert.throws(()=>bad.reset(),error);}finally{bad.finalize();}
  }finally{s?.finalize();if(db)await db.closeDeferred();globalThis.fetch=previous;}
 }
 assert.ok(insertions>0,'matrix must exercise cancellation during insertion');
 t.diagnostic(`Completed ${cases.length} matrix cases; ${insertions} suspended in first-step sorter insertion`);
});
