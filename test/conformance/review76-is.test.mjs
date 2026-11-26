import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';

// Selected pinned 3.53.4 Review76 controls; no upstream assertion credit.
const oracle = JSON.parse(await readFile(new URL('./cases/review76-is-native.json', import.meta.url), 'utf8'));
const error = (phase, e) => ({phase, kind:e.kind, code:e.code, extendedCode:e.extendedCode, message:e.message});
async function capture(db, sql, cycles = [null, null]) {
  let st;
  try {
    st = db.prepare(sql).statement;
  } catch (e) {
    assert.equal(st, undefined);
    return {error:error('prepare', e), returnedStatement:false};
  }
  assert.ok(st);
  const cols = Array.from({length:st.columnCount}, (_, i) => {
    const meta = st.columnMetadata(i);
    return [meta.name, meta.declaredType, meta.database, meta.table, meta.origin];
  });
  const params = Array.from({length:st.parameterCount}, (_, i) => st.parameterName(i + 1));
  const runs = [];
  try {
    for (const cycle of cycles) {
      for (const [i, [type, value]] of Object.entries(cycle ?? {})) st.bind(Number(i), type === 'integer' ? BigInt(value) : value);
      const rows = [];
      let end, reset = 0;
      try {
        while ((end = await st.step()) === 'row') rows.push(cols.map((_, i) => {
          const type = st.columnType(i), value = st.column(i);
          if (type === 'real') {
            const bits = Buffer.alloc(8);
            bits.writeDoubleBE(value);
            return [type, bits.toString('hex')];
          }
          return [type, type === 'integer' ? String(value) : value];
        }));
        assert.equal(await st.step(), 'done');
      } catch (e) { end = error('step', e); }
      try { st.reset(); } catch (e) { reset = error('reset', e); }
      runs.push({rows, end, reset});
    }
  } finally { st.finalize(); }
  return {cols, params, runs, finalize:0};
}

for (const fixture of oracle.fixtures) {
  const bytes = await readFile(new URL(`../../${fixture.path}`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.sha256);
  for (const {id, sql, cycles, recovery, ...expected} of fixture.cases) test(`Review76 ${id}`, async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
    const db = await open('https://fixture.invalid/review76');
    try {
      assert.deepEqual(await capture(db, sql, cycles), expected);
      if (recovery) assert.deepEqual(await capture(db, oracle.recoverySql), recovery);
    } finally { db.close(); }
  });
  if (fixture.path.endsWith('/review76-is-indexed.db')) test('Review76 covering seek and covering residual scan are different paths', async (t) => {
    t.mock.method(globalThis, 'fetch', async () => new Response(bytes));
    const db = await open('https://fixture.invalid/review76');
    const program = (id) => {
      const {statement} = parseSql(fixture.cases.find(q => q.id === id).sql);
      const schema = loadSchemaGraph(db);
      return compileSelect(statement, schema, btreeFromConnection(db), schema.encoding,
        10000, 10000000, 10000000, {maxEntries:10000,maxKeyBytes:1000000,maxBytes:10000000}, false).ops;
    };
    try {
      const seek = program('where-index-long-is');
      assert.ok(seek.some(o => o.code === 'IndexSeekPrefix'));
      assert.ok(seek.some(o => o.code === 'IndexPrefixEnd'));
      assert.ok(!seek.some(o => o.code === 'Binary' || o.code === 'IndexRewind'));
      const scan = program('where-index-long-isnot');
      assert.ok(scan.some(o => o.code === 'IndexRewind'));
      assert.ok(!scan.some(o => o.code === 'IndexSeekPrefix'));
      assert.ok(scan.some(o => o.code === 'Binary' && o.op === 'IS NOT'));
      for (const ops of [scan, seek]) assert.deepEqual(ops.filter(o => o.code.startsWith('Open')).map(o => o.code), ['OpenIndex']);
    } finally { db.close(); }
  });
}
