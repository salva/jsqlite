import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
const bytes=fs.readFileSync(new URL('./r4-physical.db',import.meta.url));
const ddl='CREATE TABLE t(x DEFAULT ('+Array(24).fill('1').join('+')+'))';
for(const [name,limits,reject] of [
 ['SQL bytes below definition',{maxSqlBytes:50},true],
 ['SQL bytes nearby control',{maxSqlBytes:100},false],
 ['expression depth below definition',{maxExpressionDepth:8},true],
 ['expression depth nearby control',{maxExpressionDepth:40},false],
 ['parser depth nearby control',{maxParserDepth:2500},false],
]) test(name,async()=>{
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
 try{
  db=await open('https://fixture.invalid/physical',{limits});
  if(reject) assert.throws(()=>parseSql(ddl,limits),RangeError);
  else assert.equal(parseSql(ddl,limits).statement.kind,'create-table');
  for(let cycle=0;cycle<2;cycle++) {
   if(reject){
    assert.throws(()=>loadSchemaGraph(db),RangeError); // no unbounded cache priming
    assert.throws(()=>db.prepare('SELECT x FROM t'),e=>e.kind==='limit');
   }else{
    const graph=loadSchemaGraph(db);assert.equal(loadSchemaGraph(db),graph);
    const s=db.prepare('SELECT x FROM t').statement;
    assert.equal(await s.step(),'done');s.reset();assert.equal(await s.step(),'done');s.finalize();
   }
   // Failed graph construction must not poison source-free reuse or register a child.
   const s=db.prepare('SELECT 7').statement;assert.equal(await s.step(),'row');assert.equal(s.column(0),7n);s.finalize();
  }
 }finally{db?.close();globalThis.fetch=old;}
});
