import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {privateAccounting} from './public-api-adapter.mjs';

function finalizedProgram(file,sql){
 const storage=ImmutableStorage.open(readFileSync(file));
 try{
  const database=btreeFromStorage(storage);
  return compileSelect(parseSql(sql).statement,loadSchemaGraph({[storageOwner]:storage}),database,database.encoding,100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false);
 }finally{storage.close()}
}

const from='FROM storage_values s WHERE s.id BETWEEN -9223372036854775808 AND 1';
const star=`SELECT s.* ${from}`;
const explicit=`SELECT s.id,s.k,s.i,s.r,s.t,s.b ${from}`;
const named=`SELECT s.id AS id,s.k AS sortkey,s.i,s.r,s.t,s.b ${from}`;
const computed=`SELECT s.id,CASE WHEN s.id=1 THEN 'a' ELSE 'Z' END AS sortkey ${from}`;
const scalar=(p,filter='',linked=false)=>`SELECT (SELECT d.id FROM (${p}) d${filter}) AS picked, 99 AS tail${linked?' FROM storage_values outer_s WHERE outer_s.id=1':''}`;
export const queries=[`${star} ORDER BY 2`,`${star} ORDER BY 7`,scalar(star),scalar(`${star} ORDER BY 2`),scalar(`${star} ORDER BY 7`),scalar(`${explicit} ORDER BY 2`),scalar(`${named} ORDER BY sortkey`),scalar(`${named} ORDER BY 2`),scalar(`${star} ORDER BY 2+0`),scalar(`${computed} ORDER BY 2 COLLATE NOCASE`),scalar(`${computed} ORDER BY 2`),scalar(`${star} LIMIT 1`,' WHERE d.id<>1'),scalar(`${star} ORDER BY 2 LIMIT 1`,' WHERE d.id<>1'),scalar(`${star} ORDER BY 2 LIMIT 1`,' WHERE d.id=1'),scalar(`${star} ORDER BY 7 LIMIT 1`,' WHERE d.id=1'),scalar(`${star} ORDER BY 2 LIMIT 1`,' WHERE d.id=1',true),scalar(`${star} ORDER BY 7 LIMIT 1`,' WHERE d.id=1',true)];

queries.push(scalar(`${star} ORDER BY 2 COLLATE NOCASE DESC NULLS LAST`),scalar(`${star} ORDER BY 2 COLLATE NOCASE DESC NULLS LAST LIMIT 1`,' WHERE d.id IS NOT NULL'));
// The consumer's AS k must not capture the producer's selected bare k.
const bare=`SELECT id,k ${from}`;
queries.push(`SELECT (SELECT d.id AS k FROM (${bare} ORDER BY 2) d) AS picked, 99 AS tail`,
 `SELECT (SELECT d.id AS k FROM (${bare} ORDER BY 2 LIMIT 1) d WHERE d.id IS NOT NULL) AS picked, 99 AS tail`);

export const retainedSlotQueries=[
 'SELECT * FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x',
 'SELECT * FROM (SELECT a,b,c,-a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x',
 'SELECT x.k,x.a,x.c FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x',
 'SELECT x.k,x.a,x.c FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x ORDER BY x.a',
 'SELECT x.k,x.a,x.j,x.b FROM (SELECT -a AS k,t1.*,b+1 AS j FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x',
 'SELECT x.k,x.a,x.j,x.b FROM (SELECT -a AS k,a,b,c,b+1 AS j FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x',
 'SELECT x.k,x.b,x.a FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x WHERE x.b=6',
 'SELECT (SELECT x.k FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x WHERE x.b=6),99',
 'SELECT (SELECT x.k FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x WHERE x.b=4),99',
 'SELECT (SELECT x.k FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x WHERE x.b=8),99',
 'SELECT * FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY 1 DESC LIMIT 2 OFFSET 1) x',
 'SELECT x.k,x.a,x.c FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k) x ORDER BY x.a',
 'SELECT x.k,x.a,y.b FROM (SELECT *, -a AS k FROM t1 NOT INDEXED ORDER BY k LIMIT 2 OFFSET 1) x JOIN t1 y ON y.a=x.a ORDER BY x.k',
];

