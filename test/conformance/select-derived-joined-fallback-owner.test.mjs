import assert from 'node:assert/strict';
import {assertRowidTableFill} from './rowid-table-fill-control.mjs';
import fs from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {SorterCursor} from '../../src/internal/private-state.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {openFixture} from './public-api-adapter.mjs';

const sql='SELECT d.x FROM (SELECT t2.x AS x FROM t1 JOIN t2 ON t1.a=t2.x UNION ALL SELECT 9 ORDER BY 1) d LIMIT 2 OFFSET 1';
test('admitted joined ordered ALL derived producer preserves public boundary',async()=>{
 const current=JSON.parse(fs.readFileSync('test/fixtures/CURRENT.json','utf8'));
 const body=fs.readFileSync(`test/fixtures/generations/${current.generationId}/generated/subquery-utf8.db`);
 const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Length':body.length});res.end(body)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  const mixed=db.prepare('SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8) d LIMIT 2 OFFSET 1').statement;
  try{for(let cycle=0;cycle<2;cycle++){const rows=[];while(await mixed.step()==='row'){assert.equal(mixed.columnType(0),'integer');rows.push(mixed.column(0));}assert.deepEqual(rows,[9n,8n]);mixed.reset();}}finally{mixed.finalize();}
  for(const [query,expected] of [['SELECT d.x FROM (SELECT 8 AS x UNION ALL SELECT x FROM t2 WHERE x>1) d LIMIT 2 OFFSET 1',[3n,9n]],['SELECT d.x FROM (SELECT x FROM t2 WHERE 0 UNION ALL SELECT 8) d LIMIT 2',[8n]],['SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8) d LIMIT 0',[]]]){
   const stmt=db.prepare(query).statement;
   try{const rows=[];while(await stmt.step()==='row')rows.push(stmt.column(0));assert.deepEqual(rows,expected);}finally{stmt.finalize();}
  }
  assert.throws(()=>db.prepare('SELECT d.x FROM (SELECT x FROM t2 UNION ALL SELECT missing) d LIMIT 1'),error=>error.code===1);
  const agg=db.prepare('SELECT count(d.x) AS n FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8) d').statement;
  try{assert.equal(agg.columnMetadata(0).name,'n');for(let cycle=0;cycle<2;cycle++){const rows=[];while(await agg.step()==='row'){assert.equal(agg.columnType(0),'integer');rows.push(agg.column(0));}assert.deepEqual(rows,[3n]);agg.reset();}}finally{agg.finalize();}
  for(const [query,expected] of [['SELECT sum(d.x) AS s FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8) d',[20n]],['SELECT count(d.x) AS n FROM (SELECT x FROM t2 WHERE 0 UNION ALL SELECT 8 WHERE 0) d',[0n]],['SELECT count(d.x) AS n FROM (SELECT x FROM t2 UNION ALL SELECT x FROM t2) d',[8n]]]){const stmt=db.prepare(query).statement;try{const rows=[];while(await stmt.step()==='row')rows.push(stmt.column(0));assert.deepEqual(rows,expected);}finally{stmt.finalize();}}
  assert.throws(()=>db.prepare('SELECT count(d.missing) FROM (SELECT x FROM t2 UNION ALL SELECT 8) d'),error=>error.code===1);
  const distinctMixed=db.prepare('SELECT d.x FROM (SELECT DISTINCT x FROM t2 UNION ALL SELECT 8) d LIMIT 2 OFFSET 1').statement;
  try{assert.equal(distinctMixed.columnMetadata(0).name,'x');for(let cycle=0;cycle<2;cycle++){const rows=[];while(await distinctMixed.step()==='row'){assert.equal(distinctMixed.columnType(0),'integer');rows.push(distinctMixed.column(0));}assert.deepEqual(rows,[3n,9n]);distinctMixed.reset();}}finally{distinctMixed.finalize();}
  for(const [query,expected] of [['SELECT d.x FROM (SELECT DISTINCT 4 AS x FROM t2 UNION ALL SELECT DISTINCT 4) d',[4n,4n]],['SELECT d.x FROM (SELECT DISTINCT 8 AS x UNION ALL SELECT DISTINCT 4 FROM t2) d',[8n,4n]],['SELECT d.x FROM (SELECT DISTINCT 4 AS x FROM t2 WHERE 0 UNION ALL SELECT DISTINCT 8) d LIMIT 0',[]]]){const stmt=db.prepare(query).statement;try{const rows=[];while(await stmt.step()==='row')rows.push(stmt.column(0));assert.deepEqual(rows,expected);}finally{stmt.finalize();}}
  assert.throws(()=>db.prepare('SELECT d.x FROM (SELECT DISTINCT x FROM t2 UNION ALL SELECT DISTINCT missing) d'),error=>error.code===1);
  const limitedMixed=db.prepare('SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8 LIMIT 2 OFFSET 1) d LIMIT 1').statement;
  try{assert.equal(limitedMixed.columnMetadata(0).name,'x');for(let cycle=0;cycle<2;cycle++){const rows=[];while(await limitedMixed.step()==='row'){assert.equal(limitedMixed.columnType(0),'integer');rows.push(limitedMixed.column(0));}assert.deepEqual(rows,[9n]);limitedMixed.reset();}}finally{limitedMixed.finalize();}
  for(const [query,expected] of [['SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8 LIMIT 0) d',[]],['SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT 8 LIMIT -1 OFFSET 2) d',[8n]],['SELECT d.x FROM (SELECT 8 AS x UNION ALL SELECT x FROM t2 WHERE x>1 LIMIT 2 OFFSET 1) d',[3n,9n]],['SELECT d.x FROM (SELECT DISTINCT 4 AS x FROM t2 UNION ALL SELECT 8 LIMIT 1 OFFSET 1) d',[8n]]]){const stmt=db.prepare(query).statement;try{const rows=[];while(await stmt.step()==='row')rows.push(stmt.column(0));assert.deepEqual(rows,expected);}finally{stmt.finalize();}}
  assert.throws(()=>db.prepare('SELECT d.x FROM (SELECT x FROM t2 WHERE x>1 UNION ALL SELECT missing LIMIT 0) d'),error=>error.code===1);
  const stmt=db.prepare(sql).statement;
  try{assert.equal(stmt.columnMetadata(0).name,'x');for(let cycle=0;cycle<2;cycle++){const rows=[];while(await stmt.step()==='row'){assert.equal(stmt.columnType(0),'integer');rows.push(stmt.column(0));}assert.deepEqual(rows,[1n,3n]);stmt.reset();}}finally{stmt.finalize();}
  for(const [query,expected] of [[sql.replace('LIMIT 2 OFFSET 1','LIMIT 0'),[]],[sql.replace('t1.a=t2.x','t1.a=t2.x AND 0').replace('LIMIT 2 OFFSET 1','LIMIT 2'),[9n]],[sql.replace('SELECT 9','SELECT ?').replace('LIMIT 2 OFFSET 1','LIMIT 2 OFFSET 2'),[3n,12n]]]){
   const stmt=db.prepare(query).statement;
   try{if(query.includes('?'))stmt.bind(1,12n);const rows=[];while(await stmt.step()==='row')rows.push(stmt.column(0));assert.deepEqual(rows,expected);}finally{stmt.finalize();}
  }
 }finally{db?.closeDeferred();await new Promise(resolve=>server.close(resolve));}
});
const boundSql=sql.replace('t1.a=t2.x','t1.a=t2.x AND 0').replace('SELECT 9','SELECT ?1').replace('LIMIT 2 OFFSET 1','LIMIT ?2 OFFSET ?3');
const retainedSql='SELECT a FROM (WITH c(a) AS MATERIALIZED (VALUES(1),(3),(7)) SELECT x.a AS a FROM t1 x JOIN c ON c.a=x.a WHERE x.a<?1 UNION ALL SELECT ?2 ORDER BY 1) AS d LIMIT 2';
const retainedBound=retainedSql.replace('LIMIT 2','LIMIT ?3 OFFSET ?4');
const retainedEmptyB=retainedBound.replace('SELECT ?2 ORDER','SELECT ?2 WHERE ?5 ORDER');
const current=JSON.parse(fs.readFileSync('test/fixtures/CURRENT.json','utf8'));
const generation=`test/fixtures/generations/${current.generationId}`;
const catalog=JSON.parse(fs.readFileSync(`${generation}/catalog.json`,'utf8'));
function fixture(encoding){
 const entry=catalog.semantic.fixtures.find(e=>e.id===`subquery-${encoding}`);
 const body=fs.readFileSync(`${generation}/${entry.path}`);
 assert.equal(body.length,entry.bytes);
 assert.equal(createHash('sha256').update(body).digest('hex'),entry.sha256);
 return body;
}
const descCases=JSON.parse(fs.readFileSync('test/conformance/select-derived-joined-desc-cases.json','utf8'));
const descSql=descCases.witness;
const descending=descCases.cases.map(([from,to,cycles])=>[
 from?descSql.replace(from,to):descSql,'a',cycles.map(([bindings,rows])=>[bindings.map(integer),rows.map(integer)]),
]);
function integer(value){return typeof value==='number'?BigInt(value):value;}
function program(query,encoding='utf8'){
 const storage=ImmutableStorage.open(fixture(encoding)),db=btreeFromStorage(storage);
 return compileSelect(lowerOrdinaryCtes(parseSql(query).statement),loadSchemaGraph({[storageOwner]:storage}),db,db.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false);
}
for(const encoding of ['utf8','utf16le','utf16be'])test(`ordered joined derived consumers: ${encoding}`,async()=>{
 const body=fixture(encoding);
 const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Length':body.length,'Connection':'close'});res.end(body)});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  for(const [query,name,runs] of [
   [sql,'x',[[[],[1n,3n]],[[],[1n,3n]]]],
   [boundSql,'x',[[[12n,2n,0n],[12n]],[[12n,2n,1n],[]],[[null,2n,0n],[null]],[[12n,0n,0n],[]],[[12n,2n,0n],[12n]]]],
   [retainedSql,'a',[[[10n,2n],[1n,2n]],[[1n,2n],[2n]],[[10n,2n],[1n,2n]]]],
   [retainedBound,'a',[[[10n,1n,4n,0n],[1n,1n,3n,7n]],[[10n,9n,2n,1n],[3n,7n]],[[10n,null,1n,0n],[null]],[[10n,2n,0n,0n],[]]]],
   [retainedBound.replace('VALUES(1),(3),(7)','SELECT a FROM t1 WHERE 0'),'a',[[[10n,2n,3n,0n],[2n]]]],
   [retainedEmptyB,'a',[[[10n,2n,3n,0n,0n],[1n,3n,7n]],[[1n,2n,3n,0n,0n],[]],[[10n,2n,3n,0n,1n],[1n,2n,3n]]]],
   [retainedBound,'a',[[[4n,'b',3n,0n],[1n,3n,'b']]]],
   ...descending,
   ['SELECT 99','99',[[[],[99n]]]],
  ]){
   const stmt=(()=>{try{return db.prepare(query).statement;}catch(error){throw new Error(query,{cause:error});}})();
   try{
    assert.deepEqual(stmt.columnMetadata(0),{name,declaredType:null,database:null,table:null,origin:null});
    for(const [bindings,expected] of runs){
     bindings.forEach((value,i)=>stmt.bind(`?${i+1}`,value));
     const rows=[];let rc;
     while((rc=await stmt.step())==='row')rows.push([stmt.columnType(0),stmt.column(0)]);
     assert.equal(rc,'done');
     assert.deepEqual(rows,expected.map(value=>[value===null?'null':typeof value==='string'?'text':'integer',value]),query);
     stmt.reset();
    }
   }finally{stmt.finalize();}
   if(query===sql)assert.throws(()=>db.prepare(sql.replace('SELECT 9','SELECT missing')),error=>error.code===1&&error.message.includes('no such column: missing'));
  }
  // Observe actual sorter admissions, not just emitted instructions. A's
  // three rows must be sorted before the first result; B never enters it.
  const insert=SorterCursor.prototype.insert;
  let admissions=0;
  SorterCursor.prototype.insert=function(...args){admissions++;return insert.apply(this,args);};
  try{
   const stmt=db.prepare(retainedBound).statement;
   try{
    for(const [bindings,expected] of [[[10n,2n,1n,0n],3],[[1n,2n,1n,0n],0],[[10n,2n,0n,0n],0],[[10n,2n,1n,0n],3]]){
     admissions=0;
     bindings.forEach((value,i)=>stmt.bind(`?${i+1}`,value));
     assert.equal(await stmt.step(),bindings[2]===0n?'done':'row');
     assert.equal(admissions,expected);
     assert.equal(await stmt.step(),'done');
     assert.equal(admissions,expected);
     stmt.reset();
    }
   }finally{stmt.finalize();}
  }finally{SorterCursor.prototype.insert=insert;}
  const isOverflow=error=>error.code===1&&error.message.includes('integer overflow');
  for(const query of [retainedBound,descSql]){
  const overflow=query.replace('SELECT ?2','SELECT abs(?2)');
  const stmt=db.prepare(overflow).statement;
  try{
   assert.deepEqual(stmt.columnMetadata(0),{name:'a',declaredType:null,database:null,table:null,origin:null});
   for(const limit of [0n,1n,0n]){
    [10n,-9223372036854775808n,limit,0n].forEach((value,i)=>stmt.bind(`?${i+1}`,value));
    if(limit===0n)assert.equal(await stmt.step(),'done');
    else await assert.rejects(stmt.step(),isOverflow);
    if(limit===0n)stmt.reset();else assert.throws(()=>stmt.reset(),isOverflow);
   }
  }finally{stmt.finalize();}
  }
  assert.throws(()=>db.prepare(retainedSql.replace('SELECT ?2','SELECT missing').replace('LIMIT 2','LIMIT 0')),error=>error.code===1&&error.message.includes('no such column: missing'));
  for(const [query,message] of [
   [descSql.replace('SELECT ?2','SELECT missing').replace('LIMIT ?3','LIMIT 0'),'no such column: missing'],
   [descSql.replace('1 DESC','1 COLLATE unavailable DESC'),'no such collation sequence: unavailable'],
   [descSql.replace('1 DESC','2 DESC'),'ORDER BY term out of range'],
   [descSql.replace('SELECT ?2','SELECT ?2, 0'),'do not have the same number of result columns'],
  ])assert.throws(()=>db.prepare(query),error=>error.code===1&&error.message.includes(message));
  assert.throws(()=>db.prepare('SELECT a FROM (SELECT a FROM t1 ORDER BY a DESC) d LIMIT 1'),error=>error.unsupportedClassification==='temporary'&&error.message.includes('derived table scan shape'));
  const reuse=db.prepare('SELECT 99').statement;
  try{assert.equal(await reuse.step(),'row');assert.equal(reuse.columnType(0),'integer');assert.equal(reuse.column(0),99n);assert.equal(await reuse.step(),'done');}finally{reuse.finalize();}
 }finally{db?.closeDeferred();await new Promise(resolve=>server.close(resolve));}
});

