import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { open } from '../../src/index.ts';
import { BtreeDatabase } from '../../src/internal/btree.ts';
import { memFromPublic } from '../../src/internal/mem.ts';
import { decodeRecord } from '../../src/internal/record.ts';
import { loadSchemaGraph } from '../../src/internal/schema.ts';
import { ImmutableStorage, storageOwner } from '../../src/internal/storage.ts';
import { decodeSqliteText } from '../../src/internal/utf.ts';

const fixtures = [
  ['UTF-8', '1858c7ea4b11239c6a6d095941848d4f17fe84ee4d89443a7d3a73c9766ac235'],
  ['UTF-16le', 'e085aec5189941ea66223bd6361656b96b6186376335b11937d550fc0a3d704c'],
  ['UTF-16be', '6f18d42aeb7f994ca8619ab5f5425c74c7181cff9f649cac3c46e232cd4cff40'],
];
// Pinned SQLite 3.53.4 index_xinfo and record controls (Review97).
const cases = [
  ['wr', ['a', 'b', 's', 'c'], ['BINARY', 'FirstMissing', 'LastMissing', 'BINARY'], [1n, 2n, 1n, 3n]],
  ['generated', ['a', 'b', 's', 'c'], ['BINARY', 'NoCase', 'RTrim', 'BINARY'], [2n, 'z', 40n, 3n]],
  ['wr_c', ['c', 'a'], ['BINARY', 'BINARY'], [3n, 1n]],
];

async function rows(db, sql, columns) {
  const { statement } = db.prepare(sql);
  try {
    assert.deepEqual(columns.map((_, i) => statement.columnMetadata(i)), columns);
    const out = [];
    while (await statement.step() === 'row') {
      out.push(columns.map((_, i) => [statement.columnType(i), statement.column(i)]));
    }
    return out;
  } finally { statement.finalize(); }
}
const typed = values => values.map(v => [typeof v === 'bigint' ? 'integer' : 'text', v]);

