import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';

// Capture the finalized program reached by public prepare, not another compiler.
function prepareWithProgram(db, sql) {
  const finish=SelectProgramBuilder.prototype.finish;
  const programs=[];
  SelectProgramBuilder.prototype.finish=function () {
    const ops=finish.call(this);
    programs.push(ops);
    return ops;
  };
  try {return [db.prepare(sql).statement, programs.at(-1)];}
  finally {SelectProgramBuilder.prototype.finish=finish;}
}

// Pinned SQLite 3.53.4, sqlf0006/1018 images. All t0 arms have six rows.
const mixed = "SELECT CAST('Z' AS TEXT) AS x FROM t0 UNION ALL SELECT 'a' FROM t0";
const equal = "SELECT CAST('Z' AS TEXT) AS x FROM t0 UNION ALL SELECT CAST('a' AS TEXT) FROM t0";
const outer = (child, projection = 'x', order = '1 COLLATE NOCASE') => `SELECT ${projection} FROM (${child}) ORDER BY ${order}`;
const cases = [
  [outer(`${equal} LIMIT 1`), ['x'], [['a']]],
  // x agrees; the unused y slot still disqualifies flattening.
  [outer("SELECT CAST('Z' AS TEXT) AS x, CAST('p' AS TEXT) AS y FROM t0 UNION ALL SELECT CAST('a' AS TEXT), 'q' FROM t0 LIMIT 1"), ['x'], [['Z']]],
  [outer(`${mixed} UNION ALL SELECT CAST('b' AS TEXT) FROM t0 LIMIT 1`), ['x'], [['Z']]],
  [outer(`${mixed} LIMIT 2 OFFSET 5`), ['x'], [['a'], ['Z']]],
  [outer(`${mixed} ORDER BY 1 COLLATE BINARY LIMIT 7 OFFSET 5`), ['x'], [...Array(6).fill(['a']), ['Z']]],
  [outer(`${mixed} LIMIT 2 OFFSET 5`, 'x COLLATE NOCASE AS x', '1'), ['x'], [['a'], ['Z']]],
  [`SELECT group_concat(x,'') AS s FROM (${outer(`${mixed} LIMIT 2 OFFSET 5`)})`, ['s'], [['aZ']]],
  [outer("SELECT CAST(? AS TEXT) AS x FROM t0 UNION ALL SELECT ? FROM t0 LIMIT ? OFFSET ?"), ['x'], [['a'], ['Z']], ['Z', 'a', 2n, 5n]],
  // Even an empty arm supplies its expanded column's BINARY to the child key.
  ...['*', 'c0', "'unused' AS c0"].map((projection, i) => [
    outer(`SELECT ${projection} FROM t1 WHERE 0 UNION ALL SELECT 'Z' COLLATE NOCASE FROM t0 UNION ALL SELECT 'a' COLLATE NOCASE FROM t0 ORDER BY 1 LIMIT 1`, 'c0'),
    ['c0'], [[i === 2 ? 'a' : 'Z']],
  ]),
  [outer(`${equal} LIMIT 1`, 'x COLLATE NOCASE AS x', '1'), ['x'], [['a']]],
];