// Check the enclosing consumer, not exact opcode addresses or a named source branch.
function consumer(ops){
 const outer=ops[0],halt=ops.length-1;
 assert.equal(outer.code,'InitCoroutine');
 assert.ok(outer.p3>0&&outer.p3<outer.p2);
 const end=outer.p2-1;
 assert.equal(ops[end].code,'EndCoroutine');
 assert.equal(ops[end].p1,outer.p1);
 assert.deepEqual(ops.flatMap((op,pc)=>op.code==='Halt'?[pc]:[]),[halt]);
 const outputs=ops.filter(op=>op.code==='ResultRow');
 assert.equal(outputs.length,1);
 const output=outputs[0], outputPc=ops.indexOf(output);
 const read=ops.findIndex((op,pc)=>pc>=outer.p2&&op.code==='Yield'&&op.p1===outer.p1);
 assert.ok(read>=outer.p2&&read<outputPc);
 assert.equal(ops[end].p2||ops[read].p2,halt);
 const bounds=ops.slice(outer.p2).filter(op=>['IfNot','DecrJumpZero'].includes(op.code));
 assert.deepEqual(bounds.map(op=>[op.code,op.p2]),[['IfNot',halt],['DecrJumpZero',halt]]);
 let result=output.p1;
 for(let pc=outputPc-1;pc>read;pc--)if(ops[pc].code==='Copy'&&ops[pc].p2===result)result=ops[pc].p1;
 assert.notEqual(result,outer.p1);
 return {outer,end,result};
}

