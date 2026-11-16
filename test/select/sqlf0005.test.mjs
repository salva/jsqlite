import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { open } from '../../src/index.ts';

const specification = JSON.parse(readFileSync(new URL('sqlf0005-case.json', import.meta.url)));
const golden = JSON.parse(readFileSync(new URL('sqlf0005-native.json', import.meta.url)));
const directory = new URL('../fixtures/sqlf0004/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', directory)));
const bag = rows => {
  const counts = new Map();
  for (const row of rows) {
    const key = JSON.stringify(row);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)
    .map(([key, count]) => ({row: JSON.parse(key), count}));
};

test('SQLF-0005 exact original query4, all three physical encodings: typed bags, five metadata fields and reset', async () => {
  assert.equal(createHash('sha256').update(specification.sql).digest('hex'), specification.witness_sha256);
  assert.equal(manifest.length, 3);
  assert.equal(golden.length, 3);
  // Offline golden by default; explicit pinned oracle additionally recaptures all3.
  if (process.env.SQLF_NATIVE_LIBRARY) {
    const result = spawnSync('python3', ['-I', '-B', fileURLToPath(new URL('sqlf0005-native.py', import.meta.url)), process.env.SQLF_NATIVE_LIBRARY],
      {encoding: 'utf8', timeout: 90000, maxBuffer: 1024 * 1024});
    assert.equal(result.status, 0, result.stderr || String(result.error));
    assert.deepEqual(JSON.parse(result.stdout), golden);
  }
  for (const [index, member] of manifest.entries()) {
    const bytes = readFileSync(new URL(member.path, directory));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), member.sha256);
    const expected = golden[index];
    assert.equal(expected.encoding, member.path.slice(0, -3));
    assert.deepEqual(expected.bag, [{row: [['real', -0.35720124685737487], ['integer', '17'], ['integer', '1']], count: 17}]);
    assert.deepEqual(expected.reset, expected.bag);
    const oldFetch = globalThis.fetch;
    let db, statement;
    try {
      globalThis.fetch = async () => new Response(bytes);
      db = await open('https://fixture.invalid/sqlf0005.db');
      globalThis.fetch = oldFetch;
      statement = db.prepare(specification.sql).statement;
      assert.equal(statement.columnCount, 3);
      const metadata = () => Array.from({length: statement.columnCount}, (_, i) => statement.columnMetadata(i));
      assert.ok(expected.metadata.every(column => Object.keys(column).length === 5));
      assert.deepEqual(metadata(), expected.metadata, member.path);
      const rows = async () => {
        const out = [];
        while (await statement.step() === 'row') out.push(Array.from({length: statement.columnCount}, (_, i) => {
          const type = statement.columnType(i), value = statement.column(i);
          return [type, type === 'integer' ? String(value) : type === 'blob' ? Buffer.from(value).toString('hex') : value];
        }));
        return out;
      };
      assert.deepEqual(bag(await rows()), expected.bag, member.path);
      assert.equal(await statement.step(), 'done');
      statement.reset();
      assert.deepEqual(metadata(), expected.metadata);
      assert.deepEqual(bag(await rows()), expected.reset, `${member.path}: reset`);
      statement.finalize();
      statement = undefined;
      db.close();
      db = undefined;
    } finally {
      globalThis.fetch = oldFetch;
      statement?.finalize();
      db?.closeDeferred();
    }
  }
});
