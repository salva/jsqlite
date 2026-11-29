import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {test} from 'node:test';

const root=fileURLToPath(new URL('../..',import.meta.url));
const fixture='test/fixtures/generations/g-fee22cf861600cad6529c65e4a6561aeedca2a0405e64643575b7752aa9d2fd0/generated';
const retainedCte='WITH c AS MATERIALIZED (SELECT a FROM t1) ';
const cases=[
 ['scalar','SELECT abs(10) BETWEEN 5 AND 15',[],[[1n]]],
 ['case','SELECT CASE WHEN ?1 BETWEEN 5 AND 15 THEN (?1,2) < (10,3) ELSE NULL END',[8n],[[1n]]],
 ['table','SELECT a, CASE WHEN a BETWEEN 2 AND 6 THEN c ELSE NULL END FROM t1 ORDER BY a',[],[[1n,null],[3n,'alpha'],[5n,null],[7n,null]]],
 ['outer join','SELECT l.a,r.b FROM t1 l LEFT JOIN t1 r ON (r.a,l.a) BETWEEN (l.a+2,0) AND (l.a+2,9) AND r.b<8 ORDER BY l.a',[],[[1n,4n],[3n,6n],[5n,null],[7n,null]]],
 ['aggregate','SELECT sum(CASE WHEN a BETWEEN 2 AND 6 THEN b ELSE 0 END) FROM t1 HAVING max(a) BETWEEN 5 AND 9',[],[[10n]]],
 ['compound',"SELECT CASE WHEN ?1 BETWEEN 1 AND 2 THEN 2.5 ELSE 0 END AS k UNION ALL SELECT x'00ff' ORDER BY k",[2n],[[2.5],[new Uint8Array([0,255])]]],
 ['nested','SELECT (1,2) BETWEEN (SELECT 1,1) AND (SELECT 1,3), (1,2) IN ((1,NULL),(1,3))',[],[[1n,null]]],
 ['retained','SELECT t.a FROM (SELECT a FROM t1 ORDER BY a LIMIT 2) t ORDER BY (SELECT (SELECT t.a)) DESC',[],[[3n],[1n]]],
 ['physical CF03','SELECT (SELECT count(*)+?1 FROM t1 UNION ALL SELECT ?2 FROM t1 LIMIT ?3 OFFSET ?4)',[5n,17n,1n,0n],[[9n]]],
 ['retained fill','WITH c AS MATERIALIZED (SELECT ?1 AS n FROM t1) SELECT (SELECT count(*) FROM c HAVING 1 UNION ALL SELECT count(*) FROM t1)',['live'],[[4n]]],
 ['corrected cursor',`${retainedCte}SELECT (SELECT count(*) FROM c HAVING 0 UNION ALL SELECT a FROM t1 LIMIT 1 OFFSET 1) AS result`,[],[[3n]]],
 ['enclosing join',`${retainedCte}SELECT (SELECT count(*) FROM c HAVING ?2 UNION ALL SELECT r.a FROM t1 r WHERE r.a>=x.a LIMIT 1 OFFSET ?1) AS result FROM t1 x JOIN t1 y ON x.a=y.a WHERE x.a<=3 ORDER BY x.a`,[1n,0n],[[3n],[5n]]],
 ['enclosing aggregate',`${retainedCte}SELECT (SELECT count(*) FROM c HAVING ?2 UNION ALL SELECT r.a FROM t1 r WHERE r.a>=x.a LIMIT 1 OFFSET ?1) AS result, count(*) AS n FROM t1 x WHERE x.a=3`,[1n,0n],[[5n,1n]]],
];

// Actual Program graph, including non-enumerable operands, descriptor flags,
// aliases and absolute PCs. No private fields or closure identity/body proof.
function snapshot(value,seen=new Map()) {
 if(typeof value==='symbol')return ['symbol',String(value)];
 if(value===null||typeof value!=='object'&&typeof value!=='function')return value;
 if(seen.has(value))return ['reference',seen.get(value)];
 seen.set(value,seen.size);
 const entries=Reflect.ownKeys(value).map(key=>{
  const d=Object.getOwnPropertyDescriptor(value,key);
  return [snapshot(key),d.enumerable,d.configurable,
   'value' in d?['data',d.writable,snapshot(d.value,seen)]:['accessor',d.get?.name,d.set?.name]];
 });
 const collection=value instanceof Map?[...value].map(pair=>snapshot(pair,seen)):
  value instanceof Set?[...value].map(item=>snapshot(item,seen)):null;
 return [Object.getPrototypeOf(value)?.constructor?.name,Object.isExtensible(value),entries,collection];
}

