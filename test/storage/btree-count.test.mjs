import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { BtreeCursorStateError, BtreeFormatError, BtreeLimitError, openBtreeDatabase } from "../../src/internal/btree.ts";

const fixtures = new URL("../fixtures/", import.meta.url);
const current = JSON.parse(await readFile(new URL("CURRENT.json", fixtures), "utf8"));
const multi = await readFile(new URL(`generations/${current.generationId}/generated/storage-p512.db`, fixtures));
// SQLite 3.53.4: PRAGMA page_size=512;
// CREATE TABLE empty_t(x); CREATE INDEX empty_i ON empty_t(x);
// CREATE TABLE full_t(x); CREATE INDEX full_i ON full_t(x);
// INSERT INTO full_t VALUES (1),(2),(3);
const small = await readFile(new URL("btree-count-small.db", fixtures));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");
const offset = page => (page - 1) * 512;
const cell = (bytes, page, interior, i = 0) => bytes.readUInt16BE(offset(page) + (interior ? 12 : 8) + 2 * i);
const noLimit = { checkpoint() {} };

// Independent geometry-only witness: selected flags, left links and right links.
function topology(bytes, page, interior, leaf, out = []) {
  const o = offset(page), n = bytes.readUInt16BE(o + 3), kind = bytes[o];
  assert.ok(kind === interior || kind === leaf);
  out.push(page);
  if (kind === leaf) return { leaves: n, separators: 0, out };
  let leaves = 0, separators = n;
  for (let i = 0; i <= n; i++) {
    const at = i === n ? 8 : cell(bytes, page, true, i);
    const child = topology(bytes, bytes.readUInt32BE(o + at), interior, leaf, out);
    leaves += child.leaves; separators += child.separators;
  }
  return { leaves, separators, out };
}

test("count empty and nonempty single-page native roots, including page 1", async () => {
  assert.equal(hash(small), "c4159eb08b22957dd9e769956434be1cdebbfe9e29f147619fb836becccff871");
  const db = openBtreeDatabase(small);
  try {
    for (const [root, kind, flag, expected] of [[2, "table", 13, 0n], [3, "index", 10, 0n], [4, "table", 13, 3n], [5, "index", 10, 3n]]) {
      assert.equal(small[offset(root)], flag);
      assert.equal(await db.countEntries(root, kind, noLimit), expected);
    }
    assert.equal(small[100], 13);
    assert.equal(await db.countEntries(1, "table", noLimit), 4n);
  } finally { db.close(); }
});

test("root emptiness inspects table and index geometry without reading records", () => {
  const db = openBtreeDatabase(small);
  try {
    assert.equal(db.isEmpty(2, "table"), true);
    assert.equal(db.isEmpty(3, "index"), true);
    assert.equal(db.isEmpty(4, "table"), false);
    assert.equal(db.indexCursor(5).isEmpty(), false);
    assert.throws(() => db.isEmpty(2, "index"), BtreeFormatError);
  } finally { db.close(); }
  assert.throws(() => db.isEmpty(2, "table"), BtreeCursorStateError);

  // An interior root with separators is known nonempty without descending.
  const limited = openBtreeDatabase(multi, { maxBtreeDepth: 1, maxOverflowPages: 1 });
  try {
    assert.equal(limited.isEmpty(2, "table"), false);
    assert.equal(limited.isEmpty(3, "index"), false);
  } finally { limited.close(); }
});

test("count table leaves and index interior entries, visiting each final right subtree", async () => {
  assert.equal(hash(multi), "e39d3d3ce7065d0e0ee15ab1229a2614351375b3a49606c3695119ad323640d8");
  const db = openBtreeDatabase(multi, { maxOverflowPages: 1 });
  try {
    for (const [root, kind, interior, leaf, totals, finalTotals] of [
      [2, "table", 5, 13, [2003, 181, 186], [675, 61]],
      [3, "index", 2, 10, [1924, 79, 85], [403, 16]],
    ]) {
      const expected = topology(multi, root, interior, leaf);
      assert.deepEqual([expected.leaves, expected.separators, expected.out.length], totals);
      const final = topology(multi, multi.readUInt32BE(offset(root) + 8), interior, leaf);
      assert.deepEqual([final.leaves, final.separators], finalTotals);
      const visited = [], read = db.pageBytes.bind(db);
      db.pageBytes = pg => { visited.push(pg); return read(pg); };
      try {
        assert.equal(await db.countEntries(root, kind, noLimit), 2003n);
        assert.deepEqual(visited, expected.out); // no overflow page, no cursor repositioning read
      } finally { delete db.pageBytes; }
    }
  } finally { db.close(); }
});

