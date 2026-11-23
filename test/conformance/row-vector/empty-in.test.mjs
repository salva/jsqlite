import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../../src/index.ts';

// SQLite 3.53.4. Only these local companions use the checked-in pairs images;
// the campaign-1017 reduction and original q9 replay use their original images.
const cases = [
  ['SELECT abs(-9223372036854775808) OR 1', ['abs(-9223372036854775808) OR 1'], [[1n]]],
  ['SELECT abs(-9223372036854775808) AND 0 AS a, 0 AND abs(-9223372036854775808) AS b, 1 OR abs(-9223372036854775808) AS c', ['a', 'b', 'c'], [[0n, 0n, 1n]]],
  ['SELECT abs(-9223372036854775808) OR TRUE AS a, abs(-9223372036854775808) OR 0x1 AS b', ['a', 'b'], [[1n, 1n]]],
  ['SELECT NULL AND 1 AS a, NULL OR 0 AS b, NULL OR 1 AS c, NULL AND 0 AS d, 2 AND 1 AS e', ['a', 'b', 'c', 'd', 'e'], [[null, null, 1n, 0n, 1n]]],
  ['SELECT CASE WHEN abs(-9223372036854775808) OR 1 THEN 2 ELSE 3 END AS result', ['result'], [[2n]]],
  ['SELECT 1 AS result FROM pairs a JOIN pairs b ON (abs(-9223372036854775808) OR 1)+0=1 LIMIT 1', ['result'], [[1n]]],
  ['SELECT (a IS a) OR (SELECT abs(-9223372036854775808)) AS result FROM pairs LIMIT 1', ['result'], [[1n]]],
  ['SELECT (SELECT abs(-9223372036854775808)) OR (a IS a) AS result FROM pairs LIMIT 1', ['result'], [[1n]]],
  ['SELECT missing_col IN () FROM pairs GROUP BY id', ['missing_col IN ()'], [[0n], [0n], [0n], [0n]]],
  ['SELECT missing_col NOT IN () FROM pairs GROUP BY id', ['missing_col NOT IN ()'], [[1n], [1n], [1n], [1n]]],
  ['SELECT missing_col AND (1 IN ()), (1 IN ()) AND (SELECT abs(missing_col))',
    ['missing_col AND (1 IN ())', '(1 IN ()) AND (SELECT abs(missing_col))'], [[0n, 0n]]],
  ['SELECT ((abs(missing_col) COLLATE BINARY)) IN () AS a, ((1,2) IN ((abs(missing_col),4))) IN () AS b', ['a', 'b'], [[0n, 0n]]],
  ['SELECT abs(-9223372036854775808) OR (abs(1) NOT IN ()) AS a, 2 IS (missing_col NOT IN ()) AS b, NULL AND (1 NOT IN ()) AS c', ['a', 'b', 'c'], [[1n, 1n, null]]],
  ['SELECT sum(abs(-9223372036854775808)) IN () AS result FROM pairs WHERE 0', ['result'], [[0n]]],
  ['SELECT count(*) NOT IN () AS result FROM pairs WHERE 0 GROUP BY id', ['result'], []],
  ['SELECT 1 AS result FROM pairs WHERE a NOT IN () AND a IS NULL', ['result'], [[1n]]],
  ['SELECT abs(-9223372036854775808) AND ((1 IN ()) AND 1) AS result', ['result'], [[0n]]],
  ['SELECT (abs(-9223372036854775808) AND ((1 IN ()) AND 1)) IS FALSE AS result', ['result'], [[1n]]],
  ['SELECT 2 IS ((1 IN ()) AND 1) AS a, ((1 IN ()) AND 1) IS 0 AS b', ['a', 'b'], [[0n, 1n]]],
  ['SELECT 1 AS result FROM pairs WHERE NOT (abs(-9223372036854775808) AND ((1 IN ()) AND 1)) LIMIT 1', ['result'], [[1n]]],
  ['SELECT 1 AS result FROM pairs a JOIN pairs b ON (abs(-9223372036854775808) AND ((1 IN ()) AND 1)) IS FALSE LIMIT 1', ['result'], [[1n]]],
  ['SELECT 1 AS result FROM pairs a LEFT JOIN pairs b ON ((SELECT abs(-9223372036854775808) AND ((1 IN ()) AND 1)) IS FALSE) LIMIT 1', ['result'], [[1n]]],
  ['SELECT 1 AS result FROM pairs a LEFT JOIN pairs b ON (((1 IN ()) AND 1) AND abs(-9223372036854775808)) IS FALSE LIMIT 1', ['result'], [[1n]]],
  ['SELECT :gone IN () AS a, ?5 NOT IN () AS b, ? AS c', ['a', 'b', 'c'], [[0n, 1n, 6n]], true],
];
const errors = [
  ['SELECT unknown_xyz(1) OR 1', 'no such function: unknown_xyz'],
  ['SELECT abs(1,2) OR 1', 'wrong number of arguments to function abs()'],
  ['SELECT (1 IN ()) AND abs(missing_col)', 'no such column: missing_col'],
  ['SELECT ((1 IN ()) COLLATE BINARY) AND missing_col', 'no such column: missing_col'],
  ['SELECT abs(missing_col,1) NOT IN ()', 'no such column: missing_col'],
  ['SELECT missing_col IN (1,2)', 'no such column: missing_col'],
  ['SELECT missing_col IN (SELECT 1 WHERE 0)', 'no such column: missing_col'],
  ['SELECT 1 ORDER BY (1 IN ()) AND missing_col', '1st ORDER BY term out of range - should be between 1 and 1'],
  ['SELECT ?0 IN ()', 'variable number must be between ?1 and ?32766'],
];
const sqliteError = message => ({kind:'sqlite', code:1, extendedCode:1, message});

