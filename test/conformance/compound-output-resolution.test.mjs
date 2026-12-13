import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixture = file => readFileSync(new URL(file.endsWith('.db') ? `./compound-derived-resolution/${file}` : `./compound-output-resolution/${file}`, import.meta.url));
const cases = {...JSON.parse(fixture('cases.json')), ...JSON.parse(fixture('linked-cases.json'))};

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`compound Output resolution (${encoding})`, async () => {
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(fixture(`${encoding}.db`));
    db = await open('https://fixture.invalid/compound-output-resolution');
  } finally { globalThis.fetch = fetch; }
  try {
    for (const [name,{sql,native}] of Object.entries(cases)) {
      let s, actual;
      let finished = 0;
      const finish = SelectProgramBuilder.prototype.finish;
      try {
        SelectProgramBuilder.prototype.finish = function () { finished++; return finish.call(this); };
        s = db.prepare(sql).statement;
      } catch (e) { actual = {prepare:[e.code,e.message]}; }
      finally { SelectProgramBuilder.prototype.finish = finish; }
      try {
        if (s) {
          actual = {bindCount:s.parameterCount,m:[],runs:[]};
          for (let i=0;i<s.columnCount;i++) {
            const {name,declaredType,database,table,origin} = s.columnMetadata(i);
            actual.m.push([name,declaredType,database,table,origin]);
          }
          for (const value of [7n,9n]) {
            for (let i=1;i<=s.parameterCount;i++) s.bind(i,value+10n*BigInt(i-1));
            const rows = [];
            while (await s.step() === 'row') rows.push(Array.from({length:s.columnCount}, (_,i) => [s.columnType(i),String(s.column(i))]));
            assert.equal(privateAccounting(s).openCursors,0,name);
            const run = {rows,step:'done'};
            if (value === 7n) { s.reset(); run.reset = 0; }
            actual.runs.push(run);
          }
          actual.finalize = 0;
        }
      } finally { s?.finalize(); }
      assert.deepEqual(actual,native,name);
      assert.equal(finished,native.prepare ? 0 : 1,name);
    }
  } finally { await db.close(); }
});
