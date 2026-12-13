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
 const source=[cast.p2,variables[1].p2];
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
 const target=ops[join-1].p2;
 for(const [i,guard] of guards.entries()){
  const then=variables[3+i*2],next=variables[4+i*2];
  assert.ok(ops.indexOf(guard)<ops.indexOf(then)&&ops.indexOf(then)<guard.p2&&guard.p2<=ops.indexOf(next));
  assert.deepEqual(ops[guard.p2-1],{code:'Goto',p2:join});
  assert.deepEqual(ops[guard.p2-2],{code:'Copy',p1:then.p2,p2:target});
 }
 assert.deepEqual(ops[join-1],{code:'Copy',p1:variables[6].p2,p2:target});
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
