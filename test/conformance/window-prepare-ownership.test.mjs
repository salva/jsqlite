import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open, JSQLiteError} from '../../src/index.ts';
import {privateAccounting} from './public-api-adapter.mjs';

// Pinned SQLite 3.53.4, same fixture bytes. DISTINCT on an ordinary
// inner aggregate does not attach to a different (window) occurrence.
const distinct = 'DISTINCT is not supported for window functions';
const order = 'ORDER BY may not be used with non-aggregate sum()';
const inner = '(SELECT sum(DISTINCT x) FROM a)';
const cases = [
  [`SELECT sum(${inner}) OVER () AS n FROM a`, [19n]],
  [`SELECT sum(${inner}) OVER w AS n FROM a WINDOW w AS (missing ORDER BY x)`, [19n]],
  [`SELECT abs(${inner}) OVER () AS n FROM a`, 'abs() may not be used as a window function'],
  ['SELECT sum(DISTINCT x) OVER () AS n FROM a', distinct],
  ['SELECT sum(DISTINCT x) OVER w AS n FROM a WINDOW w AS ()', distinct],
  [`SELECT sum(${inner}) FILTER (WHERE x > 0) OVER () AS n FROM a`, [19n]],
  ['SELECT sum(DISTINCT x) FILTER (WHERE x > 0) AS n FROM a', [19n]],
  ['SELECT sum(DISTINCT x) FILTER (WHERE x > 0) OVER () AS n FROM a', distinct],
  ['SELECT sum(x ORDER BY x) OVER () AS n FROM a', order],
  ['SELECT sum(DISTINCT x ORDER BY x) OVER () AS n FROM a', order],
  ['SELECT sum(DISTINCT x ORDER BY x) AS n FROM a', [19n]],
  ['SELECT sum(DISTINCT x) OVER () AS n FROM nonexistent', distinct],
  ['SELECT unknown, sum(DISTINCT x) OVER () FROM a', distinct],
  [`WITH c AS (SELECT x FROM a) SELECT sum(${inner}) OVER () AS n FROM c`, [19n]],
  ['WITH c AS (SELECT sum(DISTINCT x) OVER () AS n FROM a) SELECT n FROM c', distinct],
  ['WITH RECURSIVE c(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM c WHERE x<2) SELECT sum(x) OVER () AS n FROM c', [3n, 3n]],
  ['WITH RECURSIVE c(x) AS (VALUES(1) UNION ALL SELECT sum(DISTINCT x) OVER () FROM c WHERE x<2) SELECT x AS n FROM c', distinct],
  ['WITH RECURSIVE c(x) AS (VALUES(1) UNION ALL SELECT sum(x) OVER () FROM c WHERE x<2) SELECT x AS n FROM c', 'cannot use window functions in recursive queries'],
];

async function withFixture(path, encoding, header, run) {
  const bytes = readFileSync(new URL(`${path}/${encoding}.db`, import.meta.url));
  assert.equal(bytes.readUInt32BE(56), header);
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(bytes);
  try {
    const db = await open('https://fixture.invalid/window-prepare');
    try { await run(db); } finally { db.close(); }
  } finally { globalThis.fetch = original; }
}
function metadata(st) {
  assert.equal(st.columnCount, 1);
  assert.deepEqual(st.columnMetadata(0), {name: 'n', declaredType: null, database: null, table: null, origin: null});
}
async function rows(st) {
  metadata(st);
  const values = [];
  let phase;
  while ((phase = await st.step()) === 'row') {
    assert.equal(st.columnType(0), 'integer');
    const value = st.column(0);
    assert.equal(typeof value, 'bigint');
    values.push(value);
  }
  assert.equal(phase, 'done');
  return values;
}
async function check(db, sql, expected) {
  if (typeof expected === 'string') {
    assert.throws(() => db.prepare(sql), {name: JSQLiteError.name, kind: 'sqlite', code: 1, message: expected}, sql);
    return;
  }
  const {statement: st} = db.prepare(sql);
  assert.ok(st, sql);
  try {
    assert.deepEqual(await rows(st), expected, sql);
    st.reset();
    assert.deepEqual(await rows(st), expected, sql);
  } finally { st.finalize(); }
}
for (const [encoding, header] of [['UTF-8', 1], ['UTF-16le', 2], ['UTF-16be', 3]]) {
  test(`${encoding}: prepare only attaches DISTINCT to the current window function`, () =>
    withFixture('../fixtures/qualified-view-transient', encoding, header, async db => {
      for (const [sql, expected] of cases) {
        await check(db, sql, expected);
        await check(db, 'SELECT 42 AS n', [42n]);
      }
    }));

  test(`${encoding}: expired window with inner DISTINCT reparses saved SQL on the same handle`, () =>
    withFixture('../../docs/research/card-s-h', encoding, header, async db => {
      const {statement: st} = db.prepare('SELECT sum((SELECT sum(DISTINCT id) FROM t WHERE id=1)) OVER () AS n FROM t WHERE a=?');
      assert.ok(st);
      try {
        assert.equal(st.parameterCount, 1);
        for (const [value, count] of [[99n, 1], [0n, 900], [98n, 1]]) {
          st.bind(1, value);
          assert.deepEqual(await rows(st), Array(count).fill(BigInt(count)));
          const {indexSeeks, tableNext} = privateAccounting(st);
          // Inner id=1 uses a rowid seek, not an index seek. Changing the
          // outer access path proves replacement; row-count changes alone do not.
          if (value === 0n) {
            assert.equal(indexSeeks, 0);
            assert.ok(tableNext > count);
          } else assert.ok(indexSeeks > 0);
          st.reset();
        }
      } finally { st.finalize(); }
      await check(db, 'SELECT 42 AS n', [42n]);
    }));
}
