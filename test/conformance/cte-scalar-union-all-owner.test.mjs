import assert from 'node:assert/strict';
import {assertRowidTableFill} from './rowid-table-fill-control.mjs';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

const prefix='WITH c AS MATERIALIZED (SELECT ?1 AS n FROM t1) ';
const left='SELECT count(*) FROM c HAVING ?2';
const right='SELECT count(*) FROM t1 WHERE a=1';
const child=`${left} UNION ALL ${right}`;
const scalar=`${prefix}SELECT (${child}) AS result`;
const meta={name:'result',declaredType:null,database:null,table:null,origin:null};
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;

for(const encoding of ['utf8','utf16le','utf16be'])test(`retained scalar UNION ALL owner ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/retained-scalar-all');}finally{globalThis.fetch=old;}
 try{
  for(const [sql,cases] of [
   [scalar,[[1,4n],[0,1n],[null,1n],[1,4n]]],
   [`${prefix}SELECT (${child} LIMIT 1 OFFSET 1) AS result`,[[1,1n],[0,null]]],
   [`${prefix}SELECT (${child} LIMIT 0) AS result`,[[1,null],[0,null]]],
   [`${prefix}SELECT EXISTS(${left} UNION ALL SELECT a FROM t1 WHERE 0) AS result`,[[1,1n],[0,0n]]],
   [`${prefix}SELECT (${child}) AS result FROM t1 WHERE a=1`,[[0,1n],[1,4n]]],
   [`${prefix}SELECT (${left} UNION ALL SELECT a+0 FROM t1 WHERE a=x.a) AS result FROM t1 x WHERE x.a<=3`,[[0,1n,3n],[1,4n,4n]]],
   [`${prefix}SELECT (${child}) AS result FROM t1 x JOIN t1 y ON x.a=y.a WHERE x.a=1`,[[0,1n],[1,4n]]],
   [`${prefix}SELECT count(*) AS result FROM c HAVING ?2 UNION ALL ${right}`,[[1,4n,1n],[0,1n]]],
  ]){
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(s.columnMetadata(0),meta,sql);
    for(const [having,...rows] of cases){
     s.bind(1,'live');s.bind(2,having);
     for(const want of rows){
      assert.equal(await s.step(),'row',sql);
      assert.equal(s.columnType(0),want===null?'null':'integer',sql);
      assert.equal(s.column(0),want,sql);
     }
     assert.equal(await s.step(),'done',sql);s.reset();
    }
   }finally{s.finalize();}
  }
  const s=db.prepare(`${prefix}SELECT (${left} UNION ALL SELECT json_extract('bad','$') FROM t1) AS result`).statement;
  try{
   assert.deepEqual(s.columnMetadata(0),meta);
   s.bind(1,'live');s.bind(2,1);
   assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),4n);
   assert.equal(await s.step(),'done');s.reset();
   s.bind(2,0);
   let error;await assert.rejects(()=>s.step(),e=>{error=e;return e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message==='malformed JSON';});
   assert.throws(()=>s.reset(),e=>e===error);
  }finally{s.finalize();}
 }finally{db.close();}

 // Inspect the same SELECT entrypoint used by prepare, not a detached arm.
 const storage=ImmutableStorage.open(bytes);
 try{
  const database=btreeFromStorage(storage);
  const plan=compileSelect(lowerOrdinaryCtes(parseSql(scalar).statement),loadSchemaGraph({[storageOwner]:storage}),database,database.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false);
  assert.deepEqual(plan.columns,[meta]);assert.deepEqual(plan.parameters,[{name:'?1'},{name:'?2'}]);
  const ops=plan.ops, at=(code,start=0)=>{const i=ops.findIndex((op,index)=>index>=start&&op.code===code);assert.ok(i>=start,code);return i;};
  const once=at('Once'), fill=at('Once',once+1), spool=fill+1, cursor=ops[spool].p1;
  const dup=ops[fill].p2;
  assert.ok(dup>spool+3&&dup<ops.length);
  assert.notEqual(ops[fill].p1,ops[once].p1);
  assert.equal(ops[dup].code,'OpenDup');
  assert.equal(ops[dup].p2,cursor);
  assert.notEqual(ops[dup].p1,cursor);
  // This retained producer opens inside Once, then calls the population body.
  const call=spool+1, ret=dup-1;
  assert.deepEqual(ops[call],{code:'Gosub',p1:ops[ret].p1,p2:call+2});
  assert.deepEqual(ops[call+1],{code:'Goto',p2:dup});
  assert.deepEqual(ops[ret],{code:'Return',p1:ops[call].p1});
  assert.ok(assertRowidTableFill(ops,spool,ret,1).every(pc=>pc-2>=ops[call].p2));
  const rewind=ops.findIndex((op,pc)=>pc>dup&&op.code==='Rewind'&&op.p1===ops[dup].p1);
  assert.ok(rewind>dup,'aggregate positions the duplicate table reader');
  const final=at('AggFinal',rewind), having=at('IfNot',final), stop=at('DecrJumpZero',having), second=at('AggReset',stop), secondFinal=at('AggFinal',second), secondStop=at('DecrJumpZero',secondFinal), result=at('ResultRow',secondStop);
  assert.equal(ops[rewind].p2,final,'empty duplicate scan still finalizes the first aggregate');
  const advance=ops[final-1];
  assert.equal(advance.code,'Next');
  assert.equal(advance.p1,ops[dup].p1);
  assert.ok(advance.p2>rewind&&advance.p2<final-1);
  assert.equal(ops[having].p2,second,'suppressed aggregate reaches next arm');
  const dest=ops[at('Null',once)].p2;
  for(const pc of [stop,secondStop]){
   assert.equal(ops[pc-1].code,'Copy');assert.equal(ops[pc-1].p2,dest,'publish Mem before consuming stop');
   assert.equal(ops[pc].p2,ops[once].p2);assert.ok(ops[pc].p2>secondStop&&ops[pc].p2<result);
  }
  assert.equal(ops[stop].p1,ops[secondStop].p1);
 }finally{storage.close();}
});