for (const encoding of ['utf8', 'utf16le', 'utf16be']) test(`empty expression-list construction and consumers: ${encoding}`, async () => {
  const bytes = await readFile(new URL(`../../fixtures/row-vector/pairs-${encoding}.db`, import.meta.url));
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(bytes);
    db = await open('https://fixture.invalid/empty-in.db');
    for (const [sql, names, rows, binds] of cases) {
      const stmt = db.prepare(sql).statement;
      try {
        assert.equal(stmt.columnCount, names.length, sql);
        assert.deepEqual(names.map((_, i) => stmt.columnMetadata(i)), names.map(name => ({name, declaredType:null, database:null, table:null, origin:null})), sql);
        if (binds) {
          assert.equal(stmt.parameterCount, 6);
          assert.deepEqual([1,2,3,4,5,6].map(i => stmt.parameterName(i)), [':gone',null,null,null,'?5',null]);
          assert.equal(stmt.parameterIndex(':gone'), 1);
        }
        for (let pass = 0; pass < 2; pass++) {
          if (binds) for (let i = 1; i <= 6; i++) stmt.bind(i, BigInt(i));
          for (const row of rows) {
            assert.equal(await stmt.step(), 'row', sql);
            row.forEach((value, i) => {
              assert.equal(stmt.columnType(i), value === null ? 'null' : 'integer', sql);
              assert.equal(stmt.column(i), value, sql);
            });
          }
          assert.equal(await stmt.step(), 'done', sql);
          stmt.reset();
        }
      } finally { stmt.finalize(); }
    }
    for (const [sql, message] of errors) assert.throws(() => db.prepare(sql), sqliteError(message), sql);
    for (const sql of [
      'SELECT abs(-9223372036854775808) OR 0',
      'SELECT 1 AND abs(-9223372036854775808)',
      'SELECT -1 OR abs(-9223372036854775808)',
      'SELECT 2147483648 OR abs(-9223372036854775808)',
      'SELECT 0xffffffffffffffff OR abs(-9223372036854775808)',
      'SELECT 0_1 OR abs(-9223372036854775808)',
      'SELECT abs(-9223372036854775808) OR (+1)',
      'SELECT abs(-9223372036854775808) OR (1 COLLATE BINARY)',
      'SELECT (a IS a) OR abs(-9223372036854775808) FROM pairs LIMIT 1',
      'SELECT 1 FROM pairs WHERE abs(-9223372036854775808) AND 0 LIMIT 1',
      'SELECT 1 FROM pairs a LEFT JOIN pairs b ON (abs(-9223372036854775808) OR 1)+0=1 LIMIT 1',
      'SELECT sum(abs(-9223372036854775808)) IN () FROM pairs',
      'SELECT abs(-9223372036854775808) AND (((1 IN ()) AND 1) COLLATE BINARY)',
      'SELECT 1 FROM pairs a LEFT JOIN pairs b ON abs(-9223372036854775808) AND ((1 IN ()) AND 1) LIMIT 1',
      'SELECT 1 FROM pairs a RIGHT JOIN pairs b ON (abs(-9223372036854775808) AND ((1 IN ()) AND 1)) IS FALSE LIMIT 1',
      'SELECT 1 FROM pairs a LEFT JOIN pairs b ON (abs(-9223372036854775808) OR (1 NOT IN ())) IS TRUE LIMIT 1',
      'SELECT 1 FROM pairs a LEFT JOIN pairs b ON (((1 IN ()) AND 1) AND abs(-9223372036854775808))+0=0 LIMIT 1',
      'SELECT 1 FROM pairs a LEFT JOIN pairs b ON (abs(-9223372036854775808) NOT IN ())+0=1 LIMIT 1',
    ]) {
      const overflow = db.prepare(sql).statement;
      try {
        for (let pass = 0; pass < 2; pass++) {
          await assert.rejects(overflow.step(), sqliteError('integer overflow'), sql);
          assert.throws(() => overflow.reset(), sqliteError('integer overflow'), sql);
        }
      } finally { overflow.finalize(); }
    }
  } finally {
    try { db?.close(); } finally { globalThis.fetch = fetch; }
  }
});

