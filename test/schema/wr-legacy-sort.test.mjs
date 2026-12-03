import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { open } from '../../src/index.ts';
import { loadSchemaGraph } from '../../src/internal/schema.ts';
import { btreeFromConnection } from '../../src/internal/btree.ts';
import { memFromPublic } from '../../src/internal/mem.ts';

const images = {
  'UTF-8': '2748b1875714f5ff4314ef7cd8ff25741d97ba52987cf69efe202556506fb37d',
  'UTF-16le': 'bacf002a4d9abf7641cf7ab16a346a12d268a7aff780ca6e3e80f515b2876a7b',
  'UTF-16be': '806be1b89a0c8cdbb81fa9d80a63f3c714a531759ece7ac3c67e0b49d717bc3e',
};
const cases = [
  ["PRAGMA index_xinfo('w')", [[0n,0n,'a',0n,'BINARY',1n],[1n,1n,'b',0n,'BINARY',0n]]],
  ["PRAGMA index_xinfo('wi')", [[0n,1n,'b',0n,'BINARY',1n],[1n,0n,'a',0n,'BINARY',0n]]],
  ["PRAGMA index_xinfo('sqlite_autoindex_w_2')", [[0n,1n,'b',0n,'BINARY',1n],[1n,0n,'a',0n,'BINARY',1n]]],
  ["SELECT name,desc FROM pragma_index_xinfo('wi')", [['b',0n],['a',0n]]],
  ["PRAGMA index_xinfo('ri')", [[0n,0n,'a',0n,'BINARY',1n],[1n,-1n,null,0n,'BINARY',0n]]],
  ['SELECT a,b FROM w INDEXED BY wi WHERE b=9 AND a>=2 ORDER BY a DESC', [[3n,9n],[2n,9n]]],
];
for (const [encoding, hash] of Object.entries(images)) test(`${encoding}: schema format 1 masks declared DESC before layout and seek`, async () => {
  const bytes = readFileSync(new URL(`../fixtures/wr-legacy-sort/${encoding}.db`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
  assert.equal(bytes.readUInt32BE(44), 1);
  const fetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(bytes);
  let db;
  try {
    db = await open('https://wr-legacy-sort.invalid/fixture');
    const index = loadSchemaGraph(db).indexes.get('wi');
    assert.equal(index.physical.fields, index.layout.fields);
    const cursor = btreeFromConnection(db).indexCursor(index.rootPage);
    try {
      for (const [a, found] of [[2n, true], [4n, false]]) {
        const values = [9n, a].map(v => memFromPublic(v, index.physical.keyInfo.encoding));
        try { assert.equal(cursor.seekKey(values, index.physical.keyInfo, 'ge'), found); }
        finally { values.forEach(v => v.release()); }
      }
    } finally { cursor.clearPosition(); }
    for (const [sql, expected] of cases) {
      const { statement } = db.prepare(sql);
      try {
        const collect = async () => {
          const rows = [];
          let rc;
          while ((rc = await statement.step()) === 'row') rows.push(Array.from({ length: statement.columnCount }, (_, i) => statement.column(i)));
          assert.equal(rc, 'done');
          return rows;
        };
        assert.deepEqual(await collect(), expected, sql);
        statement.reset();
        assert.deepEqual(await collect(), expected, sql);
      } finally { statement.finalize(); }
    }
  } finally { db?.close(); globalThis.fetch = fetch; }
});
