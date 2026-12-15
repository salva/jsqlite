import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

const sql = expr => `SELECT p.x AS x,d.v AS v,${expr} AS z FROM a AS p LEFT JOIN (SELECT x,17 AS v FROM b INDEXED BY bx WHERE x=1 ORDER BY 2) AS d ON p.x=d.x ORDER BY p.x LIMIT 3`;
const cases = [
  ['aggregate argument', sql('(SELECT max(d.v+t.x) FROM a AS t)'),19],
  ['aggregate predicate', sql('(SELECT max(t.x) FROM a AS t WHERE d.v=17)'),2],
  ['ordered scalar within aggregate argument', sql('(SELECT max((SELECT d.v FROM a AS u ORDER BY u.x LIMIT 1)+t.x) FROM a AS t)'),19],
  ['ordered scalar in aggregate result', sql('(SELECT max(t.x)+(SELECT d.v FROM a AS u ORDER BY u.x LIMIT 1) FROM a AS t)'),19],
  ['lexical aggregate output with an outer guard', sql('(SELECT (SELECT max(t.x)+d.v FROM a AS u LIMIT 1) FROM a AS t WHERE t.x=1)'),18],
  ['scalar compound projection', sql('(SELECT d.v FROM a AS t UNION ALL SELECT d.v)'),17],
  ['scalar module projection', sql(`(SELECT (SELECT d.v) FROM json_each('[1]'))`),17],
  ['scalar projection', sql('(SELECT d.v)'),17],
];
const synthetic = name => ({name,declaredType:null,database:null,table:null,origin:null});
const columns = [{name:'x',declaredType:'INT',database:'main',table:'a',origin:'x'},synthetic('v'),synthetic('z')];
const typed = value => value === null ? ['null',null] : [typeof value === 'bigint' ? 'integer' : typeof value,String(value)];

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`${encoding} correlated LEFT guards retain the covering reader`, async t => {
  const file = fileURLToPath(new URL(`../fixtures/where-rowid-covering/${encoding}.db`,import.meta.url));
  const library = process.env.SQLF_NATIVE_LIBRARY;
  assert.ok(library,'SQLF_NATIVE_LIBRARY must name the pinned development oracle');
  const native = spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL('../select/sqlf0004-native.py',import.meta.url)),library],{
    input:JSON.stringify(cases.flatMap(([,sql])=>[{file,sql},{file,sql:`EXPLAIN ${sql}`}])), encoding:'utf8',timeout:80000,
  });
  assert.equal(native.status,0,native.stderr||String(native.error));
  const oracle = JSON.parse(native.stdout);
  const bytes = readFileSync(file);
  const fetch = t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await open(new Request('https://fixture.invalid/left-null-owner'));
  try {
    for (const [i,[label,sql,matched]] of cases.entries()) {
      const expected = [[1n,17n,BigInt(matched)],[1n,17n,BigInt(matched)],[2n,null,null]].map(row=>row.map(typed));
      const reference = oracle[i*2];
      assert.deepEqual(reference,{metadata:columns,rows:expected,reset:expected},label);
      const {statement} = db.prepare(sql);
      try {
        assert.deepEqual(columns.map((_,i)=>statement.columnMetadata(i)),reference.metadata,label);
        for (const rows of [reference.rows,reference.reset]) {
          const actual = [];
          let rc;
          while ((rc=await statement.step())==='row') actual.push(columns.map((_,i)=>typed(statement.column(i))));
          assert.equal(rc,'done',label);
          assert.deepEqual(actual,rows,label);
          if (rows===reference.rows) statement.reset();
        }
      } finally { statement.finalize(); }

      const explain = oracle[i*2+1];
      const nativeOps = explain.rows.map(row=>row.map(([,value])=>value));
      const nativeIndex = nativeOps.find(([,code,,root])=>code==='OpenRead'&&root==='4');
      assert.ok(nativeIndex,label);
      assert.ok(!nativeOps.some(([,code,,root])=>code==='OpenRead'&&root==='3'),label);
      const nativeGuards = nativeOps.filter(([,code])=>code==='IfNullRow');
      assert.ok(nativeGuards.length>=2&&nativeGuards.every(([, ,cursor])=>cursor===nativeIndex[2]),label);
      assert.ok(nativeOps.some(([,code,cursor])=>code==='NullRow'&&cursor===nativeIndex[2]),label);

      const {ops} = compileTableSelect(parseSql(sql).statement,loadSchemaGraph(db),btreeFromConnection(db),100);
      const index = ops.find(op=>op.code==='OpenIndex'&&op.p1===4);
      assert.ok(index,label);
      assert.ok(!ops.some(op=>op.code==='OpenRead'&&op.p1===3||op.code==='DeferredSeek'&&op.p1===index.p2),label);
      const guards = ops.filter(op=>op.code==='IfNullRow');
      assert.equal(guards.length,nativeGuards.length,label);
      assert.ok(guards.every(op=>op.p1===index.p2),label);
      assert.deepEqual(ops.filter(op=>op.code==='NullRow').map(op=>op.p1),[index.p2],label);
    }
    assert.equal(fetch.mock.callCount(),1);
  } finally { db.close(); }
});
