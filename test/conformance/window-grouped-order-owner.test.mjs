import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {open} from '../../src/index.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';
import {EphemeralIndexCursor,SorterCursor} from '../../src/internal/private-state.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const witness=JSON.parse(fs.readFileSync(new URL('./cases/stage3-aggregate-window.json',import.meta.url))).cases[15];
const expected=witness.native.runs[0].rows.map(row=>row.map(cell=>BigInt(cell.value)));
async function fixture(fn,name='wttt'){
 const bytes=fs.readFileSync(new URL(`../fixtures/aggregate-window/${name}.db`,import.meta.url));
 const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Length':bytes.length});res.end(bytes);});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let db;
 try{db=await open(new Request(`http://127.0.0.1:${server.address().port}/fixture`));await fn(db,bytes);}
 finally{db?.closeDeferred();await new Promise(r=>server.close(r));}
}
test('frame admission suspends without replay; rebind and cancellation release state',()=>fixture(async db=>{
 const stmt=db.prepare(witness.sql.replace('GROUP BY','WHERE a>? GROUP BY')).statement;
 const insert=EphemeralIndexCursor.prototype.insert;
 let pause,resume,attempts=0;
 const entered=new Promise(r=>{pause=r});
 const gate=new Promise(r=>{resume=r});
 EphemeralIndexCursor.prototype.insert=async function(values,control,...rest){
  const stop=++attempts===1;
  return insert.call(this,values,{checkpoint:async units=>{
   if(stop&&units>0){pause();await gate;}
   await control.checkpoint(units);
  }},...rest);
 };
 try{
  stmt.bind(1,0n);
  const first=stmt.step();
  await Promise.race([entered,first.then(()=>assert.fail('yielded before frame admission'))]);
  try{
   assert.equal(attempts,1);
   assert.equal(privateAccounting(stmt).sorterRows,9);
   assert.ok(privateAccounting(stmt).ownedBytes>0);
  }finally{resume();await first;}
  assert.equal(await first,'row');assert.deepEqual(row(stmt),expected[0]);
  for(const values of expected.slice(1)){assert.equal(await stmt.step(),'row');assert.deepEqual(row(stmt),values);}
  assert.equal(await stmt.step(),'done');assert.equal(attempts,3);released(stmt);
  stmt.reset();stmt.bind(1,9n);assert.equal(await stmt.step(),'done');released(stmt);
  stmt.reset();stmt.bind(1,0n);assert.equal(await stmt.step(),'row');
  const controller=new AbortController();controller.abort();let primary;
  await assert.rejects(stmt.step({signal:controller.signal}),error=>{primary=error;return error.kind==='cancelled';});
  released(stmt);await assert.rejects(stmt.step(),error=>error===primary);
  assert.throws(()=>stmt.reset(),error=>error===primary);
 }finally{resume();EphemeralIndexCursor.prototype.insert=insert;stmt.finalize();}
}));

