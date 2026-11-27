import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Pinned sqlite3_prepare_v2/step/reset/finalize capture. These source-free
// queries run on three database images; they do not exercise stored text.
const load = async path => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const {oracle, fixtures, cases} = await load('./cases/review78-and-or-native.json');
const manifest = await load('../../reference/sqlite/manifest.json');
assert.equal(oracle.version, manifest.version);
assert.equal(oracle.sourceId, manifest.sqliteSourceId);
const recovery = cases.find(c => c.id === 'recovery');
const error = (phase, e) => ({phase, kind:e.kind, code:e.code, extendedCode:e.extendedCode, message:e.message});

async function check(db, {sql, metadata, run}) {
  const st = db.prepare(sql).statement;
  assert.ok(st);
  try {
    assert.equal(st.parameterCount, 0);
    assert.equal(st.columnCount, metadata.length);
    const cols = Array.from({length:st.columnCount}, (_, i) => {
      const {name, declaredType, database, table, origin} = st.columnMetadata(i);
      return [name, declaredType, database, table, origin];
    });
    assert.deepEqual(cols, metadata);
    for (let cycle = 0; cycle < 2; cycle++) {
      const rows = [];
      let end;
      for (;;) {
        try { end = await st.step(); }
        catch (e) { end = error('step', e); }
        if (end !== 'row') break;
        rows.push(cols.map((_, i) => {
          const type = st.columnType(i);
          const value = st.column(i);
          if (type === 'integer') assert.equal(typeof value, 'bigint');
          return [type, type === 'integer' ? String(value) : value];
        }));
      }
      if (end === 'done') assert.equal(await st.step(), 'done');
      let reset = 0;
      try { st.reset(); }
      catch (e) { reset = error('reset', e); }
      assert.deepEqual({rows, end, reset}, run, `${sql}: drain ${cycle + 1}`);
    }
  } finally { st.finalize(); }
}

for (const fixture of fixtures) test(`Review78 projected AND/OR on ${fixture.encoding}`, async t => {
  const bytes = await readFile(new URL(`./fixtures/${fixture.path}`, import.meta.url));
  assert.equal(bytes.readUInt32BE(56), fixture.header);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.sha256);
  t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
  const db = await open('https://fixture.invalid/review78');
  try {
    for (const c of cases) await t.test(c.id, async () => {
      if (c.error) {
        let prepared, failure;
        try { prepared = db.prepare(c.sql); }
        catch (e) { failure = error('prepare', e); }
        if (prepared) {
          // Release an unexpected handle, but never count a finalize error
          // as a prepare rejection.
          prepared.statement?.finalize();
          assert.fail(`${c.sql}: prepare unexpectedly succeeded`);
        }
        assert.deepEqual(failure, c.error);
        await check(db, recovery);
      } else {
        await check(db, c);
      }
    });
  } finally { db.close(); }
});
