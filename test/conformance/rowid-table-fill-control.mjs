import assert from 'node:assert/strict';

// Observe the table destination of this fill, not a child sorter or set.
export function assertRowidTableFill(ops,openPc,end,width){
 const open=ops[openPc];
 assert.ok(openPc>=0&&openPc<end&&end<=ops.length,'valid fill range');
 assert.equal(open.code,'OpenEphemeral');
 assert.equal(open.tableColumns,width);
 assert.equal(open.keyInfo,undefined,'rowid table has no KeyInfo');
 const cursor=open.p1;
 assert.ok(!ops.some(op=>op.p1===cursor&&(op.code==='IdxInsert'||op.code==='EphemeralSort')),
  'no index insertion or destination sort on the table cursor');
 const writes=ops.flatMap((op,pc)=>op.code==='Insert'&&op.p1===cursor?[pc]:[]);
 assert.ok(writes.length,'fill writes its table');
 for(const pc of writes){
  assert.ok(pc-2>openPc&&pc<end,'record and key are produced within the owning fill');
  const [record,key,insert]=ops.slice(pc-2,pc+1);
  assert.equal(record.code,'MakeRecord');
  assert.equal(record.p2,width);
  assert.deepEqual(key,{code:'NewRowid',p1:cursor,p2:insert.p3});
  assert.equal(record.p3,insert.p2);
  assert.notEqual(insert.p2,insert.p3,'packed payload and rowid have separate registers');
 }
 return writes;
}
