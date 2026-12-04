import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase,btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {PrivateStateByteBudget} from '../../src/internal/private-state.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

// Pinned native oracle, advanced-index bank. Alpha/alpha share a NOCASE
// prefix but not a full PK. Adding only payload changes the unforced fresh plan.
const matchedAndFresh=[[1n,'Alpha',1n,'w1'],[null,'alpha',2n,'w2'],[3n,'beta',1n,'w3'],[5n,'beta',1n,'w3'],[null,'gamma',2n,'w4']];
const metadata=(name,declaredType,table)=>({name,declaredType,database:'main',table,origin:name});
const expectedMeta=[metadata('id','INTEGER','m'),metadata('a','TEXT','wr'),metadata('b','INTEGER','wr'),metadata('payload','TEXT','wr')];
const limitError={kind:'limit',message:'statement exceeds maxWorkUnits'};

function checkTape(ops,fetchPayload){
  const secondary=op=>op.code==='OpenIndex'&&op.physical.index.name==='wr_c';
  const [matched,fresh]=ops.filter(secondary);
  assert.ok(matched);
  const nullMatched=ops.findIndex(op=>op.code==='NullRow'&&op.p1===matched.p2);
  const primary=ops.find(op=>op.code==='OpenIndex'&&op.physical.index.table.name==='wr'&&op.physical.index.origin==='primary-key').p2;
  const call=ops.findIndex((op,i)=>i>nullMatched&&op.code==='Gosub');
  assert.ok(nullMatched>0&&call>nullMatched&&ops[call].p2<nullMatched);
  const track=ops.find(op=>op.code==='Found');
  assert.equal(track.keyCount,2);
  const checkKeys=(i,cursor,slots)=>{
    const {keyStart,keyCount}=ops[i];
    assert.equal(keyCount,2);
    assert.deepEqual(ops.slice(i-2,i).map(op=>[op.code,op.p3,op.p1,op.p2]),slots.map((slot,j)=>['Column',cursor,slot,keyStart+j]));
  };
  const matchedSeek=ops.findIndex(op=>op.code==='NotFound'&&op.p1===primary);
  assert.ok(matchedSeek>0&&matchedSeek<nullMatched);
  checkKeys(matchedSeek,matched.p2,[1,2]);
  const identity=call-1;
  assert.equal(ops[identity].code,'Found');
  assert.equal(ops[identity].p1,track.p1);
  const {p1:reader}=ops.slice(nullMatched,call).find(op=>op.code==='IndexRewind');
  const drainFetch=ops.findIndex((op,i)=>i>nullMatched&&op.code==='NotFound'&&op.p1===primary);
  if(fetchPayload){
    assert.equal(fresh,undefined);
    assert.equal(reader,primary);
    assert.equal(drainFetch,-1);
    checkKeys(identity,primary,[0,1]);
  }else{
    assert.ok(fresh&&fresh.p2===reader&&reader!==matched.p2&&reader!==primary);
    assert.equal(fresh.physical,matched.physical);
    assert.equal(drainFetch,identity-3);
    checkKeys(drainFetch,reader,[1,2]);
    checkKeys(identity,reader,[1,2]);
    assert.notEqual(ops[drainFetch].keyStart,ops[identity].keyStart);
  }
  assert.ok(!ops.slice(nullMatched,call).some(op=>op.code==='Column'&&op.p3===primary&&op.p1===2),'own ON does not run in the drain');
}

for(const encoding of ['utf8','utf16le','utf16be'])test(encoding,async t=>{
  const image=readFileSync(new URL(`./fixtures/advanced-index-${encoding}.db`,import.meta.url));
  t.mock.method(globalThis,'fetch',async()=>new Response(image));
  for(const join of ['RIGHT','FULL'])for(const fetchPayload of [false,true])await t.test(`${join} ${fetchPayload?'primary':'secondary'}`,async t=>{
    const sql=`SELECT l.id,r.a,r.b${fetchPayload?',r.payload':''} FROM m l NOT INDEXED ${join} JOIN wr r NOT INDEXED ON r.c=l.b ORDER BY r.a,r.b,l.id`;
    const db=await open('https://fixture.invalid/fresh.db');
    let stmt;
    try{
      checkTape(compileTableSelect(parseSql(sql).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER).ops,fetchPayload);
      const hits=[],budgets=new Set();
      const reserve=PrivateStateByteBudget.prototype.reserve;
      t.mock.method(PrivateStateByteBudget.prototype,'reserve',function(...args){
        budgets.add(this);
        return reserve.apply(this,args);
      });
      const refunded=()=>{
        assert.ok(budgets.size);
        for(const budget of budgets)assert.equal(budget.usedBytes,0);
      };
      const {indexBoundary,indexSeek}=BtreeDatabase.prototype;
      t.mock.method(BtreeDatabase.prototype,'indexBoundary',function(...args){
        hits.push(['boundary',args[0],args[1]]);
        return indexBoundary.apply(this,args);
      });
      t.mock.method(BtreeDatabase.prototype,'indexSeek',function(...args){
        hits.push(['seek',args[0],args[4]??false]);
        return indexSeek.apply(this,args);
      });
      stmt=db.prepare(sql).statement;
      assert.deepEqual(hits,[],'no index positioning during prepare');
      assert.equal(await stmt.step(),'row');
      await assert.rejects(stmt.step({maxWorkUnits:0}),limitError);
      assert.throws(()=>stmt.reset(),limitError);
      refunded();
      const width=fetchPayload?4:3;
      const expected=[...(join==='FULL'?[[2n,null,null,null],[4n,null,null,null]]:[]),...matchedAndFresh].map(row=>row.slice(0,width));
      for(let run=0;run<2;run++){
        hits.length=0;
        assert.equal(stmt.columnCount,width);
        assert.deepEqual(Array.from({length:width},(_,i)=>stmt.columnMetadata(i)),expectedMeta.slice(0,width));
        const rows=[];
        let rc;
        while((rc=await stmt.step())==='row'){
          const row=Array.from({length:width},(_,i)=>stmt.column(i));
          assert.deepEqual(Array.from({length:width},(_,i)=>stmt.columnType(i)),row.map(v=>v===null?'null':typeof v==='bigint'?'integer':'text'));
          rows.push(row);
        }
        assert.equal(rc,'done');
        assert.deepEqual(rows,expected);
        const fresh=hits.findIndex(hit=>hit[0]==='boundary'&&hit[2]==='first');
        assert.ok(fresh>0);
        assert.deepEqual(hits[fresh],['boundary',fetchPayload?2:3,'first']);
        assert.ok(hits.slice(0,fresh).some((hit,i)=>hit[0]==='seek'&&hit[1]===3&&hits[i+1]?.[1]===2&&hits[i+1]?.[2]===true));
        if(fetchPayload)assert.equal(hits.length,fresh+1,'fresh primary needs no secondary lookup');
        else assert.deepEqual(hits.slice(fresh+1),Array.from({length:4},()=>['seek',2,true]));
        stmt.reset();
        refunded();
      }
      stmt.finalize();
      stmt=undefined;
      refunded();
    }finally{
      stmt?.finalize();
      db.close();
    }
  });
});
