import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createServer} from 'node:http';
import test from 'node:test';
import {open} from '../../src/index.ts';

// Native first: capture-index-rowid.py --library <pinned lib> --output-dir <dir>.
const dir = process.env.INDEX_ROWID_NATIVE_ROOT;
assert.ok(dir, 'set INDEX_ROWID_NATIVE_ROOT to the native capture directory');
const cases = JSON.parse(readFileSync(join(dir, 'native.json'), 'utf8'));
assert.equal(cases.length, 63);
assert.equal(new Set(cases.map(c => `${c.encoding}:${c.variant}:${c.label}`)).size, 63);

for (const c of cases) test(`${c.encoding} ${c.variant} ${c.label}`, async () => {
  const bytes = readFileSync(join(dir, c.file));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), c.sha256);
  const server = createServer((_req, res) => res.writeHead(200, {'Content-Length': bytes.length}).end(bytes));
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let db, st;
  try {
    db = await open(new Request(`http://127.0.0.1:${server.address().port}/db`));
    st = db.prepare(c.sql).statement;
    assert.deepEqual(Array.from({length: st.columnCount}, (_, i) => st.columnMetadata(i)), c.metadata);
    assert.equal(c.runs.length, 4);
    for (const [i, native] of c.runs.entries()) {
      if (i % 2 === 0) st.bind(1, BigInt(native.bind));
      const got = {bind: native.bind, rows: [], rc: 101, extended: null, reset: 0};
      let cause;
      try {
        while (await st.step() === 'row') got.rows.push(Array.from({length: st.columnCount}, (_, j) => {
          const value = st.column(j);
          return [st.columnType(j), typeof value === 'bigint' ? String(value) : value];
        }));
      } catch (error) {
        assert.equal(error.kind, 'sqlite');
        Object.assign(got, {rc: error.code, extended: error.extendedCode});
        cause = error.cause;
      }
      try { st.reset(); } catch (error) {
        assert.equal(error.kind, 'sqlite');
        assert.equal(error.extendedCode, got.extended);
        got.reset = error.code;
      }
      // Explicitly preserve the reached Column gate, not a rowid-read waiver.
      if (c.variant === 'reserved' && c.label === 'deferred' && native.bind === 2) {
        assert.equal(native.rc, 101);
        assert.deepEqual(native.rows, [[['null', null], ['text', '[0]']]]);
        assert.deepEqual(got, {bind: 2, rows: [], rc: 11, extended: 11, reset: 11});
        assert.equal(cause.reason, 'reserved-serial-type');
        assert.match(cause.stack, /CursorRecord\.field/);
      } else {
        assert.deepEqual(got, native);
        if (c.variant === 'overlong' && c.label === 'deferred' && native.bind === 2) {
          assert.equal(cause.reason, 'truncated-payload');
          assert.match(cause.stack, /CursorRecord\.field/);
        } else if (native.rc === 11) {
          assert.match(cause.stack, /decodeIndexRowid/);
        }
      }
    }
  } finally {
    try { st?.finalize(); } finally {
      try { db?.closeDeferred(); } finally {
        await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      }
    }
  }
});
