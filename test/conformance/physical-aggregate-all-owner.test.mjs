import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

const l='SELECT count(*) FROM t1 HAVING ?1';
const bad="json_extract('bad','$')";
const scalar=`SELECT (${l} UNION ALL SELECT ${bad} FROM t1) AS result`;
const exists=`SELECT EXISTS(${l} UNION ALL SELECT ${bad}||?2 FROM t1 GROUP BY a) AS result`;
const columnMeta={name:'result',declaredType:'INTEGER',database:'main',table:'t1',origin:'a'};
const meta={name:'result',declaredType:null,database:null,table:null,origin:null};
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;

for(const encoding of ['utf8','utf16le','utf16be'])test(`physical aggregate ALL owner ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/subquery-${encoding}.db`,import.meta.url));
 const old=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/cf03-owner');}finally{globalThis.fetch=old;}
 try{
  for(const [sql,metadata,cases] of [
   ['SELECT EXISTS(SELECT * FROM t1 WHERE 0 UNION ALL SELECT count(*),count(*),count(*) FROM t1) AS result',meta,[[[],[1n]]]],
   ['SELECT (SELECT * FROM t1 WHERE 0 UNION ALL SELECT count(*),count(*),count(*) FROM t1)=(4,4,4) AS result',meta,[[[],[1n]]]],
   [scalar,meta,[[[1],[4n]],[[0],null],[[null],null],[[1],[4n]]]],
   [exists,meta,[[[0,'unused'],[1n]],[[1,'unused'],[1n]]]],
   [`SELECT (${l} UNION ALL SELECT a FROM t1 WHERE a=x.a) AS result FROM t1 x JOIN t1 y ON x.a=y.a WHERE x.a<=3`,columnMeta,[[[0],[1n,3n]],[[1],[4n,4n]]]],
   [`SELECT (${l} UNION ALL SELECT a FROM t1) AS result, count(*) FROM t1`,columnMeta,[[[0],[1n]],[[1],[4n]]]],
   [`SELECT EXISTS(${l} UNION ALL SELECT a FROM t1 WHERE 0) AS result, count(*) FROM t1`,meta,[[[0],[0n]],[[1],[1n]]]],
   [`SELECT (SELECT ${bad}||count(*) FROM t1 UNION ALL SELECT a FROM t1 LIMIT 1 OFFSET ?1) AS result`,columnMeta,[[[1],[1n]],[[0],null],[[2],[3n]]]],
  ]){
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(s.columnMetadata(0),metadata,sql);
    for(const [binds,rows] of cases){
     binds.forEach((bind,i)=>s.bind(i+1,bind));
     if(rows===null){
      let saved;await assert.rejects(()=>s.step(),e=>{saved=e;return e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message==='malformed JSON';});
      assert.throws(()=>s.reset(),e=>e===saved);
     }else{
      for(const row of rows){assert.equal(await s.step(),'row',sql);assert.equal(s.columnType(0),'integer');assert.equal(s.column(0),row);}
      assert.equal(await s.step(),'done',sql);s.reset();
     }
    }
   }finally{s.finalize();}
  }
  for(const [right,message] of [
   ['SELECT a,a FROM t1','SELECTs to the left and right of UNION ALL do not have the same number of result columns'],
   ['SELECT missing, a FROM t1','no such column: missing'],
  ])assert.throws(()=>db.prepare(`SELECT (SELECT count(*) FROM t1 UNION ALL ${right} LIMIT 0)`),e=>e.kind==='sqlite'&&e.code===1&&e.extendedCode===1&&e.message===message);
 }finally{db.close();}

 const storage=ImmutableStorage.open(bytes);
 try{
  const database=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
  const compile=sql=>compileSelect(parseSql(sql).statement,schema,database,database.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false);
  for(const [sql,isExists] of [[scalar,false],[exists,true]]){
   const plan=compile(sql);assert.deepEqual(plan.columns,[meta]);
   assert.deepEqual(plan.parameters,isExists?[{name:'?1'},{name:'?2'}]:[{name:'?1'}]);
   const ops=plan.ops, at=(code,start=0)=>{const i=ops.findIndex((op,index)=>index>=start&&op.code===code);assert.ok(i>=start,code);return i;};
   const once=at('Once'), dest=ops[once+1].p2;
   assert.equal(ops[once+1].code,isExists?'Integer':'Null');
   const final=at('AggFinal'), having=at('IfNot',final), stop=at('DecrJumpZero',having);
   const right=ops[having].p2;
   assert.equal(right,stop+1,'false/NULL HAVING skips publication and enters second arm');
   const result=at('ResultRow',right);
   const publish=ops[stop-1];assert.equal(publish.code,isExists?'Integer':'Copy');assert.equal(publish.p2,dest);
   assert.equal(ops[stop].p2,ops[once].p2);assert.ok(ops[stop].p2<=result&&ops[stop].p2>right);
   const rightStops=ops.slice(right,result).filter(op=>op.code==='DecrJumpZero');
   assert.ok(rightStops.length>0);for(const op of rightStops)assert.equal(op.p1,ops[stop].p1);
   if(isExists){assert.ok(ops.slice(right,result).some(op=>op.code==='SorterSort'&&op.emptyJump===ops[stop].p2));}
   const errorOps=ops.slice(right,result).filter(op=>op.code==='Function');
   assert.equal(errorOps.length,isExists?0:1,'right EList compiled for Mem, elided for Exists');
  }
 }finally{storage.close();}
});
