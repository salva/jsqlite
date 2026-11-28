import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open, JSQLiteError} from '../../src/index.ts';
import {btreeFromConnection, openBtreeDatabase, BtreeFormatError, BtreeCursorStateError} from '../../src/internal/btree.ts';
import {privateAccounting} from '../conformance/public-api-adapter.mjs';

const fixture = path => readFileSync(new URL(`../fixtures/${path}`, import.meta.url));
const {generationId} = JSON.parse(fixture('CURRENT.json'));
const original = fixture(`generations/${generationId}/generated/storage-p512.db`);
const small = () => fixture('btree-count-small.db');
const offset = page => (page - 1) * 512;
const emptyPage = page => {
  const bytes = Buffer.from(original);
  if (page) bytes.writeUInt16BE(0, offset(page) + 3);
  return bytes;
};
const openPublic = bytes => open(`data:application/octet-stream;base64,${bytes.toString('base64')}`);
const sqliteCorrupt = error => error instanceof JSQLiteError && error.kind === 'sqlite' && error.code === 11 && error.extendedCode === 11;

// Same-byte native capture: D/D v25, SQLite 3.53.4. In the index transition
// row 27 is the interior separator; only the following move reaches page 197.
for (const {kind, sql, cases} of [
  {kind: 'table', sql: 'SELECT id FROM storage_values NOT INDEXED', cases: [[11,0], [12,9], [76,0], [2,0], [null,2003]]},
  {kind: 'index', sql: 'SELECT k,i FROM storage_values INDEXED BY storage_k ORDER BY k,i', cases: [[196,0], [197,27], [218,0], [3,0], [null,2003]]},
]) for (const [page, count] of cases) test(`${kind} public forward scan: ${page ? `empty page ${page}` : 'valid tree'}`, async () => {
  const db = await openPublic(emptyPage(page));
  try {
    const stmt = db.prepare(sql).statement;
    try {
      for (let pass = 0; pass < 2; pass++) {
        if (pass) {
          if (page) assert.throws(() => stmt.reset(), sqliteCorrupt);
          else stmt.reset();
        }
        const read = async () => {
          for (let i = 0; i < count; i++) {
            assert.equal(await stmt.step(), 'row');
            if (kind === 'table') {
              const id = i === 0 ? -9223372036854775808n : i === 2002 ? 9223372036854775807n : BigInt(i - 1);
              assert.equal(stmt.column(0), id);
            } else {
              const row = i < 2000 ? [`key-${String(i + 1).padStart(6, '0')}`, BigInt(i + 1)] :
                [['max', 9223372036854775807n], ['min', -9223372036854775808n], ['overflow', 0n]][i - 2000];
              assert.deepEqual([stmt.column(0), stmt.column(1)], row);
            }
          }
          return stmt.step();
        };
        if (page) await assert.rejects(read, sqliteCorrupt);
        else assert.equal(await read(), 'done');
        const {tableNext, indexNext} = privateAccounting(stmt);
        assert.deepEqual([tableNext, indexNext], kind === 'table' ? [count, 0] : [0, count]);
      }
    } catch (error) {
      try { stmt.finalize(); } catch (cleanup) { if (!sqliteCorrupt(cleanup)) throw cleanup; }
      throw error;
    }
    if (page) assert.throws(() => stmt.finalize(), sqliteCorrupt);
    else stmt.finalize();
  } finally { db.closeDeferred(); }
});

test('empty leaf roots and page-1 virtual root remain distinct', async () => {
  const bytes = small();
  let db = openBtreeDatabase(bytes);
  try {
    assert.equal(db.tableScanCursor(2).first(), false);
    assert.equal(db.tableCursor(2).first(), false);
    const index = db.indexCursor(3);
    assert.equal(index.first(), false);
    assert.equal(index.seek(() => assert.fail('no comparator for empty root'), 'ge'), false);
  } finally { db.close(); }
  bytes[100] = 5;
  bytes.writeUInt16BE(0, 103);
  bytes.writeUInt32BE(4, 108);
  db = openBtreeDatabase(bytes);
  try {
    for (const cursor of [db.tableScanCursor(1), db.tableCursor(1)]) {
      const rows = [];
      for (let ok = cursor.first(); ok; ok = cursor.next()) rows.push(cursor.rowid);
      assert.deepEqual(rows, [1n, 2n, 3n]);
      assert.throws(() => cursor.rowid, BtreeCursorStateError);
    }
    assert.equal(await db.countEntries(1, 'table', {checkpoint() {}}), 3n);
  } finally { db.close(); }
});

