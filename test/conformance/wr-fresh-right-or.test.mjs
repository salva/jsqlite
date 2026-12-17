import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase,btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {PrivateKeyVmCursor} from '../../src/internal/private-key-vm.ts';
import {PrivateStateByteBudget,SorterCursor} from '../../src/internal/private-state.ts';
import {CursorRecord} from '../../src/internal/record.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

// Valid advanced-index bank; rows and metadata pinned to SQLite 3.53.4.
// A real secondary hit contributes a different full PK from the primary arm.
const roots={primary:2,secondary:3};
const metadata=(name,declaredType,table='wr')=>({name,declaredType,database:'main',table,origin:name});
const expectedMeta=[metadata('id','INTEGER','m'),metadata('a','TEXT'),metadata('b','INTEGER'),metadata('payload','TEXT')];

function checkTape(ops,withPayload){
  const opens=ops.filter(op=>op.code==='OpenIndex'&&op.p1===roots.primary);
  assert.equal(opens.length,1,'fresh OR must borrow the canonical reader');
  const primary=opens[0].p2;
  const secondaryOpen=ops.findLastIndex(op=>op.code==='OpenIndex'&&op.p1===roots.secondary);
  assert.ok(secondaryOpen>0);
  const invalidate=ops.slice(0,secondaryOpen).findLastIndex(op=>op.code==='NullRow');
  assert.ok(invalidate>=0,'fresh secondary opens after matched readers are invalidated');
  const secondary=ops[secondaryOpen].p2;
  assert.notEqual(secondary,primary);
  const lookup=ops.findIndex((op,i)=>i>secondaryOpen&&op.code==='NotFound'&&op.p1===primary);
  assert.ok(lookup>secondaryOpen);
  const {keyStart,keyCount,jump}=ops[lookup];
  assert.equal(keyCount,2);
  const columns=(at,cursor,slots,dest)=>assert.deepEqual(
    ops.slice(at,at+slots.length).map(op=>[op.code,op.p3,op.p1,op.p2]),
    slots.map((slot,i)=>['Column',cursor,slot,dest+i]));
  columns(lookup-2,secondary,[1,2],keyStart);
  const secondaryCall=ops.findIndex((op,i)=>i>lookup&&op.code==='Gosub');
  const identity=ops.findIndex((op,i)=>i>lookup&&op.code==='IdxInsert');
  assert.ok(lookup<identity&&identity<secondaryCall&&secondaryCall<jump,'lookup miss bypasses identity and shared entry');
  const armSet=ops[identity];
  assert.equal(armSet.keyCount,2);
  assert.notEqual(keyStart,armSet.keyStart);
  columns(identity-3,secondary,[1,2],armSet.keyStart);
  const dedup=ops.findIndex((op,i)=>i>secondaryCall&&op.code==='Found'&&op.p1===armSet.p1);
  assert.ok(dedup>jump);
  assert.equal(ops[dedup].keyCount,2);
  columns(dedup-2,primary,[0,1],ops[dedup].keyStart);
  assert.equal(ops[dedup+1].code,'Gosub');
  assert.equal(ops[dedup+1].p2,ops[secondaryCall].p2);
  const right=ops[secondaryCall].p2;
  columns(right,primary,[0,1],ops[right+2].keyStart);
  const member=ops[right+2];
  assert.equal(member.code,'Found');
  assert.equal(member.keyCount,2);
  assert.notEqual(member.p1,armSet.p1);
  assert.equal(ops[right+3].code,'Gosub');
  const body=ops[right+3].p2;
  const publish=ops.findIndex((op,i)=>i>body&&op.code==='SorterInsert');
  assert.ok(body<invalidate&&publish>body&&publish<invalidate);
  const reads=ops.slice(body,publish).filter(op=>op.code==='Column'&&op.p3===primary);
  assert.ok(reads.some(op=>op.p1===0)&&reads.some(op=>op.p1===1));
  assert.equal(reads.filter(op=>op.p1===3).length,Number(withPayload));
}

