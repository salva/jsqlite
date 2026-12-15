import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {DEFAULT_PRIVATE_STATE_LIMITS} from '../../src/internal/vdbe.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';

// Pinned SQLite 3.53.4: resolve.c assigns max to t, even though its call
// occurs in u. select.c completes t's scan before u can produce a Mem row.
const lexical='SELECT p.x AS x,d.v AS v,(SELECT (SELECT max(t.x)+d.v FROM a AS u LIMIT 1) FROM a AS t) AS z FROM a AS p LEFT JOIN (SELECT x,17 AS v FROM b INDEXED BY bx WHERE x=1 ORDER BY 2) AS d ON p.x=d.x ORDER BY p.x LIMIT 3';
const expected=[[1n,17n,19n],[1n,17n,19n],[2n,null,null]];
const local=lexical.replace('max(t.x)+d.v FROM a AS u','coalesce(max(u.x),0)+t.x+d.v FROM a AS u');
const empty=local.replace('AS u LIMIT','AS u WHERE u.x=999 LIMIT');
const inheritedRows=z=>[[1n,17n,z],[1n,17n,z],[2n,null,null]];
const saved=empty.replace('LIMIT 1) FROM a AS t','LIMIT 1)+count(*)-3 FROM a AS t');
const forcedTwo=lexical.replace('(SELECT (SELECT max(t.x)+d.v FROM a AS u LIMIT 1) FROM a AS t)',
 '(SELECT (SELECT (SELECT max(t.x)+d.v FROM a AS u LIMIT 1) FROM a AS m LIMIT 1)+count(*)-3 FROM a AS t)');
const cases=[
 ['empty local input, positioned ancestor',empty,inheritedRows(18n)],
 ['nonempty local input, positioned ancestor',local,inheritedRows(20n)],
 ['empty local bare column',empty.replace('+t.x','+coalesce(u.x,0)'),inheritedRows(17n)],
 ['nonempty local bare column',local.replace('+t.x','+u.x'),inheritedRows(21n)],
 ['ancestor saved column',saved,inheritedRows(18n)],
 ['HAVING reads positioned ancestor',empty.replace('u.x=999 LIMIT','u.x=999 HAVING t.x+count(*)>0 LIMIT'),inheritedRows(18n)],
 ['ORDER expression with local and inherited columns',empty.replace('u.x=999 LIMIT','u.x=999 ORDER BY u.x+t.x LIMIT'),inheritedRows(18n)],
 ['unrestricted',lexical,expected],
 ['forced depth one',lexical.replace('LIMIT 1) FROM a AS t','LIMIT 1)+count(*)-3 FROM a AS t'),expected],
 ['forced depth two with nullable d',forcedTwo,expected],
 ['zero inner limit at depth two',forcedTwo.replace('AS u LIMIT 1','AS u LIMIT 0'),[[1n,17n,null],[1n,17n,null],[2n,null,null]]],
 ['forced depth two','SELECT (SELECT (SELECT (SELECT max(t.x) FROM a AS u LIMIT 1) FROM a AS v LIMIT 1)+count(*)-3 FROM a AS t) AS z',[[2n]]],
 ['zero consumer limit','SELECT (SELECT (SELECT max(t.x) FROM a AS u LIMIT 0)+count(*)-3 FROM a AS t) AS z',[[null]]],
 ['physical parent','SELECT p.x AS x,(SELECT (SELECT max(t.x)+p.x FROM a AS u LIMIT 1) FROM a AS t) AS z FROM a AS p ORDER BY x',[[1n,3n],[1n,3n],[2n,4n]]],
 ['local aggregate','SELECT (SELECT (SELECT max(u.x)+t.x FROM a AS u LIMIT 1) FROM a AS t) AS z',[[3n]]],
];

