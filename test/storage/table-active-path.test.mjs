import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {openBtreeDatabase, btreeFromConnection, BtreeFormatError, BtreeCursorStateError} from '../../src/internal/btree.ts';
import {open} from '../../src/index.ts';
const gen=JSON.parse(fs.readFileSync(new URL('../fixtures/CURRENT.json',import.meta.url))).generationId;
const original=fs.readFileSync(new URL(`../fixtures/generations/${gen}/generated/storage-p512.db`,import.meta.url));
function damaged(side){const b=Buffer.from(original);const cp=b.readUInt16BE(512+12);const pg=side==='left'?b.readUInt32BE(512+cp):b.readUInt32BE(512+8);b[(pg-1)*512]=255;return b;}
test('table boundaries and positioned movement touch only active ancestry',()=>{
 for(const side of ['left','right']){const c=openBtreeDatabase(damaged(side)).tableCursor(2);const reverse=side==='left';
  assert.equal(c[reverse?'last':'first'](),true);assert.equal(c.rowid,reverse?9223372036854775807n:-9223372036854775808n);
  const borrow=c.borrowPayload();assert.equal(c[reverse?'previous':'next'](),true);assert.equal(c.rowid,reverse?2000n:0n);assert.throws(()=>borrow.bytes(),BtreeCursorStateError);
  assert.equal(c.seek(reverse?9223372036854775807n:-9223372036854775808n,reverse?'le':'ge'),true);
  assert.equal(c[reverse?'previous':'next'](),true);assert.equal(c.rowid,reverse?2000n:0n);
  c.clearPosition();assert.equal(c.next(),false);assert.equal(c.previous(),false);
  assert.throws(()=>c[reverse?'first':'last'](),BtreeFormatError);
 }
});
test('table selected-child empty/type/cycle/depth checks and failed movement invalidate state',()=>{
 const root=512, child=original.readUInt32BE(root+original.readUInt16BE(root+12));
 for(const kind of ['empty','index','cycle','depth']){
  const b=Buffer.from(original);
  if(kind==='empty')b.writeUInt16BE(0,(child-1)*512+3);
  if(kind==='index')b[(child-1)*512]=2;
  if(kind==='cycle')b.writeUInt32BE(2,root+original.readUInt16BE(root+12));
  const c=openBtreeDatabase(b,kind==='depth'?{maxBtreeDepth:1}:{}).tableCursor(2);
  assert.throws(()=>c.first(),kind==='depth'?/maxBtreeDepth/:BtreeFormatError);assert.equal(c.valid,false);
 }
 const c=openBtreeDatabase(damaged('left')).tableCursor(2);c.last();const borrow=c.borrowPayload();
 assert.throws(()=>c.first(),BtreeFormatError);assert.equal(c.valid,false);assert.throws(()=>borrow.bytes(),BtreeCursorStateError);
});
test('table page transitions, EOF and sparse valid rowid boundaries preserve movement',()=>{
 const c=openBtreeDatabase(original).tableCursor(2);const rows=[];c.first();do{rows.push(c.rowid);}while(c.next());
 assert.equal(rows.length,2003);assert.equal(c.next(),false);assert.equal(c.previous(),false);
 for(let i=0;i<rows.length;i+=23){assert.equal(c.seek(rows[i],'ge'),true);if(i+1<rows.length){assert.equal(c.next(),true);assert.equal(c.rowid,rows[i+1]);}c.seek(rows[i],'le');if(i){assert.equal(c.previous(),true);assert.equal(c.rowid,rows[i-1]);}}
 assert.equal(c.seek(3000n,'le'),false);assert.equal(c.rowid,2000n);assert.equal(c.next(),true);assert.equal(c.rowid,9223372036854775807n);
 assert.equal(c.seek(-9000n,'ge'),false);assert.equal(c.rowid,0n);assert.equal(c.previous(),true);assert.equal(c.rowid,-9223372036854775808n);
});
test('public Last ignores malformed unrelated left subtree (pinned native INTEGER max)',async()=>{
 const old=globalThis.fetch;let db;try{globalThis.fetch=async()=>new Response(damaged('left'));db=await open('https://fixture.invalid/table-path');}finally{globalThis.fetch=old;}
 const st=db.prepare('SELECT id FROM storage_values NOT INDEXED ORDER BY id DESC LIMIT 1').statement;
 const cursor=btreeFromConnection(db).tableCursor(2);cursor.last();const borrow=cursor.borrowPayload();
 try{assert.equal(await st.step(),'row');assert.equal(st.column(0),9223372036854775807n);assert.equal(await st.step(),'done');}finally{try{st.finalize();}finally{db.closeDeferred();}}
 assert.throws(()=>cursor.next(),/closed/);assert.throws(()=>borrow.bytes(),/closed/);
});
