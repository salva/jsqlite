import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import http from 'node:http';
import test from 'node:test';
import {openFixture} from './public-api-adapter.mjs';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {planWhere,resolvedWhereOrder,ROWID_NEEDED} from '../../src/internal/where-plan.ts';

// SQLite 3.53.4 where.c:5397, select.c:8308–8322. See fixture SQL beside
// the databases. Pinned EXPLAIN opens j_json root 3: Rewind/Next for ASC,
// Last/Prev for DESC, and IdxInsert/Sort for id, NOCASE and +json(a).
const forced='FROM j INDEXED BY j_json';
const scalar=(order='',from=forced)=>`SELECT json_array((SELECT json(a) ${from}${order}));`;
const linked=(order='',where=' WHERE j.id=o.id')=>`SELECT id,json_array((SELECT json(a) ${forced}${where}${order})) FROM o;`;
const asc=' ORDER BY json(a)',desc=asc+' DESC';
const correlated=[[1n,'[[1]]'],[2n,'[[0]]']];
const cases=[
 ['scalar ASC',scalar(asc),'forward',[['[[0]]']]],
 ['scalar DESC',scalar(desc),'reverse',[['[[1]]']]],
 ['explicit matching collation',scalar(asc+' COLLATE BINARY DESC'),'reverse',[['[[1]]']]],
 ['expression prefix only',scalar(asc+', id DESC'),'sort'],
 ['alias DESC','SELECT json_array((SELECT json(x.a) AS k FROM j AS x INDEXED BY j_json ORDER BY k DESC));','reverse',[['[[1]]']]],
 ['scalar unordered',scalar(),'forward',[['[[0]]']]],
 ['linked ASC',linked(asc),'forward',correlated],
 ['linked DESC',linked(desc),'reverse',correlated],
 ['linked DESC with two qualifying rows',linked(desc,' WHERE j.id>=o.id'),'reverse',[[1n,'[[1]]'],[2n,'[[0]]']]],
 ['linked ordered ALL',`SELECT o.id,json_array((SELECT json(a) ${forced} WHERE j.id>=o.id UNION ALL SELECT json(a) ${forced} WHERE j.id>100 ORDER BY 1 LIMIT 1)) FROM o ORDER BY o.id;`,'compound',[[1n,'["[0]"]'],[2n,'["[0]"]']]],
 ['linked unordered ALL',`SELECT o.id,json_array((SELECT json(a) ${forced} WHERE j.id>=o.id UNION ALL SELECT json('[9]') LIMIT 1)) FROM o ORDER BY o.id;`,'compound',[[1n,'["[0]"]'],[2n,'["[0]"]']]],
 ['LEFT positioned expression','SELECT o.id,json(j.a) FROM o LEFT JOIN j INDEXED BY j_json ON j.id=o.id AND j.id=1 ORDER BY o.id','left',[[1n,'[1]'],[2n,null]]],
 ['direct subtype reader',`SELECT subtype(json(a)) ${forced};`,'forward',[[74n],[74n]]],
 ['direct JSON reader',`SELECT json_array(json(a)) ${forced};`,'forward',[['[[0]]'],['[[1]]']]],
 ['rowid order needs sort',scalar(' ORDER BY id'),'sort',[['["[1]"]']]],
 ['collation mismatch',scalar(asc+' COLLATE NOCASE'),'sort'],
 ['nested collation mismatch',scalar(' ORDER BY json(a COLLATE NOCASE)'),'sort'],
 ['structure mismatch',scalar(' ORDER BY +json(a)'),'sort'],
 ['linked rowid order needs sort',linked(' ORDER BY j.id',' WHERE j.id>=o.id'),'sort'],
 ['outer source mismatch',linked(' ORDER BY json(o.a)'),'sort'],
 ['ordinary producer DESC',`SELECT a ${forced}${desc};`,'reverse',[['[1]'],['[0]']]],
 ['wrong selected index','SELECT a FROM j INDEXED BY j_text ORDER BY json(a);','other-sort',[['[0]'],['[1]']]],
 ['unselected index','SELECT a FROM j NOT INDEXED ORDER BY json(a);','table-sort',[['[0]'],['[1]']]],
];

