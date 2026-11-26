import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// I-a Review70 native tape; same t0 column names on the tracked SQLF fixture.
const {fixtures,cases,aggInfoCases}=JSON.parse(readFileSync(new URL('./cases/resolver-prepare-native.json',import.meta.url)));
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
    for(const {sql,error,cols,rows} of aggInfoCases)await t.test(sql,async()=>{
      if(error){
        assert.throws(()=>db.prepare(sql),({kind,code,extendedCode,message})=>{
          assert.deepEqual({phase:'prepare',kind,code,extendedCode,message},error);
          return true;
        });
        return;
      }
      const {statement}=db.prepare(sql);
      try{
        assert.equal(statement.parameterCount,0);
        assert.equal(statement.columnCount,cols.length);
        for(const [i,expected] of cols.entries()){
          const meta=statement.columnMetadata(i);
          assert.deepEqual([meta.name,meta.declaredType,meta.database,meta.table,meta.origin],expected);
        }
        for(let drain=0;drain<2;drain++){
          for(const row of rows){
            assert.equal(await statement.step(),'row');
            for(const [i,[type,value]] of row.entries()){
              assert.equal(statement.columnType(i),type);
              assert.equal(statement.column(i),type==='integer'?BigInt(value):value);
            }
          }
          assert.equal(await statement.step(),'done');
          statement.reset();
        }
      }finally{statement.finalize();}
    });
  }finally{try{db?.close();}finally{globalThis.fetch=fetch;}}
});
