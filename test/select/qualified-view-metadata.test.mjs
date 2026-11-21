import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {open} from '../../src/index.ts';

// Captured against manifest SQLite 3.53.4 with SQLITE_ENABLE_COLUMN_METADATA.
// The identical DB bytes are used for native and public Fetch comparison.
const cases = [
  ['SELECT ordinary.exposed FROM ordinary', 'exposed', [19n, 7n]],
  ['SELECT O."ExPoSeD" FROM ordinary o', 'exposed', [19n, 7n]],
  ['SELECT (o.exposed) FROM ordinary o', 'exposed', [19n, 7n]],
  ['SELECT o.exposed AS label FROM ordinary AS o ORDER BY label ASC', 'label', [7n, 19n]],
  ['SELECT o.exposed AS label FROM ordinary o WHERE label < 10', 'label', [7n]],
  ['SELECT exposed FROM ordinary', 'exposed', [19n, 7n]],
  ['SELECT * FROM ordinary', 'exposed', [19n, 7n]],
  ['SELECT ordinary.exposed FROM ordinary ORDER BY ordinary.exposed ASC', 'exposed', [7n, 19n]],
  ['SELECT ordinary.exposed FROM ordinary ORDER BY exposed ASC', 'exposed', [7n, 19n]],
  ['SELECT o.exposed FROM ordinary o ORDER BY 1', 'exposed', [7n, 19n]],
  ['SELECT o.exposed FROM ordinary o GROUP BY o.exposed ORDER BY 1', 'exposed', [7n, 19n]],
];
const rejected = [
  ['SELECT ordinary.missing FROM ordinary', 'no such column: ordinary.missing'],
  ['SELECT o.exposed AS label FROM ordinary AS o WHERE o.label = 19', 'no such column: o.label'],
  ['SELECT o.x FROM ordinary o', 'no such column: o.x'],
];

async function checkRows(stmt, values, sql) {
  for (const value of values) {
    assert.equal(await stmt.step(), 'row', sql);
    assert.equal(stmt.columnType(0), 'integer', sql);
    assert.equal(stmt.column(0), value, sql);
  }
  assert.equal(await stmt.step(), 'done', sql);
}

for (const [encoding, header] of [['UTF-8', 1], ['UTF-16le', 2], ['UTF-16be', 3]]) {
  test(`flattened qualified view projection metadata (${encoding})`, async () => {
    const bytes = readFileSync(new URL(`../fixtures/qualified-view/${encoding}.db`, import.meta.url));
    assert.equal(bytes.readUInt32BE(56), header);
    const server = createServer((_req, res) => res.writeHead(200, {'Content-Length': bytes.length}).end(bytes));
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    try {
      const db = await open(new Request(`http://127.0.0.1:${server.address().port}/db`));
      try {
        for (const [sql, name, values] of cases) {
          const stmt = db.prepare(sql).statement;
          try {
            assert.equal(stmt.columnCount, 1, sql);
            const metadata = {name, declaredType: 'INTEGER', database: 'main', table: 'a', origin: 'x'};
            assert.deepEqual(stmt.columnMetadata(0), metadata, sql);
            await checkRows(stmt, values, sql);
            stmt.reset();
            assert.throws(() => stmt.column(0));
            assert.deepEqual(stmt.columnMetadata(0), metadata, sql);
            await checkRows(stmt, values, sql);
            // Also reset while positioned, not only after DONE.
            stmt.reset();
            assert.equal(await stmt.step(), 'row', sql);
            stmt.reset();
            assert.throws(() => stmt.column(0));
            await checkRows(stmt, values, sql);
          } finally { stmt.finalize(); }
        }
        for (const [sql, message] of rejected) {
          assert.throws(() => db.prepare(sql), {kind: 'sqlite', code: 1, message}, sql);
        }
        const recovery = db.prepare('SELECT 1').statement;
        try { await checkRows(recovery, [1n], 'recovery'); } finally { recovery.finalize(); }
      } finally { db.close(); }
    } finally { await new Promise(resolve => server.close(resolve)); }
  });
}