for(const encoding of ['UTF-8','UTF-16le','UTF-16be']){
 test(`${encoding}: subtype demand distinguishes live arrow/JSONB producers from stored slots`,async()=>{
  const bytes=readFileSync(new URL(`./fixtures/positioned-arrow-${encoding}.db`,import.meta.url));
  await withIndexFixture(bytes,async db=>{
   const graph=loadSchemaGraph(db);
   for(const [index,sql,slots,functions,rows] of [
    ['ix','SELECT subtype(a -> 0),a -> 0 FROM t INDEXED BY ix',[0],['json_arrow','subtype'],[[74n,'1'],[74n,'2']]],
    ['iy','SELECT json_array(json(a) -> 0) FROM t INDEXED BY iy',[],['json','json_arrow','json_array'],[['[1]'],['[2]']]],
    ['iy','SELECT subtype(+json(a)),json(a) FROM t INDEXED BY iy',[0],['json','subtype'],[[74n,'[1]'],[74n,'[2]']]],
    ['iz',"SELECT subtype(jsonb_array(a)),subtype(jsonb_object('k',a)),hex(jsonb_array(a)),hex(jsonb_object('k',a)) FROM t INDEXED BY iz",[0,1],['jsonb_array','subtype','jsonb_object','subtype','hex','hex'],[[74n,74n,'4B375B315D','6C176B375B315D'],[74n,74n,'4B375B325D','6C176B375B325D']]],
   ]){
    const physical=graph.indexes.get(index).physical;
    const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
    const opened=ops.find(op=>op.code==='OpenIndex'&&op.physical===physical);
    assert.ok(opened);
    assert.deepEqual(ops.filter(op=>op.code==='Column'&&op.p3===opened.p2).map(op=>op.p1),slots);
    assert.deepEqual(ops.filter(op=>op.code==='Function').map(op=>op.name),functions);
    await checkRows(db,sql,rows);
   }
  });
 });
 for(const variant of ['g-blob','generated'])test(`${encoding}: VIRTUAL expression supply ${variant}`,async()=>{
  const bytes=readFileSync(new URL(`./fixtures/positioned-${variant}-${encoding}.db`,import.meta.url));
  await withIndexFixture(bytes,async db=>{
   const sql='SELECT a+1,a+2 FROM t INDEXED BY ix';
   const graph=loadSchemaGraph(db), physical=graph.indexes.get('ix').physical;
   const {ops}=compileTableSelect(parseSql(sql).statement,graph,btreeFromConnection(db),100);
   const opened=ops.find(op=>op.code==='OpenIndex'&&op.physical===physical);
   assert.ok(opened);
   assert.deepEqual(ops.filter(op=>op.code==='Column'&&op.p3===opened.p2).map(op=>op.p1),variant==='g-blob'?[0,1]:[1]);
   await checkRows(db,sql,[[null,null],[3n,4n],[5n,6n]]);
  });
 });
 test(`${encoding}: reached malformed expression slot versus off-path table access`,async()=>{
  const bytes=readFileSync(new URL(`./fixtures/expression-index-order-${encoding}.db`,import.meta.url));
  // 512-byte pages; j_json root 3 is a leaf index. The first cell's
  // one-byte payload size precedes a three-byte record header.
  const root=1024,cell=root+bytes.readUInt16BE(root+8);
  assert.equal(bytes[root],10);assert.equal(bytes[cell+1],3);
  assert.equal(bytes[cell+2],encoding==='UTF-8'?19:25);
  bytes[cell+2]=125; // bounded serial varint, but declared width overruns the payload
  await withIndexFixture(bytes,async db=>{
   const statement=db.prepare(`SELECT json(a) ${forced} LIMIT 1`).statement;
   const corrupt=error=>error?.kind==='sqlite'&&error.code===11;
   try{await assert.rejects(statement.step(),corrupt);}finally{try{statement.finalize();}catch(error){if(!corrupt(error))throw error;}}
   await checkRows(db,'SELECT json(a) FROM j NOT INDEXED ORDER BY id',[['[1]'],['[0]']]);
  });
 });
}

async function checkRows(db,sql,expected){
 const statement=db.prepare(sql).statement;
 try{
  for(let execution=0;execution<2;execution++){
   let state;const rows=[];
   while((state=await statement.step())==='row')rows.push(Array.from({length:statement.columnCount},(_,i)=>statement.column(i)));
   assert.equal(state,'done');assert.deepEqual(rows,expected);
   if(execution===0)statement.reset();
  }
 }finally{statement.finalize();}
}

async function withIndexFixture(bytes,callback){
 const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'application/vnd.sqlite3','Content-Length':bytes.length});res.end(bytes);});
 await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
 let db;
 try{
  db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
  await callback(db);
 }finally{db?.closeDeferred();await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
}

