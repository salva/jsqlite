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
    orderedPhysicalLeaves:route !== 'ordinal',
    native:{bindCount:0,m:[[name,'INTEGER','main','w','n']],runs:[{...physicalRows,reset:0},physicalRows],finalize:0},
  }];
}));
const preparedChildCases = {};
for (const [kind,child,values,descriptor] of [
  ['mixed-terminal','SELECT n AS a FROM t UNION ALL SELECT count(n) FROM w',[1,1,2],[null,null,null,null]],
  ['mixed-first','SELECT count(n) AS a FROM t UNION ALL SELECT m FROM w',[2,4],['INTEGER','main','w','m']],
]) {
  const rows = {rows:values.map(value => [['integer',String(value)]]),step:'done'};
  for (const [projection,expr] of [['direct','d.a'],['star','*']]) {
    preparedChildCases[`${kind}-${projection}`] = {
      sql:`SELECT ${expr} FROM (${child} ORDER BY 1) d`,
      expected:{bindCount:0,m:[['a',...descriptor]],runs:[{...rows,reset:0},rows],finalize:0},
      calls:{compileAggregateSelect:2,compileInnerTableSelect:1,compileDerivedProducer:1},
    };
  }
}
for (const [kind,child,values,descriptor] of [
  ['ordinary','SELECT n AS a FROM t UNION ALL SELECT m FROM w',[1,2,4],['INTEGER','main','w','m']],
  ['aggregate','SELECT count(n) AS a FROM t UNION ALL SELECT count(n) AS m FROM w',[1,2],[null,null,null,null]],
]) {
  const rows = {rows:values.map(value => [['integer',String(value)]]),step:'done'};
  const success = {bindCount:0,m:[['a',...descriptor]],runs:[{...rows,reset:0},rows],finalize:0};
  const missing = {prepare:[1,'no such column: d.m']};
  const expression = {prepare:['unsupported','retained derived parent expression destination is not implemented']};
  const add = (name,projection,key,expected,calls) => {
    preparedChildCases[`${kind}-${name}`] = {sql:`SELECT ${projection} FROM (${child} ORDER BY ${key}) d`, expected, calls};
  };
  add('direct','d.a','1',success,kind === 'aggregate' ? {compileAggregateSelect:3,compileDerivedProducer:1} : {compileInnerTableSelect:2});
  add('terminal-direct','d.m','1',missing,{});
  add('expression','d.a+0 AS a','1',expression,{compileDerivedProducer:1});
  add('terminal-expression','d.m+0 AS a','1',missing,{compileDerivedProducer:1});
  add('bad-child-key','d.m+0 AS a','missing LIMIT 0',{prepare:[1,'1st ORDER BY term does not match any column in the result set']},{resolveCompoundOrderProbe:2});
  if (kind === 'aggregate') {
    add('star','*','1',success,{compileAggregateSelect:3,compileDerivedProducer:1});
    add('zero-expression','d.a+0 AS a','1 LIMIT 0',expression,{compileDerivedProducer:1});
    add('zero-terminal-expression','d.m+0 AS a','1 LIMIT 0',missing,{compileDerivedProducer:1});
    add('named','d.a','a',{prepare:['unsupported','this aggregate form is not implemented']},{compileAggregateSelect:1,compileDerivedProducer:1});
  }
}
// Preserve the original witnesses, with the terminal count expression unaliased.
for (const name of ['direct','star','expression','zero-expression','named']) {
  const original = preparedChildCases[`aggregate-${name}`];
  preparedChildCases[`aggregate-j45-${name}`] = {...original,sql:original.sql.replace('count(n) AS m','count(n)')};
}
preparedChildCases['expanded-width-priority'] = {
  sql:'SELECT d.m+0 AS a FROM (SELECT * FROM t UNION ALL SELECT * FROM w ORDER BY 1 LIMIT 0) d',
  expected:{prepare:[1,'SELECTs to the left and right of UNION ALL do not have the same number of result columns']},
  calls:{resolveCompoundOrderColumns:0},
};
const nestedCases = {};
for (const equal of [false,true]) for (const key of ['', '1', 'missing']) {
  for (const limit of ['', ' LIMIT 0']) for (const name of ['n','missing']) {
    const child = `SELECT * FROM t UNION ALL SELECT ${equal ? 'n' : '*'} FROM w${key ? ` ORDER BY ${key}` : ''}${limit}`;
    const error = !equal ? 'SELECTs to the left and right of UNION ALL do not have the same number of result columns'
      : key === 'missing' ? '1st ORDER BY term does not match any column in the result set'
      : name === 'missing' ? 'no such column: z.missing' : null;
    const rows = {rows:limit ? [] : [...physicalRows.rows,[['integer','3']]],step:'done'};
    nestedCases[`nested-${equal}-${key}-${!!limit}-${name}`] = {
      sql:`SELECT z.${name} FROM (SELECT * FROM (${child}) d) z`,
      native:error ? {prepare:[1,error]} : {bindCount:0,m:[['n','INTEGER','main','w','n']],runs:[{...rows,reset:0},rows],finalize:0},
      orderedPhysicalLeaves:equal && key === '1' && name === 'n',
      calls:{resolvePhysicalCompoundDerived:0,resolveCompoundOrderColumns:equal && key ? 1 : 0,
        resolveCompoundOrderProbe:equal && key === 'missing' ? 2 : 0,resolveTransientArm:3},
    };
  }
}
const retainedCases = {};
for (const equal of [false,true]) for (const ordered of [false,true]) {
  const child = `SELECT * FROM t UNION ALL SELECT ${equal ? 'n' : '*'} FROM w${ordered ? ' ORDER BY 1' : ''}`;
  const rows = {rows:[...physicalRows.rows,[['integer','3']]],step:'done'};
  retainedCases[`retained-${equal}-${ordered}`] = {
    sql:`WITH d AS MATERIALIZED (${child}) SELECT d.n FROM d`,
    native:equal ? {bindCount:0,m:[['n','INTEGER','main','w','n']],runs:[{...rows,reset:0},rows],finalize:0}
      : {prepare:[1,'SELECTs to the left and right of UNION ALL do not have the same number of result columns']},
    orderedPhysicalLeaves:equal && ordered,
    calls:{resolvePhysicalCompoundDerived:0,resolveCompoundOrderColumns:equal && ordered ? 1 : 0,
      resolveTransientArm:3,compileTableCompoundProducer:equal ? 1 : 0},
  };
}
const mixedPhysicalCases = {};
for (const [label, child, rows, metadata] of [
  ['table-first','SELECT t.n FROM t UNION ALL SELECT 7',[1,2,7],['n',null,null,null,null]],
  ['constant-first','SELECT 7 AS n UNION ALL SELECT w.m FROM w',[7,4],['n','INTEGER','main','w','m']],
]) {
  const run = {rows:rows.map(value => [['integer',String(value)]]),step:'done'};
  mixedPhysicalCases[`mixed-physical-${label}`] = {
    sql:`SELECT d.n FROM (${child}) d`,
    native:{bindCount:0,m:[metadata],runs:[{...run,reset:0},run],finalize:0},
    calls:{resolvePhysicalCompoundDerived:0,resolveCompoundOrderColumns:0,resolveTransientArm:2,
      expandAndResolveSelect:2,compileDerivedProducer:1,compileInnerTableSelect:1},
  };
}
for (const [label, child, projection, message] of [
  ['width-before-parent','SELECT t.n FROM t UNION ALL SELECT 7, 8 LIMIT 0','d.missing','SELECTs to the left and right of UNION ALL do not have the same number of result columns'],
  ['valid-before-parent','SELECT t.n FROM t UNION ALL SELECT 7 LIMIT 0','d.missing','no such column: d.missing'],
]) {
  mixedPhysicalCases[`mixed-physical-${label}`] = {
    sql:`SELECT ${projection} FROM (${child}) d`,native:{prepare:[1,message]},
    calls:{resolvePhysicalCompoundDerived:0,resolveCompoundOrderColumns:0,resolveTransientArm:2,
      expandAndResolveSelect:2,compileDerivedProducer:1,compileInnerTableSelect:0},
  };
}
const cases = {
  ...mixedPhysicalCases,
  ...retainedCases,
  ...nestedCases,
  ...preparedChildCases,
  ...physicalCases,
  'physical-key': {
    orderedPhysicalLeaves:true,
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

// select.c:3584,3599 compile each branch into its own SRT_Coroutine. Pair
// the lowering counts with the emitted bodies: two calls alone could both
// lower the same arm, or build a throwaway Program instead of feeding the merge.
function assertPhysicalLeafBodies(program, name, orderRecord) {
  const roots = [2,3]; // t, w in each of the three immutable fixtures
  const leaves = program.flatMap(op => {
    if (op.code !== 'InitCoroutine') return [];
    const body = program.slice(op.p3,op.p2);
    // Parent derived coroutines can enclose both arms; only the immediate
    // bodies own the physical leaf scans and their return registers.
    return body.some(op => op.code === 'OpenRead') && !body.some(op => op.code === 'InitCoroutine')
      ? [{init:op,body}] : [];
  });
  assert.equal(leaves.length,roots.length,name);
  assert.equal(new Set(leaves.map(({init}) => init.p1)).size,roots.length,name);
  for (const [i,{init,body}] of leaves.entries()) {
    const ops = code => body.filter(op => op.code === code);
    assert.deepEqual(ops('OpenRead').map(op => op.p1),[roots[i]],`${name}: leaf ${i} root`);
    assert.deepEqual(ops('Yield').map(op => op.p1),[init.p1],name);
    assert.deepEqual(ops('EndCoroutine').map(op => op.p1),[init.p1],name);
    assert.ok(program.slice(init.p2).some(op => op.code === 'Yield' && op.p1 === init.p1),`${name}: merge resumes leaf ${i}`);
    const sorters = ops('SorterOpen');
    assert.deepEqual(sorters.map(op => op.orderRecord),[orderRecord],`${name}: leaf ${i} ORDER record mode`);
    for (const code of ['SorterInsert','SorterSort','SorterData']) {
      assert.deepEqual(ops(code).map(op => op.p1),[sorters[0].p1],name);
    }
  }
  assert.deepEqual(program.filter(op => op.code === 'OpenRead').map(op => op.p1),roots,name);
  if (name === 'retained-true-true') {
    const inserts = program.flatMap((op,pc) => op.code === 'Insert' ? [{op,pc}] : []);
    const destinations = program.filter(op => op.code === 'OpenEphemeral' && inserts.some(insert => insert.op.p1 === op.p1));
    assert.equal(destinations.length,1,`${name}: materialized destination`);
    const mergeStart = leaves.at(-1).init.p2;
    const firstResult = program.findIndex(op => op.code === 'ResultRow');
    assert.ok(inserts.every(({op,pc}) => op.p1 === destinations[0].p1 && pc >= mergeStart && pc < firstResult),name);
  }
}

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`compound Output resolution (${encoding})`, async () => {
  const fetch = globalThis.fetch;
  let db;
  try {
    globalThis.fetch = async () => new Response(fixture(`${encoding}.db`));
    db = await open('https://fixture.invalid/compound-output-resolution');
  } finally { globalThis.fetch = fetch; }
  try {
    for (const [name,testCase] of Object.entries(cases)) {
      const {sql,native,expected:expectedPublic,calls:expectedCalls} = testCase;
      const orderedPhysicalLeaves = testCase.orderedPhysicalLeaves ??
        ['merge-expanded','merge-expanded-named','merge-expanded-later'].includes(name);
      let s, actual, program;
      let finished = 0;
      const finish = SelectProgramBuilder.prototype.finish;
      try {
        SelectProgramBuilder.prototype.finish = function () { finished++; return program = finish.call(this); };
        if (expectedCalls) {
          const session = new Session();
          session.connect();
          let prepareError, calls;
          try { calls = await orderCalls(session, () => {
            try { s = db.prepare(sql).statement; } catch (error) { prepareError = error; }
          }); } finally { session.disconnect(); }
          const counts = {resolvePhysicalCompoundDerived:1, resolveAdjacentCompoundArms:1,
            resolveCompoundOrderColumns:1, resolveCompoundOrderProbe:0, resolveTransientArm:0,
            compileInnerTableSelect:orderedPhysicalLeaves ? 2 : 0, compileAggregateSelect:0, ...expectedCalls};
          for (const [fn,count] of Object.entries(counts)) assert.equal(calls.get(fn) ?? 0,count,`${name}: ${fn}`);
          if (prepareError) throw prepareError;
          if (expectedCalls.compileAggregateSelect > 1) {
            const ops = code => program.filter(op => op.code === code);
            const resets = ops('AggReset').map(op => op.registers[0]);
            const aggregateArms = expectedCalls.compileAggregateSelect - 1;
            assert.equal(resets.length,aggregateArms,name);
            assert.equal(new Set(resets).size,aggregateArms,name);
            assert.deepEqual(ops('AggStep').map(op => op.p2),resets,name);
            assert.deepEqual(ops('AggFinal').map(op => op.p1),resets,name);
            assert.equal(new Set(ops('OpenRead').map(op => op.p2)).size,2,name);
            const [sorter] = ops('SorterOpen');
            assert.deepEqual(ops('SorterInsert').map(op => op.p1),[sorter.p1,sorter.p1],name);
            assert.deepEqual(ops('SorterSort').map(op => op.p1),[sorter.p1],name);
            assert.equal(ops('Yield').length,2,name);
            assert.equal(ops('EndCoroutine').length,1,name);
          }
        } else if (name.startsWith('physical-')) {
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
            // Ordinal takes the retained sorter adapter, but still lowers two scans.
            compileInnerTableSelect:ordinal || orderedPhysicalLeaves ? 2 : 0};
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
            compileTableSelect:probes ? 1 : 0, compileInnerTableSelect:orderedPhysicalLeaves ? 2 : 0};
          for (const [fn,count] of Object.entries(expected)) assert.equal(calls.get(fn) ?? 0,count,`${name}: ${fn}`);
          if (prepareError) throw prepareError;
        } else s = db.prepare(sql).statement;
      } catch (e) { if (s || e.code === 'ERR_ASSERTION') { s?.finalize(); throw e; } actual = {prepare:[e.code ?? e.kind,e.message]}; }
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
      assert.deepEqual(actual,expectedPublic ?? native,name);
      assert.equal(finished,(expectedPublic ?? native).prepare ? 0 : 1,name);
      if (orderedPhysicalLeaves || name === 'physical-ordinal') {
        assertPhysicalLeafBodies(program,name,orderedPhysicalLeaves ? true : undefined);
      }
    }
  } finally { await db.close(); }
});