// Local no-credit controls on the existing sqlf0006/1018 images (five non-NULL
// c0 values and one NULL). The same two SQL witnesses were replayed on q9.
for (const encoding of ['UTF-8', 'UTF-16le', 'UTF-16be']) test(`empty expression-list ORDER identity: ${encoding}`, async () => {
  const bytes = await readFile(new URL(`../../fixtures/sqlf0006/1018/${encoding}.db`, import.meta.url));
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(bytes);
    db = await open('https://fixture.invalid/empty-in-order.db');
    const ones = [1n, 1n, 1n, 1n, 1n, 1n];
    const asc = [0n, 0n, 0n, 0n, 0n, 1n];
    const desc = [1n, 0n, 0n, 0n, 0n, 0n];
    for (const [sql, name, rows] of [
      ['SELECT 1 FROM t0 ORDER BY 1 IN ()', '1', ones],
      ['SELECT 1 FROM t0 ORDER BY (1 IN ()) COLLATE BINARY', '1', ones],
      ['SELECT c0 IS NULL AS n FROM t0 ORDER BY (1 NOT IN ()) DESC, n ASC', 'n', asc],
      ['SELECT c0 IS NULL AS n FROM t0 ORDER BY false DESC, n ASC', 'n', asc],
      ['SELECT c0 IS NULL AS n FROM t0 ORDER BY (+1) COLLATE BINARY DESC, n ASC', 'n', desc],
      // A CAST and a bare literal have different affinities despite both yielding TEXT.
      // Consumer NOCASE must not change which row survives the child's LIMIT.
      ["SELECT x FROM (SELECT CAST('Z' AS TEXT) AS x FROM t0 UNION ALL SELECT 'a' FROM t0 LIMIT 1) ORDER BY 1 COLLATE NOCASE", 'x', ['Z']],
      ["SELECT x FROM (SELECT CAST('Z' AS TEXT) AS x FROM t0 UNION ALL SELECT 'a' FROM t0 LIMIT 1) ORDER BY 1 COLLATE BINARY", 'x', ['Z']],
      ["SELECT CASE WHEN c0 IS NULL THEN 'a' ELSE 'B' END AS n FROM t0 ORDER BY 1 COLLATE NOCASE", 'n', ['a', 'B', 'B', 'B', 'B', 'B']],
      ['SELECT (SELECT c0 IS NULL FROM t0 ORDER BY (1 NOT IN ()) DESC, c0 IS NULL ASC) AS n', 'n', [0n]],
    ]) {
      const stmt = db.prepare(sql).statement;
      try {
        assert.equal(stmt.columnCount, 1, sql);
        assert.equal(stmt.parameterCount, 0, sql);
        assert.deepEqual(stmt.columnMetadata(0), {name, declaredType:null, database:null, table:null, origin:null}, sql);
        for (let pass = 0; pass < 2; pass++) {
          for (const value of rows) {
            assert.equal(await stmt.step(), 'row', sql);
            assert.equal(stmt.columnType(0), typeof value === 'bigint' ? 'integer' : 'text', sql);
            assert.equal(stmt.column(0), value, sql);
          }
          assert.equal(await stmt.step(), 'done', sql);
          stmt.reset();
        }
      } finally { stmt.finalize(); }
    }
    const recursive = term => `WITH RECURSIVE r(x) AS (VALUES(1) UNION ALL SELECT x+1 FROM r WHERE x<2 ORDER BY ${term}) SELECT x FROM r`;
    for (const term of ['1 IN ()', '1 NOT IN ()']) {
      assert.throws(() => db.prepare(recursive(term)), sqliteError('1st ORDER BY term does not match any column in the result set'), term);
    }
    assert.throws(() => db.prepare(recursive('0')), sqliteError('1st ORDER BY term out of range - should be between 1 and 1'));
    // The finite queue lookup retains bare literal admission. Signed/COLLATE
    // queue resolution is a separate compound ORDER contract, not this test.
    for (const term of ['1']) {
      const stmt = db.prepare(recursive(term)).statement;
      try {
        for (let pass = 0; pass < 2; pass++) {
          for (const value of [1n, 2n]) {
            assert.equal(await stmt.step(), 'row', term);
            assert.equal(stmt.columnType(0), 'integer', term);
            assert.equal(stmt.column(0), value, term);
          }
          assert.equal(await stmt.step(), 'done', term);
          stmt.reset();
        }
      } finally { stmt.finalize(); }
    }
    for (const term of ['((1 IN ()) AND 2)', '0']) {
      const sql = `SELECT 1 FROM t0 ORDER BY ${term}`;
      assert.throws(() => db.prepare(sql), sqliteError('1st ORDER BY term out of range - should be between 1 and 1'), sql);
    }
  } finally {
    try { db?.close(); } finally { globalThis.fetch = fetch; }
  }
});

