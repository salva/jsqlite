import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFixture } from './public-api-adapter.mjs';
import { parseSql } from '../../src/internal/parse.ts';
import { loadSchemaGraph } from '../../src/internal/schema.ts';
import { btreeFromConnection } from '../../src/internal/btree.ts';
import { compileTableSelect, DEFAULT_PRIVATE_STATE_LIMITS } from '../../src/internal/vdbe.ts';
import { compileSelect } from '../../src/internal/select-compiler.ts';
import { lowerOrdinaryCtes } from '../../src/internal/cte.ts';

const fixture = name => readFileSync(new URL(`../fixtures/joined-immutable-view/${name}`, import.meta.url));
const { hashes, cases } = JSON.parse(fixture('expected.json'));
const star = JSON.parse(fixture('star-expected.json'));
const body = JSON.parse(fixture('body-expected.json'));
const orderView = JSON.parse(fixture('body-order-view-expected.json'));
const bodyRoute = key => key.includes('-destination-') ? key : key.endsWith('-merge') ? 'body-merge' : key.includes('retained') ? 'body-retain' : 'body-flatten';
for (const [encoding, hash] of Object.entries(orderView.hashes)) {
  const bytes = fixture(`body-order-view-${encoding}.db`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  checkRows(encoding, bytes, orderView.cases, key => orderView.cases[key], bodyRoute);
}
const routes = {
  flatten: ['OpenRead', 'SorterOpen'],
  'flatten-star': ['OpenRead'],
  retain: ['InitCoroutine', 'Yield', 'EndCoroutine'],
  'retain-right': ['Once', 'OpenEphemeral', 'Gosub'],
};
function tag(value) {
  if (value === null) return { type: 'null' };
  if (typeof value === 'bigint') return { type: 'integer', value: String(value) };
  if (typeof value === 'number') {
    const bits = Buffer.alloc(8);
    bits.writeDoubleBE(value);
    return { type: 'real', ieee754be: bits.toString('hex') };
  }
  if (typeof value === 'string') return { type: 'text', utf8Hex: Buffer.from(value).toString('hex') };
  return { type: 'blob', hex: Buffer.from(value).toString('hex') };
}

for (const [encoding, hash] of Object.entries(hashes)) {
  const bytes = fixture(`${encoding}.db`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  const controls = {
    'single-unaliased': { sql: 'SELECT k,t,r,b FROM v ORDER BY k' },
    'single-qualified-star': { sql: 'SELECT q.* FROM v AS q ORDER BY q.k' },
    'single-bare-star': { sql: 'SELECT * FROM v AS q ORDER BY q.k' },
  };
  for (const [label, sql, expected] of [
    ['compound', 'SELECT q.k FROM v AS q UNION ALL SELECT q.k FROM vl AS q', [1n, 2n, 3n, 1n, 2n]],
    ['ordered compound', 'SELECT q.k FROM v AS q UNION ALL SELECT q.k FROM vl AS q ORDER BY 1', [1n, 1n, 2n, 2n, 3n]],
    ['view is not callable', 'SELECT q.k FROM v() AS q', "'v' is not a function"],
    ['view has no physical index', 'SELECT q.k FROM v AS q INDEXED BY bad', 'no such index: bad'],
    ['scalar destination width', 'SELECT (SELECT k,t FROM v)', 'sub-select returns 2 columns - expected 1'],
    ['name error before scalar width', 'SELECT (SELECT k,t FROM v),missing', 'no such column: missing'],
  ]) {
    test(`${encoding} immutable FROM occurrence: ${label}`, async () => {
      let calls = 0;
      const fetch = globalThis.fetch;
      globalThis.fetch = async request => {
        assert.ok(request instanceof Request);
        calls++;
        return new Response(bytes);
      };
      let db, statement;
      try {
        db = await openFixture(new Request('https://fixture.invalid/joined-view'));
        if (typeof expected === 'string') {
          assert.throws(() => db.prepare(sql), { kind: 'sqlite', code: 1, extendedCode: 1, message: expected });
        } else {
          statement = db.prepare(sql).statement;
          assert.equal(statement.columnCount, 1);
          assert.deepEqual(statement.columnMetadata(0), cases['single-view'].columns[0]);
          for (let pass = 0; pass < 2; pass++) {
            const rows = [];
            while (await statement.step() === 'row') rows.push(statement.column(0));
            assert.deepEqual(rows, expected);
            if (!pass) statement.reset();
          }
          statement.finalize();
          statement = undefined;
          const program = compileTableSelect(parseSql(sql).statement, loadSchemaGraph(db), btreeFromConnection(db), 100);
          const reads = program.ops.filter(op => op.code === 'OpenRead');
          assert.ok(reads.length > 0);
          assert.ok(reads.every(op => op.p1 > 0));
        }
        assert.equal(calls, 1);
      } finally {
        statement?.finalize();
        db?.closeDeferred();
        globalThis.fetch = fetch;
      }
    });
  }
  checkRows(encoding, bytes, { ...cases, ...controls }, key => cases[key.replace(/-derived$/, '-view')] ?? cases['single-view']);
}

for (const [encoding, hash] of Object.entries(star.hashes)) {
  const bytes = fixture(`star-${encoding}.db`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  checkRows(encoding, bytes, star.cases, key => star.cases[key], 'flatten-star');
}

for (const [encoding, hash] of Object.entries(body.hashes)) {
  const bytes = fixture(`body-${encoding}.db`);
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  checkRows(encoding, bytes, body.cases, key => body.cases[key], bodyRoute);
  test(`${encoding} immutable FROM occurrence: body-unsupported join boundaries`, async () => {
    const fetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = async () => { calls++; return new Response(bytes); };
    let db;
    try {
      db = await openFixture(new Request('https://fixture.invalid/joined-view'));
      for (const sql of [
        'SELECT q.k,j.note FROM a LEFT JOIN (SELECT a.k,j.note FROM a JOIN j ON a.k+0=j.k) q ON q.k=a.k JOIN j ON j.k=q.k ORDER BY q.k',
        'SELECT q.k FROM (SELECT a.k,j.note FROM a JOIN j USING(k) LIMIT 2) q WHERE q.k>0',
        'SELECT q.k FROM (SELECT a.k,j.note FROM a LEFT JOIN j ON a.k=j.k LIMIT 2) q WHERE q.k>0',
      ]) assert.throws(() => db.prepare(sql), { kind: 'unsupported' }, sql);
      assert.equal(calls, 1);
    } finally {
      db?.closeDeferred();
      globalThis.fetch = fetch;
    }
  });
}

function checkRows(encoding, bytes, queries, golden, routeOverride) {
  for (const [key, { sql }] of Object.entries(queries)) {
    const route = typeof routeOverride === 'function' ? routeOverride(key) : routeOverride ?? key.replace(/-(view|derived)$/, '');
    const expected = golden(key);
    test(`${encoding} immutable FROM occurrence: ${key}`, async () => {
      let calls = 0;
      const fetch = globalThis.fetch;
      globalThis.fetch = async request => {
        assert.ok(request instanceof Request);
        calls++;
        return new Response(bytes);
      };
      let db, statement;
      try {
        db = await openFixture(new Request('https://fixture.invalid/joined-view'));
        statement = db.prepare(sql).statement;
        assert.deepEqual(Array.from({ length: statement.columnCount }, (_, i) => statement.columnMetadata(i)), expected.columns);
        if (key.includes('-stream-')) {
          // Reset while the parent is at ResultRow and the child at Yield,
          // not merely after the child has exhausted into a parent sorter.
          assert.equal(await statement.step(), 'row');
          assert.deepEqual(Array.from({ length: statement.columnCount }, (_, i) => tag(statement.column(i))), expected.rows[0]);
          statement.reset();
        }
        for (let pass = 0; pass < 2; pass++) {
          const rows = [];
          while (await statement.step() === 'row') rows.push(Array.from({ length: statement.columnCount }, (_, i) => tag(statement.column(i))));
          assert.deepEqual(rows, expected.rows);
          if (!pass) statement.reset();
        }
        statement.finalize();
        statement = undefined;
        assert.equal(calls, 1);
        const schema = loadSchemaGraph(db), btree = btreeFromConnection(db);
        const select = parseSql(sql).statement;
        const program = route.startsWith('body-table-destination-')
          ? compileSelect(lowerOrdinaryCtes(select) ?? select, schema, btree, btree.encoding, 100, 10_000_000, 1_000_000_000, DEFAULT_PRIVATE_STATE_LIMITS, false)
          : compileTableSelect(select, schema, btree, 100);
        const codes = program.ops.map(op => op.code);
        if (route.startsWith('body-table-destination-')) {
          const tables = program.ops.filter(op => op.code === 'OpenEphemeral' && op.tableColumns === 1);
          assert.equal(tables.length, 1);
          assert.ok(program.ops.some(op => op.code === 'Insert' && op.p1 === tables[0].p1));
          if (route.includes('-order-only-')) {
            assert.equal(codes.filter(code => code === 'OpenEphemeral').length, 1, 'only the outer table destination opens');
            assert.ok(codes.indexOf('OpenEphemeral') < codes.indexOf('InitCoroutine'));
          }
          for (const code of ['InitCoroutine', 'Yield', 'EndCoroutine']) assert.equal(codes.includes(code), route.endsWith('-retained'), code);
        }
        assert.ok(program.ops.filter(op => op.code === 'OpenRead').every(op => op.p1 > 0));
        for (const code of routes[route] ?? ['OpenRead']) assert.ok(codes.includes(code), code);
        if (route.startsWith('flatten')) for (const code of ['InitCoroutine', 'OpenEphemeral', 'Gosub']) assert.ok(!codes.includes(code), code);
        if (route === 'retain') assert.ok(!codes.includes('Gosub'));
        if (route === 'body-flatten' || route === 'body-retain') {
          const opens = program.ops.filter(op => op.code === 'OpenRead');
          assert.equal(opens.length, 2);
          assert.equal(new Set(opens.map(op => op.p2)).size, 2);
          if (key === 'body-retained-vector-in') {
            // Its membership set is distinct from a materialized FROM body.
            const eof = codes.indexOf('EndCoroutine');
            const sets = program.ops.filter(op => op.code === 'OpenEphemeral');
            assert.equal(sets.length, 1);
            assert.equal(sets[0].keyInfo.keyFieldCount, 2);
            assert.ok(program.ops.indexOf(sets[0]) > eof);
            assert.ok(!codes.includes('EphemeralData'));
          } else {
            for (const code of ['Gosub', 'OpenEphemeral', 'IdxInsert', 'EphemeralData']) assert.ok(!codes.includes(code), code);
          }
          for (const code of ['InitCoroutine', 'Yield', 'EndCoroutine']) assert.equal(codes.includes(code), route === 'body-retain', code);
          if (route === 'body-retain') assert.ok(codes.filter(code => code === 'Yield').length >= 2);
          if (key.includes('-stream-')) {
            const eof = program.ops.findIndex(op => op.code === 'EndCoroutine');
            const register = program.ops[eof].p1;
            const body = program.ops.slice(0, eof);
            assert.ok(body.some(op => op.code === 'InitCoroutine' && op.p1 === register));
            assert.ok(body.some(op => op.code === 'Yield' && op.p1 === register));
            const consumer = program.ops.findIndex((op, pc) => pc > eof && op.code === 'Yield' && op.p1 === register);
            assert.ok(consumer > eof && codes.indexOf('ResultRow', consumer + 1) > consumer);
            assert.ok(!codes.slice(eof + 1).includes('SorterOpen'), 'consumer must stream');
          }
        }
        if (route === 'body-merge') {
          const opens = program.ops.filter(op => op.code === 'OpenRead');
          assert.equal(opens.length, 4);
          assert.equal(new Set(opens.map(op => op.p2)).size, 4);
          assert.equal(codes.filter(code => code === 'EndCoroutine').length, 4);
          for (const code of ['OpenEphemeral', 'IdxInsert', 'EphemeralData']) assert.ok(!codes.includes(code), code);
        }
        if (route === 'retain-right') assert.ok(!codes.includes('InitCoroutine'));
      } finally {
        statement?.finalize();
        db?.closeDeferred();
        globalThis.fetch = fetch;
      }
    });
  }
}
