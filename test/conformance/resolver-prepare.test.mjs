import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

// I-a Review70 native tape; same t0 column names on the tracked SQLF fixture.
const {source,fixtures,cases,aggInfoCases}=JSON.parse(readFileSync(new URL('./cases/resolver-prepare-native.json',import.meta.url)));
// Review71 supplemental sqlite3_prepare_v2 capture on these same SQLF images.
const order=JSON.parse(readFileSync(new URL('./cases/order-aggregate-demand-native.json',import.meta.url)));
assert.deepEqual(order.source,source);
assert.equal(order.source.sourceId,JSON.parse(readFileSync(new URL('../../reference/sqlite/manifest.json',import.meta.url))).sqliteSourceId);
for(const {encoding,db:fixture,sha256,header} of fixtures)test(`resolver prepare diagnostics (${encoding})`,async(t)=>{
  const bytes=readFileSync(new URL(`../../${fixture}`,import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),sha256);
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;
  let db;
  try{
    globalThis.fetch=async()=>new Response(bytes);
    db=await open('https://fixture.invalid/resolver-prepare');
    for(const {id,sql,error} of cases)await t.test(id,async()=>{
      assert.throws(()=>db.prepare(sql),({kind,code,extendedCode,message})=>{
        assert.deepEqual({phase:'prepare',kind,code,extendedCode,message},error,sql);
        return true;
      });
      if(!/^\d+$/.test(id)&&!id.startsWith('lexical-agg-'))return;
      const {statement}=db.prepare('SELECT sum(1) AS total FROM t0 HAVING total>0 ORDER BY total');
      try{
        assert.equal(statement.columnMetadata(0).name,'total');
        for(let drain=0;drain<2;drain++){
          assert.equal(await statement.step(),'row');
          assert.equal(statement.columnType(0),'integer');
          assert.equal(statement.column(0),23n);
          assert.equal(await statement.step(),'done');
          statement.reset();
        }
      }finally{statement.finalize();}
    });
    // Pinned SQLite 3.53.4 C API on these same SQLF images. Test both
    // actual codegen failures and absence of codegen demand after OR folding.
    for(const witness of [...aggInfoCases,...order.cases])await t.test(witness.id??witness.sql,async()=>{
      const {sql,error}=witness;
      if(error){
        assert.throws(()=>db.prepare(sql),({kind,code,extendedCode,message})=>{
          assert.deepEqual({phase:'prepare',kind,code,extendedCode,message},error);
          return true;
        });
        if(!order.cases.includes(witness))return;
      }
      const expected=error?order.recovery:witness;
      const {cols,rows,tableSeeks,sorterRows}=expected;
      const {statement}=db.prepare(expected.sql);
      try{
        assert.equal(statement.parameterCount,0);
        assert.equal(statement.columnCount,cols.length);
        for(const [i,expected] of cols.entries()){
          const meta=statement.columnMetadata(i);
          assert.deepEqual([meta.name,meta.declaredType,meta.database,meta.table,meta.origin],expected);
        }
        for(let drain=0;drain<2;drain++){
          const actual=[];
          for(const row of rows){
            assert.equal(await statement.step(),'row');
            actual.push(row.map((_,i)=>[statement.columnType(i),statement.column(i)]));
          }
          assert.equal(await statement.step(),'done');
          const wanted=rows.map(row=>row.map(([type,value])=>[type,type==='integer'?BigInt(value):value]));
          if(witness.id==='order-folded')actual.sort((a,b)=>a[0][1]<b[0][1]?-1:a[0][1]>b[0][1]?1:0);
          assert.deepEqual(actual,wanted);
          if(tableSeeks!==undefined)assert.equal(privateAccounting(statement).tableSeeks,tableSeeks);
          if(sorterRows!==undefined)assert.equal(privateAccounting(statement).sorterRows,sorterRows);
          statement.reset();
        }
      }finally{statement.finalize();}
    });
  }finally{try{db?.close();}finally{globalThis.fetch=fetch;}}
});
