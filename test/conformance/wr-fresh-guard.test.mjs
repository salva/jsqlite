import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase,btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {PrivateStateByteBudget} from '../../src/internal/private-state.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

// Exact S75 witness and adjacent native-oracle controls on the same fixtures.
const min=-9223372036854775808n;
const guard=`SELECT r.a FROM m l RIGHT JOIN wr r ON 0 WHERE (NULL,abs(coalesce(l.id,${min}))) IS (r.b,0)`;
const matched=`SELECT r.a FROM m l RIGHT JOIN wr r ON r.c=l.b WHERE (r.b,abs(coalesce(l.id,${min}))) IS (r.b,l.id)`;
const overflow={kind:'sqlite',message:'integer overflow'};
const meta={name:'a',declaredType:'TEXT',database:'main',table:'wr',origin:'a'};

for(const enc of ['utf8','utf16le','utf16be'])test(enc,async t=>{
  const image=readFileSync(new URL(`./fixtures/advanced-index-${enc}.db`,import.meta.url));
  t.mock.method(globalThis,'fetch',async()=>new Response(image));
  const db=await open('https://fixture.invalid/fresh-guard.db');
  const hits=[],budgets=new Set();
  const {indexCursor,indexBoundary,indexSeek}=BtreeDatabase.prototype;
  for(const [name,fn] of Object.entries({indexCursor,indexBoundary,indexSeek})){
    t.mock.method(BtreeDatabase.prototype,name,function(root,...args){
      hits.push([name,root]);
      return fn.call(this,root,...args);
    });
  }
  const reserve=PrivateStateByteBudget.prototype.reserve;
  t.mock.method(PrivateStateByteBudget.prototype,'reserve',function(...args){
    budgets.add(this);
    return reserve.apply(this,args);
  });
  const refunded=()=>{for(const budget of budgets)assert.equal(budget.usedBytes,0);};
  const run=async(stmt,rows,error=false)=>{
    for(const text of rows){
      assert.equal(await stmt.step(),'row');
      assert.equal(stmt.columnType(0),'text');
      assert.equal(stmt.column(0),text);
    }
    if(error){
      await assert.rejects(stmt.step(),overflow);
      assert.throws(()=>stmt.reset(),overflow);
    }else{
      assert.equal(await stmt.step(),'done');
      stmt.reset();
    }
    refunded();
    return hits.splice(0);
  };
  const withStatement=async(sql,fn)=>{
    hits.length=0;
    const stmt=db.prepare(sql).statement;
    try{
      assert.deepEqual(hits,[],'no index access during prepare');
      assert.equal(stmt.columnCount,1);
      assert.deepEqual(stmt.columnMetadata(0),meta);
      await fn(stmt);
    }finally{stmt.finalize();}
    refunded();
  };
  try{
    const {ops}=compileTableSelect(parseSql(guard).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER);
    const invalidate=ops.findLastIndex(op=>op.code==='NullRow');
    const fault=ops.findIndex((op,i)=>i>invalidate&&op.code==='Function'&&op.name==='abs');
    const acquire=ops.findIndex((op,i)=>i>invalidate&&op.code==='OpenIndex');
    assert.ok(invalidate>=0&&fault>invalidate&&acquire>fault);
    assert.equal(ops.filter(op=>op.code==='OpenIndex'&&op.p1===2).length,1,'canonical reader is borrowed, not reopened');
    let matchedAccess;
    await withStatement(guard,async stmt=>{
      matchedAccess=await run(stmt,[],true);
      assert.ok(matchedAccess.some(([op,root])=>op==='indexBoundary'&&root===3),'matched pass still positions');
      assert.equal(matchedAccess.filter(([op,root])=>op==='indexCursor'&&root===3).length,1,'fault precedes fresh acquisition');
      assert.deepEqual(await run(stmt,[],true),matchedAccess);
    });
    await withStatement(guard.replace(String(min),'?'),async stmt=>{
      assert.equal(stmt.parameterCount,1);
      stmt.bind(1,min);
      assert.deepEqual(await run(stmt,[],true),matchedAccess);
      stmt.bind(1,1n);
      assert.deepEqual(await run(stmt,[]),matchedAccess,'false guard skips fresh access');
      stmt.bind(1,0n);
      const reached=await run(stmt,[]);
      assert.deepEqual(reached.slice(0,matchedAccess.length),matchedAccess);
      assert.ok(reached.slice(matchedAccess.length).some(([op,root])=>op==='indexBoundary'&&root===3));
      assert.equal(reached.filter(([op,root])=>op==='indexCursor'&&root===2).length,1);
      stmt.bind(1,min);
      assert.deepEqual(await run(stmt,[],true),matchedAccess);
    });
    await withStatement(guard.replace(String(min),'NULL').replace(' IS ',' = '),async stmt=>{
      assert.deepEqual(await run(stmt,[]),matchedAccess,'NULL guard skips fresh access');
    });
    const freshOr=`SELECT r.a FROM m l RIGHT JOIN wr r ON 0 WHERE ? AND (r.a='Alpha' OR r.c='x')`;
    await withStatement(freshOr,async stmt=>{
      stmt.bind(1,0n);
      const skipped=await run(stmt,[]);
      stmt.bind(1,1n);
      const reached=await run(stmt,['Alpha','alpha']);
      assert.deepEqual(reached.slice(0,skipped.length),skipped);
      const fresh=reached.slice(skipped.length);
      assert.ok(fresh.some(([op,root])=>op==='indexSeek'&&root===2),'primary OR arm positions');
      assert.ok(fresh.some(([op,root])=>op==='indexCursor'&&root===3),'secondary OR arm acquires');
      assert.equal(reached.filter(([op,root])=>op==='indexCursor'&&root===2).length,1,'primary OR arm borrows canonical reader');
      assert.deepEqual(await run(stmt,['Alpha','alpha']),reached);
    });
    await withStatement(`${guard} LIMIT 0`,async stmt=>assert.deepEqual(await run(stmt,[]),[]));
    await withStatement(`${matched} LIMIT 1`,async stmt=>{await run(stmt,['Alpha']);});
    await withStatement(matched,async stmt=>{await run(stmt,['Alpha','beta','beta'],true);});
    assert.ok(budgets.size,'matched membership allocates private state');
  }finally{db.close();}
});
