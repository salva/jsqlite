import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {open} from '../../src/index.ts';

// Captured against manifest SQLite 3.53.4 with SQLITE_ENABLE_COLUMN_METADATA.
// The identical DB bytes are used for native and public Fetch comparison.
const cases = [
  ['SELECT ordinary.exposed FROM ordinary', 'exposed', 'unordered', [19n, 7n]],
  ['SELECT O."ExPoSeD" FROM ordinary o', 'exposed', 'unordered', [19n, 7n]],
  ['SELECT (o.exposed) FROM ordinary o', 'exposed', 'unordered', [19n, 7n]],
  ['SELECT o.exposed AS label FROM ordinary AS o ORDER BY label ASC', 'label', 'ordered', [7n, 19n]],
  ['SELECT o.exposed AS label FROM ordinary o WHERE label < 10', 'label', 'unordered', [7n]],
  ['SELECT exposed FROM ordinary', 'exposed', 'unordered', [19n, 7n]],
  ['SELECT * FROM ordinary', 'exposed', 'unordered', [19n, 7n]],
  ['SELECT ordinary.exposed FROM ordinary ORDER BY ordinary.exposed ASC', 'exposed', 'ordered', [7n, 19n]],
  ['SELECT ordinary.exposed FROM ordinary ORDER BY exposed ASC', 'exposed', 'ordered', [7n, 19n]],
  ['SELECT o.exposed FROM ordinary o ORDER BY 1', 'exposed', 'ordered', [7n, 19n]],
  ['SELECT o.exposed FROM ordinary o GROUP BY o.exposed ORDER BY 1', 'exposed', 'ordered', [7n, 19n]],
];
const rejected = [
  ['SELECT ordinary.missing FROM ordinary', 'no such column: ordinary.missing'],
  ['SELECT o.exposed AS label FROM ordinary AS o WHERE o.label = 19', 'no such column: o.label'],
  ['SELECT o.x FROM ordinary o', 'no such column: o.x'],
];

async function checkRows(stmt, values, order, sql) {
  const actual = [];
  for (let i = 0; i < values.length; i++) {
    assert.equal(await stmt.step(), 'row', sql);
    assert.equal(stmt.columnType(0), 'integer', sql);
    const value = stmt.column(0);
    assert.equal(typeof value, 'bigint', sql);
    actual.push(value);
  }
  assert.equal(await stmt.step(), 'done', sql);

  // Sorting copies preserves each occurrence without asserting scan order.
  if (order === 'unordered') {
    const byInteger = (a, b) => a < b ? -1 : a > b ? 1 : 0;
    assert.deepEqual(actual.toSorted(byInteger), values.toSorted(byInteger), sql);
  } else {
    assert.equal(order, 'ordered', sql);
    assert.deepEqual(actual, values, sql);
  }
}

test('row checker distinguishes typed bags from ordered sequences', async () => {
  const values = [7n, 19n, 19n];
  function check(rows, order, label, type = 'integer') {
    let i = -1;
    const stmt = {
      step: async () => ++i < rows.length ? 'row' : 'done',
      columnType: () => type,
      column: () => rows[i],
    };
    return checkRows(stmt, values, order, label);
  }
  for (const order of ['unordered', 'ordered']) {
    await check(values, order, `${order}: exact`);
    for (const [label, rows, type] of [
      ['missing row', [7n, 19n]],
      ['extra row', [7n, 19n, 19n, 19n]],
      ['duplicate substitution', [7n, 7n, 19n]],
      ['wrong SQLite type', values, 'real'],
      ['wrong JS type', [7, 19n, 19n]],
    ]) {
      await assert.rejects(check(rows, order, label, type), {code: 'ERR_ASSERTION'}, `${order}: ${label}`);
    }
  }
  const permuted = [19n, 7n, 19n];
  await check(permuted, 'unordered', 'unordered permutation');
  await assert.rejects(check(permuted, 'ordered', 'ordered permutation'),
    {code: 'ERR_ASSERTION'});
});

const transientCases = [
  ['SELECT v."column2:1" FROM v', 'column2:1', 'unordered', [19n]],
  ['SELECT w.column1 FROM w', 'column1', 'unordered', [19n]],
  ['SELECT ordinary.exposed FROM ordinary', 'exposed', 'unordered', [19n]],
  ['SELECT v."column2:1" AS label FROM v', 'label', 'unordered', [19n]],
];
const transientRejected = [
  ['SELECT v.true FROM v', 'no such column: v.true'],
  ['SELECT w.false FROM w', 'no such column: w.false'],
  ['SELECT w.x FROM w', 'no such column: w.x'],
];

for (const [fixture, projections, failures] of [
  ['qualified-view', cases, rejected],
  ['qualified-view-transient', transientCases, transientRejected],
]) for (const [encoding, header] of [['UTF-8', 1], ['UTF-16le', 2], ['UTF-16be', 3]]) {
  test(`flattened qualified view projection metadata (${fixture}, ${encoding})`, async () => {
    const bytes = readFileSync(new URL(`../fixtures/${fixture}/${encoding}.db`, import.meta.url));
    assert.equal(bytes.readUInt32BE(56), header);
    const server = createServer((_req, res) => res.writeHead(200, {'Content-Length': bytes.length}).end(bytes));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const db = await open(new Request(`http://127.0.0.1:${server.address().port}/db`));
      try {
        for (const [sql, name, order, values] of projections) {
          const stmt = db.prepare(sql).statement;
          try {
            assert.equal(stmt.columnCount, 1, sql);
            const metadata = {name, declaredType: 'INTEGER', database: 'main', table: 'a', origin: 'x'};
            assert.deepEqual(stmt.columnMetadata(0), metadata, sql);
            await checkRows(stmt, values, order, sql);
            stmt.reset();
            assert.throws(() => stmt.column(0));
            assert.deepEqual(stmt.columnMetadata(0), metadata, sql);
            await checkRows(stmt, values, order, sql);
            // Also reset while positioned, not only after DONE.
            stmt.reset();
            assert.equal(await stmt.step(), 'row', sql);
            stmt.reset();
            assert.throws(() => stmt.column(0));
            await checkRows(stmt, values, order, sql);
          } finally { stmt.finalize(); }
        }
        for (const [sql, message] of failures) {
          assert.throws(() => db.prepare(sql), {kind: 'sqlite', code: 1, message}, sql);
        }
        const recovery = db.prepare('SELECT 1').statement;
        try { await checkRows(recovery, [1n], 'unordered', 'recovery'); } finally { recovery.finalize(); }
      } finally { db.close(); }
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
}
