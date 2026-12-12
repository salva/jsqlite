import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixture = file => readFileSync(new URL(`./union-all-caller/${file}`, import.meta.url));
const cases = JSON.parse(fixture('cases.json'));
const error = e => [e.code ?? e.kind, e.message];

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`unordered ALL public callers (${encoding})`, async () => {
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(fixture(`${encoding}.db`));
    db = await open('https://fixture.invalid/union-all-caller');
  } finally { globalThis.fetch = fetch; }
  try {
    for (const [name,{sql,native}] of Object.entries(cases)) {
      const actual = {}, programs = [];
      const finish = SelectProgramBuilder.prototype.finish;
      let s;
      try {
        SelectProgramBuilder.prototype.finish = function () {
          const ops = finish.call(this);
          programs.push(ops);
          return ops;
        };
        s = db.prepare(sql).statement;
      } catch (e) { actual.prepare = error(e); }
      finally { SelectProgramBuilder.prototype.finish = finish; }
      if (s) {
        actual.bindCount = s.parameterCount;
        actual.m = Array.from({length:s.columnCount}, (_,i) => {
          const c = s.columnMetadata(i);
          return [c.name,c.declaredType,c.database,c.table,c.origin];
        });
        actual.runs = [];
        for (const value of [7n,9n]) {
          if (s.parameterCount) s.bind(1,value);
          const run = {rows:[]};
          actual.runs.push(run);
          try {
            while (await s.step() === 'row') run.rows.push(Array.from({length:s.columnCount}, (_,i) => [s.columnType(i),String(s.column(i))]));
            run.step = 'done';
          } catch (e) { run.step = error(e); }
          assert.equal(privateAccounting(s).openCursors,0,name);
          if (value === 7n) {
            try { s.reset(); run.reset = 0; }
            catch (e) { run.reset = e.code ?? e.kind; }
          }
        }
        try { s.finalize(); actual.finalize = 0; }
        catch (e) { actual.finalize = e.code ?? e.kind; }
      }
      assert.deepEqual(actual,native,name);
      if (name !== 'offset-skips-left' && name !== 'derived-bounds') continue;
      assert.equal(programs.length,1,name);
      const [ops] = programs;
      const skips = ops.filter(op => op.code === 'IfPos');
      const stops = ops.filter(op => op.code === 'DecrJumpZero');
      assert.equal(skips.length,2);
      assert.equal(stops.length,2);
      assert.equal(skips[0].p1,skips[1].p1);
      assert.equal(stops[0].p1,stops[1].p1);
      assert.equal(stops[0].p2,stops[1].p2);
      assert.notEqual(ops[skips[0].p2].p1,ops[skips[1].p2].p1);
      for (const skip of skips) assert.equal(ops[skip.p2].code,'Next');
      assert.ok(ops.some(op => op.code === 'IfNot' && op.p1 === stops[0].p1 && op.p2 === stops[0].p2 && ops.indexOf(op) > skips[0].p2 && ops.indexOf(op) < ops.indexOf(skips[1])));
      if (name === 'offset-skips-left') {
        assert.ok(ops.indexOf(skips[0]) < ops.findIndex(op => op.code === 'Function'));
        assert.equal(ops[stops[0].p2].code,'Halt');
        const outputs = ops.filter(op => op.code === 'ResultRow');
        assert.equal(outputs.length,2);
        assert.equal(outputs[0].p1,outputs[1].p1);
      } else {
        const end = ops[stops[0].p2];
        assert.equal(end.code,'EndCoroutine');
        assert.equal(ops.filter(op => op.code === 'Yield' && op.p1 === end.p1).length,3);
        assert.equal(ops.filter(op => op.code === 'ResultRow').length,1);
      }
    }
  } finally { await db.close(); }
});
