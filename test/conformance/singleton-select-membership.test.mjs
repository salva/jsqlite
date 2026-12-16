import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

// Pinned 3.53.4 native results on the same three index-planner images (S87/D76).
const cases = [
 ["'a' IN ((SELECT 'A' COLLATE NOCASE))", 1n],
 ["'a' IN (SELECT 'A' COLLATE NOCASE)", 1n],
 ["'a' IN ((SELECT 'A' COLLATE NOCASE), 'B')", 0n],
 ['(1,2) IN ((SELECT 1,2))', 1n],
 ['(1,2) IN (SELECT 1,2)', 1n],
 ["'a' NOT IN ((((SELECT 'A' COLLATE NOCASE))))", 0n],
 ["'a' IN (((SELECT 'A' COLLATE NOCASE) COLLATE BINARY))", 0n],
 ['1 IN ((SELECT 1,2))', 'sub-select returns 2 columns - expected 1'],
 ['(SELECT 1,2) IN (1)', 'row value misused'],
 ['missing IN ((SELECT 1,2))', 'no such column: missing'],
 ['1 IN ((SELECT missing,2))', 'no such column: missing'],
];
const callers = [
 ["SELECT id FROM t INDEXED BY ix_ab_desc WHERE a IN ((SELECT '10')) ORDER BY id", 8n, true],
 ["SELECT id FROM t NOT INDEXED WHERE a IN ((SELECT '10')) ORDER BY id", 8n, false],
 ['SELECT id FROM t NOT INDEXED WHERE a IN ((SELECT u.k FROM u WHERE u.k=t.id)) ORDER BY id', 1n, false],
];
for (const enc of ['utf8', 'utf16le', 'utf16be']) test(`${enc}: singleton SELECT membership owns RHS collation and width`, async () => {
 const bytes = readFileSync(new URL(`./fixtures/index-planner-${enc}.db`, import.meta.url));
 const fetch = globalThis.fetch;
 globalThis.fetch = async () => new Response(bytes);
 try {
  const db = await open('https://fixture.invalid/singleton-select.db');
  try {
   for (const [expr, expected] of cases) {
    const sql = `SELECT ${expr}`;
    if (typeof expected === 'string') {
     assert.throws(() => db.prepare(sql), {code: 1, message: expected}, sql);
     continue;
    }
    const st = db.prepare(sql).statement;
    try {
     assert.equal(st.columnCount, 1, sql);
     assert.deepEqual(['name','declaredType','database','table','origin'].map(k => st.columnMetadata(0)[k] ?? null), [expr,null,null,null,null], sql);
     for (let run = 0; run < 2; run++) {
      assert.equal(await st.step(), 'row', sql);
      assert.equal(st.columnType(0), 'integer', sql);
      assert.equal(st.column(0), expected, sql);
      assert.equal(await st.step(), 'done', sql);
      if (!run) st.reset();
     }
    } finally { st.finalize(); }
   }
   for (const [sql, value, selected] of callers) {
    const st = db.prepare(sql).statement;
    const released = () => {
     const a = privateAccounting(st);
     assert.equal(a.openCursors, 0, sql);
     assert.equal(a.ownedBytes, 0, sql);
     assert.equal(a.chargedBytes, a.refundedBytes, sql);
    };
    try {
     for (let run = 0; run < 2; run++) {
      assert.equal(await st.step(), 'row', sql);
      assert.equal(st.columnType(0), 'integer', sql);
      assert.equal(st.column(0), value, sql);
      assert.equal(await st.step(), 'done', sql);
      assert.equal(privateAccounting(st).inProbes > 0, selected, sql);
      released();
      st.reset();
      released();
     }
     // Abandon an active execution as well as draining to DONE.
     assert.equal(await st.step(), 'row', sql);
     st.reset();
     released();
    } finally { st.finalize(); }
   }
  } finally { db.close(); }
 } finally { globalThis.fetch = fetch; }
});