for(const encoding of ['UTF-8','UTF-16le','UTF-16be']){
 const bytes=readFileSync(new URL(`./fixtures/expression-index-order-${encoding}.db`,import.meta.url));
 for(const [name,sql,direction,expected] of cases)test(`${encoding}: ${name}`,async()=>{
  const server=http.createServer((_req,res)=>{res.writeHead(200,{'Content-Type':'application/vnd.sqlite3','Content-Length':bytes.length});res.end(bytes);});
  await new Promise((resolve,reject)=>server.listen(0,'127.0.0.1',resolve).once('error',reject));
  let db;
  try{
   db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));
   const graph=loadSchemaGraph(db), physical=graph.findTable('j').indexes.find(i=>i.name==='j_json').physical;
   const parsed=parseSql(sql).statement;
   if(name==='ordinary producer DESC'||name==='wrong selected index'||name==='unselected index'){
    const resolved=expandAndResolveSelect(parsed,graph);
    const orderBy=resolvedWhereOrder(resolved);
    assert.equal(orderBy.length,1);
    assert.equal(typeof orderBy[0].expressionIdentity,'string');
    const {path}=planWhere(resolved,{neededColumns:[new Set([...graph.findTable('j').columns,ROWID_NEEDED])],orderBy});
    assert.equal(path.orderTermsSatisfied,direction==='reverse'?1:0);
    assert.equal(path.reverse,direction==='reverse'?1n:0n);
   }
   const {ops}=compileTableSelect(parsed,graph,btreeFromConnection(db),100);
   const indexes=ops.filter(op=>op.code==='OpenIndex');
   if(direction==='compound'){
    assert.equal(indexes.length,name==='linked ordered ALL'?2:1);
    for(const opened of indexes)assert.equal(opened.physical,physical);
    const slots=opened=>ops.filter(op=>op.code==='Column'&&op.p3===opened.p2).map(op=>op.p1);
    assert.ok(slots(indexes[0]).includes(0),'first arm reads persisted expression slot');
    if(indexes[1])assert.ok(!slots(indexes[1]).includes(0),'terminal arm retains subtype demand');
   }else if(direction==='left'){
    assert.equal(indexes.length,1);
    assert.equal(indexes[0].physical,physical);
    const cursor=indexes[0].p2;
    const guard=ops.findIndex(op=>op.code==='IfNullRow'&&op.p1===cursor);
    assert.ok(guard>=0);
    assert.deepEqual([ops[guard+1].code,ops[guard+1].p1,ops[guard+1].p3],['Column',0,cursor]);
    assert.equal(ops[guard+1].p2,ops[guard].p3);
    assert.ok(ops.slice(ops[guard].p2).some(op=>op.code==='Function'&&op.name==='json'&&op.p2===ops[guard].p3));
   }else if(direction==='table-sort')assert.equal(indexes.length,0);
   else {
    assert.equal(indexes.length,1);
    const [opened]=indexes;
    const selected=direction==='other-sort'?graph.findTable('j').indexes.find(i=>i.name==='j_text').physical:physical;
    assert.equal(opened.p1,direction==='other-sort'?5:3);
    assert.equal(opened.physical,selected);
    const movement=ops.filter(op=>op.p1===opened.p2&&/^Index(?:Rewind|Last|Next|Prev)$/.test(op.code)).map(op=>op.code);
    assert.deepEqual(movement,direction==='reverse'?['IndexLast','IndexPrev']:['IndexRewind','IndexNext']);
   }
   const sorts=ops.filter(op=>op.code.startsWith('Sorter')).map(op=>op.code);
   if(direction.endsWith('sort')){
    // Assert a real record boundary independently of the typed-row control.
    for(const code of ['SorterOpen','SorterInsert','SorterSort','SorterData'])assert.ok(sorts.includes(code),code);
   }else assert.deepEqual(sorts,[]);
   if(expected){
    const statement=db.prepare(sql).statement;
    try{
     for(let execution=0;execution<2;execution++){
      const rows=[];
      while(await statement.step()==='row')rows.push(Array.from({length:statement.columnCount},(_,i)=>statement.column(i)));
      assert.deepEqual(rows,expected);
      if(execution===0)statement.reset();
     }
    }finally{statement.finalize();}
   }
  }finally{db?.closeDeferred();await new Promise((resolve,reject)=>server.close(e=>e?reject(e):resolve()));}
 });
}
