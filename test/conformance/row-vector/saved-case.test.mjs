import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../../src/index.ts';
import {parseSql} from '../../../src/internal/parse.ts';
import {compileScalarSelect,compileTableSelect} from '../../../src/internal/vdbe.ts';
import {expandAndResolveSelect,resolvedSourceColumnDemand} from '../../../src/internal/resolve.ts';
import {loadSchemaGraph} from '../../../src/internal/schema.ts';
import {btreeFromConnection} from '../../../src/internal/btree.ts';

// Expected results checked with pinned SQLite 3.53.4 on the same images.
// This companion does not contribute canonical conformance credit.
test('linked vector base has one producer and original field semantics at both arm guards',async()=>{
 const sql="SELECT CASE (SELECT CAST(?1 AS INTEGER), ?2 COLLATE nocase) WHEN ('2',?3) THEN ?4 WHEN (2,?5) THEN ?6 ELSE ?7 END AS x";
 const db=await fixture('utf8',1);
 let ops;
 try{({ops}=compileScalarSelect(parseSql(sql).statement,'utf-8',undefined,undefined,undefined,loadSchemaGraph(db),btreeFromConnection(db)));}finally{db.close();}
 const variables=ops.filter(op=>op.code==='Variable');
 assert.deepEqual(variables.map(op=>op.p1),[1,2,3,4,5,6,7]);
 const cast=ops.find(op=>op.code==='Cast'&&op.p1===variables[0].p2);
 assert.ok(cast);assert.equal('p2' in cast,false); // in-place on the input destination
 const source=[cast.p1,variables[1].p2];
 const eq=ops.filter(op=>op.code==='Binary'&&op.op==='=');
 assert.deepEqual(eq.map(op=>[op.affinity,op.collation]),[['integer','binary'],['blob','nocase'],['integer','binary'],['blob','nocase']]);
 const before=(reg,limit)=>ops.findLastIndex((op,i)=>i<limit&&['Copy','Cast','Variable'].includes(op.code)&&op.p2===reg);
 const saved=eq.map(op=>{
  const at=before(op.p1,ops.indexOf(op));
  assert.equal(ops[at].code,'Copy');
  return ops[at].p1;
 });
 assert.deepEqual(saved.slice(0,2),saved.slice(2));
 for(const [field,reg] of saved.slice(0,2).entries()){
  let at=ops.indexOf(eq[0]);
  for(let r=reg;r!==source[field];){
   at=before(r,at);
   assert.ok(at>ops.indexOf(variables[1]));
   assert.equal(ops[at].code,'Copy');
   r=ops[at].p1;
  }
 }
 const guards=eq.filter((_,i)=>i%2===1).map(op=>{
  const at=ops.indexOf(op), [and,short,guard]=ops.slice(at+1,at+4);
  assert.equal(and.p2,op.p3);
  assert.equal(short.jump,at+3);
  assert.equal(guard.code,'IfNot');
  assert.equal(guard.p1,and.p3);
  return guard;
 });
 const join=ops[guards[0].p2-1].p2;
 const target=variables[6].p2;
 for(const [i,guard] of guards.entries()){
  const then=variables[3+i*2],next=variables[4+i*2];
  assert.ok(ops.indexOf(guard)<ops.indexOf(then)&&ops.indexOf(then)<guard.p2&&guard.p2<=ops.indexOf(next));
  assert.deepEqual(ops[guard.p2-1],{code:'Goto',p2:join});
  assert.equal(then.p2,target);
  assert.equal(ops[guard.p2-2],then);
 }
 assert.equal(ops[join-1],variables[6]);
});
const cases=JSON.parse(readFileSync(new URL('./saved-case-cases.json',import.meta.url)));