test("count ignores table rowid/payload and index payload while cursor positioning rejects them", async () => {
  const bytes = Buffer.from(small);
  for (const root of [4, 5]) {
    // Valid cell-pointer geometry, but an unterminated payload varint at the end.
    bytes.writeUInt16BE(511, offset(root) + 8);
    bytes[offset(root) + 511] = 0xff;
  }
  const db = openBtreeDatabase(bytes);
  try {
    assert.throws(() => db.tableCursor(4).first(), BtreeFormatError);
    assert.throws(() => db.indexCursor(5).first(), BtreeFormatError);
    assert.equal(await db.countEntries(4, "table", noLimit), 3n);
    assert.equal(await db.countEntries(5, "index", noLimit), 3n);
  } finally { db.close(); }
});

test("count rejects selected geometry, child links and global page aliases", async () => {
  const o = offset(2), left = o + cell(multi, 2, true);
  const mutations = [
    [b => b.writeUInt16BE(0, o + 12), /cell pointer/],
    [b => b.writeUInt16BE(510, o + 12), /truncated.*interior/],
    [b => b.writeUInt32BE(0, left), /page number/],
    [b => b.writeUInt32BE(0, o + 8), /right child/],
    [b => b.writeUInt32BE(2, left), /repeated/],
    [b => b.writeUInt32BE(3, o + 8), /page type/],
    [b => b.writeUInt32BE(b.readUInt32BE(left), o + 8), /repeated/],
    [b => { const child = offset(b.readUInt32BE(left)); b.writeUInt16BE(0, child + 3); }, /empty/],
    [b => b.writeUInt16BE(0, o + 3), /empty/],
  ];
  for (const [mutate, error] of mutations) {
    const bytes = Buffer.from(multi); mutate(bytes);
    const db = openBtreeDatabase(bytes);
    try {
      await assert.rejects(() => db.countEntries(2, "table", noLimit), e => e instanceof BtreeFormatError && error.test(e.message));
      assert.equal(await db.countEntries(3, "index", noLimit), 2003n);
    } finally { db.close(); }
  }
  const db = openBtreeDatabase(multi, { maxBtreeDepth: 1 });
  try {
    await assert.rejects(() => db.countEntries(2, "table", noLimit), e => e instanceof BtreeLimitError && e.limit === "maxBtreeDepth");
    assert.equal(await db.countEntries(1, "table", noLimit), 2n);
  } finally { db.close(); }
});

test("page, edge and pointer-batch work is charged; limit and cancellation publish no result", async () => {
  const db = openBtreeDatabase(multi);
  try {
    const cursor = db.tableCursor(2);
    assert.equal(cursor.first(), true);
    const payload = cursor.borrowPayload();
    const rowid = cursor.rowid;
    const budget = new Error("work limit"), cancelled = new Error("cancelled");
    let charged = 0;
    await assert.rejects(() => db.countEntries(2, "table", { checkpoint(n) {
      charged += n;
      if (charged > 16) throw budget;
    } }), e => e === budget);
    const controller = new AbortController();
    charged = 0;
    await assert.rejects(() => db.countEntries(2, "table", { async checkpoint(n) {
      charged += n;
      if (charged === 10) queueMicrotask(() => controller.abort(cancelled));
      await Promise.resolve();
      controller.signal.throwIfAborted();
    } }), e => e === cancelled);
    assert.equal(charged, 10);
    charged = 0;
    assert.equal(await db.countEntries(2, "table", { checkpoint(n) {
      assert.equal(n, 1); charged += n;
    } }), 2003n);
    assert.equal(charged, 186 + 185 + 186); // pages, edges, one pointer batch per p512 page of this fixture
    assert.equal(cursor.rowid, rowid);
    assert.ok(payload.bytes().length > 0);
  } finally { db.close(); }
});

test("large leaf validation checkpoints before later pointer batches", async () => {
  const bytes = await readFile(new URL(`generations/${current.generationId}/generated/storage-p65536.db`, fixtures));
  const base = 2 * 65536; // root 3, single large index leaf
  assert.equal(bytes[base], 10);
  assert.equal(bytes.readUInt16BE(base + 3), 2003);
  bytes.writeUInt16BE(0, base + 8 + 2 * 128);
  const db = openBtreeDatabase(bytes);
  try {
    const stop = new Error("stop before the third pointer batch");
    let charges = 0;
    await assert.rejects(() => db.countEntries(3, "index", { checkpoint(n) {
      charges += n;
      if (charges === 4) throw stop;
    } }), e => e === stop);
    assert.equal(charges, 4);
    await assert.rejects(() => db.countEntries(3, "index", noLimit), /cell pointer/);
  } finally { db.close(); }
});

test("closing during the last pointer checkpoint prevents publication", async () => {
  const db = openBtreeDatabase(small);
  let calls = 0;
  await assert.rejects(() => db.countEntries(4, "table", { async checkpoint() {
    await Promise.resolve();
    if (++calls === 2) db.close();
  } }), BtreeCursorStateError);
  assert.equal(calls, 2);
});