test('physical joined ordered ALL merges arm rows into the enclosing coroutine',()=>{
 for(const query of [sql,boundSql]){
  const {ops,parameters,registers}=program(query),{outer,end,result}=consumer(ops);
  const arms=ops.slice(outer.p3,end).filter(op=>op.code==='InitCoroutine');
  assert.equal(arms.length,2);
  assert.equal(new Set([outer.p1,result,...arms.map(op=>op.p1)]).size,4);
  const rows=arms.map((arm,index)=>{
   const body=ops.slice(arm.p3,arm.p2);
   if(index===1){
    assert.ok(body.every(op=>!op.code.startsWith('Sorter')&&op.code!=='OpenRead'));
    const value=body.find(op=>op.code===(query===boundSql?'Variable':'Integer'));
    assert.equal(value.p1,query===boundSql?1:9n);
    const [stage,copy,yieldRow,eof]=body.slice(-4);
    assert.deepEqual(stage,{code:'Copy',p1:value.p2,p2:stage.p2});
    assert.deepEqual(copy,{code:'Copy',p1:stage.p2,p2:copy.p2});
    assert.deepEqual(yieldRow,{code:'Yield',p1:arm.p1,p2:0});
    assert.deepEqual(eof,{code:'EndCoroutine',p1:arm.p1,p2:0});
    return {row:copy.p2};
   }
   const drain=body.find(op=>op.code==='SorterData');
   assert.ok(drain);
   const drainPc=ops.indexOf(drain);
   // generateSortTail unloads into the arm's local row; SelectDest then
   // copies it to the merge's coroutine payload before yielding.
   const copy=ops[drainPc+1];
   assert.deepEqual(copy,{code:'Copy',p1:drain.p2,p2:copy.p2});
   assert.deepEqual(ops[drainPc+2],{code:'Yield',p1:arm.p1,p2:0});
   assert.equal(ops[drainPc+3].p2,drainPc);
   const sort=ops[drainPc-1];
   assert.equal(sort.code,'SorterSort');
   assert.equal(sort.p1,drain.p1);
   assert.equal(sort.emptyJump,arm.p2-1);
   assert.equal(ops[sort.emptyJump].code,'EndCoroutine');
   assert.equal(ops[sort.emptyJump].p1,arm.p1);
   return {cursor:drain.p1,row:copy.p2};
  });
  assert.equal(new Set([rows[0].cursor,...ops.filter(op=>op.code==='OpenRead').map(op=>op.p2)]).size,3);
  assert.deepEqual(ops.filter(op=>op.code==='OpenRead').map(op=>op.p1).sort(),[2,3]);
  const compare=ops.find(op=>op.code==='CompareJump');
  assert.deepEqual([compare.left,compare.right],rows.map(op=>op.row));
  const [left,right]=rows.map(op=>op.row);
  assert.equal(new Set([left,right,result,outer.p1,...arms.map(op=>op.p1)]).size,6);
  assert.ok([left,right,result,...arms.map(op=>op.p1)].every(r=>r>0&&r<=registers));
  function publishes(pc,source){
   assert.deepEqual(ops[pc],{code:'Copy',p1:source,p2:result});
   assert.equal(ops[pc+1].code,'Yield');
   assert.equal(ops[pc+1].p1,outer.p1);
  }
  publishes(compare.less,left);publishes(compare.equal,left);publishes(compare.greater,right);
  // Initial empty-left goes to the right peer, not the parent EOF. A
  // depleted peer transfers to the survivor's output, then the outer EOF.
  const first=ops[arms[1].p2], emptyLeft=ops[first.p2];
  assert.equal(first.code,'Yield');assert.equal(first.p1,arms[0].p1);
  const close=emptyLeft.p2;
  assert.equal(emptyLeft.code,'Yield');assert.equal(emptyLeft.p1,arms[1].p1);
  assert.deepEqual(ops.slice(close,end).map(op=>op.code).sort(),['PrivateCursorClose','ScanCursorClose','ScanCursorClose']);
  assert.deepEqual(new Set(ops.slice(close,end).map(op=>op.p1)),new Set([rows[0].cursor,...ops.filter(op=>op.code==='OpenRead').map(op=>op.p2)]));
  const rightDrain=ops[first.p2+1].p2;
  publishes(rightDrain,right);
  assert.equal(ops[rightDrain+2].p2,close);
  if(query===boundSql){
   assert.deepEqual(parameters.map(p=>p.name),['?1','?2','?3']);
   assert.deepEqual(ops.filter(op=>op.code==='Variable').map(op=>[op.p1,ops.indexOf(op)<end]),[[1,true],[2,false],[3,false]]);
  }
 }
});