const compile=(db,sql)=>{
 const schema=loadSchemaGraph(db);
 return compileSelect(parseSql(sql).statement,schema,btreeFromConnection(db),schema.encoding,10000,10000000,10000000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
};
const row=stmt=>[stmt.column(0),stmt.column(1)];
const released=stmt=>{
 const a=privateAccounting(stmt);
 assert.equal(a.openCursors,0);assert.equal(a.ownedBytes,0);assert.equal(a.chargedBytes,a.refundedBytes);
};

test('ordinal 16 consumes ordered finalized groups without a second sorter',()=>fixture(async db=>{
 assert.equal(witness.id,'window4-4.1');
 const ops=compile(db,witness.sql);
 assert.equal(ops.filter(op=>op.code==='SorterOpen').length,1,'only the raw-input grouping sorter');
 const eof=ops.findIndex(op=>op.code==='EndCoroutine');
 const delivery=ops.findIndex((op,pc)=>pc>eof&&op.code==='Yield');
 const step=ops.findIndex((op,pc)=>pc>delivery&&op.code==='AggStep');
 assert.ok(eof>=0&&delivery>eof&&step>delivery&&ops[delivery].p2>step,'group Yield enters normal frame handling, EOF enters flush');
}));

test('ordinal 16 avoids charged survivor copies; reset and live finalize refund',()=>fixture(async db=>{
 const stmt=db.prepare(witness.sql).statement;
 try{
  assert.equal(await stmt.step(),'row');assert.deepEqual(row(stmt),expected[0]);
  const live=privateAccounting(stmt);
  assert.equal(live.sorterRows,9);assert.ok(live.ownedBytes>0&&live.ownedBytes<504);
  stmt.reset();released(stmt);
  for(const values of expected){assert.equal(await stmt.step(),'row');assert.deepEqual(row(stmt),values);}
  stmt.reset();
  assert.equal(await stmt.step(),'row');
 }finally{stmt.finalize();}
 released(stmt);
}));

test('descending Window order retains the survivor sorter and changes delivered order',()=>fixture(async db=>{
 const sql=witness.sql.replace('ORDER BY b','ORDER BY b DESC');
 const ops=compile(db,sql),sorts=ops.filter(op=>op.code==='SorterOpen');
 assert.equal(sorts.length,2);
 assert.equal(sorts[1].keyInfo.terms[0].desc,true);
 const stmt=db.prepare(sql).statement;
 try{
  for(const values of [[5n,3n],[4n,3n],[3n,3n]]){assert.equal(await stmt.step(),'row');assert.deepEqual(row(stmt),values);}
  assert.equal(privateAccounting(stmt).sorterRows,12);
  assert.equal(await stmt.step(),'done');
 }finally{stmt.finalize();}
 released(stmt);
}));

test('survivor sorter adds charged copy and merge work only when needed',()=>fixture(async db=>{
 const insert=SorterCursor.prototype.insert,sort=SorterCursor.prototype.sort;
 let copy=0,merge=0;
 const meter=(control,add)=>({...control,checkpoint(units=0){add(units);return control.checkpoint(units);}});
 SorterCursor.prototype.insert=function(key,payload,control){return insert.call(this,key,payload,meter(control,units=>{copy+=units;}));};
 SorterCursor.prototype.sort=function(control){return sort.call(this,meter(control,units=>{merge+=units;}));};
 const run=async sql=>{
  copy=merge=0;
  const stmt=db.prepare(sql).statement;
  try{while(await stmt.step()==='row'){}released(stmt);return {copy,merge};}
  finally{stmt.finalize();}
 };
 try{
  const direct=await run(witness.sql),sorted=await run(witness.sql.replace('ORDER BY b','ORDER BY b DESC'));
  assert.ok(direct.copy>0&&direct.merge>0);
  assert.ok(sorted.copy>direct.copy&&sorted.merge>direct.merge);
 }finally{SorterCursor.prototype.insert=insert;SorterCursor.prototype.sort=sort;}
}));

const oracle=JSON.parse(fs.readFileSync(new URL('./cases/window-grouped-order-native.json',import.meta.url)));
const typed=(stmt,i)=>{
 const type=stmt.columnType(i),value=stmt.column(i);
 if(type==='null')return {type};
 if(type==='integer')return {type,value:String(value)};
 if(type==='real'){const bytes=Buffer.alloc(8);bytes.writeDoubleBE(value);return {type,ieee754be:bytes.toString('hex')};}
 return type==='blob'?{type,hex:Buffer.from(value).toString('hex')}:{type,value};
};
for(const name of ['typed','typed-utf-16le','typed-utf-16be'])test(`pinned grouped Window rows and metadata ${name}`,()=>fixture(async(db,bytes)=>{
 const cases=oracle.variants.filter(c=>c.fixture===name);
 assert.equal(cases.length,5);
 for(const c of cases){
  assert.equal(createHash('sha256').update(bytes).digest('hex'),c.fixtureSha256);
  const sorts=compile(db,c.sql).filter(op=>op.code==='SorterOpen');
  assert.equal(sorts.length,['ascending','partition-rollover'].includes(c.id)?1:2,c.id);
  const stmt=db.prepare(c.sql).statement;
  try{
   assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),c.columns,c.id);
   assert.equal(c.runs.length,2);
   for(const expected of c.runs){
    const actual=[];
    while(await stmt.step()==='row')actual.push(Array.from({length:stmt.columnCount},(_,i)=>typed(stmt,i)));
    assert.deepEqual(actual,expected,c.id);released(stmt);stmt.reset();
   }
  }finally{stmt.finalize();}
 }
},name));
