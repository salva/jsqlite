import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileAggregateSelect} from '../../src/internal/vdbe.ts';

const join = hint => `FROM a LEFT JOIN b ${hint} ON b.x=a.x AND a.x=1`;
const cases = [
  ['covering LEFT', `SELECT a.x,count(b.rowid) ${join('INDEXED BY bx')} GROUP BY a.x ORDER BY a.x`, [[1n,2n],[2n,0n]]],
  ['noncovering payload', `SELECT a.x,count(b.rowid),sum(b.y) ${join('INDEXED BY bx')} GROUP BY a.x ORDER BY a.x`, [[1n,2n,20n],[2n,0n,null]]],
  ['table LEFT', `SELECT a.x,count(b.rowid),sum(b.rowid),count(*),count(b.x) ${join('NOT INDEXED')} GROUP BY a.x ORDER BY a.x`, [[1n,2n,2n,2n,2n],[2n,0n,null,1n,0n]]],
  ['rowid as key and payload', `SELECT b.rowid,count(b.rowid) ${join('INDEXED BY bx')} GROUP BY b.rowid ORDER BY b.rowid`, [[null,0n],[1n,2n]]],
  ['RIGHT fresh drain identity', 'SELECT b.rowid,count(a.rowid),count(b.rowid) FROM a RIGHT JOIN b INDEXED BY bx ON b.x=a.x AND a.x=1 GROUP BY b.rowid ORDER BY b.rowid', [[1n,2n,2n],[2n,0n,1n]]],
  ['ordinary representative changes', 'SELECT rowid,max(x) FROM a GROUP BY 1-1', [[3n,2n]]],
  ['ordinary representative tie', 'SELECT rowid,max(x) FROM a WHERE x=1 GROUP BY 1-1', [[1n,1n]]],
  ['first row when FILTER rejects', 'SELECT rowid,max(x) FILTER(WHERE 0) FROM a GROUP BY 1-1', [[1n,null]]],
  ['non-grouped LEFT', `SELECT count(b.rowid) ${join('INDEXED BY bx')}`, [[2n]]],
  ['lexical finalized register through positioned LEFT', 'SELECT p.x AS x,d.v AS v,(SELECT (SELECT max(t.x)+d.v FROM a AS u LIMIT 1)+count(*)-3 FROM a AS t) AS z FROM a AS p LEFT JOIN (SELECT x,17 AS v FROM b INDEXED BY bx WHERE x=1 ORDER BY 2) AS d ON p.x=d.x ORDER BY p.x LIMIT 3', [[1n,17n,19n],[1n,17n,19n],[2n,null,null]]],
  ['lexical depth two', 'SELECT (SELECT (SELECT (SELECT max(t.x) FROM a AS u LIMIT 1) FROM a AS v LIMIT 1)+count(*)-3 FROM a AS t) AS z', [[2n]]],
  ['lexical LIMIT zero', 'SELECT (SELECT (SELECT max(t.x) FROM a AS u LIMIT 0)+count(*)-3 FROM a AS t) AS z', [[null]]],
  ['retained LEFT', 'WITH r AS MATERIALIZED(SELECT x FROM b) SELECT a.x,count(a.rowid),max(a.rowid),count(r.x) FROM a LEFT JOIN r ON r.x=a.x AND a.x=1 GROUP BY a.x ORDER BY a.x', [[1n,2n,2n,2n],[2n,1n,3n,0n]]],
];
const typed = value => value === null ? ['null',null] : [typeof value === 'bigint' ? 'integer' : typeof value,String(value)];

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`${encoding} positioned GROUP identity and saved row`, async t => {
  const file = fileURLToPath(new URL(`../fixtures/where-rowid-covering/${encoding}.db`,import.meta.url));
  const library = process.env.SQLF_NATIVE_LIBRARY;
  assert.ok(library,'SQLF_NATIVE_LIBRARY must name the pinned development oracle');
  const native = spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('../select/sqlf0004-native.py',import.meta.url)),library],{
    input:JSON.stringify([...cases.map(([,sql])=>({file,sql})),{file,sql:`EXPLAIN ${cases[0][1]}`}]), encoding:'utf8',timeout:80000,
  });
  assert.equal(native.status,0,native.stderr||String(native.error));
  const oracle = JSON.parse(native.stdout);
  const bytes = readFileSync(file);
  const fetch = t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await open(new Request('https://fixture.invalid/group-row-identity'));
  try {
    for (const [i,[label,sql,expected]] of cases.entries()) {
      const reference = oracle[i];
      assert.deepEqual(reference.rows,expected.map(row=>row.map(typed)),label);
      assert.deepEqual(reference.reset,reference.rows,label);
      const {statement} = db.prepare(sql);
      try {
        assert.deepEqual(reference.metadata.map((_,j)=>statement.columnMetadata(j)),reference.metadata,label);
        for (const rows of [reference.rows,reference.reset]) {
          const actual = [];
          let rc;
          while ((rc=await statement.step())==='row') actual.push(reference.metadata.map((_,j)=>typed(statement.column(j))));
          assert.equal(rc,'done',label);
          assert.deepEqual(actual,rows,label);
          if (rows===reference.rows) statement.reset();
        }
      } finally { statement.finalize(); }
    }

    const nativeOps = oracle.at(-1).rows.map(row=>row.map(([,value])=>value));
    const index = nativeOps.find(([,code,,root])=>code==='OpenRead'&&root==='4');
    assert.ok(index);
    const nativeRead = nativeOps.find(([,code,cursor])=>code==='IdxRowid'&&cursor===index[2]);
    assert.ok(nativeRead);
    assert.ok(nativeOps.some(([pc,code])=>code==='SorterInsert'&&Number(pc)>Number(nativeRead[0])));
    assert.ok(nativeOps.some(([,code,cursor])=>code==='NullRow'&&cursor===index[2]));

    const tree = btreeFromConnection(db);
    const {ops} = compileAggregateSelect(parseSql(cases[0][1]).statement,loadSchemaGraph(db),tree,1000);
    const reader = ops.find(op=>op.code==='OpenIndex'&&op.p1===4);
    assert.ok(reader);
    assert.ok(!ops.some(op=>op.code==='OpenRead'&&op.p1===3),'covering b needs no table read');
    const insert = ops.findIndex(op=>op.code==='SorterInsert');
    const identity = ops.findIndex(op=>op.code==='Column'&&op.p3===reader.p2&&op.p1===1);
    assert.ok(identity>=0&&identity<insert,'physical rowid tail must enter GROUP payload before sorter insert');
    assert.ok(ops.some(op=>op.code==='NullRow'&&op.p1===reader.p2));
    assert.ok(ops.findIndex(op=>op.code==='AggStep')>insert);
  } finally { db.close(); }
  assert.equal(fetch.mock.callCount(),1);
});