test('forward scan close revokes rowid and borrow but not owned payload', async () => {
  const db = await openPublic(original);
  let cursor, borrow, owned, prior;
  try {
    cursor = btreeFromConnection(db).tableScanCursor(2);
    assert.ok(cursor.first());
    assert.equal(cursor.rowid, -9223372036854775808n);
    borrow = cursor.borrowPayload();
    owned = cursor.payload();
    prior = owned.slice();
    assert.deepEqual(borrow.bytes(), owned);
  } finally { db.closeDeferred(); }
  assert.deepEqual(owned, prior);
  for (const read of [() => cursor.rowid, () => borrow.bytes(), () => cursor.next()]) assert.throws(read, /closed/);
});

for (const end of ['close', 'movement']) test(`forward scan ${end} revokes pending payload chunk reads`, () => {
  const db = openBtreeDatabase(original);
  let closed = false;
  try {
    const cursor = db.tableScanCursor(2);
    assert.ok(cursor.first());
    const chunks = cursor.payloadChunks();
    if (end === 'close') { db.close(); closed = true; }
    else assert.ok(cursor.next());
    assert.throws(() => chunks.next(), end === 'close' ? /closed/ : BtreeCursorStateError);
  } finally { if (!closed) db.close(); }
});

test('forward scan resumes an overflow stream only while positioned on its row', () => {
  const db = openBtreeDatabase(original);
  try {
    const cursor = db.tableScanCursor(2);
    assert.ok(cursor.first());
    while (cursor.rowid < 0n) assert.ok(cursor.next());
    assert.equal(cursor.rowid, 0n);
    const owned = cursor.payload();
    const chunks = cursor.payloadChunks();
    const local = chunks.next();
    const overflow = chunks.next();
    assert.equal(local.done, false);
    assert.equal(overflow.done, false);
    assert.equal(overflow.value.length, 508);
    const pending = cursor.payloadChunks();
    pending.next();
    pending.next();
    const parts = [local.value, overflow.value];
    for (let part = chunks.next(); !part.done; part = chunks.next()) parts.push(part.value);
    assert.ok(parts.length > 2);
    assert.deepEqual(new Uint8Array(Buffer.concat(parts)), owned);
    assert.ok(cursor.next());
    assert.throws(() => pending.next(), BtreeCursorStateError);
    assert.deepEqual(new Uint8Array(Buffer.concat(parts)), owned);
  } finally { db.close(); }
});

test('forward scan EOF revokes a pending chunk read', () => {
  const db = openBtreeDatabase(small());
  try {
    const cursor = db.tableScanCursor(4);
    assert.ok(cursor.first());
    assert.ok(cursor.next());
    assert.ok(cursor.next());
    const pending = cursor.payloadChunks();
    assert.equal(cursor.next(), false);
    assert.throws(() => pending.next(), BtreeCursorStateError);
  } finally { db.close(); }
});

for (const label of ['iterator failure', 'unordered row', 'index next failure', 'index first failure', 'index seek failure', 'index exact seek failure']) test(`${label} revokes position and borrow`, () => {
  const index = label.startsWith('index');
  const bytes = emptyPage(label.includes('first') || label.includes('seek') ? 196 : null);
  if (label === 'unordered row') {
    const p = offset(11) + 8, first = bytes.readUInt16BE(p);
    bytes.writeUInt16BE(bytes.readUInt16BE(p + 2), p);
    bytes.writeUInt16BE(first, p + 2);
  } else if (label === 'iterator failure' || label === 'index next failure') {
    bytes[offset(index ? 197 : 12)] = 255;
  }
  const db = openBtreeDatabase(bytes);
  try {
    const c = index ? db.indexCursor(3) : db.tableScanCursor(2);
    if (label.includes('first') || label.includes('seek')) assert.ok(c.last()); // damaged left path still unread
    else {
      assert.ok(c.first());
      for (let i = 1; i < (index ? 27 : label === 'iterator failure' ? 9 : 1); i++) assert.ok(c.next());
    }
    const pending = index ? null : c.payloadChunks();
    const borrow = c.borrowPayload(), owned = c.payload(), prior = owned.slice();
    assert.deepEqual(borrow.bytes(), owned);
    const move = label.includes('first') ? () => c.first() : label.includes('exact') ? () => c.seekExact(() => 1) :
      label.includes('seek') ? () => c.seek(() => 1, 'ge') : () => c.next();
    assert.throws(move, BtreeFormatError);
    assert.deepEqual(owned, prior);
    assert.throws(() => borrow.bytes(), BtreeCursorStateError);
    if (pending) assert.throws(() => pending.next(), BtreeCursorStateError);
    assert.throws(() => index ? c.payload() : c.rowid, BtreeCursorStateError);
    if (index) assert.equal(c.valid, false);
  } finally { db.close(); }
});
