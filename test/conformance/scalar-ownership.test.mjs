import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileScalarSelect,VdbeStatement} from '../../src/internal/vdbe.ts';

// No canonical credit. The unbound seven-case panel is checked against
// pinned SQLite 3.53.4 on these same database images (I-B137).
const overflow='abs(-9223372036854775808)';
const error=(message)=>e=>e.code===1&&e.extendedCode===1&&e.message===message;
for(const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]){
 test(`${encoding}: scalar calls and nullable subquery operands`,async()=>{
  const bytes=readFileSync(new URL(`../fixtures/or-rowid/${encoding}.db`,import.meta.url));
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);
  let db;try{db=await open('https://fixture.invalid/scalar-contracts.db');}finally{globalThis.fetch=fetch;}
  const row=async(s,value)=>{
   assert.equal(await s.step(),'row');
   assert.deepEqual([s.columnType(0),s.column(0)],[value===null?'null':typeof value==='bigint'?'integer':'text',value]);
   assert.equal(await s.step(),'done');s.reset();
  };
  const fails=async s=>{
   await assert.rejects(s.step(),error('integer overflow'));assert.throws(()=>s.reset(),error('integer overflow'));
  };
  const exercise=async(sql,label,run)=>{
   const {statement:s}=db.prepare(sql);
   try{const m=s.columnMetadata(0);assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],[label,null,null,null,null]);await run(s);}finally{s.finalize();}
  };
  try{
   for(const name of ['"abs"','"AbS"','[abs]','`abs`','abs']){
    const label=`${name}(-1)`;
    await exercise(`SELECT ${label}`,label,async s=>{await row(s,1n);await row(s,1n);});
    await exercise(`SELECT ${name}(?1) AS x`,'x',async s=>{s.bind(1,-19n);await row(s,19n);await row(s,19n);s.bind(1,null);await row(s,null);});
    await exercise(`SELECT ${name}(-9223372036854775808) AS x`,'x',async s=>{await fails(s);await fails(s);});
   }
   await exercise('SELECT "abs"(-1) AS x','x',async s=>{await row(s,1n);await row(s,1n);});
   await exercise('SELECT abs(-1) AS x','x',async s=>{await row(s,1n);await row(s,1n);});
   assert.throws(()=>db.prepare('SELECT "AbS"()'),error('wrong number of arguments to function AbS()'));
   assert.throws(()=>db.prepare('SELECT "NoSuchScalar"(1)'),error('no such function: NoSuchScalar'));
   assert.throws(()=>db.prepare('SELECT "NoSuchScalar"(missing)'),error('no such column: missing'));
   for(const expr of [`(SELECT ${overflow}) + ?1`,`?1 + (SELECT ${overflow})`,`(SELECT ${overflow}) = ?1`,`?1 < (SELECT ${overflow})`]){
    await exercise(`SELECT ${expr} AS x`,'x',async s=>{await row(s,null);await row(s,null);s.bind(1,1n);await fails(s);s.bind(1,null);await row(s,null);});
   }
   for(const [expr,want] of [[`CASE WHEN ?1 = (SELECT ${overflow}) THEN 1 ELSE 7 END`,7n],[`coalesce(7,${overflow})`,7n],[`coalesce(NULL,?1,NULL)`,null],[`ifnull(?1,7)`,7n],[`(SELECT 9) - ?1`,null]]){
    await exercise(`SELECT ${expr} AS x`,'x',async s=>{await row(s,want);await row(s,want);});
   }
   // Synthesized CASE/BETWEEN comparisons do not carry EP_Subquery even
   // when a child does; SQL-written comparisons in predicates still do.
   await exercise(`SELECT CASE ?1 WHEN (SELECT ${overflow}) THEN 1 ELSE 7 END AS x`,'x',fails);
   await exercise(`SELECT ?1 BETWEEN (SELECT ${overflow}) AND 3 AS x`,'x',fails);
   await exercise(`SELECT 3 BETWEEN 4 AND (SELECT ${overflow}) AS x`,'x',fails);
   await exercise(`SELECT 7 AS x WHERE ?1 BETWEEN (SELECT ${overflow}) AND 3`,'x',fails);
   await exercise(`SELECT 7 AS x WHERE 3 BETWEEN 4 AND (SELECT ${overflow})`,'x',async s=>{
    for(let i=0;i<2;i++){assert.equal(await s.step(),'done');s.reset();}
   });
   await exercise(`SELECT coalesce(CAST(?1 AS INTEGER), CASE WHEN ?2 THEN ?3 ELSE ifnull(?4,7) END) AS x`,'x',async s=>{
    await row(s,7n);s.bind(4,8n);await row(s,8n);s.bind(2,1n);s.bind(3,9n);await row(s,9n);s.bind(1,'12');await row(s,12n);
   });
   await exercise(`SELECT coalesce(if(?1,?2,?3),7) AS x`,'x',async s=>{
    await row(s,7n);s.bind(3,8n);await row(s,8n);s.bind(1,1n);s.bind(2,9n);await row(s,9n);
   });
   await exercise(`SELECT ?1 IS (SELECT ${overflow}) AS x`,'x',fails);
   await exercise(`SELECT coalesce(NULL,${overflow},7) AS x`,'x',fails);
   await exercise(`SELECT (SELECT 9) - ?1 AS x`,'x',async s=>{s.bind(1,2n);await row(s,7n);});
   await exercise(`SELECT "abs"(id) AS x FROM o WHERE [abs](id)=1`,'x',s=>row(s,1n));
   await exercise(`SELECT coalesce(NULL, c COLLATE BINARY, 7) AS x FROM o WHERE id=1`,'x',s=>row(s,4n));
   await exercise(`SELECT coalesce(NULL, abs(-7)) AS x FROM o WHERE id<=2 ORDER BY id`,'x',async s=>{
    for(let i=0;i<2;i++){assert.equal(await s.step(),'row');assert.deepEqual([s.columnType(0),s.column(0)],['integer',7n]);}
    assert.equal(await s.step(),'done');s.reset();
   });
   await exercise(`SELECT (SELECT NULL) + (SELECT ${overflow}) AS x`,'x',s=>row(s,null));
   await exercise(`SELECT (SELECT ${overflow}) + (SELECT NULL) AS x`,'x',fails);
   await exercise(`SELECT (SELECT ${overflow}) + id AS x FROM o WHERE id=1`,'x',fails);
   await exercise(`SELECT (SELECT ${overflow}) + b AS x FROM o WHERE b IS NULL LIMIT 1`,'x',s=>row(s,null));
   await exercise(`SELECT 7 AS x FROM o WHERE id=1 AND NOT (?1 = (SELECT ${overflow}))`,'x',async s=>{assert.equal(await s.step(),'done');s.reset();assert.equal(await s.step(),'done');s.reset();});
  }finally{db.close();}
 });
}
const program=sql=>compileScalarSelect(parseSql(sql).statement,'utf-8');
test('NEEDCOLL reads the preceding opcode for both Function and PureFunc',async()=>{
 for(const [args,collation] of [["'Z','a'",'binary'],["'Z' COLLATE binary,'a' COLLATE nocase",'binary'],["'Z','a' COLLATE nocase",'nocase']]){
  const p=program(`SELECT min(${args}), abs(?1)`);
  const i=p.ops.findIndex(op=>op.code==='Function'&&op.name==='min');
  assert.deepEqual(p.ops[i-1],{code:'CollSeq',collation});assert.equal('collation' in p.ops[i],false);
  const j=p.ops.findIndex(op=>op.code==='Function'&&op.name==='abs');assert.notEqual(p.ops[j-1].code,'CollSeq');
 }
 const p=program("SELECT min('Z','a')"),i=p.ops.findIndex(op=>op.code==='Function');
 for(const code of ['Function','PureFunc'])for(const [collation,want] of [['binary','Z'],['nocase','a']]){
  const ops=p.ops.slice();ops[i-1]={code:'CollSeq',collation};ops[i]={...ops[i],code,...(code==='PureFunc'?{p5:'generated'}:{})};
  const s=new VdbeStatement({...p,ops},()=>{},()=>()=>{},()=>{});
  try{for(let cycle=0;cycle<2;cycle++){assert.equal(await s.step(),'row');assert.equal(s.column(0),want);assert.equal(await s.step(),'done');s.reset();}}finally{s.finalize();}
 }
});
test('inline coalesce targets arguments directly and guards that same target',()=>{
 const {ops}=program('SELECT coalesce(?1,ifnull(?2,7),?3)');
 const inputs=ops.filter(op=>op.code==='Variable'||op.code==='Integer');
 const guards=ops.filter(op=>op.code==='NotNull');
 assert.equal(inputs.length,4);assert.equal(guards.length,3);
 assert.equal(new Set([...inputs.map(op=>op.p2),...guards.map(op=>op.p1)]).size,1);
 assert.equal(ops.filter(op=>op.code==='Copy').length<=1,true); // projection delivery only
});
test('inline CAST, CASE and if use the enclosing coalesce destination',()=>{
 for(const sql of [
  'SELECT coalesce(CAST(?1 AS INTEGER), CASE WHEN ?2 THEN ?3 ELSE ifnull(?4,7) END)',
  'SELECT coalesce(CAST(?1 AS INTEGER), if(?2,?3,?4),7)',
 ]){
  const {ops}=program(sql);
  const target=ops.find(op=>op.code==='NotNull').p1;
  assert.equal(ops.find(op=>op.code==='Cast').p1,target);
  for(const op of ops.filter(op=>op.code==='Variable'&&op.p1!==2))assert.equal(op.p2,target);
  assert.equal(ops.filter(op=>op.code==='Copy').length<=1,true); // projection delivery only
 }
});
