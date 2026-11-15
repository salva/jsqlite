import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql,SqlParseError} from '../../src/internal/parse.ts';
const original=fs.readFileSync(new URL('./r4-physical.db',import.meta.url));
const ddl='CREATE TABLE t(x DEFAULT ('+Array(24).fill('1').join('+')+'))';
// Same-length sqlite_schema text substitution preserves record serial types,
// offsets and page layout. No native-oracle result is asserted for mutated bytes.
const deep='CREATE TABLE t(x DEFAULT ('+'('.repeat(23)+'1'+')'.repeat(23)+'))';
const malformed=ddl.slice(0,-1)+'+';
for(const [name,sql,limits,error] of [
 ['deep negative',deep,{maxParserDepth:16},'limit'],
 ['deep control',deep,{maxParserDepth:64},null],
 ['malformed',malformed,{},'sqlite'],
])test(`R4 physical declaration ${name}`,async()=>{
 assert.equal(sql.length,ddl.length);
 if(error)assert.throws(()=>parseSql(sql,limits),error==='limit'?RangeError:SqlParseError);
 else assert.equal(parseSql(sql,limits).statement.kind,'create-table');
 assert.equal(parseSql('SELECT x FROM t',limits).statement.kind,'select');
 const bytes=Buffer.from(original),offset=bytes.indexOf(ddl);assert.ok(offset>=0);assert.equal(bytes.indexOf(ddl,offset+1),-1);bytes.write(sql,offset,'utf8');
 const old=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
 try{db=await open('https://fixture.invalid/r4-schema',{limits});
  for(let cycle=0;cycle<2;cycle++){
   if(error)assert.throws(()=>db.prepare('SELECT x FROM t'),e=>e.kind===error);
   else {const s=db.prepare('SELECT x FROM t').statement;assert.equal(await s.step(),'done');s.finalize();}
   const s=db.prepare('SELECT 1').statement;assert.equal(await s.step(),'row');s.finalize();
  }
 }finally{db?.close();globalThis.fetch=old;}
});