for (const encoding of ['UTF-8', 'UTF-16le', 'UTF-16be']) test(`compound derived affinity and independent ORDER: ${encoding}`, async () => {
  const bytes = await readFile(new URL(`../fixtures/sqlf0006/1018/${encoding}.db`, import.meta.url));
  const fetch = globalThis.fetch;
  let db, limited;
  try {
    globalThis.fetch = async () => new Response(bytes);
    db = await open('https://fixture.invalid/compound-derived-affinity.db');
    const [flat, flatOps]=prepareWithProgram(db, cases[0][0]);
    const [retained, retainedOps]=prepareWithProgram(db, cases[1][0]);
    const [ordered, orderedOps]=prepareWithProgram(db, cases[4][0]);
    const [enclosed, enclosedOps]=prepareWithProgram(db, cases[6][0]);
    const [expanded, expandedOps]=prepareWithProgram(db, cases[8][0]);
    const [unaffiliated, unaffiliatedOps]=prepareWithProgram(db, cases[10][0]);
    try {
      const sortKeys=ops=>ops.filter(op=>op.code==='SorterOpen').map(op=>op.keyInfo.terms[0].collation);
      // The first sorter is the independent consumer; the rest feed the child merge.
      assert.deepEqual(sortKeys(expandedOps),['nocase','binary','binary','binary']);
      assert.deepEqual(sortKeys(unaffiliatedOps),['nocase','nocase','nocase','nocase']);
      assert.deepEqual(sortKeys(flatOps),['nocase','nocase']);
      assert.ok(flatOps.some(op=>op.code==='CompareJump'));
      assert.deepEqual(sortKeys(retainedOps),['nocase']);
      assert.ok(!retainedOps.some(op=>op.code==='CompareJump'));
      const insert=retainedOps.findIndex(op=>op.code==='SorterInsert');
      assert.ok(insert>0 && retainedOps.slice(0,insert).some(op=>op.code==='DecrJumpZero'));
      assert.deepEqual(sortKeys(orderedOps),['nocase','binary','binary']);
      assert.ok(orderedOps.some(op=>op.code==='CompareJump'));
      assert.deepEqual(sortKeys(enclosedOps),['nocase']);
      assert.ok(enclosedOps.some(op=>op.code==='AggStep'));
      assert.ok(enclosedOps.filter(op=>op.code==='InitCoroutine').length>=2);
    } finally {flat.finalize(); retained.finalize(); ordered.finalize(); enclosed.finalize(); expanded.finalize(); unaffiliated.finalize();}
    for (const [sql, names, expected, bindings = []] of cases) {
      const st = db.prepare(sql).statement;
      try {
        assert.equal(st.parameterCount, bindings.length, sql);
        bindings.forEach((value,i) => {assert.equal(st.parameterName(i+1), null); st.bind(i+1,value);});
        assert.deepEqual(Array.from({length:st.columnCount}, (_,i) => st.columnMetadata(i)),
          names.map(name => ({name,declaredType:null,database:null,table:null,origin:null})), sql);
        for (let cycle=0; cycle<2; cycle++) {
          const rows=[];
          while (await st.step()==='row') rows.push(Array.from({length:st.columnCount}, (_,i) => {
            assert.equal(st.columnType(i),'text',sql);
            return st.column(i);
          }));
          assert.deepEqual(rows,expected,sql);
          st.reset();
        }
      } finally {st.finalize();}
    }
    assert.throws(() => db.prepare(outer(`${mixed} LIMIT 1`, 'x', '1 COLLATE missing_17h')),
      e => e.kind==='sqlite' && e.code===1 && /no such collation sequence: missing_17h/.test(e.message));
    limited = await open('https://fixture.invalid/compound-derived-affinity.db',{limits:{maxPrivateEntries:1}});
    // Retention skips the second EList and holds only the one delivered row.
    for (const [limit, pass] of [[1,true],[2,false]]) {
      const st=limited.prepare(outer(`${mixed} LIMIT ${limit}`)).statement;
      try {
        if (pass) {
          assert.equal(await st.step(),'row'); assert.equal(st.column(0),'Z'); assert.equal(await st.step(),'done');
        } else {
          let error;
          await assert.rejects(st.step(), e => (error=e,e.kind==='limit'));
          await assert.rejects(st.step(), e => e===error);
          assert.throws(() => st.reset(), e => e===error);
        }
      } finally {st.finalize();}
    }
    const next=limited.prepare('SELECT 1').statement;
    try {assert.equal(await next.step(),'row'); assert.equal(next.column(0),1n);} finally {next.finalize();}
  } finally {try {limited?.close(); db?.close();} finally {globalThis.fetch=fetch;}}
});