const retainedViewFrom='FROM (SELECT * FROM v1 ORDER BY vb LIMIT 3) x ORDER BY 1';
export const retainedViewQueries=['x.vb,x.vc','*','x.b,x.c'].map(fields=>`SELECT ${fields} ${retainedViewFrom}`);

const viewInput=process.env.NESTED_VIEW_NATIVE;
if(viewInput){
 const native=JSON.parse(readFileSync(viewInput));
 assert.deepEqual(native.map(image=>image.encoding),['UTF-8','UTF-16le','UTF-16be']);
 for(const image of native){
  assert.deepEqual(image.cases.map(c=>c.sql),retainedViewQueries);
  test(`retained view descriptor: ${image.encoding}`,async t=>{
   const bytes=readFileSync(image.file);
   const storage=ImmutableStorage.open(bytes);
   try{
    const database=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
    const errorMatches=(e,c)=>e.code===c.prepare&&e.extendedCode===c.extended&&e.message===c.error;
    for(const [entry,compile] of [
     ['compileTableSelect',select=>compileTableSelect(select,schema,database,100)],
     ['compileSelect',select=>compileSelect(select,schema,database,database.encoding,100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false)],
    ])for(const [i,c] of image.cases.entries())await t.test(`${entry}: ${c.sql}`,()=>{
     assert.equal(c.prepare,i===2?1:0);
     const run=()=>compile(parseSql(c.sql).statement);
     if(c.prepare)assert.throws(run,e=>errorMatches(e,c));
     else assert.deepEqual(run().columns,c.metadata);
    });
    // Compare prepare and metadata only: row delivery for this view is a
    // separate known runtime gap. Finalize without stepping this statement.
    const fetch=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);let db;
    try{
     db=await open('https://fixture.invalid/nested-view');
     for(const c of image.cases)await t.test(`public prepare: ${c.sql}`,()=>{
      if(c.prepare){assert.throws(()=>db.prepare(c.sql),e=>errorMatches(e,c));return;}
      const st=db.prepare(c.sql).statement;
      try{assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i)),c.metadata);}
      finally{st.finalize();}
     });
     const reuse=db.prepare('SELECT 99').statement;
     try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}
     finally{reuse.finalize();}
    }finally{db?.closeDeferred();globalThis.fetch=fetch;}
   }finally{storage.close();}
  });
 }
}

export const bindingQueries=[
 'SELECT (SELECT (SELECT d.a) FROM (SELECT * FROM t1 ORDER BY 1 DESC LIMIT 1) d) AS picked,99 AS tail',
 'SELECT (SELECT d.a FROM (SELECT * FROM t1 ORDER BY 1 DESC LIMIT 1) d WHERE EXISTS(SELECT d.a WHERE d.a>3)),99',
 'SELECT (SELECT (SELECT d.a) FROM (SELECT a,b,c FROM t1 ORDER BY 1 DESC LIMIT 1) d) AS picked,99 AS tail',
 'SELECT (SELECT d.a FROM (SELECT a,b,c FROM t1 ORDER BY 1 DESC LIMIT 1) d WHERE EXISTS(SELECT d.a WHERE d.a>3)),99',
];
for(const projection of ['*','a,b,c']){
 const producer=`SELECT ${projection} FROM t1 NOT INDEXED ORDER BY 1 DESC LIMIT 1 OFFSET 1`;
 bindingQueries.push(
  `SELECT (SELECT (SELECT d.a FROM t1 d WHERE d.a=1) FROM (${producer}) d),99`,
  `SELECT (SELECT (SELECT d.a+t1.a FROM t1 WHERE t1.a=1) FROM (${producer}) d),99`,
  `SELECT (SELECT d.a FROM (${producer}) d WHERE EXISTS(SELECT d.b WHERE d.b=6)),99`,
  `SELECT (SELECT d.a FROM (${producer}) d WHERE EXISTS(SELECT d.a WHERE d.a>5)),99`,
  `SELECT (SELECT d.a FROM (SELECT ${projection} FROM t1 NOT INDEXED WHERE a>1 LIMIT 1 OFFSET 1) d WHERE EXISTS(SELECT d.b WHERE d.b=d.a+1)),99`,
  `SELECT (SELECT d.a FROM (${producer}) d WHERE EXISTS(SELECT d.bad)),99`,
 );
 const bounded=`SELECT ${projection} FROM t1 ORDER BY 1 DESC LIMIT 1`;
 bindingQueries.push(
  `SELECT (SELECT (SELECT d.a FROM t2 d LIMIT 1) FROM (${bounded}) d),99`,
  `SELECT (SELECT (SELECT d.a FROM t1 d WHERE d.a=1 LIMIT 1) FROM (${bounded}) d),99`,
  `SELECT (SELECT (SELECT d.bad FROM t2 d LIMIT 1) FROM (${bounded}) d),99`,
  `SELECT (SELECT (SELECT d.a FROM t1 d, t1 d LIMIT 1) FROM (${bounded}) d),99`,
 );
}

