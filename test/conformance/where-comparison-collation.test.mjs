import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {analyzeWhere} from '../../src/internal/where-plan.ts';

// Pinned SQLite 3.53.4 C API, same committed or-rowid fixtures. The second
// vector field sets EP_Collate, but lookup follows field zero (no sequence).
const flagged="(CASE WHEN (1,2 COLLATE nocase)=(1,2) THEN 'beta' END)";
const cases=[
 ['commuted',`${flagged}=b`,[['beta',5n]],[['eq','right','binary']]],
 ['direct',`b=${flagged}`,[['beta',5n]],[['eq','left','binary']]],
 ['bounds',`b BETWEEN ${flagged} AND ${flagged}`,[['beta',5n]],[['ge','left','binary'],['le','left','binary']]],
 ['vector IN',`(b,c) IN (SELECT ${flagged}, 6)`,[],[['in','left','binary']]],
 ['scalar IN list',"b IN ('beta','x' COLLATE binary)",[['beta',5n],['BETA',6n]],[['in','left','nocase']]],
 ['implicit fallback',"'beta'=b",[['beta',5n],['BETA',6n]],[['eq','right','nocase']]],
 ['explicit NOCASE',"('beta' COLLATE nocase)=b",[['beta',5n],['BETA',6n]],[['eq','right','nocase']]],
];
for(const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]){
 test(`${encoding}: WHERE access collation agrees with residual comparison`,async()=>{
  const bytes=readFileSync(new URL(`../fixtures/or-rowid/${encoding}.db`,import.meta.url));
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;try{db=await open('https://fixture.invalid/where-collation.db');}finally{globalThis.fetch=fetch;}
  try{
   const schema=loadSchemaGraph(db),database=btreeFromConnection(db);
   assert.equal(database.encoding,['utf-8','utf-16le','utf-16be'][header-1]);
   for(const [name,where,wanted,terms] of cases){
    const sql=`SELECT b,c FROM o WHERE ${where} ORDER BY c`;
    const stmt=db.prepare(sql).statement;
    try{
     assert.equal(stmt.columnCount,2,name);
     assert.deepEqual([0,1].map(i=>{const m=stmt.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];}),[['b','TEXT','main','o','b'],['c','INTEGER','main','o','c']],name);
     for(let run=0;run<2;run++){
      const rows=[];let rc;
      while((rc=await stmt.step())==='row')rows.push([stmt.columnType(0),stmt.column(0),stmt.columnType(1),stmt.column(1)]);
      assert.equal(rc,'done',name);
      assert.deepEqual(rows,wanted.map(([b,c])=>['text',b,'integer',c]),name);
      stmt.reset();
     }
    }finally{stmt.finalize();}
    const plan=expandAndResolveSelect(parseSql(sql).statement,schema);
    // Check access terms as well as output: BETWEEN and vector IN retain a
    // residual that can mask the wrong admission on these particular rows.
    assert.deepEqual(analyzeWhere(plan).clause.terms.filter(t=>t.operator&&t.left?.column?.name==='b')
     .map(t=>[t.operator,t.originalIndexedOperand,t.effectiveCollation]),terms,name);
   }
  }finally{db.close();}
 });
}
