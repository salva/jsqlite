import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';

const fixtures = new URL('../fixtures/', import.meta.url);
const {generationId} = JSON.parse(await readFile(new URL('CURRENT.json', fixtures), 'utf8'));
const fixture = await readFile(new URL(`generations/${generationId}/generated/expr-relational.db`, fixtures));

// SQLite 3.53.4, expr-relational.db. The aggregate pass sees all fields,
// but scalar field execution still stops at the decisive comparison.
const cases = [
  ['SELECT (0,sum(a)) > (1,json_insert(a,a,a)) AS v FROM t2 WHERE a=1', [[0n]]],
  ['SELECT (0,sum(a)) > (0,json_insert(a,a,a)) AS v FROM t2 WHERE a=1', null],
  ['SELECT (0,sum(a)) < (0,min(a)) AS v FROM t2', [[0n]]],
  ['SELECT (0,min(a)) IS (0,NULL) AS v FROM t2 WHERE 0', [[1n]]],
  ['SELECT (0,min(a)) IS (0,NULL) AS v FROM t2 WHERE 0 GROUP BY a', []],
  ['SELECT count(*) AS v FROM t2 GROUP BY a HAVING (0,min(a)) > (0,1) ORDER BY a', [[1n], [1n]]],
  ['SELECT count(a) AS v FROM t2 GROUP BY a ORDER BY (0,min(a)) IS (0,NULL)', [[1n], [1n], [1n], [0n]]],
  ["SELECT (x,0) > ('30',0) AS v, max(y) AS m FROM t1", [[1n, 9n]]],
  ["SELECT (rt,0) = ('a',0) AS v, count(*) AS m FROM distinct_edge WHERE rt COLLATE BINARY = 'a '", [[1n, 1n]]],
  ['SELECT (x BETWEEN 31 AND 31,x IN (31)) = (1,1) AS v, max(y) AS m FROM t1', [[1n, 9n]]],
  ['SELECT (0,json_insert(a,a,a)) > (1,0) AS v FROM t2 WHERE a=1', [[0n]]],
];

for (const [sql, expected] of cases) {
  test(sql, async () => {
    const fetch = globalThis.fetch;
    let db, statement;
    try {
      globalThis.fetch = async () => new Response(fixture);
      db = await open('https://fixture.invalid/expr-relational.db');
      statement = db.prepare(sql).statement;
      const names = sql.includes(' AS m') ? ['v', 'm'] : ['v'];
      assert.equal(statement.columnCount, names.length);
      for (const [i, name] of names.entries()) {
        assert.deepEqual(statement.columnMetadata(i), {
          name, declaredType: null, database: null, table: null, origin: null,
        });
      }
      const malformed = {kind: 'sqlite', code: 1, extendedCode: 1, message: "bad JSON path: '1'"};
      for (let pass = 0; pass < 2; pass++) {
        if (expected === null) {
          await assert.rejects(statement.step(), malformed);
          assert.throws(() => statement.reset(), malformed);
        } else {
          const rows = [];
          let step;
          while ((step = await statement.step()) === 'row') {
            rows.push(names.map((_, i) => { assert.equal(statement.columnType(i), 'integer'); return statement.column(i); }));
          }
          assert.equal(step, 'done');
          assert.deepEqual(rows, expected);
          statement.reset();
        }
      }
    } finally { statement?.finalize(); db?.close(); globalThis.fetch = fetch; }
  });
}