// Route controls, not native error goldens. Native rejects both TRUEFALSE
// collisions as unmatched ORDER terms before arm delivery. The finite TS
// producer must decline them rather than attempt retained-arm metadata.
for (const encoding of ['UTF-8', 'UTF-16le', 'UTF-16be']) test(`retained ordered ALL admission: ${encoding}`, async () => {
  const bytes = await readFile(new URL(`../../fixtures/sqlf0006/1018/${encoding}.db`, import.meta.url));
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(bytes);
    db = await open('https://fixture.invalid/retained-ordered-all.db');
    const sql = (result, order) => `SELECT ${result} FROM (SELECT c0 FROM t0 LIMIT 1) UNION ALL SELECT 2 ORDER BY ${order} LIMIT 2`;
    const unsupported = message => ({kind:'unsupported', unsupportedClassification:'temporary', message});
    const declined = unsupported('complex compound table arms are not implemented');
    const admitted = unsupported('retained derived arm expression is not implemented');
    const range = sqliteError('1st ORDER BY term out of range - should be between 1 and 1');
    for (const [result, order, error] of [
      ['1', '(1 NOT IN ())', declined],
      ['1', '(1 IN ())', declined],
      ['0', '(1 IN ())', declined],
      ['1', '(1 NOT IN ()) COLLATE BINARY', declined],
      ['1+0', '(1 NOT IN ())+0', declined],
      ['(1 NOT IN ())+0', '1+0', declined],
      ['0+1', '(1 IN ())+1', declined],
      ['(1 NOT IN ())+0', '(1 NOT IN ())+0', admitted],
      ['1', '1', admitted],
      ['1', '0', range],
      ['1', '((1 IN ()) AND 2)', range],
      ['1 AS k', 'k', admitted],
      ['1+0', '1+0', admitted],
    ]) {
      const query = sql(result, order);
      assert.throws(() => db.prepare(query), error, query);
    }
    // Declining every non-ordinal bigint would also remove genuine structural
    // matches that worked before empty-list expressions lowered to literals.
    for (const [truth, rows] of [['(1 NOT IN ())', [1n, 1n]], ['(1 IN ())', [0n, 0n]]]) {
      const query = `SELECT ${truth} FROM t0 UNION ALL SELECT 2 ORDER BY ${truth} LIMIT 2`;
      const stmt = db.prepare(query).statement;
      try {
        assert.deepEqual(stmt.columnMetadata(0), {name:truth, declaredType:null, database:null, table:null, origin:null}, query);
        for (let pass = 0; pass < 2; pass++) {
          for (const value of rows) {
            assert.equal(await stmt.step(), 'row', query);
            assert.equal(stmt.columnType(0), 'integer', query);
            assert.equal(stmt.column(0), value, query);
          }
          assert.equal(await stmt.step(), 'done', query);
          stmt.reset();
        }
      } finally { stmt.finalize(); }
    }
  } finally { try { db?.close(); } finally { globalThis.fetch = fetch; } }
});
