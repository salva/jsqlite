import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { open } from '../../src/index.ts';

const directory = new URL('../fixtures/sqlf0004/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', directory)));
const original = "SELECT ALL x'' FROM t0, t1 WHERE (CAST(((t0.c2) NOT NULL) AS TEXT))";
// Physical originals, not hand-built replacement tables. Keep both SELECT and
// compound-arm reductions under test. Unordered results are typed multisets.
const controls = [
  [original, 153],
  ["SELECT ALL x'' FROM t0", 17],
  ["SELECT DISTINCT x'' FROM t0", 1],
  ["SELECT x'' FROM t0", 17],
  ["SELECT ALL x'' FROM t0 WHERE 0", 0],
  ['SELECT ALL NULL FROM t0', 17],
  ['SELECT ALL rowid FROM t0', 17],
  ["SELECT ALL x'' FROM t0 WHERE c2 NOT NULL", 17],
  ["SELECT ALL x'' FROM t0 UNION ALL SELECT DISTINCT x'' FROM t1", 18],
];
const bag = rows => rows.map(row => JSON.stringify(row)).sort();

test('SQLF-0004 original three encodings: ALL is not DISTINCT; pinned typed metadata/reset parity', async () => {
  const cases = manifest.map(member => {
    const file = fileURLToPath(new URL(member.path, directory));
    const bytes = readFileSync(file);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), member.sha256);
    return controls.map(([sql, count]) => ({ file, bytes, sql, count }));
  }).flat();
  // Explicit independent pinned library. Never silently use system sqlite.
  assert.ok(process.env.SQLF_NATIVE_LIBRARY, 'set SQLF_NATIVE_LIBRARY to pinned 3.53.4 libsqlite3');
  const oracle = spawnSync('python3', ['-B', fileURLToPath(new URL('sqlf0004-native.py', import.meta.url)), process.env.SQLF_NATIVE_LIBRARY], {
    input: JSON.stringify(cases.map(({file, sql}) => ({file, sql}))), encoding: 'utf8', timeout: 80000, maxBuffer: 8 * 1024 * 1024,
  });
  assert.equal(oracle.status, 0, oracle.stderr || String(oracle.error));
  const expected = JSON.parse(oracle.stdout);
  for (const [index, {file, bytes, sql, count}] of cases.entries()) {
    const oldFetch = globalThis.fetch;
    let db, statement;
    try {
      globalThis.fetch = async () => new Response(bytes);
      db = await open('https://fixture.invalid/sqlf0004.db');
      globalThis.fetch = oldFetch;
      statement = db.prepare(sql).statement;
      const metadata = Array.from({length: statement.columnCount}, (_, i) => statement.columnMetadata(i));
      const rows = async () => {
        const out = [];
        while (await statement.step() === 'row') out.push(Array.from({length: statement.columnCount}, (_, i) => {
          const type = statement.columnType(i), value = statement.column(i);
          return [type, type === 'integer' ? String(value) : type === 'blob' ? Buffer.from(value).toString('hex') : value];
        }));
        return out;
      };
      const first = await rows();
      statement.reset();
      const reset = await rows();
      const native = expected[index];
      assert.equal(first.length, count, `${file}: ${sql}`);
      assert.equal(native.rows.length, count, `${file}: native ${sql}`);
      assert.deepEqual(metadata, native.metadata, `${file}: metadata ${sql}`);
      assert.deepEqual(bag(first), bag(native.rows), `${file}: typed rows ${sql}`);
      assert.deepEqual(bag(reset), bag(native.reset), `${file}: typed reset ${sql}`);
      assert.deepEqual(bag(reset), bag(first));
      assert.deepEqual(bag(native.reset), bag(native.rows));
      if (sql === original) assert.deepEqual(first, Array.from({length: 153}, () => [['blob', '']]));
    } finally {
      globalThis.fetch = oldFetch;
      statement?.finalize();
      db?.closeDeferred();
    }
  }
});
