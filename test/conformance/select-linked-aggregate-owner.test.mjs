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
const cases=[
 ['unrestricted',lexical,expected],
 ['forced depth one',lexical.replace('LIMIT 1) FROM a AS t','LIMIT 1)+count(*)-3 FROM a AS t'),expected],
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
 const {ops}=compileSelect(parseSql(lexical).statement,schema,database,database.encoding,100,10_000_000,1_000_000,DEFAULT_PRIVATE_STATE_LIMITS,false);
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
