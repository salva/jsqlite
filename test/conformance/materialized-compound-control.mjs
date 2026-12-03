import assert from 'node:assert/strict';
import fs from 'node:fs';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

const metadata=(name,origin=null)=>({name,declaredType:origin==='k'?'TEXT':null,database:origin?'main':null,table:origin?'storage_values':null,origin});
const pair=[metadata('display_a'),metadata('display_b','k')];
const tail='SELECT id+5 AS tail_a, k AS tail_b FROM storage_values WHERE id=3';
const last=[8n,'key-000003'];
const nested=(a,first,where='id BETWEEN 1 AND 2')=>`WITH c AS MATERIALIZED (SELECT ${a}, id AS b FROM storage_values WHERE ${where}), m AS MATERIALIZED (SELECT ${first} FROM c UNION ALL ${tail}) SELECT display_a, display_b FROM m`;
const aliasQuery='WITH m(renamed) AS MATERIALIZED (SELECT id AS original FROM storage_values WHERE original=1 UNION ALL SELECT id FROM storage_values WHERE id=3) SELECT renamed FROM m';
const aliasScopeError={id:'exposed-name-not-body-alias',sql:aliasQuery.replace('WHERE original=1','WHERE renamed=1'),error:'no such column: renamed'};
const cases=[
 ['arm-alias',aliasQuery,[{...metadata('renamed','id'),declaredType:'INTEGER'}],[[1n],[3n]]],
 ['literal','WITH c AS MATERIALIZED (SELECT id AS x FROM storage_values WHERE id BETWEEN 1 AND 2), m AS MATERIALIZED (SELECT x FROM c UNION ALL SELECT id FROM storage_values WHERE id=3 UNION ALL SELECT 8) SELECT x FROM m',[metadata('x')],[[1n],[2n],[3n],[8n]]],
 ['mixed',`WITH m AS MATERIALIZED (SELECT id AS display_a, id AS display_b FROM storage_values WHERE id BETWEEN 1 AND 2 UNION ALL SELECT 7, 9 UNION ALL ${tail}) SELECT display_a, display_b FROM m`,pair,[[1n,1n],[2n,2n],[7n,9n],last]],
 ['single','WITH m AS MATERIALIZED (SELECT id+5 AS display_a, k AS display_b FROM storage_values WHERE id=3) SELECT display_a, display_b FROM m',pair,[last]],
 ['nested',nested('id AS a','a AS display_a, b AS display_b'),pair,[[1n,1n],[2n,2n],last]],
 ['bound',nested('id','id AS display_a, b AS display_b'),pair,[[1n,1n],[2n,2n],last]],
 ['empty',nested('id AS a','b AS display_a, a AS display_b','id=123456789'),pair,[last]],
 ['positional',`WITH c(x,y) AS MATERIALIZED (SELECT id,k FROM storage_values WHERE id=1), m(a,b) AS MATERIALIZED (SELECT y,x FROM c UNION ALL SELECT y,x FROM c UNION ALL SELECT k,id+5 FROM storage_values WHERE id=3) SELECT b,a FROM m`,[metadata('b'),metadata('a','k')],[[1n,'key-000001'],[1n,'key-000001'],[8n,'key-000003']]],
];
const generation=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
export const encodings=['UTF-8','UTF-16le','UTF-16be'];
const filename=encoding=>`storage-p4096${({'UTF-8':'','UTF-16le':'-utf16le','UTF-16be':'-utf16be'})[encoding]}.db`;
const ordered=rows=>rows.map(row=>JSON.stringify(row,(_,v)=>typeof v==='bigint'?['integer',String(v)]:v)).sort();
const tuple=m=>[m.name,m.declaredType,m.database,m.table,m.origin];
export const nativeCases=[...cases.map(([id,sql,meta,rows])=>({id,sql,meta:meta.map(tuple),rows:rows.map(row=>row.map(v=>[typeof v==='bigint'?'integer':'text',String(v)]))})),aliasScopeError];

export async function assertMaterializedCompound(encoding){
 const bytes=fs.readFileSync(new URL(`../fixtures/generations/${generation}/generated/${filename(encoding)}`,import.meta.url));
 const previous=globalThis.fetch; let db;
 try{globalThis.fetch=async()=>new Response(bytes); db=await open('https://fixture.invalid/materialized-compound');}finally{globalThis.fetch=previous;}
 const storage=ImmutableStorage.open(bytes);
 try{
  const database=btreeFromStorage(storage),schema=loadSchemaGraph({[storageOwner]:storage});
  assert.equal(bytes.readUInt32BE(56),encodings.indexOf(encoding)+1);
  for(const [sql,value] of [["SELECT count(*) FROM sqlite_schema WHERE type='view'",0n]]){
   const s=db.prepare(sql).statement;try{assert.equal(await s.step(),'row');assert.equal(s.column(0),value);assert.equal(await s.step(),'done');}finally{s.finalize();}
  }
  assert.throws(()=>db.prepare(aliasScopeError.sql),error=>error.kind==='sqlite'&&error.code===1&&error.extendedCode===1&&error.message===aliasScopeError.error,aliasScopeError.id);
  for(const [id,sql,meta,expected] of cases){
   const s=db.prepare(sql).statement;
   try{
    assert.deepEqual(Array.from({length:s.columnCount},(_,i)=>s.columnMetadata(i)),meta,id);
    for(let cycle=0;cycle<2;cycle++){
     const rows=[];let next;
     while((next=await s.step())==='row'){
      const row=meta.map((_,i)=>s.column(i));
      assert.deepEqual(meta.map((_,i)=>s.columnType(i)),row.map(v=>typeof v==='bigint'?'integer':'text'),id);
      rows.push(row);
     }
     assert.equal(next,'done',id);assert.deepEqual(ordered(rows),ordered(expected),id);
     assert.equal(s.privateAccounting().openCursors,0,id);
     if(cycle===0)s.reset();
    }
   }finally{s.finalize();}
   if(!['literal','nested','positional','empty'].includes(id))continue;
   const program=compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,database,database.encoding,100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false);
   assert.deepEqual(program.columns,meta,id);
   assertFillGraph(program.ops,meta.length,id);
  }
 }finally{storage.close();db.close();}
}

