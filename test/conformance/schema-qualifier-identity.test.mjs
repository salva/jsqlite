import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Native-first qualifier/alias controls: proc-9914d3c799dd, pinned SourceID.
for(const encoding of ['UTF-8','UTF-16le','UTF-16be'])test(`schema qualifier spellings and alias ownership ${encoding}`,async()=>{
 const bytes=fs.readFileSync(new URL(`../fixtures/cte-module-owner/${encoding}-corrected.sqlite`,import.meta.url));
 const prior=globalThis.fetch;let db;
 try{globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/schema-qualifiers');}finally{globalThis.fetch=prior;}
 const count=async(sql)=>{
  const st=db.prepare(sql).statement;
  try{assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');const value=st.column(0);assert.equal(await st.step(),'done');return value;}finally{st.finalize();}
 };
 try{
  // Native-first proc-fe5882532ac2: bound input avoids native String8
  // mutation on retry; maxResultBytes is result-only, not LIMIT_LENGTH.
  let limited;
  try{
   globalThis.fetch=async()=>new Response(bytes);
   limited=await open('https://fixture.invalid/scalar-publication',{limits:{maxResultBytes:40}});
  }finally{globalThis.fetch=prior;}
  try{
   for(const sql of ['SELECT upper(?)','SELECT zeroblob(41)']){
    const st=limited.prepare(sql).statement;
    try{
     if(sql.includes('?'))st.bind(1,'abc'.repeat(10));
     for(let run=0;run<2;run++){
      if(encoding==='UTF-8'&&sql.includes('upper')){
       assert.equal(await st.step(),'row');
       assert.equal(st.columnType(0),'text');assert.equal(st.column(0),'ABC'.repeat(10));
       assert.equal(await st.step(),'done');st.reset();
      }else{
       let saved;
       await assert.rejects(()=>st.step(),error=>{saved=error;return error.message==='string or blob too big';});
       assert.throws(()=>st.reset(),error=>error===saved);
      }
     }
    }finally{st.finalize();}
   }
  }finally{limited.close();}
  // Native-first proc-406ae22391e4: async extract publication preserves
  // missing/JSON NULL, integer/REAL, Unicode TEXT and composite TEXT types.
  const extract=db.prepare("SELECT json_extract(?, '$.x')").statement;
  try{
   for(const [input,type,value] of [
    ['{}','null',null],['{"x":null}','null',null],['{"x":true}','integer',1n],
    ['{"x":9223372036854775807}','integer',9223372036854775807n],
    ['{"x":1.5}','real',1.5],['{"x":"caf\\u00e9"}','text','café'],
    ['{"x":[1,null]}','text','[1,null]']
   ])for(let run=0;run<2;run++){
    extract.bind(1,input);assert.equal(await extract.step(),'row');
    assert.equal(extract.columnType(0),type);assert.equal(extract.column(0),value);
    assert.equal(await extract.step(),'done');extract.reset();
   }
  }finally{extract.finalize();}
  // Native-first proc-6f62eb0acf22: document admission precedes paths;
  // NULL path stops later diagnostics, but not an earlier bad path.
  for(const [sql,type,value] of [
   ["SELECT json_extract('{\"x\":1.5}', '$.x', '$.missing')",'text','[1.5,null]'],
   ["SELECT json_extract('{}', '$.x', NULL)",'null',null],
   ["SELECT json_extract('{}', NULL, 'bad')",'null',null],
   ["SELECT json_extract('{}', 'bad', NULL)",null,"bad JSON path: 'bad'"],
   ["SELECT jsonb_extract('{\"x\":[1,null]}', '$.x')",'blob',new Uint8Array([0x3b,0x13,0x31,0])],
   ["SELECT jsonb_extract('{\"x\":7}', '$.x')",'integer',7n],
   ["SELECT jsonb_extract('{\"x\":1}', '$.x', '$.missing')",'blob',new Uint8Array([0x3b,0x13,0x31,0])],
   ["SELECT json_array(json_extract('{\"x\":[1,null]}', '$.x'))",'text','[[1,null]]'],
   ["SELECT json_array('{\"x\":[1,null]}' ->> '$.x')",'text','["[1,null]"]'],
   ["SELECT json_array('{\"x\":[1,null]}' -> '$.x')",'text','[[1,null]]'],
   // Native-first proc-e5abff5c2278: storage-sensitive abbreviated paths.
   ["SELECT '[10,20]' ->> -1",'integer',20n],
   ["SELECT '[10,20]' ->> '[0]'",'integer',10n],
   ["SELECT '{\"x\":7}' ->> 'x'",'integer',7n],
   ["SELECT '{\"a.b\":8}' ->> 'a.b'",'integer',8n],
   ["SELECT '{\"x\":null}' -> 'x'",'text','null'],
   ["SELECT '{\"x\":null}' ->> 'x'",'null',null],
   ["SELECT '[10,20]' ->> '0'",'null',null],
   // Native-first proc-d7aeb9df0e26: integer codegen sign/overflow branches.
   ['SELECT 9223372036854775807','integer',9223372036854775807n],
   ['SELECT 9223372036854775808','real',9223372036854775808],
   ['SELECT -9223372036854775808','integer',-9223372036854775808n],
   ['SELECT -9223372036854775809','real',-9223372036854775808],
   ['SELECT 0xffffffffffffffff','integer',-1n],
   ['SELECT -0xffffffffffffffff','integer',1n],
   ["SELECT json_extract('broken', NULL, 'bad')",null,'malformed JSON']
  ]){
   const st=db.prepare(sql).statement;
   try{for(let run=0;run<2;run++){
    if(type===null){let saved;
     await assert.rejects(()=>st.step(),error=>{saved=error;return error.message===value&&error.code===1;});
     assert.throws(()=>st.reset(),error=>error===saved);
    }else{
     assert.equal(await st.step(),'row');assert.equal(st.columnType(0),type);assert.deepEqual(st.column(0),value);
     assert.equal(await st.step(),'done');st.reset();
    }
   }}finally{st.finalize();}
  }
  // Native-first proc-f2c3230e4e0c: sync and async scalar callback errors.
  for(const [sql,message] of [["SELECT json_type('broken')",'malformed JSON'],['SELECT abs(-9223372036854775808)','integer overflow']]){
   const st=db.prepare(sql).statement;
   try{for(let run=0;run<2;run++){
    let saved;
    await assert.rejects(()=>st.step(),error=>{saved=error;return error.message===message&&error.code===1;});
    assert.throws(()=>st.reset(),error=>error===saved);
   }}finally{st.finalize();}
  }
  // Native-first TK_COLLATE metadata boundary proc-bc3810310cdf: the
  // operator retains values/affinity but is not a TK_COLUMN origin.
  const metadata=db.prepare('SELECT name,(name),name COLLATE NOCASE,(name COLLATE NOCASE) FROM sqlite_schema LIMIT 1').statement;
  try{
   for(let i=0;i<4;i++){
    const m=metadata.columnMetadata(i);
    assert.deepEqual([m.declaredType,m.database,m.table,m.origin],i<2?['TEXT','main','sqlite_master','name']:[null,null,null,null]);
   }
   for(let run=0;run<2;run++){
    assert.equal(await metadata.step(),'row');
    for(let i=0;i<4;i++){assert.equal(metadata.columnType(i),'text');assert.equal(metadata.column(i),metadata.column(0));}
    assert.equal(await metadata.step(),'done');metadata.reset();
   }
  }finally{metadata.finalize();}
  // Native proc-9f2534e50bda: offset names prepare, then fail as NULL
  // constants, unlike partition/order/filter names resolved at prepare.
  for(const offset of ['missing','name']) {
   const frame=db.prepare(`SELECT sum(1) OVER (ROWS ${offset} PRECEDING) FROM sqlite_schema`).statement;
   let saved;
   await assert.rejects(()=>frame.step(),error=>{saved=error;return error.message==='frame starting offset must be a non-negative integer';});
   assert.throws(()=>frame.reset(),error=>error===saved);
   frame.finalize();
  }
  // Native-first implicit-rowid origin controls proc-fc50237e06a3.
  const rowids=db.prepare('SELECT rowid,_rowid_,oid FROM sqlite_schema LIMIT 1').statement;
  try{
   for(let i=0;i<3;i++){
    const m=rowids.columnMetadata(i);
    assert.deepEqual([m.declaredType,m.database,m.table,m.origin],['INTEGER','main','sqlite_master','rowid']);
   }
   for(let run=0;run<2;run++){
    assert.equal(await rowids.step(),'row');
    for(let i=0;i<3;i++){assert.equal(rowids.columnType(i),'integer');assert.equal(rowids.column(i),rowids.column(0));}
    assert.equal(await rowids.step(),'done');rowids.reset();
   }
  }finally{rowids.finalize();}
  // Native-first proc-e30ffd1b1546: recursive current has no main schema.
  for(const alias of ['', ' z']){
   const qualifier=alias?'z':'q';
   const prefix='WITH RECURSIVE q(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM q WHERE x<2) ';
   assert.throws(()=>db.prepare(`${prefix}SELECT main.${qualifier}.x FROM q${alias}`),error=>error.message===`no such column: main.${qualifier}.x`);
   const st=db.prepare(`${prefix}SELECT ${qualifier}.x FROM q${alias}`).statement;
   try{for(let run=0;run<2;run++){
    for(const value of [1n,2n]){assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),value);}
    assert.equal(await st.step(),'done');st.reset();
   }}finally{st.finalize();}
  }
  // Native proc-1f1f415c38c9: rightmost arm determines recursive origin.
  for(const body of ['x','x+0']){
   const st=db.prepare(`WITH RECURSIVE q(x) AS (VALUES(1) UNION SELECT ${body} FROM q) SELECT x FROM q`).statement;
   try{
    const m=st.columnMetadata(0);
    assert.deepEqual([m.declaredType,m.database,m.table,m.origin],body==='x'?[null,null,'q','x']:[null,null,null,null]);
    for(let run=0;run<2;run++){
     assert.equal(await st.step(),'row');assert.equal(st.columnType(0),'integer');assert.equal(st.column(0),1n);
     assert.equal(await st.step(),'done');st.reset();
    }
   }finally{st.finalize();}
  }
  // Native proc-4514548eea7c: reject before statement publication.
  for(const token of ['0x10000000000000000','-0x8000000000000000','-0xfffffffffffffffff']){
   assert.throws(()=>db.prepare(`SELECT ${token}`),error=>error.code===1&&error.message===`hex literal too big: ${token}`);
  }
  const expected=await count('SELECT count(name) FROM sqlite_schema');
  for(const table of ['sqlite_schema','sqlite_master'])for(const qualifier of ['sqlite_schema','sqlite_master'])
   assert.equal(await count(`SELECT count(${qualifier}.name) FROM ${table}`),expected);
  assert.equal(await count('SELECT count(s.name) FROM sqlite_schema s'),expected);
  for(const qualifier of ['sqlite_schema','sqlite_master'])assert.throws(()=>db.prepare(`SELECT count(${qualifier}.name) FROM sqlite_schema s`),error=>error.message===`no such column: ${qualifier}.name`);
  assert.equal(await count('SELECT count(name) FROM sqlite_schema'),expected);
 }finally{db.close();}
});