bindingQueries.push(
 `SELECT (SELECT (SELECT d.v FROM t1 d WHERE d.a=1 LIMIT 1) FROM (SELECT a+0 AS v FROM t1 ORDER BY 1 DESC LIMIT 1) d),99`,
 `SELECT (SELECT d.a FROM (SELECT a,a+0 AS v FROM t1 ORDER BY 1 DESC LIMIT 1) d WHERE EXISTS(SELECT 1 FROM t1 d WHERE d.a=1 AND d.v>3)),99`,
);

if(process.env.NESTED_BINDING_NATIVE){
 for(const image of JSON.parse(readFileSync(process.env.NESTED_BINDING_NATIVE)))test(`retained correlation register edges: ${image.encoding}`,()=>{
  const storage=ImmutableStorage.open(readFileSync(image.file));
  let roots;
  try {const tables=loadSchemaGraph({[storageOwner]:storage}).tables;roots=[tables.get('t1').rootPage,tables.get('t2').rootPage];} finally {storage.close();}
  const [root,otherRoot]=roots;
  for(const sql of bindingQueries.filter(sql=>sql.includes('ORDER BY 1 DESC LIMIT 1) d')&&(sql.includes('d.a FROM t2 d')||sql.includes('d.a FROM t1 d WHERE')))){
   const {ops}=finalizedProgram(image.file,sql);
   const fallsThrough=sql.includes('FROM t2 d');
   const reads=ops.filter(op=>op.code==='OpenRead');
   assert.deepEqual(reads.map(op=>op.p1),[root,fallsThrough?otherRoot:root]);
   const [producer,local]=reads;
   assert.notEqual(producer.p2,local.p2);
   const childStart=ops.indexOf(local),insertAt=ops.findIndex(op=>op.code==='SorterInsert');
   const insert=ops[insertAt];
   const scalarBody=ops.slice(childStart,insertAt);
   // The final Rowid in this interval is the producer sort key, not the
   // child result. Follow the child's rowid through its scalar copies.
   const key=scalarBody.findLast(op=>op.code==='Rowid');
   assert.equal(key?.p1,producer.p2);
   assert.equal(key?.p2,insert.keyStart);
   const body=scalarBody.slice(0,scalarBody.indexOf(key));
   const rowids=body.filter(op=>op.code==='Rowid');
   assert.equal(rowids.length,fallsThrough?1:2);
   assert.ok(rowids.every(op=>op.p1===(fallsThrough?producer.p2:local.p2)));
   const result=rowids.at(-1),copy=body[body.indexOf(result)+1];
   assert.equal(copy.code,'Copy');
   assert.equal(copy.p1,result.p2);
   const payloadCopy=ops[insertAt-1];
   assert.equal(payloadCopy.code,'Copy');
   assert.equal(payloadCopy.p2,insert.payload);
   const scalarCopy=body[body.indexOf(copy)+1];
   assert.equal(scalarCopy.code,'Copy');
   assert.equal(scalarCopy.p1,copy.p2);
   assert.equal(scalarCopy.p2,payloadCopy.p1);
  }
  for(const sql of bindingQueries.filter(sql=>sql.includes('OFFSET 1')&&!sql.includes('d.bad'))){
   const {ops}=finalizedProgram(image.file,sql);
   const reads=ops.filter(op=>op.code==='OpenRead');
   assert.equal(reads.length,sql.includes('FROM t1 d WHERE')||sql.includes('t1.a FROM t1')?2:1);
   assert.ok(reads.every(op=>op.p1===root));
  }
  // The predicate uses b, which is not the scalar destination's a.
  for(const sql of bindingQueries.filter(sql=>sql.includes('d.b=6'))){
   const {ops}=finalizedProgram(image.file,sql);
   const insert=ops.find(op=>op.code==='SorterInsert');
   assert.ok(insert?.topN!==undefined);
   assert.equal(insert.payloadCount,2);
   const field=ops.slice(0,ops.indexOf(insert)).findLast(op=>op.code==='Column'&&op.p2===insert.payload+1);
   assert.equal(field?.p1,1);
   const drain=ops.findIndex(op=>op.code==='SorterData'&&op.p1===insert.p1);
   const data=ops[drain];
   assert.equal(data.count,2);
   assert.equal(ops[drain+1].code,'IfPos');
   const next=ops[drain+1].p2;
   assert.equal(ops[next].code,'SorterNext');
   assert.equal(ops[next].p2,drain);
   const predicate=ops.slice(drain+2,next);
   assert.ok(predicate.some(op=>op.code==='Copy'&&op.p1===data.p2+1));
   assert.ok(predicate.some(op=>op.code==='IfNot'&&op.p2===next));
   assert.ok(!predicate.some(op=>['Column','Rowid','Once'].includes(op.code)));
   assert.ok(ops.slice(next+1).some(op=>op.code==='Integer'&&op.p1===99n));
  }
 });
}