test('linked capture contributes physical demand without changing lexical ownership',async()=>{
 const db=await fixture('utf8',1);
 try{
  const schema=loadSchemaGraph(db),database=btreeFromConnection(db);
  for(const [name,columns,readers,tableLookup] of [
   ['indexed correlated CASE projection',['a','b','c'],['OpenRead','OpenIndex'],true],
   ['transitive indexed correlation',['a','c'],['OpenRead','OpenIndex'],true],
   ['covering correlated CASE with rowid',['c','rowid'],['OpenIndex'],false],
   ['correlated projection with positioned table',['a','b','c'],['OpenRead'],false],
  ]){
   const select=parseSql(cases.find(entry=>entry[0]===name)[1]).statement;
   const plan=expandAndResolveSelect(select,schema),source=plan.sources[0];
   const c=source.table.columns.findIndex(column=>column.name==='c');
   assert.deepEqual([...new Set(plan.columnUses.map(use=>use.columnIndex))],[c],name);
   const needed=[...resolvedSourceColumnDemand(plan).get(source)];
   assert.deepEqual(needed.map(index=>index<0?'rowid':source.table.columns[index].name).sort(),columns,name);
   const {ops}=compileTableSelect(select,schema,database,100);
   const opens=ops.filter(op=>['OpenRead','OpenIndex'].includes(op.code));
   assert.deepEqual(opens.map(op=>op.code).sort(),[...readers].sort(),name);
   assert.equal(ops.some(op=>op.code==='DeferredSeek'),tableLookup,name);
   if(tableLookup){
    const seek=ops.findIndex(op=>op.code==='DeferredSeek');
    const tableCursor=opens.find(op=>op.code==='OpenRead').p2;
    assert.ok(ops.findIndex(op=>op.code==='Column'&&op.p3===tableCursor&&op.p1===source.table.columns.findIndex(column=>column.name==='a'))>seek,name);
   }
  }
 }finally{db.close();}
});
const sqliteError=(message,extendedCode=1)=>({name:'JSQLiteError',kind:'sqlite',code:1,extendedCode,message});
const rowMisuse='row value misused', expectedOne='sub-select returns 2 columns - expected 1';
const siblingErrors=[
 ['I-C88: direct scalar SELECT and tuple','SELECT (SELECT 1,2), (3,4)',rowMisuse],
 ['I-C88: negated SELECT and tuple','SELECT -(SELECT 1,2), (3,4)',rowMisuse],
 ['I-C88: negated linked CASE SELECT and tuple','SELECT -(SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END,2), (3,4)',rowMisuse],
 ['I-C88: isolated negated SELECT','SELECT -(SELECT 1,2)',expectedOne],
 ['I-C88: isolated arithmetic tuple','SELECT 1+(3,4)',rowMisuse],
 ['I-C88: direct width before deferred arithmetic tuple','SELECT (SELECT 1,2), 1+(3,4)',expectedOne],
 ['I-C88: deferred arithmetic tuple before direct width','SELECT 1+(3,4), (SELECT 1,2)',expectedOne],
 ['I-C88: deferred negated tuple before direct width','SELECT -(3,4), (SELECT 1,2)',expectedOne],
 ['I-C88: direct width before an entered function argument','SELECT (SELECT 1,2), 1+abs((3,4))',rowMisuse],
 ['I-C88: CASE width before bare arithmetic tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 1+(3,4)',expectedOne],
 ['I-C88: bare arithmetic tuple before CASE width','SELECT 1+(3,4), CASE 1 WHEN (SELECT 1,2) THEN 7 END',expectedOne],
 ['I-C88: CASE width before plus-wrapped arithmetic tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 1+ +(3,4)',expectedOne],
 ['I-C88: CASE width before COLLATE-wrapped arithmetic tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 1+ ((3,4) COLLATE binary)',expectedOne],
 ['I-C88: CASE width before function-bearing arithmetic tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 1+ (abs(3),4)',rowMisuse],
 ['I-C88: CASE width before wrapped function-bearing tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 1+ +(abs(3),4)',rowMisuse],
 ['unary minus defers a tuple after direct width','SELECT (SELECT 1,2), -(3,4)',expectedOne],
 ['unary minus enters a function-bearing tuple','SELECT (SELECT 1,2), -(abs(3),4)',rowMisuse],
 ['value NOT takes a temporary','SELECT (SELECT 1,2), NOT (3,4)',expectedOne],
 ['bitwise complement takes a temporary','SELECT (SELECT 1,2), ~(3,4)',expectedOne],
 ['value AND codes its second operand as a temporary','SELECT (SELECT 1,2), ? AND (3,4)',expectedOne],
 ['value OR codes its first operand directly','SELECT (SELECT 1,2), (3,4) OR 0',rowMisuse],
 ['physical EList links expanded width until coding','SELECT (SELECT o.* FROM o), (3,4) FROM o NOT INDEXED',rowMisuse],
 ['resolver still reports a later missing name','SELECT (SELECT 1,2), missing', 'no such column: missing'],
 ['wide child still resolves its names','SELECT (SELECT 1,missing), (3,4)', 'no such column: missing'],
 ['compound child still validates its own widths','SELECT (SELECT 1,2 UNION ALL SELECT 1), (3,4)', 'SELECTs to the left and right of UNION ALL do not have the same number of result columns'],
 ['I-C86 e: CASE and scalar tuple','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, (3,4)',rowMisuse],
 ['I-C86 f: CASE and CASE','SELECT CASE WHEN 1 THEN 7 ELSE +(SELECT 1,2) END, CASE 1 WHEN 1 THEN (3,4) END',rowMisuse],
 ['I-C86 a: wrapped base and CASE','SELECT CASE +(1,2) WHEN (SELECT 1,2) THEN 7 END, CASE 1 WHEN 1 THEN (3,4) END',rowMisuse],
 ['I-C86 b: vector guard only','SELECT CASE (1,2) WHEN (1,2) THEN +(SELECT 1,2) END, CASE (1,2) WHEN 1 THEN 7 END',expectedOne],
 ['I-C86 c: nested CASE','SELECT CASE CASE +(1,2) WHEN (SELECT 1,2) THEN 7 END WHEN 0 THEN (3,4) END',rowMisuse],
 ['I-C86 d: arithmetic temp, not siblings','SELECT CASE +(1,2) WHEN (SELECT 1,2) THEN 7 END + CASE 1 WHEN 1 THEN (3,4) END',expectedOne],
 ['I-C86 g: standalone width','SELECT CASE (1,2) WHEN (1,2) THEN +(SELECT 1,2) END',expectedOne],
 ['main body wins over queued init, init first','SELECT CASE +(1,2) WHEN 1 THEN 7 END, CASE 1 WHEN 1 THEN (SELECT 1,2,3) END','sub-select returns 3 columns - expected 1'],
 ['main body wins over queued init, init last','SELECT CASE 1 WHEN 1 THEN (SELECT 1,2,3) END, CASE +(1,2) WHEN 1 THEN 7 END','sub-select returns 3 columns - expected 1'],
 ['queued init does not trigger main-body vector guard','SELECT CASE +(1,2) WHEN 1 THEN 7 END, CASE (1,2) WHEN 1 THEN 7 ELSE +(SELECT 1,2) END',rowMisuse],
 ['later SELECT width cannot replace the earlier message','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, CASE 1 WHEN 1 THEN (SELECT 1,2,3) END',expectedOne],
 ['nested scalar child reports into its enclosing list','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END), (3,4)',rowMisuse],
 ['nested WHERE shares the enclosing main-body state','SELECT (SELECT CASE 1 WHEN 1 THEN 7 END WHERE CASE 1 WHEN (SELECT 1,2) THEN 0 END), (3,4)',rowMisuse],
 ['pending main-body error skips valid-width scalar child','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, (SELECT CASE 1 WHEN 1 THEN (3,4) END)',expectedOne],
 ['arithmetic temp containing a call still codes inline','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END + CASE 1 WHEN abs(1) THEN (3,4) END',rowMisuse],
 ['bounded sorter codes ORDER-referenced vector before payload','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, CASE (1,2) WHEN 1 THEN 7 END FROM o NOT INDEXED ORDER BY 2 LIMIT 1',rowMisuse],
 ['linked vector comparison reports into enclosing EList','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) = (1,2), (3,4)',rowMisuse],
 ['saved linked CASE base reports into enclosing EList','SELECT CASE (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) WHEN (1,2) THEN 7 END, (3,4)',rowMisuse],
 ['saved linked BETWEEN base reports into enclosing EList','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) BETWEEN (1,2) AND (2,3), (3,4)',rowMisuse],
 ['pending width skips the next linked vector SELECT','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) = (SELECT (3,4),2)',expectedOne],
 ['pending width does not skip an entered inline vector field','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) = (+(abs(3),4),2)',rowMisuse],
 ['entered physical scalar child reports into enclosing EList','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END FROM o NOT INDEXED), (3,4)',rowMisuse],
 ['linked vector child shares physical outer EList diagnostics','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, 2) = (1,2), (3,4) FROM o NOT INDEXED',rowMisuse],
 ['physical scalar child shares physical outer EList diagnostics','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END FROM o NOT INDEXED), (3,4) FROM o NOT INDEXED',rowMisuse],
 ['physical vector child shares singleton outer EList diagnostics','SELECT (SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END,o.a FROM o NOT INDEXED) = (1,2), (3,4)',rowMisuse],
 ['physical EList shares diagnostics','SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, CASE 1 WHEN 1 THEN (3,4) END FROM o NOT INDEXED',rowMisuse],
];
const siblingRows=[
 ['guarded CASE values','SELECT CASE (1,2) WHEN (1,2) THEN 7 END AS x, CASE WHEN 1 THEN 9 ELSE abs(-9223372036854775808) END AS y',7n],
 ['EXISTS skips the erroneous EList','SELECT EXISTS(SELECT CASE 1 WHEN (SELECT 1,2) THEN 7 END, (3,4)) AS x, 9 AS y',1n],
];
async function fixture(encoding,header){
 const bytes=readFileSync(new URL(`../../fixtures/or-rowid/${encoding}.db`,import.meta.url));
 assert.equal(bytes.readUInt32BE(56),header);
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(bytes);
 try{return await open('https://fixture.invalid/saved-vector-case.db');}finally{globalThis.fetch=fetch;}
}
for(const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]){
 test(`${encoding}: saved vector CASE`,async t=>{
  const db=await fixture(encoding,header);
  try{
   await t.test('ordered SELECT result-list diagnostics',async list=>{
    for(const [name,sql,message] of siblingErrors)await list.test(name,()=>{
     assert.throws(()=>db.prepare(sql),sqliteError(message));
    });
    for(const [name,sql,x] of siblingRows)await list.test(name,async()=>{
     const {statement:stmt}=db.prepare(sql);
     try{
      assert.equal(stmt.columnCount,2);
      assert.deepEqual([0,1].map(i=>{const m=stmt.columnMetadata(i);return [m.name,m.declaredType,m.database,m.table,m.origin];}),[['x',null,null,null,null],['y',null,null,null,null]]);
      for(let cycle=0;cycle<2;cycle++){
       assert.equal(await stmt.step(),'row');
       assert.deepEqual([0,1].map(i=>[stmt.columnType(i),stmt.column(i)]),[['integer',x],['integer',9n]]);
       assert.equal(await stmt.step(),'done');stmt.reset();
      }
     }finally{stmt.finalize();}
    });
   });
   for(const [name,sql,wanted,binds,rebound,extendedCode] of cases)await t.test(name,async()=>{
    if(typeof wanted==='string'){
     assert.throws(()=>db.prepare(sql),sqliteError(wanted,extendedCode));return;
    }
    const {statement:stmt}=db.prepare(sql);
    try{
     assert.equal(stmt.columnCount,1);
     const m=stmt.columnMetadata(0);
     assert.deepEqual([m.name,m.declaredType,m.database,m.table,m.origin],['x',null,null,null,null]);
     for(let cycle=0;cycle<2;cycle++){
      if(binds)stmt.bind(1,binds[cycle]);
      if(wanted?.step){
       await assert.rejects(stmt.step(),sqliteError(wanted.step));
      }else{
       const expected=binds&&cycle===1?rebound:wanted;
       assert.equal(await stmt.step(),'row');
       assert.deepEqual([stmt.columnType(0),stmt.column(0)],expected===null?['null',null]:['integer',BigInt(expected)]);
       assert.equal(await stmt.step(),'done');
      }
      if(wanted?.step)assert.throws(()=>stmt.reset(),sqliteError(wanted.step));
      else stmt.reset();
     }
    }finally{stmt.finalize();}
   });
  }finally{db.close();}
 });
}