test('retained joined ordered ALL fills and positions inside A, alongside direct B',()=>{
 for(const [query,encoding] of [[retainedSql,'utf8'],...['utf8','utf16le','utf16be'].map(encoding=>[descCases.witness,encoding])]){
 const desc=query!==retainedSql;
 const {ops,parameters}=program(query,encoding),{outer,end,result}=consumer(ops);
 const [a,b]=ops.slice(outer.p3,end).filter(op=>op.code==='InitCoroutine');
 assert.ok(a.p3<a.p2&&a.p2<b.p3&&b.p3<b.p2&&b.p2<end);
 const fill=ops.find(op=>op.code==='OpenEphemeral'),call=ops.find(op=>op.code==='Gosub');
 const fillPc=ops.indexOf(fill), callPc=ops.indexOf(call);
 assert.ok(a.p3<fillPc&&fillPc<callPc&&callPc<a.p2);
 assert.equal(ops[call.p2].code,'Once');
 assert.equal(call.p2+1,fillPc);
 const ret=ops[call.p2].p2;
 assert.deepEqual(ops[ret],{code:'Return',p1:call.p1});
 assert.deepEqual(ops[call.p2-1],{code:'Goto',p2:ret+1});
 assertRowidTableFill(ops,fillPc,ret,1);
 const scan=ops[callPc+1];
 assert.equal(scan.code,'Rewind');assert.equal(scan.p1,fill.p1);
 assert.deepEqual(ops.filter(op=>op.code==='OpenRead').map(op=>op.p1),[2]);
 const seek=ops.find(op=>op.code==='SeekRowid');
 assert.ok(ops.slice(callPc+2,ops.indexOf(seek)).some(op=>op.code==='Column'&&op.p3===fill.p1&&op.p2===seek.key));
 assert.deepEqual(parameters.map(p=>p.name),desc?['?1','?2','?3','?4']:['?1','?2']);
 const sorts=ops.filter(op=>op.code==='SorterOpen'),inserts=ops.filter(op=>op.code==='SorterInsert');
 assert.equal(sorts.length,1);
 assert.equal(inserts.length,1);
 const sort=sorts[0],insert=inserts[0];
 assert.equal(insert.p1,sort.p1);
 assert.ok(ops.indexOf(seek)<ops.indexOf(insert)&&ops.indexOf(insert)<scan.p2);
 const sortPc=ops.indexOf(sort);
 assert.ok(ret<sortPc&&sortPc<callPc,'A emits its local fill before ORDER setup, then calls it from WHERE');
 const positionPc=ops.findIndex((op,pc)=>pc>ops.indexOf(insert)&&op.code==='SorterSort'&&op.p1===sort.p1);
 const position=ops[positionPc],data=ops[positionPc+1],eofA=ops[a.p2-1];
 const yieldPc=ops.findIndex((op,pc)=>pc>positionPc&&pc<a.p2&&op.code==='Yield'&&op.p1===a.p1);
 const next=ops[yieldPc+1];
 assert.ok(position.emptyJump>yieldPc&&position.emptyJump<a.p2);
 assert.deepEqual([data.code,data.p1],['SorterData',sort.p1]);
 assert.deepEqual([next.code,next.p1,next.p2,eofA.code,eofA.p1],['SorterNext',sort.p1,positionPc+1,'EndCoroutine',a.p1]);
 const tail=ops.slice(b.p3,b.p2),variable=tail.find(op=>op.code==='Variable');
 assert.equal(variable.p1,2);
 const comparison=ops.find(op=>op.code==='CompareJump');
 for(const key of [sort.keyInfo,comparison.keyInfo]){
  assert.equal(key.encoding.replaceAll('-',''),encoding);
  assert.equal(key.terms[0].desc,desc);
 }
 const payload=ops.slice(positionPc+2,yieldPc).reduce((reg,op)=>op.code==='Copy'&&op.p1===reg?op.p2:reg,data.p2);
 assert.equal(comparison.left,payload);
 let slot=variable.p2;
 for(const op of tail.slice(tail.indexOf(variable)+1))if((op.code==='Copy'||op.code==='SCopy')&&op.p1===slot)slot=op.p2;
 assert.equal(slot,comparison.right,JSON.stringify(tail,(_,v)=>typeof v==='bigint'?String(v):v));
 assert.ok(tail.some(op=>op.code==='Yield'&&op.p1===b.p1));
 function publish(pc,row){
  assert.deepEqual(ops[pc],{code:'Copy',p1:row,p2:result});
  assert.equal(ops[pc+1].code,'Yield');assert.equal(ops[pc+1].p1,outer.p1);
 }
 publish(comparison.less,comparison.left);publish(comparison.equal,comparison.left);publish(comparison.greater,comparison.right);
 const first=ops[b.p2],emptyLeft=ops[first.p2];
 assert.deepEqual([first.code,first.p1,emptyLeft.code,emptyLeft.p1],['Yield',a.p1,'Yield',b.p1]);
 const cleanup=ops.slice(emptyLeft.p2,end);
 assert.ok(cleanup.length>0&&cleanup.every(op=>['ScanCursorClose','PrivateCursorClose'].includes(op.code)));
 assert.equal(cleanup.filter(op=>op.code==='PrivateCursorClose'&&op.p1===sort.p1).length,1);
 }
});

test('unordered mixed physical/scalar ALL derived owner consumes enclosing destination',()=>{
 const source=fs.readFileSync('src/internal/vdbe.ts','utf8');
 const branch=source.slice(source.indexOf('function compileDerivedProducer('),source.indexOf('function compileRepeatedImmutableView('));
 // Physical WHERE arm plus zero-source tail excludes tableCompoundProducer,
 // groupedAll, scalar unionProducer, ordered and joinedOrderedAllProducer.
 const parentBranch=branch.match(/else if\(mixedPhysicalAllProducer\)\{([\s\S]*?)\n  \}else/);
 assert.ok(parentBranch,'live mixed physical/scalar ALL still enters completed-child fallback');
 assert.match(parentBranch[1],/destination:/);
 assert.match(parentBranch[1],/linkedPlan:preparedChild!\.plan/);
 assert.doesNotMatch(parentBranch[1],/child.ops|pcMap|relocateControlTargets/);
});
