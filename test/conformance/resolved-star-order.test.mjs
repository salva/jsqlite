import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import {openFixture} from './public-api-adapter.mjs';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect,programOpcodeNames} from '../../src/internal/vdbe.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {resolvedWhereOrder} from '../../src/internal/where-plan.ts';

const fixtures=new URL('../fixtures/',import.meta.url);
const native=process.env.RESOLVED_STAR_ORDER_NATIVE?JSON.parse(fs.readFileSync(process.env.RESOLVED_STAR_ORDER_NATIVE,'utf8')):null;
function oracleCell([type,value]){
 if(type==='integer')return {type,value:String(value)};
 if(type==='text')return {type,utf8Hex:Buffer.from(value,'utf8').toString('hex')};
 if(type==='real'){const b=Buffer.alloc(8);b.writeDoubleBE(value);return {type,ieee754be:b.toString('hex')};}
 if(type==='blob')return {type,hex:Buffer.from(value).toString('hex')};
 assert.equal(type,'null');return {type};
}
const {generationId}=JSON.parse(fs.readFileSync(new URL('CURRENT.json',fixtures)));
const reverse='SELECT * FROM t1 NOT INDEXED ORDER BY 1 DESC LIMIT 2 OFFSET 1';
const forward=reverse.replace('DESC','ASC');
const explicit=reverse.replace('*','a,b,c');
const retained=q=>`SELECT * FROM (${q}) x`;
const computed=reverse.replace('*','*, -a AS k').replace('1 DESC','k');
const meta=['a','b','c'].map((name,i)=>({name,declaredType:i===2?'TEXT':'INTEGER',database:'main',table:'t1',origin:name}));
const descRows=[[['integer',5n],['integer',6n],['null',null]],[['integer',3n],['integer',4n],['text','alpha']]];
const ascRows=[...descRows].reverse();
const index='SELECT * FROM storage_values INDEXED BY storage_k ORDER BY 2,3 LIMIT 2 OFFSET 1';
const indexMeta=['id','k','i','r','t','b'].map((name,i)=>({name,declaredType:i===0?'INTEGER':i===1?'TEXT':null,database:'main',table:'storage_values',origin:name}));
const indexRows=[2,3].map(n=>[['integer',BigInt(n)],['text',`key-00000${n}`],['integer',BigInt(n)],['real',n+0.5],['text',`value-00000${n}`],['null',null]]);

async function checkFixture(file,check){
 const bytes=fs.readFileSync(new URL(`generations/${generationId}/generated/${file}`,fixtures));
 const storage=ImmutableStorage.open(bytes),schema=loadSchemaGraph({[storageOwner]:storage}),btree=btreeFromStorage(storage);
 const server=http.createServer((_q,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes)});
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  const plan=q=>expandAndResolveSelect(parseSql(q).statement,schema);
  const checkQuery=async(q,required,forbidden,metadata,expected)=>{
   const compile=()=>compileTableSelect(parseSql(q).statement,schema,btree,100);
   if(expected===null){
    const unavailable={message:'no such collation sequence: unavailable',code:1};
    assert.throws(compile,unavailable,q);
    assert.throws(()=>db.prepare(q),unavailable,q);
    return;
   }
   const program=compile();
   const ops=programOpcodeNames(program);
   if(required.includes('SorterInsert')){
    const insert=program.ops.find(op=>op.code==='SorterInsert');
    assert.ok(insert,q);
    const drain=program.ops.findIndex(op=>op.code==='SorterData'&&op.p1===insert.p1);
    assert.ok(drain>=0,q);
    assert.equal(program.ops[drain].count,insert.payloadCount,q);
    const next=program.ops.find(op=>op.code==='SorterNext'&&op.p1===insert.p1);
    assert.ok(next&&next.p2<=drain&&next.p2>=0,q);
    for(let pc=next.p2;pc<drain;pc++)assert.equal(program.ops[pc].code,'IfPos',q);
   }
   for(const op of required)assert.ok(ops.includes(op),`${q}: missing ${op} in ${ops}`);
   for(const op of forbidden)assert.ok(!ops.includes(op),`${q}: unexpected ${op} in ${ops}`);
   const stmt=db.prepare(q).statement;
   const encoding=file.includes('utf16le')?'utf16le':file.includes('utf16be')?'utf16be':'utf8';
   const oracle=native?.find(c=>c.sql===q&&c.encoding===encoding);
   if(native&&q!==explicit&&q!==retained(explicit))assert.ok(oracle,`missing native case: ${file}: ${q}`);
   try{
    const actualMeta=Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i));
    assert.deepEqual(actualMeta,metadata,q);
    if(oracle)assert.deepEqual(actualMeta.map(m=>[m.name,m.declaredType,m.database,m.table,m.origin]),oracle.metadata,q);
    for(let cycle=0;cycle<2;cycle++){
     const rows=[];let rc;
     while((rc=await stmt.step())==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>[stmt.columnType(i),stmt.column(i)]));
     assert.equal(rc,'done',q);assert.deepEqual(rows,expected,q);
     if(oracle)assert.deepEqual(rows.map(row=>row.map(oracleCell)),oracle.rows,q);
     stmt.reset();
    }
   }finally{stmt.finalize();}
  };
  await check(plan,checkQuery);
 }finally{try{db?.closeDeferred();}finally{await new Promise(r=>server.close(r));}}
}

