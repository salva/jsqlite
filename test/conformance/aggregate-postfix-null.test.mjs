import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';

const fixtures = new URL('../fixtures/', import.meta.url);
const {generationId} = JSON.parse(await readFile(new URL('CURRENT.json', fixtures), 'utf8'));
const fixture = await readFile(new URL(`generations/${generationId}/generated/expr-relational.db`, fixtures));

// Pinned SQLite 3.53.4 on expr-relational.db. ORDER BY fixes the result order.
const cases = [
  ['SELECT a ISNULL, a NOTNULL, a NOT NULL, a IS NOT NULL FROM t2 GROUP BY a ORDER BY a',
    ['a ISNULL', 'a NOTNULL', 'a NOT NULL', 'a IS NOT NULL'],
    [[1n, 0n, 0n, 0n], ...Array.from({length: 3}, () => [0n, 1n, 1n, 1n])]],
  ['SELECT (min(a) NOTNULL) IN (1), 1 IS min(a) FROM t2 GROUP BY a ORDER BY a',
    ['(min(a) NOTNULL) IN (1)', '1 IS min(a)'], [[0n, 0n], [1n, 1n], [1n, 0n], [1n, 0n]]],
  ['SELECT count(*) FROM t2 GROUP BY a HAVING min(a) NOT NULL ORDER BY a', ['count(*)'], [[1n], [1n], [1n]]],
  ['SELECT count(a) FROM t2 GROUP BY a ORDER BY min(a) ISNULL, a', ['count(a)'], [[1n], [1n], [1n], [0n]]],
  ['SELECT min(a) ISNULL FROM t2 WHERE 0', ['min(a) ISNULL'], [[1n]]],
  ['SELECT a NOTNULL FROM t2 WHERE a ISNULL ORDER BY rowid', ['a NOTNULL'], [[0n], [0n]]],
];

for (const [sql, names, expected] of cases) {
  test(sql, async () => {
    const fetch = globalThis.fetch;
    let db, statement;
    try {
      globalThis.fetch = async () => new Response(fixture);
      db = await open('https://fixture.invalid/expr-relational.db');
      statement = db.prepare(sql).statement;
      assert.ok(statement);
      assert.deepEqual(Array.from({length: statement.columnCount}, (_, i) => statement.columnMetadata(i)),
        names.map(name => ({name, declaredType: null, database: null, table: null, origin: null})));
      for (let pass = 0; pass < 2; pass++) {
        const rows = [];
        let result;
        while ((result = await statement.step()) === 'row') {
          rows.push(Array.from({length: statement.columnCount}, (_, i) => {
            assert.equal(statement.columnType(i), 'integer');
            return statement.column(i);
          }));
        }
        assert.equal(result, 'done');
        assert.deepEqual(rows, expected);
        statement.reset();
      }
    } finally {
      try { statement?.finalize(); db?.close(); }
      finally { globalThis.fetch = fetch; }
    }
  });
}
