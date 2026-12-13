import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {Session} from 'node:inspector';
import {open} from '../../src/index.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {privateAccounting} from './public-api-adapter.mjs';

const fixture = file => readFileSync(new URL(file.endsWith('.db') ? `./compound-derived-resolution/${file}` : `./compound-output-resolution/${file}`, import.meta.url));
const orderedRows = {rows:[[['integer','4']], [['integer','2']], [['integer','1']]], step:'done'};
const physicalRows = {rows:[[['integer','1']], [['integer','2']]], step:'done'};
const physicalCases = Object.fromEntries(['named','alias','ordinal'].map(route => {
  const name = route === 'alias' ? 'x' : 'n';
  const key = route === 'ordinal' ? '1' : name;
  return [`physical-${route}`, {
    sql:`SELECT d.${name} FROM (SELECT n${route === 'alias' ? ' AS x' : ''} FROM t UNION ALL SELECT n FROM w ORDER BY ${key} LIMIT 2) d`,
    native:{bindCount:0,m:[[name,'INTEGER','main','w','n']],runs:[{...physicalRows,reset:0},physicalRows],finalize:0},
  }];
}));
const cases = {
  ...physicalCases,
  'physical-key': {
    sql:'SELECT d.y FROM (SELECT n AS x, n+10 AS y FROM t UNION ALL SELECT n, m FROM w ORDER BY y LIMIT 2) d',
    native:{bindCount:0,m:[['y','INTEGER','main','w','m']],runs:[{rows:[[['integer','4']], [['integer','11']]],step:'done',reset:0},{rows:[[['integer','4']], [['integer','11']]],step:'done'}],finalize:0},
  },
  'physical-refusal': {
    sql:'SELECT d.absent FROM (SELECT n FROM t UNION ALL SELECT n FROM w ORDER BY missing LIMIT 0) d',
    native:{prepare:[1,'1st ORDER BY term does not match any column in the result set']},
  },
  ...JSON.parse(fixture('cases.json')), ...JSON.parse(fixture('linked-cases.json')),
  'merge-expanded-later': {
    sql:'SELECT * FROM t UNION ALL SELECT n+1 FROM w ORDER BY n+1 DESC',
    native:{bindCount:0,m:[['n','INTEGER','main','t','n']],runs:[{...orderedRows,reset:0},orderedRows],finalize:0},
  },
  'merge-expanded-refusal': {
    sql:'SELECT * FROM t UNION ALL SELECT n FROM w ORDER BY m',
    native:{prepare:[1,'1st ORDER BY term does not match any column in the result set']},
  },
};

const orderCalls = async (session, prepare) => {
  const post = (method, params) => new Promise((resolve, reject) => session.post(method, params, (error, value) => error ? reject(error) : resolve(value)));
  await post('Profiler.enable');
  await post('Profiler.startPreciseCoverage', {callCount:true, detailed:true});
  try {
    prepare();
    const {result} = await post('Profiler.takePreciseCoverage');
    return new Map(result.filter(script => /\/internal\/(vdbe|resolve)\.ts$/.test(script.url))
      .flatMap(script => script.functions.map(fn => [fn.functionName, fn.ranges[0].count])));
  } finally { await post('Profiler.stopPreciseCoverage'); }
};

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
        if (name.startsWith('physical-')) {
          const session = new Session();
          session.connect();
          let calls, prepareError;
          try { calls = await orderCalls(session, () => {
            try { s = db.prepare(sql).statement; } catch (error) { prepareError = error; }
          }); }
          finally { session.disconnect(); }
          const ordinal = name === 'physical-ordinal', refusal = name === 'physical-refusal';
          const expected = {resolveCompoundOrderColumns:1, resolveCompoundOrderProbe:refusal ? 2 : name === 'physical-named' ? 1 : 0,
            resolvePhysicalCompoundDerived:1, expandPhysicalCompoundSources:1, resolveAdjacentCompoundArms:1,
            resolveTransientArm:0, expandAndResolveSelect:0, compileDerivedProducer:ordinal || refusal ? 0 : 1,
            compileSimpleTableCompound:ordinal || refusal ? 0 : 1, emitScalarCompoundMerge:ordinal || refusal ? 0 : 1,
            compileTableCompoundProducer:name === 'physical-key' ? 1 : 0,
            compileInnerTableSelect:ordinal ? 2 : 0};
          for (const [fn,count] of Object.entries(expected)) assert.equal(calls.get(fn) ?? 0,count,`${name}: ${fn}`);
          if (prepareError) throw prepareError;
        } else if (name.startsWith('merge-expanded')) {
          const session = new Session();
          session.connect();
          let calls, prepareError;
          try {
            calls = await orderCalls(session, () => {
              try { s = db.prepare(sql).statement; } catch (error) { prepareError = error; }
            });
          } finally { session.disconnect(); }
          const probes = {ordinal:0, named:1, later:2, refusal:2}[name.split('-')[2] ?? 'ordinal'];
          const expected = {resolveCompoundMergeOrder:1, resolveCompoundOrderColumns:1,
            resolveCompoundOrderProbe:probes, resolveLinkedTableArms:1, resolveAdjacentCompoundArms:1,
            resolveTransientArm:2, expandAndResolveSelect:2, emitScalarCompoundMerge:native.prepare ? 0 : 1,
            compileTableSelect:probes ? 1 : 0, compileInnerTableSelect:probes ? 0 : 2};
          for (const [fn,count] of Object.entries(expected)) assert.equal(calls.get(fn) ?? 0,count,`${name}: ${fn}`);
          if (prepareError) throw prepareError;
        } else s = db.prepare(sql).statement;
      } catch (e) { if (s || e.code === 'ERR_ASSERTION') { s?.finalize(); throw e; } actual = {prepare:[e.code,e.message]}; }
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
