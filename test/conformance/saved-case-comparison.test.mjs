import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileScalarSelect} from '../../src/internal/vdbe.ts';

// Expected values checked against pinned SQLite 3.53.4 on these same images.
// This is an affected-path companion, not canonical conformance credit.
export const cases = [
 ['rowid projection', "SELECT CASE id WHEN '1' THEN 7 ELSE 9 END AS x FROM o LIMIT 1", [7n]],
 ['numeric column and rebound text WHEN', 'SELECT CASE a WHEN ?1 THEN 7 ELSE 9 END AS x FROM o WHERE c=5', [7n], ['02','03']],
 ['affinity from WHEN column', "SELECT CASE '02' WHEN a THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [7n]],
 ['cast text affinity', "SELECT CASE CAST('02' AS TEXT) WHEN 2 THEN 7 WHEN '02' THEN 8 ELSE 9 END AS x", [8n]],
 ['text affinity on either side', "SELECT CASE CAST('2' AS TEXT) WHEN 2 THEN 7 ELSE 9 END AS x, CASE 2 WHEN CAST('2' AS TEXT) THEN 7 ELSE 9 END AS y", [7n,7n]],
 ['no affinity from unary plus', "SELECT CASE +a WHEN '02' THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [9n]],
 ['numeric affine base with explicit collation', "SELECT CASE a COLLATE binary WHEN '02' COLLATE nocase THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [7n]],
 ['right explicit overrides implicit', "SELECT CASE b WHEN 'BETA' COLLATE binary THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [9n]],
 ['left explicit wins without acquiring losing name', "SELECT CASE b COLLATE nocase WHEN 'BETA' COLLATE nonesuch THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [7n]],
 ['keep stored text for a later non-affine comparison', "SELECT CASE '02' WHEN c THEN 7 WHEN '02' THEN 8 ELSE 9 END AS x FROM o WHERE c=5", [8n]],
 ['NULL equality is not IS', 'SELECT CASE a WHEN NULL THEN 7 END AS x FROM o WHERE c=7', [null]],
 ['CASE predicate', "SELECT id AS x FROM o WHERE CASE a WHEN '2' THEN 1 WHEN '3' THEN 0 ELSE 0 END ORDER BY id", [2n], undefined, ['x','INTEGER','main','o','id']],
 ['lazy WHEN THEN and ELSE', "SELECT CASE a WHEN '1' THEN abs(-9223372036854775808) WHEN '02' THEN 7 WHEN abs(-9223372036854775808) THEN 8 ELSE abs(-9223372036854775808) END AS x FROM o WHERE c=5", [7n]],
 ['saved scalar SELECT affinity', "SELECT CASE (SELECT a FROM o WHERE c=5) WHEN '02' THEN 7 ELSE 9 END AS x", [7n]],
 ['searched CASE and comparison controls', "SELECT CASE WHEN a BETWEEN '02' AND '02' AND a='02' THEN 7 ELSE 9 END AS x FROM o WHERE c=5", [7n]],
];

for (const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]) {
 test(`${encoding}: saved CASE public prepare/step`,async()=>{
  const bytes=readFileSync(new URL(`../fixtures/or-rowid/${encoding}.db`,import.meta.url));
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;try{db=await open('https://fixture.invalid/saved-case.db');}finally{globalThis.fetch=fetch;}
  try {
   const failures=[];
   for(const [name,sql,wanted,binds,origin] of cases){
    const stmt=db.prepare(sql).statement;
    try {
     assert.equal(stmt.columnCount,wanted.length,name);
     for(let i=0;i<wanted.length;i++) {
      const m=stmt.columnMetadata(i);
      assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],origin??[i===0?'x':'y',null,null,null,null],name);
     }
     for(let cycle=0;cycle<2;cycle++){
      if(binds)stmt.bind(1,binds[cycle]);
      assert.equal(await stmt.step(),'row',name);
      const expected=binds&&cycle===1?[9n]:wanted;
      for(let i=0;i<expected.length;i++){
       const observed=[stmt.columnType(i),stmt.column(i)];
       const value=expected[i],target=[value===null?'null':'integer',value];
       if(observed[0]!==target[0]||observed[1]!==target[1])failures.push(`${name} cycle ${cycle}: ${observed.join(' ')} != ${target.join(' ')}`);
      }
      assert.equal(await stmt.step(),'done',name);
      stmt.reset();
     }
    } catch (error) {failures.push(`${name}: ${error.message}`);}
    finally {stmt.finalize();}
   }
   assert.deepEqual(failures,[]);
  } finally {db.close();}
 });
}

test('simple CASE emits one base producer, two comparisons and guarded demand',()=>{
 const parsed=parseSql("SELECT CASE abs(?1) WHEN '0' THEN abs(?2) WHEN abs(?3) THEN 7 ELSE abs(?4) END AS x");
 const {ops}=compileScalarSelect(parsed.statement,'utf-8');
 const comparisons=ops.filter(op=>op.code==='Binary'&&op.op==='=');
 assert.equal(comparisons.length,2);
 const variables=ops.filter(op=>op.code==='Variable');
 assert.deepEqual(variables.map(op=>op.p1),[1,2,3,4]);
 const base=ops.find(op=>op.code==='Function'&&op.args[0]===variables[0].p2);
 assert.ok(base);
 assert.equal(ops.filter(op=>op.code==='Function'&&op.args[0]===variables[0].p2).length,1);
 const guardAfter=(compare)=>{
  const at=ops.indexOf(compare),guard=ops[at+1];
  assert.equal(guard.code,'IfNot');assert.equal(guard.p1,compare.p3);
  return {at,guard};
 };
 const [{at:first,guard:skipFirst},{at:second,guard:skipSecond}]=comparisons.map(guardAfter);
 const [then,next,otherwise]=variables.slice(1).map(op=>ops.indexOf(op));
 assert.ok(first<then&&then<skipFirst.p2&&skipFirst.p2<=next&&next<second);
 assert.ok(second<skipSecond.p2&&skipSecond.p2<=otherwise);
 const end=ops.findIndex((op,i)=>i>otherwise&&op.code==='ResultRow');
 const resume=ops[skipFirst.p2-1].p2;
 assert.ok(otherwise<resume&&resume<=end);
 for(const guard of [skipFirst,skipSecond])assert.deepEqual(ops[guard.p2-1],{code:'Goto',p2:resume});
 const publish=ops[end-1];
 assert.equal(publish.code,'Copy');
 assert.equal(publish.p2,ops[end].p1);
 const target=publish.p1;
 const armWrites=[ops[skipFirst.p2-2],ops[skipSecond.p2-2],ops[resume-1]];
 assert.deepEqual(armWrites.map(op=>[op.code,op.p2]),[['Copy',target],['Integer',target],['Copy',target]]);
 for(const [write,variable] of [[armWrites[0],variables[1]],[armWrites[2],variables[3]]]){
  const at=ops.indexOf(write);
  assert.deepEqual(ops[at-1],{code:'Function',name:'abs',args:[variable.p2],p2:write.p1});
  assert.equal(ops[at-3].code,'Once');
  assert.equal(ops[at-3].p2,at);
 }
 assert.equal(armWrites[1].p1,7n);
 for(const compare of comparisons){
  const copy=ops.findIndex(op=>op.code==='Copy'&&op.p1===base.p2&&op.p2===compare.p1);
  assert.ok(ops.indexOf(base)<copy&&copy<ops.indexOf(compare));
  assert.equal(compare.affinity,'blob');
 }
});