const slotInput=process.env.NESTED_SLOT_NATIVE;
const nativeInputs=[process.env.NESTED_ORDER_NATIVE,process.env.NESTED_BINDING_NATIVE,slotInput].filter(Boolean);
if(process.env.NESTED_ORDER_NATIVE){
 const native=JSON.parse(readFileSync(process.env.NESTED_ORDER_NATIVE));
 for(const image of native)test(`finalized producer ORDER: ${image.encoding}`,()=>{
  const flatten=finalizedProgram(image.file,queries[3]).ops;
  assert.equal(flatten.filter(op=>op.code==='ResultRow').length,1);
  assert.equal(flatten.filter(op=>op.code==='Halt').length,1);
  assert.ok(!flatten.some(op=>op.code==='InitCoroutine'));
  const flattenedInsert=flatten.find(op=>op.code==='SorterInsert');
  assert.ok(flattenedInsert);
  assert.ok(flatten.slice(0,flatten.indexOf(flattenedInsert)).some(op=>op.code==='Column'&&op.p1===1&&op.p2===flattenedInsert.keyStart));
  assert.notEqual(flattenedInsert.keyStart,flattenedInsert.payload);
  for(const sql of queries.slice(19,21)){
   const ops=finalizedProgram(image.file,sql).ops;
   const at=ops.findIndex(op=>op.code==='SorterInsert');
   assert.ok(at>=0);
   const {keyStart,payload}=ops[at];
   const key=ops.slice(0,at).findLast(op=>op.p2===keyStart&&['Column','Rowid','Copy'].includes(op.code));
   assert.equal(key?.code,'Column');
   assert.equal(key.p1,1); // producer k, not the consumer alias for id
   assert.notEqual(keyStart,payload);
  }
  const linked=finalizedProgram(image.file,queries[15]).ops;
  assert.ok(linked.some(op=>op.code==='InitCoroutine'));
  const nocase=finalizedProgram(image.file,queries[9]).ops;
  assert.ok(nocase.some(op=>op.code==='SorterOpen'&&op.keyInfo.terms[0].collation==='nocase'));
  for(const sql of queries.slice(17,19)){
   const program=finalizedProgram(image.file,sql);
   assert.ok(program.ops.some(op=>op.code==='SorterOpen'&&op.keyInfo.terms.some(term=>term.collation==='nocase'&&term.desc&&!term.nullsLarge)));
  }
  const ops=finalizedProgram(image.file,queries[13]).ops;
  const insert=ops.find(op=>op.code==='SorterInsert');
  assert.ok(insert?.topN!==undefined);
  assert.equal(ops.filter(op=>op.code==='ResultRow').length,1);
  const sorter=ops.find(op=>op.code==='SorterOpen');
  assert.equal(sorter.keyInfo.keyFieldCount,1);
  const insertAt=ops.indexOf(insert);
  assert.equal(insert.keyCount,1);
  assert.equal(insert.payloadCount,1);
  assert.notEqual(insert.keyStart,insert.payload);
  const latestWrite=(register)=>ops.slice(0,insertAt).findLast(op=>op.p2===register&&['Column','Rowid','Copy'].includes(op.code));
  const key=latestWrite(insert.keyStart),payload=latestWrite(insert.payload);
  assert.equal(key?.code,'Column');
  assert.equal(key.p2,insert.keyStart);
  assert.equal(key.p1,1); // k is the second stored column, not the rowid payload.
  assert.equal(payload?.code,'Copy');
  assert.equal(latestWrite(payload.p1)?.code,'Rowid');
  const capacityAt=ops.findIndex(op=>op.code==='Copy'&&op.p2===insert.topN);
  assert.ok(capacityAt>=0&&capacityAt<insertAt);
  const drain=ops.findIndex((op,i)=>i>insertAt&&op.code==='SorterData');
  const output=ops.findIndex(op=>op.code==='ResultRow');
  const drainOp=ops[drain];
  assert.equal(drainOp.p1,insert.p1);
  const rejectAt=ops.findIndex((op,i)=>i>drain&&op.code==='IfNot');
  assert.ok(drain<rejectAt&&rejectAt<output);
  const reject=ops[rejectAt];
  const comparison=ops.slice(drain+1,rejectAt).find(op=>op.code==='Binary'&&op.op==='=');
  assert.ok(comparison);
  assert.equal(comparison.p3,reject.p1);
  assert.ok(ops.slice(drain+1,rejectAt).some(op=>op.code==='Copy'&&op.p1===drainOp.p2&&op.p2===comparison.p1));
  const memAt=ops.findIndex((op,i)=>i>rejectAt&&op.code==='Copy'&&op.p1===drainOp.p2);
  assert.ok(rejectAt<memAt&&memAt<output);
  const accept=ops[memAt+1];
  const sibling=ops.findIndex((op,i)=>i>memAt&&op.code==='Integer'&&op.p1===99n);
  assert.equal(ops[reject.p2].code,'SorterNext');
  assert.equal(ops[reject.p2].p2,drain);
  assert.equal(accept.code,'Goto');
  assert.ok(reject.p2<accept.p2&&accept.p2<=sibling&&sibling<output);
 });
}
if(slotInput){
 for(const image of JSON.parse(readFileSync(slotInput)))test(`finalized retained payload slots: ${image.encoding}`,()=>{
  const {ops,columns}=finalizedProgram(image.file,retainedSlotQueries[0]);
  assert.deepEqual(columns.map(c=>c.name),['a','b','c','k']);
  const insertAt=ops.findIndex(op=>op.code==='SorterInsert'),insert=ops[insertAt];
  assert.equal(insert.payloadCount,columns.length);
  assert.equal(insert.keyCount,1);
  assert.ok(insert.topN!==undefined&&insert.keyStart>=insert.payload+insert.payloadCount);
  const keyCopy=ops[insertAt-1],payloadCopy=ops[insertAt-2],compute=ops[insertAt-3];
  assert.equal(compute.code,'Subtract');
  assert.deepEqual(payloadCopy,{code:'Copy',p1:compute.p3,p2:insert.payload+3});
  assert.deepEqual(keyCopy,{code:'Copy',p1:payloadCopy.p2,p2:insert.keyStart});
  const dataAt=ops.findIndex(op=>op.code==='SorterData'&&op.p1===insert.p1),data=ops[dataAt];
  assert.equal(data.count,columns.length);
  const offset=ops[dataAt-1];
  assert.equal(offset.code,'IfPos');
  assert.equal(ops[offset.p2].code,'SorterNext');
  assert.equal(ops[offset.p2].p2,dataAt-1);
  const firstYield=ops.findIndex((op,i)=>i>dataAt&&op.code==='Yield');
  const copies=ops.slice(dataAt+1,firstYield);
  assert.equal(copies.length,columns.length);
  const first=copies[0].p2;
  copies.forEach((op,i)=>assert.deepEqual(op,{code:'Copy',p1:data.p2+i,p2:first+i}));
  const parentAt=ops.findIndex((op,i)=>i>firstYield&&op.code==='Yield'&&op.p1===ops[firstYield].p1);
  const outputAt=ops.findIndex((op,i)=>i>parentAt&&op.code==='ResultRow');
  const output=ops[outputAt];
  assert.equal(output.p2,columns.length);
  const parentCopies=ops.slice(parentAt+1,outputAt);
  for(let i=0;i<columns.length;i++){
   const last=parentCopies.findLast(op=>op.code==='Copy'&&op.p2===output.p1+i);
   const read=parentCopies.findLast(op=>op.code==='Copy'&&op.p2===last.p1);
   assert.equal(read.p1,first+i);
  }
 });
}
for(const input of nativeInputs){
 const native=JSON.parse(readFileSync(input));
 const expected=input===slotInput?retainedSlotQueries:input===process.env.NESTED_BINDING_NATIVE?bindingQueries:queries;
 for(const image of native)test(`prepared nested SELECT slots: ${image.encoding} (${expected.length} cases)`,async()=>{
  const fetch=globalThis.fetch;globalThis.fetch=async()=>new Response(readFileSync(image.file));let db;
  try{
   db=await open('https://fixture.invalid/nested-order');
   assert.deepEqual(image.cases.map(c=>c.sql),expected);
   const failures=[];
   for(const c of image.cases){try{
    let statement;
    if(c.prepare!==0){
     assert.throws(()=>{statement=db.prepare(c.sql).statement},e=>e.code===c.prepare&&e.extendedCode===c.extended&&e.message===c.error);
     assert.equal(statement,undefined);
     const reuse=db.prepare('SELECT 99').statement;
     try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}finally{reuse.finalize()}
     continue;
    }
    statement=db.prepare(c.sql).statement;
    try{
     assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i)),c.metadata);
     for(const run of c.runs){
      const rows=[];let end;
      while((end=await statement.step())==='row')rows.push(Array.from({length:statement.columnCount},(_,i)=>{
       const type=statement.columnType(i),value=statement.column(i);
       if(type==='integer')return {type,value:String(value)};
       if(type==='blob')return {type,hex:Buffer.from(value).toString('hex')};
       if(type==='text')return {type,utf8Hex:Buffer.from(value).toString('hex')};
       if(type==='real'){const b=Buffer.alloc(8);b.writeDoubleBE(value);return {type,ieee754be:b.toString('hex')};}
       return {type};
      }));
      assert.equal(end,'done');assert.deepEqual(rows,run);
      assert.equal(privateAccounting(statement).openCursors,0);
      statement.reset();
     }
    }finally{statement.finalize()}
    const reuse=db.prepare('SELECT 99').statement;
    try{assert.equal(await reuse.step(),'row');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}finally{reuse.finalize()}
   }catch(error){failures.push(`${c.sql}: ${error.stack}`)}}
   assert.deepEqual(failures,[]);
  }finally{db?.closeDeferred();globalThis.fetch=fetch}
 });
}
