import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFixture } from './public-api-adapter.mjs';
import { parseSql } from '../../src/internal/parse.ts';
import { loadSchemaGraph } from '../../src/internal/schema.ts';
import { btreeFromConnection } from '../../src/internal/btree.ts';
import { compileTableSelect } from '../../src/internal/vdbe.ts';

const fixture = name => readFileSync(new URL(`../fixtures/joined-immutable-view/${name}`, import.meta.url));
const { hashes, cases } = JSON.parse(fixture('expected.json'));
const routes = {
  flatten: ['OpenRead', 'SorterOpen'],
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
  for (const [key, { sql }] of Object.entries({ ...cases, ...controls })) {
    const route = key.replace(/-(view|derived)$/, '');
    const expected = cases[key.replace(/-derived$/, '-view')] ?? cases['single-view'];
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
        for (let pass = 0; pass < 2; pass++) {
          const rows = [];
          while (await statement.step() === 'row') rows.push(Array.from({ length: statement.columnCount }, (_, i) => tag(statement.column(i))));
          assert.deepEqual(rows, expected.rows);
          if (!pass) statement.reset();
        }
        statement.finalize();
        statement = undefined;
        assert.equal(calls, 1);
        const program = compileTableSelect(parseSql(sql).statement, loadSchemaGraph(db), btreeFromConnection(db), 100);
        const codes = program.ops.map(op => op.code);
        assert.ok(program.ops.filter(op => op.code === 'OpenRead').every(op => op.p1 > 0));
        for (const code of routes[route] ?? ['OpenRead']) assert.ok(codes.includes(code), code);
        if (route === 'flatten') for (const code of ['InitCoroutine', 'OpenEphemeral', 'Gosub']) assert.ok(!codes.includes(code), code);
        if (route === 'retain') assert.ok(!codes.includes('Gosub'));
        if (route === 'retain-right') assert.ok(!codes.includes('InitCoroutine'));
      } finally {
        statement?.finalize();
        db?.closeDeferred();
        globalThis.fetch = fetch;
      }
    });
  }
}
