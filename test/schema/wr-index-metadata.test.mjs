import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { open } from '../../src/index.ts';

const readFixture = name => readFileSync(new URL(`../fixtures/wr-index-metadata/${name}`, import.meta.url));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const native = readFixture('native.json');
assert.equal(sha256(native), 'b319e8dc8b51da43a065c7f6cf1ab93129d7c85de94005679fc8c96dd88751a1');
const expectations = Object.entries(JSON.parse(native));
assert.equal(expectations.length, 12);

for (const [encoding, hash] of Object.entries({
  'UTF-8': 'da7e3c77f0c99f87dccef53b8aa97014d34aa02b531d2278fe043a06f10ce947',
  'UTF-16le': 'c9ff3635d61431a5c9850924b26d99ab22fc1ffb41a0b22d4dbbe0a5ca17e501',
  'UTF-16be': 'fc59403873f4cb81e0535afaac7f9b5eb54f8af880dd0f44a9fa9cd8fc316cf3',
})) {
  test(`${encoding}: direct and table-valued WR inspection match native`, async t => {
    const bytes = readFixture(`${encoding}.db`);
    assert.equal(sha256(bytes), hash);
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    let db;
    try {
      db = await open('https://wr-inspection.invalid/fixture');
      for (const [sql, { names, rows }] of expectations) {
        await t.test(sql, async () => {
          const { statement } = db.prepare(sql);
          try {
            assert.equal(statement.columnCount, names.length);
            assert.deepEqual(names.map((_, i) => statement.columnMetadata(i).name), names);
            const collect = async () => {
              const result = [];
              let rc;
              while ((rc = await statement.step()) === 'row') {
                result.push(names.map((_, i) => {
                  const v = statement.column(i);
                  return [statement.columnType(i), typeof v === 'bigint' ? String(v) : v];
                }));
              }
              assert.equal(rc, 'done');
              return result;
            };
            assert.deepEqual(await collect(), rows);
            statement.reset();
            assert.deepEqual(await collect(), rows);
          } finally { statement.finalize(); }
        });
      }
    } finally {
      db?.close();
      globalThis.fetch = fetch;
    }
  });
}
