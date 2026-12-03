import assert from 'node:assert/strict';
import test from 'node:test';
import {EphemeralTableCursor,PrivateStateByteBudget,PrivateStateLimitError} from '../../src/internal/private-state.ts';

const record=Uint8Array.of(3,8,1,7); // header length, integer zero, one-byte integer
const noWork={checkpoint:async()=>{}};

test('table owns record bytes, rolls back rejected append, and shares backing but not position',async()=>{
 const limits={maxEntries:2,maxKeyBytes:4,maxBytes:24};
 const budget=new PrivateStateByteBudget(limits.maxBytes);
 const owner=new EphemeralTableCursor(limits,budget,'utf8');
 const data=record.slice();
 const interrupted=new Error('interrupted after copy');
 await assert.rejects(owner.insert(1n,data,{async checkpoint(n){if(n===0)throw interrupted;}}),e=>e===interrupted);
 assert.equal(budget.usedBytes,0);assert.equal(owner.newRowid(),1n);assert.equal(owner.first(),false);
 await owner.insert(1n,data,noWork);await owner.insert(2n,data,noWork);
 data.fill(0);
 await assert.rejects(owner.insert(3n,record,noWork),e=>e instanceof PrivateStateLimitError&&e.message.includes('entry limit'));
 assert.equal(budget.usedBytes,24);assert.equal(owner.newRowid(),3n);
 assert.equal(owner.first(),true);assert.equal(owner.next(),true);
 const reader=owner.duplicate();
 assert.equal(reader.nullRow,true);assert.equal(reader.first(),true);
 assert.equal(owner.rowid(),2n);assert.equal(reader.rowid(),1n);
 assert.deepEqual(reader.field(1),owner.field(1));
 owner.close();owner.close();assert.equal(budget.usedBytes,24);
 assert.equal(reader.next(),true);assert.equal(reader.next(),false);assert.equal(reader.nullRow,true);
 assert.equal(reader.first(),true);assert.equal(reader.rowid(),1n);
 reader.close();reader.close();assert.equal(budget.usedBytes,0);
});

test('record and shared byte refusals leave an empty table and refund only its own reservation',async()=>{
 const limits={maxEntries:2,maxKeyBytes:4,maxBytes:16};
 const budget=new PrivateStateByteBudget(limits.maxBytes);
 budget.reserve(5);
 const owner=new EphemeralTableCursor(limits,budget,'utf8');
 const mustNotWork={async checkpoint(){assert.fail('rejected insert reached copy work');}};
 await assert.rejects(owner.insert(1n,new Uint8Array(5),mustNotWork),/record exceeds byte limit/);
 await assert.rejects(owner.insert(1n,record,mustNotWork),/exceeds total byte limit/);
 assert.equal(owner.first(),false);assert.equal(owner.newRowid(),1n);assert.equal(budget.usedBytes,5);
 owner.close();assert.equal(budget.usedBytes,5);budget.release(5);
});