async function exercise(tree,encoding) {
 const load=relative=>import(pathToFileURL(resolve(tree,'src',relative)).href);
 const {open,JSQLiteError}=await load('index.ts');
 const {parseSql}=await load('internal/parse.ts');
 const {btreeFromConnection}=await load('internal/btree.ts');
 const {loadSchemaGraph,sourceFreeSchemaGraph}=await load('internal/schema.ts');
 const {compileSelect}=await load('internal/select-compiler.ts');
 const {selectGraphNeedsSchema}=await load('internal/admission.ts');
 const {lowerOrdinaryCtes}=await load('internal/cte.ts');
 const originalFetch=globalThis.fetch;
 let db;
 try {
  globalThis.fetch=async()=>new Response(readFileSync(resolve(root,fixture,`subquery-${encoding}.db`)));
  db=await open('https://fixture.invalid/expression-compiler.db');
  const database=btreeFromConnection(db),results=[];
  for(const [label,sql,bindings,expected] of cases){
   const parsed=parseSql(sql).statement;
   const schema=selectGraphNeedsSchema(parsed)?loadSchemaGraph(db):sourceFreeSchemaGraph(db);
   const select=lowerOrdinaryCtes(parsed)??parsed;
   const program=compileSelect(select,schema,database,database.encoding,Number.MAX_SAFE_INTEGER,10_000_000,1_000_000_000,
    Object.freeze({maxEntries:100_000,maxKeyBytes:16*1024*1024,maxBytes:256*1024*1024}),false);
   assert.ok(Object.isFrozen(program),label);
   if(label==='scalar'){
    const {ops}=program,fn=ops.filter(op=>op.code==='Function');
    assert.equal(fn.length,1);
    const copies=ops.filter(op=>op.code==='Copy'&&op.p1===fn[0].p2);
    const bounds=ops.filter(op=>op.code==='Binary'&&['>=','<='].includes(op.op));
    assert.deepEqual(bounds.map(op=>op.op),['>=','<=']);
    assert.deepEqual(bounds.map(op=>op.p1),copies.map(op=>op.p2));
    assert.equal(ops.filter(op=>op.code==='Boolean'&&op.kind==='and').length,1);
   }
   if(label==='case'){
    assert.equal(program.ops.find(op=>op.code==='ShortCircuit').jumpIfNull,true);
    assert.ok(program.ops.some(op=>op.code==='ElseEq'));
   }
   const {statement:s,tail,tailOffset}=db.prepare(sql+'; SELECT 99');
   const rows=[],types=[];
   try {
    const columns=Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i));
    const params=Array.from({length:s.parameterCount},(_,i)=>s.parameterName(i+1));
    bindings.forEach((value,i)=>s.bind(i+1,value));
    while(await s.step()==='row'){
     rows.push(Array.from({length:s.columnCount},(_,i)=>s.column(i)));
     types.push(Array.from({length:s.columnCount},(_,i)=>s.columnType(i)));
    }
    assert.deepEqual(rows,expected,label);
    const storage=value=>value===null?'null':typeof value==='bigint'?'integer':typeof value==='number'?'real':typeof value==='string'?'text':'blob';
    assert.deepEqual(types,expected.map(row=>row.map(storage)),label);
    if(label==='case'){
     s.reset();s.bind(1,null);
     assert.equal(await s.step(),'row');assert.equal(s.columnType(0),'null');
     assert.equal(await s.step(),'done');
    }
    results.push([label,snapshot(program),rows,types,columns,params,tail,tailOffset]);
   } finally{s.finalize();}
  }
  for(const [sql,message] of [
   ['SELECT (1,2) BETWEEN (1,2,3) AND (7,8)','row value misused'],
   ['SELECT a+missing FROM t1','no such column: missing'],
   ['SELECT a = c COLLATE missing FROM t1','no such collation sequence: missing'],
  ])assert.throws(()=>db.prepare(sql),error=>{
   assert.ok(error instanceof JSQLiteError);
   assert.equal(error.kind,'sqlite');assert.equal(error.message,message);
   results.push([sql,error.kind,error.code,error.extendedCode,error.message]);return true;
  });
  return results;
 } finally{db?.closeDeferred();globalThis.fetch=originalFetch;}
}

for(const encoding of ['utf8','utf16le','utf16be'])test(`expression compiler caller parity: ${encoding}`,async()=>{
 const candidate=await exercise(root,encoding);
 if(process.env.JSQLITE_EXPRESSION_COMPARE_BASE){
  const baseline=await exercise(process.env.JSQLITE_EXPRESSION_COMPARE_BASE,encoding);
  for(let i=0;i<candidate.length;i++)assert.deepEqual(candidate[i],baseline[i],candidate[i][0]);
 }
});

test('recursive expression emission is compiler-owned',()=>{
 const compiler=readFileSync(resolve(root,'src/internal/expression-compiler.ts'),'utf8');
 const vm=readFileSync(resolve(root,'src/internal/vdbe.ts'),'utf8');
 assert.doesNotMatch(vm,/function compileExpressionTree\(/);
 assert.match(vm,/createExpressionCompiler\(expressionFromReduction\)/);
 assert.match(compiler,/function compileExpressionTree\(/);
 assert.match(compiler,/ops\.push\(\{code:'Not'/);
 assert.doesNotMatch(compiler,/from ['"](?:\.\/vdbe|\.\.\/index)\.ts['"]/);
});