for(const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`linked SELECT aggregate owner: ${encoding}`,async()=>{
 const bytes=await readFile(new URL(`../fixtures/where-rowid-covering/${encoding}.db`,import.meta.url));
 const fetch=globalThis.fetch;
 globalThis.fetch=async()=>new Response(bytes);
 try{
  const db=await open('https://example.invalid/linked-aggregate.db');
  try{
   for(const [label,sql,rows] of cases){
    const s=db.prepare(sql).statement;
    try{
     if(sql===lexical){
      assert.deepEqual(s.columnMetadata(0),{name:'x',declaredType:'INT',database:'main',table:'a',origin:'x'});
      for(const [i,name] of [[1,'v'],[2,'z']])assert.deepEqual(s.columnMetadata(i),{name,declaredType:null,database:null,table:null,origin:null});
     }
     for(let pass=0;pass<2;pass++){
      const actual=[];let rc;
      while((rc=await s.step())==='row')actual.push(Array.from({length:s.columnCount},(_,i)=>[s.columnType(i),s.column(i)]));
      assert.equal(rc,'done',label);
      assert.deepEqual(actual,rows.map(row=>row.map(v=>[v===null?'null':'integer',v])),label);
      if(pass===0)s.reset();
     }
    }finally{s.finalize();}
   }
  }finally{db.close();}
 }finally{globalThis.fetch=fetch;}
 const storage=ImmutableStorage.open(bytes),schema=loadSchemaGraph({[storageOwner]:storage}),database=btreeFromStorage(storage);
 const compile=sql=>compileSelect(parseSql(sql).statement,schema,database,database.encoding,100,10_000_000,1_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false).ops;
 for(const sql of [empty,local]){
  const program=compile(sql);
  const rewinds=program.filter(op=>op.code==='Rewind');
  const [t,u]=rewinds.slice(-2);
  const final=program.findIndex(op=>op.code==='AggFinal');
  const read=program.findIndex((op,i)=>i>final&&op.code==='Column'&&op.p3===t.p1);
  const guard=program.findIndex((op,i)=>i>final&&op.code==='IfNullRow');
  assert.ok(program.indexOf(t)<program.indexOf(u)&&program.indexOf(u)<final);
  assert.ok(final<read&&read<guard,'projection reads positioned t after u finalizes, before the d guard');
  const value=program[read].p2;
  assert.ok(program.slice(read+1,guard).some(op=>op.code==='Binary'&&op.op==='+'&&[op.p1,op.p2].includes(value)));
  assert.ok(!program.slice(program.indexOf(u),final).some(op=>op.code==='Column'&&op.p3===t.p1),'u must not capture t into its own accumulator');
 }
 const savedProgram=compile(saved);
 const [parentFinal,childFinal]=savedProgram.flatMap((op,i)=>op.code==='AggFinal'?[i]:[]);
 const parentBackedge=savedProgram.slice(0,parentFinal).findLast(op=>op.code==='Next');
 assert.ok(parentBackedge);
 const tBody=savedProgram.slice(parentBackedge.p2,parentFinal);
 const tCapture=tBody.find(op=>op.code==='Column'&&op.p3===parentBackedge.p1);
 assert.ok(tCapture,'t captures its own bare column before finalization');
 const savedCopy=tBody.find(op=>op.code==='Copy'&&op.p1===tCapture.p2);
 assert.ok(savedCopy);
 assert.ok(savedProgram.slice(childFinal+1).some(op=>op.code==='Binary'&&op.op==='+'&&[op.p1,op.p2].includes(savedCopy.p2)),
  'u uses the saved register owned by t after u finalizes');
 const ops=compile(lexical);
 const steps=ops.flatMap((op,i)=>op.code==='AggStep'?[i]:[]);
 const finals=ops.flatMap((op,i)=>op.code==='AggFinal'?[i]:[]);
 assert.equal(steps.length,1);
 assert.equal(finals.length,1);
 const [step]=steps,[final]=finals;
 assert.equal(ops[step].p2,ops[final].p1);
 assert.ok(ops.slice(step+1,final).some(op=>op.code==='Next'&&op.p2<=step),'t steps inside its input loop');
 const consumerLimit=ops.findIndex((op,i)=>i>final&&op.code==='MustBeInt');
 const consumer=ops.findIndex((op,i)=>i>final&&op.code==='Rewind');
 const guard=ops.findIndex((op,i)=>i>consumer&&op.code==='IfNullRow');
 assert.ok(step<final&&final<consumerLimit&&consumerLimit<consumer&&consumer<guard,'t finalizes before u checks LIMIT, rewinds and tests nullable d');
 const forwarded=ops.slice(consumer+1,guard).find(op=>op.code==='Copy'&&op.p1===ops[final].p1);
 assert.ok(forwarded,'u reads finalized t output');
 const add=ops.findIndex((op,i)=>i>guard&&op.code==='Binary'&&op.op==='+'&&[op.p1,op.p2].includes(forwarded.p2));
 assert.ok(add>guard,'u combines the forwarded register and the nullable value');
 assert.ok(ops.slice(add+1).some(op=>op.code==='DecrJumpZero'),'Mem debits LIMIT after projection');
});