for(const encoding of ['utf8','utf16le','utf16be'])test(`fresh RIGHT Case 5 (${encoding})`,async t=>{
  const image=readFileSync(new URL(`./fixtures/advanced-index-${encoding}.db`,import.meta.url));
  t.mock.method(globalThis,'fetch',async()=>new Response(image));
  for(const withPayload of [false,true])await t.test(withPayload?'uncovered payload':'covered projection',async t=>{
    const db=await open('https://fixture.invalid/fresh-right-or.db');
    let stmt;
    try{
      const sql=`SELECT l.id,r.a,r.b${withPayload?',r.payload':''} FROM m l RIGHT JOIN wr r ON 0 WHERE r.c=?1 OR (r.a=?2 AND r.b=?3) ORDER BY 1,2 COLLATE BINARY,3`;
      checkTape(compileTableSelect(parseSql(sql).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER).ops,withPayload);
      const events=[],budgets=new Set(),owners=new Map();
      const {indexCursor,indexBoundary,indexSeek}=BtreeDatabase.prototype;
      t.mock.method(BtreeDatabase.prototype,'indexCursor',function(root){
        const cursor=indexCursor.call(this,root);
        events.push(['open',root]);
        return cursor;
      });
      t.mock.method(BtreeDatabase.prototype,'indexBoundary',function(root,direction,...args){
        const position=indexBoundary.call(this,root,direction,...args);
        events.push(['boundary',root,direction,!!position]);
        return position;
      });
      t.mock.method(BtreeDatabase.prototype,'indexSeek',function(root,compare,bias,current,exact=false){
        const result=indexSeek.call(this,root,compare,bias,current,exact);
        events.push(exact?['exact',root,result.exact,!!result.position]:['range',root,!!result.position]);
        return result;
      });
      const column=CursorRecord.prototype.column;
      t.mock.method(CursorRecord.prototype,'column',function(slot){
        const value=column.call(this,slot);
        if(slot===3||slot===0||slot===1||slot===2){
          const scalar=value?.storageClass==='text'?new TextDecoder(value.encoding).decode(value.bytes):value?.value;
          events.push([slot===3?'payload':'field',slot,scalar]);
        }
        return value;
      });
      const seek=PrivateKeyVmCursor.prototype.seek;
      t.mock.method(PrivateKeyVmCursor.prototype,'seek',async function(key,control){
        const found=await seek.call(this,key,control);
        if(!owners.has(this))owners.set(this,owners.size);
        events.push(['member',owners.get(this),found]);
        return found;
      });
      const insert=SorterCursor.prototype.insert;
      t.mock.method(SorterCursor.prototype,'insert',async function(...args){
        await insert.apply(this,args);
        events.push(['sorter']);
      });
      const reserve=PrivateStateByteBudget.prototype.reserve;
      t.mock.method(PrivateStateByteBudget.prototype,'reserve',function(...args){
        budgets.add(this);
        return reserve.apply(this,args);
      });
      const refunded=()=>{
        assert.ok(budgets.size,'exercise private state');
        for(const budget of budgets)assert.equal(budget.usedBytes,0);
      };
      stmt=db.prepare(sql).statement;
      assert.deepEqual(events,[],'no index positioning during prepare');
      const meta=expectedMeta.slice(0,withPayload?4:3);
      assert.equal(stmt.parameterCount,3);
      assert.equal(stmt.columnCount,meta.length);
      assert.deepEqual(meta.map((_,i)=>stmt.columnMetadata(i)),meta);

      const row=(a,b,payload)=>withPayload?[null,a,b,payload]:[null,a,b];
      const primary=row('Alpha',1n,'w1');
      const cycle=async (c,rows)=>{
        events.length=0;owners.clear();budgets.clear();
        stmt.bind(1,c); // JS Number binds REAL, including 3; bigint binds INTEGER.
        stmt.bind(2,'Alpha');stmt.bind(3,1n);
        for(const expected of rows){
          assert.equal(await stmt.step(),'row');
          events.push(['row']);
          assert.deepEqual(meta.map((_,i)=>stmt.column(i)),expected);
          assert.deepEqual(meta.map((_,i)=>stmt.columnType(i)),['null','text','integer','text'].slice(0,meta.length));
        }
        assert.equal(await stmt.step(),'done');
        stmt.reset();
        refunded();
        assert.equal(events.filter(e=>e[0]==='open'&&e[1]===roots.primary).length,1);
        return events.slice();
      };
      const a=await cycle(2.5,[primary,row('alpha',2n,'w2')]);
      const b=await cycle(3,[primary,row('beta',1n,'w3')]);
      const nil=await cycle(null,[primary]);
      // The fresh secondary is acquired even for NULL. Compare everything
      // before it, then check the complete tail including publication order.
      const split=nil.findLastIndex(e=>e[0]==='open'&&e[1]===roots.secondary);
      assert.ok(split>0);
      const matched=nil.slice(0,split);
      assert.deepEqual(matched.filter(e=>e[0]==='boundary'),Array.from({length:5},()=>
        ['boundary',withPayload?roots.primary:roots.secondary,'first',true]));
      assert.deepEqual(matched.filter(e=>e[0]==='exact'),Array.from({length:withPayload?0:20},()=>
        ['exact',roots.primary,true,true]));
      assert.ok(!matched.some(e=>['payload','sorter','row'].includes(e[0])));
      const tail=log=>log.slice(split).filter(e=>e[0]!=='field');
      const supplies=log=>log.slice(split).flatMap((event,i,events)=>{
        if(event[0]!=='sorter')return [];
        let start=i;
        while(start>0&&['field','payload'].includes(events[start-1][0]))start--;
        // Membership/key evaluation can also read fields. The final fields
        // immediately before insertion belong to the SELECT projection.
        const width=withPayload?3:2;
        return [events.slice(Math.max(start,i-width),i)];
      });
      const projection=(a,b,p)=>[['field',0,a],['field',1,b],...(withPayload?[['payload',3,p]]:[])];
      const payload=value=>withPayload?[['payload',3,value]]:[];
      const opened=['open',roots.secondary];
      const primaryArm=(dedup,right)=>[
        ['range',roots.primary,true],['member',dedup,false],['member',right,false],...payload('w1'),['sorter']
      ];
      assert.deepEqual(tail(nil),[opened,...primaryArm(0,1),['row']]);
      assert.deepEqual(supplies(nil),[projection('Alpha',1n,'w1')]);
      for(const [log,keyText,keyInteger,value] of [[a,'alpha',2n,'w2'],[b,'beta',1n,'w3']]){
        assert.deepEqual(log.slice(0,split),matched,'same matched pass as NULL');
        assert.deepEqual(tail(log),[opened,
          ['range',roots.secondary,true],['exact',roots.primary,true,true],['member',0,false],
          ...payload(value),['sorter'],...primaryArm(1,0),['row'],['row']]);
        assert.deepEqual(supplies(log),[projection(keyText,keyInteger,value),projection('Alpha',1n,'w1')]);
      }
      stmt.finalize();stmt=undefined;
      refunded();
    }finally{
      try{stmt?.finalize();}finally{db.close();}
    }
  });
});