function assertFillGraph(ops,width,id){
 const located=code=>ops.flatMap((op,pc)=>op.code===code?[{op,pc}]:[]);
 const owner=located('OpenEphemeral')[0].op.p1;
 const readers=located('OpenDup');
 assert.equal(readers.length,id==='positional'?2:1,id);
 const backing=readers[0].op.p2;
 assert.notEqual(backing,owner,id);
 assert.equal(new Set(readers.map(({op})=>op.p1)).size,readers.length,id);
 assert.ok(readers.every(({op})=>op.p2===backing),id);
 const insert=located('IdxInsert');
 for(const cursor of [owner,backing]){
  const opened=located('OpenEphemeral').find(({op})=>op.p1===cursor).pc;
  const sort=located('EphemeralSort').find(({op})=>op.p1===cursor).pc;
  const writes=insert.filter(({op})=>op.p1===cursor);
  assert.equal(writes.length,cursor===backing?1:id==='literal'||id==='positional'?3:2,id);
  // The consumer calls the outer fill just before positioning its cursor.
  // The backing fill instead returns to a local jump into its own sort.
  const rewind=located('EphemeralRewind').find(({op})=>op.p1===cursor);
  const calls=located('Gosub').filter(({pc,op})=>cursor===owner
   ? pc+1===rewind.pc&&op.p2<opened
   : opened<pc&&pc<op.p2&&ops[pc+1].code==='Goto'&&ops[pc+1].p2===sort);
  assert.equal(calls.length,1,id);
  const [fill]=calls;
  const returns=located('Return').filter(({op,pc})=>op.p1===fill.op.p1&&pc>=fill.op.p2);
  assert.equal(returns.length,1,id);
  const [returned]=returns;
  if(cursor===owner){
   assert.equal(ops[fill.op.p2].code,'Once',id);
   assert.equal(ops[fill.op.p2].p2,returned.pc,id);
   assert.ok(opened<sort&&sort<returned.pc&&returned.pc<fill.pc,id);
   assert.equal(ops[fill.pc-1].code,'Once',id);
   assert.equal(ops[fill.pc-1].p2,rewind.pc,id);
  }else{
   assert.equal(ops[opened-1].code,'Once',id);
   assert.equal(ops[opened-1].p2,sort+1,id);
   assert.ok(returned.pc<sort,id);
  }
  for(const {op,pc} of writes){assert.ok(pc>=fill.op.p2&&pc<returned.pc&&pc<sort,id);assert.equal(op.keyCount,width,id);}
 }
 for(const {op} of readers){
  const {op:data,pc}=located('EphemeralData').find(({op:d})=>d.p1===op.p1);
  assert.equal(data.count,width,id);
  const rewind=located('EphemeralRewind').find(({op:r})=>r.p1===op.p1);
  const next=located('EphemeralNext').find(({op:n})=>n.p1===op.p1);
  const write=insert.find(({op:w,pc:wpc})=>w.p1===owner&&wpc>pc&&wpc<next.pc);
  assert.equal(next.op.p2,pc,id);assert.equal(rewind.op.p2,next.pc+1,id);
  if(id==='positional'||id==='empty'){
   assert.deepEqual(ops.slice(pc+1,write.pc).filter(x=>x.code==='Copy').map(x=>[x.p1,x.p2]),[[data.p2+1,write.op.keyStart],[data.p2,write.op.keyStart+1]],id);
  }else assert.equal(write.op.keyStart,data.p2,id);
 }
 const [result,...others]=located('ResultRow');assert.equal(others.length,0,id);
 const consumer=located('EphemeralData').find(({op})=>op.p1===owner);
 assert.equal(consumer.op.count,width,id);
 assert.equal(result.op.p2,width,id);
 const drain=located('EphemeralNext').find(({op})=>op.p1===owner);
 assert.equal(drain.op.p2,consumer.pc,id);
 assert.equal(ops[located('EphemeralRewind').find(({op})=>op.p1===owner).op.p2].code,'Halt',id);
 assert.deepEqual(ops.slice(consumer.pc+1,result.pc).filter(op=>op.code==='Copy').map(op=>op.p2),Array.from({length:width},(_,i)=>result.op.p1+i),id);
}
