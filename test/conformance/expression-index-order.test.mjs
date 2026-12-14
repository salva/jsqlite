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
 ['rowid order needs sort',scalar(' ORDER BY id'),'sort'],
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
   if(direction==='table-sort')assert.equal(indexes.length,0);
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
    // Transport through a real sort is the next SELECT-owned repair. Keep
    // this control structural: do not bless current JSON payload subtype.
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