for(const encoding of ['utf8','utf16le','utf16be']){
 test(`resolved star rowid order and bounded retained caller ${encoding}`,()=>checkFixture(`subquery-${encoding}.db`,async(plan,check)=>{
  const resolved=plan(reverse),slot=resolved.result[resolved.orderResultColumns[0]];
  assert.equal(slot.resolution,'direct');assert.equal(slot.source,resolved.sources[0]);
  assert.equal(slot.columnIndex,-1);assert.equal(slot.expression.reduction,undefined);
  assert.deepEqual(resolvedWhereOrder(resolved),[{sourceOrdinal:0,column:null,descending:true,collation:'binary',nulls:null}]);
  const merged=plan('SELECT * FROM t1 x FULL JOIN t1 y USING(a) ORDER BY 1');
  assert.equal(merged.result[merged.orderResultColumns[0]].resolution,'coalesce');
  assert.deepEqual(resolvedWhereOrder(merged),[]);
  for(const sql of [
   'SELECT a FROM t1 x FULL JOIN t1 y USING(a) ORDER BY 1',
   'SELECT a FROM t1 x FULL JOIN t1 y USING(a) ORDER BY a',
   'SELECT a FROM t1 ORDER BY 1 COLLATE unavailable',
   'SELECT a FROM t1 ORDER BY a COLLATE unavailable',
  ])assert.deepEqual(resolvedWhereOrder(plan(sql)),[],sql);
  const qualified=plan('SELECT x.a FROM t1 x FULL JOIN t1 y USING(a) ORDER BY 1');
  assert.equal(resolvedWhereOrder(qualified)[0]?.sourceOrdinal,0);
  for(const sql of [
   'SELECT a FROM t1 ORDER BY 1 COLLATE unavailable',
   'SELECT a FROM t1 ORDER BY a COLLATE unavailable',
   retained('SELECT a FROM t1 ORDER BY 1 COLLATE unavailable LIMIT 2'),
  ])await check(sql,[],[],null,null);
  assert.deepEqual(resolvedWhereOrder(plan(computed)),[]);
  assert.deepEqual(resolvedWhereOrder(plan(reverse.replace('1 DESC','1 COLLATE unavailable DESC'))),[]);
  const noSort=['SorterOpen','SorterInsert'];
  await check(reverse,['Last','Prev'],noSort,meta,descRows);
  await check(explicit,['Last','Prev'],noSort,meta,descRows);
  await check(forward,['Rewind','Next'],noSort,meta,ascRows);
  await check(retained(reverse),['InitCoroutine','Last','Prev','Yield','EndCoroutine'],noSort,meta,descRows);
  await check(retained(explicit),['InitCoroutine','Last','Prev'],noSort,meta,descRows);
  await check(retained(forward),['InitCoroutine','Rewind','Next','Yield','EndCoroutine'],noSort,meta,ascRows);
  await check(reverse.replace('LIMIT 2','LIMIT 0'),['Halt'],noSort,meta,[]);
  await check(retained(reverse.replace('LIMIT 2','LIMIT 0')),['InitCoroutine','Last','Prev'],noSort,meta,[]);
  const computedMeta=[...meta,{name:'k',declaredType:null,database:null,table:null,origin:null}];
  const computedRows=descRows.map(row=>[...row,['integer',-row[0][1]]]);
  const sort=['SorterOpen','SorterInsert','SorterSort','SorterData','SorterNext'];
  await check(computed,sort,[],computedMeta,computedRows);
  await check(retained(computed.replace('SELECT *, -a AS k','SELECT *').replace('ORDER BY k','ORDER BY -a')),sort,[],meta,descRows);
  // Native can omit this sort on a nonnullable rowid; this proof does not add that rule.
  const nullsFirst=reverse.replace('DESC','DESC NULLS FIRST');
  await check(nullsFirst,sort,[],meta,descRows);
  await check(retained(nullsFirst),sort,[],meta,descRows);
 }));
 test(`resolved star index order and unproved suffixes ${encoding}`,()=>checkFixture(`storage-p4096${encoding==='utf8'?'':`-${encoding}`}.db`,async(plan,check)=>{
  const resolved=plan(index),requirements=resolvedWhereOrder(resolved);
  assert.deepEqual(requirements.map(r=>[r.sourceOrdinal,r.column.name,r.collation]),[[0,'k','binary'],[0,'i','binary']]);
  await check(index,['IndexRewind','IndexNext'],['SorterOpen','SorterInsert'],indexMeta,indexRows);
  const collated=index.replace('2,3','2 COLLATE NOCASE,3');
  assert.equal(resolvedWhereOrder(plan(collated))[0].collation,'nocase');
  for(const sql of [collated,index.replace('2,3','2,3 DESC'),index.replace('2,3','2 NULLS LAST,3')])
   await check(sql,['SorterOpen','SorterInsert'],[],indexMeta,indexRows);
 }));
}