for (const [label, hash] of fixtures) {
  const encoding = label.toLowerCase();
  const bytes = await readFile(new URL(`../fixtures/wr-primary-layout/probe-${label}.db`, import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);

  test(`${label}: WR graph maps actual records and publishes index_xinfo`, async () => {
    const owner = ImmutableStorage.open(bytes);
    const carrier = { [storageOwner]: owner };
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    let db;
    try {
      const graph = loadSchemaGraph(carrier), btree = new BtreeDatabase(owner);
      assert.equal(loadSchemaGraph(carrier), graph);
      db = await open('https://wr-layout.test/db');
      for (const [name, names, collations, record] of cases) {
        const secondary = name === 'wr_c';
        const table = graph.tables.get(secondary ? 'wr' : name);
        const index = secondary ? graph.indexes.get(name) : table.indexes.find(i => i.origin === 'primary-key');
        assert.equal(index.table, table);
        assert.deepEqual(table.columns.map(c => c.name), ['v', 'a', 'b', 's', 'c']);
        assert.equal(table.columns[0].generatedStorage, 'virtual');
        assert.ok(table.columns[0].generatedExpr);
        assert.equal(table.columns[3].generatedStorage, 'stored');
        assert.equal(table.storageKey[0], table.columns[1]);
        assert.equal(table.primaryKeyTerms[0].column, table.columns[1]);
        const { fields, declaredFieldCount, primaryKeyFields, rowidField } = index.layout;
        assert.equal(declaredFieldCount, 1);
        assert.equal(rowidField, -1);
        assert.deepEqual(primaryKeyFields, secondary ? [1] : []);
        assert.ok(Object.isFrozen(index.layout) && Object.isFrozen(fields) && fields.every(Object.isFrozen));
        assert.deepEqual(fields.map(f => f.column), names.map(n => table.columns.find(c => c.name === n)));
        assert.deepEqual(fields.map(f => [f.role, f.collationName, f.collation, f.descending]),
          collations.map((c,i) => [i === 0 ? 'declared' : secondary ? 'primary-key-suffix' : 'stored-column', c, c.toLowerCase(), false]));
        if (name === 'wr') assert.equal(index.physical, null);
        else assert.equal(index.physical.keyInfo.totalFieldCount, record.length);
        const cursor = btree.indexCursor(index.rootPage);
        assert.ok(cursor.first());
        try {
          assert.deepEqual(decodeRecord(cursor.payload(), encoding).values.map(v =>
            v.storageClass === 'text' ? decodeSqliteText(v.bytes, encoding) : v.value), record);
        } finally { cursor.clearPosition(); }
        const pragmaColumns = ['seqno','cid','name','desc','coll','key'].map(name =>
          ({ name, declaredType: null, database: null, table: null, origin: null }));
        assert.deepEqual(await rows(db, `PRAGMA index_xinfo(${name})`, pragmaColumns), fields.map((f,i) =>
          typed([BigInt(i), BigInt(table.columns.indexOf(f.column)), names[i], 0n, collations[i], i === 0 ? 1n : 0n])));
      }
    } finally { db?.close(); globalThis.fetch = fetch; owner.close(); }
  });

  test(`${label}: WR stored projections read physical slots`, async () => {
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    let db;
    try {
      db = await open('https://wr-layout.test/db');
      const columns = ['a','b','s','c'].map(name =>
        ({ name, declaredType: null, database: 'main', table: 'generated', origin: name }));
      assert.deepEqual(await rows(db, 'SELECT a,b,s,c FROM generated', columns), [typed([2n,'z',40n,3n])]);
    } finally { db?.close(); globalThis.fetch = fetch; }
  });
}

// Native convertToWithoutRowidTable extends implicit UNIQUE with ASC suffixes;
// sqlite3CreateIndex copies PK directions for explicit indexes.
const suffixHashes = {
  'UTF-8': '6666afd50dcfbfb9f86ca9e359c6e94799d23e01323c89380d621f6ed5a26832',
  'UTF-16le': 'fff37ebd4a034a3c3e5e3316f0d3538532e3f69d02e3f50950ec9e832231b6ae',
  'UTF-16be': '31e9fb7cf74de4ffacd2648be4ab5ddaaa8faebd0264bb5007077b9666894f6e',
};
for (const [label] of fixtures) {
  test(`${label}: WR implicit and explicit suffix directions and collations`, async () => {
    const bytes = await readFile(new URL(`../fixtures/wr-primary-layout/suffix-${label}.db`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), suffixHashes[label]);
    const owner = ImmutableStorage.open(bytes);
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    let db;
    try {
      const table = loadSchemaGraph({ [storageOwner]: owner }).tables.get('t');
      const btree = new BtreeDatabase(owner);
      db = await open('https://wr-layout.test/suffix');
      const columns = ['seqno','cid','name','desc','coll','key'].map(name =>
        ({ name, declaredType: null, database: null, table: null, origin: null }));
      const common = [['c','BINARY',false],['a','Binary',false]];
      for (const [name, specs, mapping, record] of [
        // wherecode.c obtains PK values using the first column occurrence,
        // independently of the collation used to deduplicate index fields.
        ['sqlite_autoindex_t_2', [...common,['a','NoCase',false],['b','RTrim',false]], [1,3], ['d','A','A','y']],
        ['e', [...common,['a','NoCase',true],['b','RTrim',true]], [1,3], ['d','A','A','y']],
        ['folded', [['c','BINARY',false],['a','nOcAsE',false],['b','RTrim',true]], [1,2], ['d','a','z']],
      ]) {
        const index = table.indexes.find(i => i.name === name);
        assert.deepEqual(index.layout.fields.map(f => [f.column.name,f.collationName,f.descending]), specs);
        assert.deepEqual(index.physical.keyInfo.terms.map(f => Boolean(f.desc)), specs.map(s => s[2]));
        assert.deepEqual(index.layout.primaryKeyFields, mapping);
        const cursor = btree.indexCursor(index.rootPage);
        assert.ok(cursor.first());
        try {
          const encoding = label.toLowerCase();
          assert.deepEqual(decodeRecord(cursor.payload(), encoding).values.map(v =>
            decodeSqliteText(v.bytes, encoding)), record);
        } finally { cursor.clearPosition(); }
        assert.deepEqual(await rows(db, `PRAGMA index_xinfo(${name})`, columns), specs.map(([col,coll,desc],i) =>
          typed([BigInt(i), BigInt(table.columns.findIndex(c => c.name === col)), col, BigInt(desc), coll, i < 2 ? 1n : 0n])));
      }
      const selected = ['a','b','c'].map(name =>
        ({ name, declaredType: 'TEXT', database: 'main', table: 't', origin: name }));
      // Built-in-key covering control with a second collation copy of a.
      assert.deepEqual(await rows(db, 'SELECT a,b,c FROM t INDEXED BY sqlite_autoindex_t_2', selected),
        [['A','y','d'],['a','z','d']].map(typed));
    } finally { db?.close(); globalThis.fetch = fetch; owner.close(); }
  });
}

const keyInfoHashes = {
  'UTF-8': 'fdcaa01c870c6111968cf14f258498cd5d974a0d4718680d18227abbe5393285',
  'UTF-16le': 'e7d2f0fc92499a2845ca1470ce4ccffb5f7acb2987d07e7c534f7a21ed3b0538',
  'UTF-16be': '19fcd79e39d0b6fde6e39c8cfe78ee96cb060d50eadeb591acffc4743acf70d5',
};
for (const [label, hash] of Object.entries(keyInfoHashes)) {
  test(`WR KeyInfo uniqueness width is distinct from record and seek width (${label})`, async () => {
    const bytes = await readFile(new URL(`../fixtures/wr-primary-layout/keyinfo-${label}.db`, import.meta.url));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), hash);
    const owner = ImmutableStorage.open(bytes);
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    let db;
    try {
      const table = loadSchemaGraph({ [storageOwner]: owner }).tables.get('t');
      assert.equal(table.columns[0].notNull, true);
      const expected = [
        ['sqlite_autoindex_t_1', 1, 6], ['sqlite_autoindex_t_2', 1, 2],
        ['sqlite_autoindex_t_3', 2, 2], ['sqlite_autoindex_t_4', 1, 2],
        ['sqlite_autoindex_t_5', 2, 2], ['sqlite_autoindex_t_6', 2, 2],
        ['ua', 1, 2], ['ub', 1, 2], ['uc', 2, 2], ['nb', 2, 2],
      ];
      assert.deepEqual(expected.map(([name]) => {
        const index = table.indexes.find(i => i.name === name);
        const { keyInfo } = index.physical;
        assert.equal(keyInfo.terms.length, index.layout.fields.length);
        assert.equal(keyInfo.seekFieldCount, index.origin === 'primary-key' ? keyInfo.keyFieldCount : keyInfo.totalFieldCount);
        return [name, keyInfo.keyFieldCount, keyInfo.totalFieldCount];
      }), expected);
      // Exercise a two-field bound on the real persisted index even if the
      // SQL planner does not choose to encode the suffix in an OP_Seek bound.
      const ub = table.indexes.find(i => i.name === 'ub');
      const cursor = new BtreeDatabase(owner).indexCursor(ub.rootPage);
      try {
        for (const [suffix, found] of [['a', true], ['z', false]]) {
          const values = ['b', suffix].map(v => memFromPublic(v, ub.physical.keyInfo.encoding));
          try { assert.equal(cursor.seekKey(values, ub.physical.keyInfo, 'ge'), found); }
          finally { values.forEach(v => v.release()); }
        }
      } finally { cursor.clearPosition(); }
      db = await open('https://wr-layout.test/keyinfo');
      for (const [operator, result] of [['>=', [[['text', 'a']]]], ['>', []], ['=', [[['text', 'a']]]]]) {
        const sql = `SELECT a FROM t INDEXED BY ub WHERE b='b' AND a${operator}'a'`;
        assert.deepEqual(await rows(db, sql, [{name:'a', declaredType:'TEXT', database:'main', table:'t', origin:'a'}]), result);
      }
    } finally { db?.close(); globalThis.fetch = fetch; owner.close(); }
  });
}
