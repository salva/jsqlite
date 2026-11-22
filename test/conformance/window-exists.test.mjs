import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {openFixture, privateAccounting} from './public-api-adapter.mjs';
import {parseSql} from '../../src/internal/parse.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage, storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

function scanAndSort(bytes, sql) {
 const storage = ImmutableStorage.open(bytes);
 try {
  const schema = loadSchemaGraph({[storageOwner]:storage});
  const {ops} = compileTableSelect(parseSql(sql).statement, schema, btreeFromStorage(storage), 100);
  const read = ops.findIndex(op => op.code === 'OpenRead');
  const end = ops.findIndex((op,i) => i > read && op.code === 'EndCoroutine');
  assert.ok(read >= 0 && end > read);
  return {
   scan: ops.slice(read,end).map(op => op.code),
   sortKeys: ops.filter(op => op.code === 'SorterOpen').map(op => op.keyInfo.keyFieldCount),
  };
 } finally { storage.close(); }
}

const read = name => readFileSync(new URL(name, import.meta.url));
const cases = JSON.parse(read('./window-exists-cases.json'));
const native = JSON.parse(read('./window-exists-native.json'));
const matches = ([code, message]) => err => err.kind === 'sqlite' && err.code === code && err.message === message;
const metadata = st => Array.from({length: st.columnCount}, (_,i) => st.columnMetadata(i));

for (const [encoding, fixture] of Object.entries(native.fixtures)) {
 test(`${encoding} Window expression destination vs pinned public C`, async t => {
  const bytes = read(`../../docs/research/card-s-h/${encoding}.db`);
  assert.equal(bytes.readUInt32BE(56), fixture.header);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), fixture.sha256);
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(bytes);
  let db;
  try {
   db = await openFixture('https://fixture.invalid/window-exists');
   for (const {name, sql, binds, reprepare, nativeTraversalOnly} of cases) await t.test(name, async () => {
    const expected = native.results[name];
    if (nativeTraversalOnly) {
     // Outer order must alter only delivery. OVER () promises no rank order;
     // compare producer control, not the native fixture's chosen rank values.
     const descending = scanAndSort(bytes, sql);
     const ascending = scanAndSort(bytes, sql.replace('ORDER BY id DESC', 'ORDER BY id ASC'));
     const unordered = scanAndSort(bytes, sql.replace('ORDER BY id DESC ', ''));
     assert.deepEqual(descending.scan, unordered.scan);
     assert.deepEqual(ascending.scan, unordered.scan);
     assert.ok(descending.scan.includes('Yield'));
     assert.deepEqual(descending.sortKeys, [0,1]);
     assert.deepEqual(ascending.sortKeys, [0,1]);
     assert.deepEqual(unordered.sortKeys, [0]);
    }
    if (expected.prepareError) {
     assert.throws(() => db.prepare(sql), matches(expected.prepareError));
    } else {
     const st = db.prepare(sql).statement;
     assert.ok(st);
     let priorPlan;
     try {
      for (const [i, run] of expected.runs.entries()) {
       if (binds) st.bind(1, BigInt(binds[i]));
       assert.deepEqual(metadata(st), expected.metadata);
       assert.deepEqual(Array.from({length:st.parameterCount}, (_,k) => st.parameterName(k+1)), expected.parameters);
       const rows = {};
       if (run.stepError) {
        await assert.rejects(st.step(), matches(run.stepError));
        await assert.rejects(st.step(), matches(run.stepError));
        assert.throws(() => st.column(0));
       } else {
        let state;
        while ((state = await st.step()) === 'row') {
         const type = st.columnType(0), value = st.column(0);
         if (type === 'null') assert.equal(value,null);
         else { assert.equal(type,'integer'); assert.equal(typeof value,'bigint'); }
         const key = type === 'null' ? type : `${type}:${value}`;
         rows[key] = (rows[key] ?? 0) + 1;
        }
        assert.equal(state,'done');
       }
       if (nativeTraversalOnly) {
        assert.equal(Object.values(rows).reduce((sum,count) => sum+count,0),1);
        assert.ok(rows['integer:2'] === 1 || rows['integer:3'] === 1);
       } else assert.deepEqual(rows,run.rows);
       assert.deepEqual(metadata(st), expected.metadata);
       if (reprepare) {
        assert.equal(run.reprepare,1);
        const {planIdentity} = privateAccounting(st);
        assert.ok(planIdentity);
        assert.notEqual(planIdentity,priorPlan,'bind must replace the program on the same statement');
        priorPlan = planIdentity;
       }
       if (run.stepError) assert.throws(() => st.reset(), matches(run.stepError));
       else st.reset();
      }
     } finally { st.finalize(); }
    }
    const sibling = db.prepare('SELECT 7').statement;
    try { assert.equal(await sibling.step(),'row'); assert.equal(sibling.column(0),7n); assert.equal(await sibling.step(),'done'); }
    finally { sibling.finalize(); }
   });
   await t.test('compound Window expression refuses atomically', async () => {
    assert.throws(() => db.prepare('SELECT EXISTS(SELECT row_number() OVER () FROM t UNION ALL SELECT id FROM t) AS n'),
      {kind:'unsupported', unsupportedClassification:'temporary'});
    const sibling = db.prepare('SELECT 7').statement;
    try { assert.equal(await sibling.step(),'row'); assert.equal(sibling.column(0),7n); }
    finally { sibling.finalize(); }
   });
  } finally { try { db?.close(); } finally { globalThis.fetch = fetch; } }
 });
}
