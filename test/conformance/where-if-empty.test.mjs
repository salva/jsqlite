import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { openFixture } from './public-api-adapter.mjs';
import { BtreeDatabase, BtreeFormatError, TableScanCursor, btreeFromConnection } from '../../src/internal/btree.ts';
import { planWhere } from '../../src/internal/where-plan.ts';
import { expandAndResolveSelect } from '../../src/internal/resolve.ts';
import { loadSchemaGraph } from '../../src/internal/schema.ts';
import { parseSql } from '../../src/internal/parse.ts';
import { compileTableSelect } from '../../src/internal/vdbe.ts';

const inner = 'SELECT v.x,a.x,b.x FROM v CROSS JOIN a CROSS JOIN b';
const cases = {
  inner,
  position2: 'SELECT v.x,a.x FROM v CROSS JOIN a',
  left: 'SELECT v.x,a.x,b.x FROM v CROSS JOIN a LEFT JOIN b ON b.x=a.x',
  leftHalt: 'SELECT v.x,a.x,b.x FROM v LEFT JOIN a ON a.x=v.x CROSS JOIN b',
  rightHalt: 'SELECT v.x,a.x,b.x FROM v RIGHT JOIN a ON a.x=v.x CROSS JOIN b',
  nonlex: 'SELECT v.x,a.x,b.x FROM a, v, b WHERE b.rowid=1',
};
const col = table => ({name:'x', declaredType:'INT', database:'main', table, origin:'x'});
const pairs = [[1n,1n],[1n,1n],[1n,2n],[2n,1n],[2n,1n],[2n,2n]];

// Pinned where.c:7300–7380: the selected index open follows the table
// open/probe for its level; a covering WR secondary has no table probe.
for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`${encoding} IfEmpty precedes later selected readers`, async t => {
  const bytes = readFileSync(new URL(`../fixtures/where-if-empty-open-order/${encoding}.db`, import.meta.url));
  t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await openFixture(new Request('https://fixture.invalid/ifempty-order'));
  t.after(() => db.close());
  const graph=loadSchemaGraph(db), btree=btreeFromConnection(db);
  const indexCursor=BtreeDatabase.prototype.indexCursor;
  let opensWx=0;
  t.mock.method(BtreeDatabase.prototype,'indexCursor',function(root) {
    if(root===5)opensWx++;
    return indexCursor.call(this,root);
  });
  const tail='CROSS JOIN w INDEXED BY wx WHERE w.x=a.x';
  for (const [sql,opens,columns,rows] of [
    [`SELECT v.x,a.x,b.x,w.x FROM v CROSS JOIN a CROSS JOIN b ${tail}`,
      [['OpenRead',2],['OpenRead',3],['IfEmpty',3],['OpenIndex',5]], [col('a'),col('a'),col('b'),col('w')], []],
    [`SELECT v.x,a.x,w.x FROM v CROSS JOIN a ${tail}`,
      [['OpenRead',2],['OpenIndex',5]], [col('a'),col('a'),col('w')], pairs.map(([v,a])=>[v,a,a])],
    [`SELECT v.x,a.x,w.y FROM v CROSS JOIN a ${tail}`,
      [['OpenRead',2],['OpenIndex',4],['IfEmpty',4],['OpenIndex',5]], [col('a'),col('a'),{...col('w'),name:'y',origin:'y',declaredType:'TEXT'}],
      pairs.map(([v,a])=>[v,a,a===1n?'alpha':'beta'])],
  ]) {
    const {ops}=compileTableSelect(parseSql(sql).statement,graph,btree,100);
    const parent=ops.slice(ops.findIndex(op=>op.code==='EndCoroutine')+1);
    assert.notEqual(parent.length,ops.length);
    const readers=new Map();
    assert.deepEqual(parent.flatMap(op=>{
      if(op.code==='OpenRead'||op.code==='OpenIndex') { readers.set(op.p2,op.p1); return [[op.code,op.p1]]; }
      if(op.code==='IfEmpty')return [[op.code,readers.get(op.p1)]];
      return [];
    }),opens);
    const {statement}=db.prepare(sql);
    try {
      assert.deepEqual(columns.map((_,i)=>statement.columnMetadata(i)),columns);
      for(let pass=0;pass<2;pass++) {
        if(pass) statement.reset();
        opensWx=0;
        const actual=[];
        let rc;
        while((rc=await statement.step())==='row') actual.push(columns.map((_,i)=>statement.column(i)));
        assert.equal(rc,'done');
        assert.deepEqual(actual,rows);
        if(!rows.length)assert.equal(opensWx,0);
        else assert.ok(opensWx>0);
      }
    } finally { statement.finalize(); }
  }
});

// Rowid secondary: an invalid unused table root must not be read, but the
// same root must still fail before demand when an uncovered column is needed.
for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`${encoding} rowid covering open and NULL extension`, async t => {
  const bytes = readFileSync(new URL(`../fixtures/where-rowid-covering/${encoding}.db`, import.meta.url));
  const pageSize=bytes.readUInt16BE(16)||65536;
  assert.equal(bytes[2*pageSize],13);
  let input=bytes;
  t.mock.method(globalThis,'fetch',async () => new Response(input));
  for(const damaged of [false,true]){
    input=Buffer.from(bytes);
    if(damaged)input[2*pageSize]=0;
    const db=await openFixture(new Request('https://fixture.invalid/rowid-covering'));
    try {
      const graph=loadSchemaGraph(db), btree=btreeFromConnection(db);
      for(const [sql,columns,rows,covering] of [
        ['SELECT v.x,a.x,b.x FROM v CROSS JOIN a CROSS JOIN b INDEXED BY bx WHERE b.x=a.x',[col('a'),col('a'),col('b')],pairs.map(([v,a])=>[v,a,a]),true],
        ['SELECT v.x,a.x,b.x,b.rowid FROM v CROSS JOIN a LEFT JOIN b INDEXED BY bx ON b.x=a.x AND a.x=1',[col('a'),col('a'),col('b'),{...col('b'),name:'rowid',origin:'rowid',declaredType:'INTEGER'}],pairs.map(([v,a])=>[v,a,a===1n?1n:null,a===1n?1n:null]),true],
        ['SELECT v.x,a.x,b.y FROM v CROSS JOIN a CROSS JOIN b INDEXED BY bx WHERE b.x=a.x',[col('a'),col('a'),{...col('b'),name:'y',origin:'y'}],pairs.map(([v,a])=>[v,a,a*10n]),false],
        ['SELECT v.x,a.x,b.x FROM v CROSS JOIN a CROSS JOIN b INDEXED BY bx WHERE b.x=a.x AND b.y>10',[col('a'),col('a'),col('b')],pairs.filter(([,a])=>a===2n).map(([v,a])=>[v,a,a]),false],
      ]){
        const {ops}=compileTableSelect(parseSql(sql).statement,graph,btree,100);
        const parent=ops.slice(ops.findIndex(op=>op.code==='EndCoroutine')+1);
        const readers=new Map();
        assert.deepEqual(parent.flatMap(op=>{
          if(op.code==='OpenRead'||op.code==='OpenIndex'){readers.set(op.p2,op.p1);return [[op.code,op.p1]];}
          if(op.code==='IfEmpty')return [[op.code,readers.get(op.p1)]];
          return [];
        }),covering?[['OpenRead',2],['OpenIndex',4]]:[['OpenRead',2],['OpenRead',3],['IfEmpty',3],['OpenIndex',4]]);
        assert.equal(parent.some(op=>op.code==='DeferredSeek'),!covering);
        const {statement}=db.prepare(sql);
        try {
          assert.deepEqual(columns.map((_,i)=>statement.columnMetadata(i)),columns);
          for(let pass=0;pass<2;pass++){
            if(pass){
              if(damaged&&!covering)assert.throws(()=>statement.reset(),{code:11});
              else statement.reset();
            }
            if(damaged&&!covering){await assert.rejects(()=>statement.step(),{code:11});continue;}
            const actual=[];
            let rc;
            while((rc=await statement.step())==='row')actual.push(columns.map((_,i)=>statement.column(i)));
            assert.equal(rc,'done');
            assert.deepEqual(actual,rows);
          }
        } finally {
          if(damaged&&!covering)assert.throws(()=>statement.finalize(),{code:11});
          else statement.finalize();
        }
      }
    } finally {db.close();}
  }
});

test('WHERE consumes a signed FROM estimate by resolved occurrence before solving', async t => {
  const bytes = readFileSync(new URL('../fixtures/where-if-empty/UTF-8-0.db', import.meta.url));
  t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await openFixture(new Request('https://fixture.invalid/coroutine-cost'));
  t.after(() => db.close());
  const resolved = expandAndResolveSelect(parseSql('SELECT a.x, v.x, b.x FROM a, v, b').statement,loadSchemaGraph(db));
  const source = resolved.sources[1];
  const request = {neededColumns:resolved.sources.map(s=>new Set(s.table.columns)),orderBy:[]};
  const baseline = planWhere(resolved,request).path;
  const estimated = planWhere(resolved,{...request,coroutineScans:new Map([[source,-11n]])}).path;
  assert.notEqual(baseline.loops[0].source,source);
  assert.equal(estimated.loops[0].source,source);
  assert.deepEqual([estimated.loops[0].kind,estimated.loops[0].runCost,estimated.loops[0].outputRows,estimated.loops[0].capability],['table-scan',5n,-11n,null]);
  assert.equal(source.table.nRowLogEst,200);
});

test('ordinary FROM WHERE estimate preserves the unique-index one-row shortcut', async t => {
  const bytes = readFileSync(new URL('../fixtures/wr-wherei-expanded.db',import.meta.url));
  t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await openFixture(new Request('https://fixture.invalid/unique-shortcut'));
  t.after(() => db.close());
  const schema=loadSchemaGraph(db);
  for(const [predicate,estimate] of [['a=1',1n],['a IS 1',1n],['b=\'a\'',null],['a IN (1,2)',null]]) {
    const sql=`SELECT DISTINCT b FROM t1 WHERE ${predicate}`;
    const resolved=expandAndResolveSelect(parseSql(sql).statement,schema);
    const request={neededColumns:resolved.sources.map(s=>new Set(s.table.columns)),orderBy:[]};
    const {path,whereOutputLogEst}=planWhere(resolved,{...request,wantDistinctOutput:true});
    assert.ok(path,predicate);
    assert.equal(whereOutputLogEst,estimate??path.rows-30n,predicate);
  }
  const stmt=db.prepare('SELECT q.b FROM (SELECT DISTINCT b FROM t1 WHERE a=1) q').statement;
  try {
    for(let pass=0;pass<2;pass++) {
      assert.equal(await stmt.step(),'row');
      assert.equal(stmt.column(0),'a');
      assert.equal(await stmt.step(),'done');
      if(pass===0) stmt.reset();
    }
  } finally { stmt.finalize(); }
});

test('IfEmpty propagates a root-probe failure before scanning and reset can retry', async t => {
  const bytes = readFileSync(new URL('../fixtures/where-if-empty/UTF-8-0.db', import.meta.url));
  t.mock.method(globalThis,'fetch',async () => new Response(bytes));
  const db = await openFixture(new Request('https://fixture.invalid/ifempty-error'));
  const {statement} = db.prepare(inner);
  t.after(() => { statement.finalize(); db.close(); });
  const probe = BtreeDatabase.prototype.isEmpty;
  let probes = 0;
  t.mock.method(BtreeDatabase.prototype,'isEmpty',function(root,kind) {
    assert.deepEqual([root,kind],[3,'table']);
    if (++probes === 1) throw new BtreeFormatError('injected root-probe failure');
    return probe.call(this,root,kind);
  });
  const first=t.mock.method(TableScanCursor.prototype,'first',function() { assert.fail('root probe decoded a row'); });
  await assert.rejects(statement.step(),{code:11,message:'injected root-probe failure'});
  assert.throws(() => statement.reset(),{code:11,message:'injected root-probe failure'});
  assert.equal(await statement.step(),'done');
  assert.equal(probes,2);
  assert.equal(first.mock.callCount(),0);
});

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) test(`${encoding} live FROM estimates reach the parent solve`, async t => {
  const bytes = readFileSync(new URL(`../fixtures/where-if-empty/${encoding}-1.db`, import.meta.url));
  const distinctBytes = readFileSync(new URL(`../fixtures/where-distinct/${encoding}.db`, import.meta.url));
  t.mock.method(globalThis,'fetch',async request => new Response(String(request.url).endsWith('/distinct') ? distinctBytes : bytes));
  const db = await openFixture(new Request('https://fixture.invalid/live-coroutine-cost'));
  const distinctDb = await openFixture(new Request('https://fixture.invalid/distinct'));
  t.after(() => { db.close(); distinctDb.close(); });
  for (const [label,sql,outer,expected] of [
    ['distinct','SELECT v.y,a.k FROM a,v','child',[[3n,1n],[3n,2n],[2n,1n],[2n,2n],[1n,1n],[1n,2n],[2n,1n],[2n,2n]]],
    ['limit','SELECT q.x,a.x FROM a,(SELECT x FROM b LIMIT 1) q','child',[[1n,1n],[1n,1n],[1n,2n]]],
    ['unbounded','SELECT q.x,a.x FROM a,(SELECT x FROM b LIMIT -1) q','physical',[[1n,1n],[1n,1n],[1n,2n]]],
    ['nested limit','SELECT q.x,a.x FROM a,(SELECT v.x FROM v LIMIT 1) q','child',[[1n,1n],[1n,1n],[1n,2n]]],
    ['nested unbounded','SELECT q.x,a.x FROM a,(SELECT v.x FROM v LIMIT -1) q','physical',pairs],
  ]) {
    const connection = label==='distinct' ? distinctDb : db;
    const ops = compileTableSelect(parseSql(sql).statement,loadSchemaGraph(connection),btreeFromConnection(connection),100).ops;
    const finish = ops.findLastIndex(op => op.code === 'EndCoroutine');
    assert.ok(finish >= 0,label);
    if(label.startsWith('nested')) {
      const innerFinish = ops.findIndex(op => op.code === 'EndCoroutine');
      assert.ok(innerFinish < finish,label);
      assert.notEqual(ops[innerFinish].p1,ops[finish].p1,label);
      assert.ok(ops.slice(innerFinish+1,finish).some(op => op.code==='Yield' && op.p1===ops[innerFinish].p1),label);
    }
    const demand = ops.findIndex((op,i) => i>finish && op.code==='Yield' && op.p1===ops[finish].p1);
    const rewind = ops.findIndex((op,i) => i>finish && op.code==='Rewind');
    assert.ok(demand>finish && rewind>finish,label);
    assert.equal(demand<rewind,outer==='child',label);
    const {statement} = connection.prepare(sql);
    try {
      for (let pass=0; pass<2; pass++) {
        if(pass) statement.reset();
        const rows=[];
        let rc;
        while((rc=await statement.step())==='row') rows.push([statement.column(0),statement.column(1)]);
        assert.equal(rc,'done');
        assert.deepEqual(rows.sort(),expected.slice().sort(),label);
      }
    } finally { statement.finalize(); }
  }
});

for (const encoding of ['UTF-8','UTF-16le','UTF-16be']) for (const nonempty of [0,1]) {
  for (const [label,sql] of Object.entries(cases)) test(`${encoding}/${nonempty} ${label} pre-loop probe`, async t => {
    const bytes = readFileSync(new URL(`../fixtures/where-if-empty/${encoding}-${nonempty}.db`, import.meta.url));
    const fetch = globalThis.fetch;
    globalThis.fetch = async () => new Response(bytes);
    t.after(() => { globalThis.fetch = fetch; });
    const db = await openFixture(new Request('https://fixture.invalid/ifempty'));
    let statement;
    t.after(() => { statement?.finalize(); db.close(); });
    const btree = btreeFromConnection(db);
    const program = compileTableSelect(parseSql(sql).statement, loadSchemaGraph(db), btree, 100);
    const ops = program.ops;
    const guards = ops.filter(op => op.code === 'IfEmpty');
    assert.equal(guards.length, label === 'inner' ? 1 : 0);
    const finish = ops.findIndex(op => op.code === 'EndCoroutine');
    const demand = ops.findIndex((op,i) => i > finish && op.code === 'Yield' && op.p1 === ops[finish].p1);
    if (label !== 'rightHalt') assert.ok(finish >= 0 && demand > finish);
    if (guards.length) {
      const guard = guards[0];
      const at = ops.indexOf(guard);
      assert.deepEqual(ops[at-1], {code:'OpenRead',p1:3,p2:guard.p1});
      assert.ok(at < demand && guard.p2 > demand);
    }
    let starts = 0;
    const rootOne = new WeakSet();
    const scan = BtreeDatabase.prototype.tableScanCursor;
    const first = TableScanCursor.prototype.first;
    t.mock.method(BtreeDatabase.prototype,'tableScanCursor',function(root) {
      const cursor = scan.call(this,root);
      if(root === 2) rootOne.add(cursor);
      return cursor;
    });
    t.mock.method(TableScanCursor.prototype,'first',function() {
      if(rootOne.has(this)) starts++;
      return first.call(this);
    });
    ({statement} = db.prepare(sql));
    const tables = label === 'position2' ? ['a','a'] : ['a','a','b'];
    assert.deepEqual(tables.map((_,i)=>statement.columnMetadata(i)), tables.map(col));
    const expected = label === 'nonlex' && !nonempty ? [] : label === 'position2' ? pairs : label === 'leftHalt' || label === 'rightHalt' ? (nonempty ? [[1n,1n,1n],[1n,1n,1n],[2n,2n,1n]] : []) : label === 'inner' && !nonempty ? [] : pairs.map(([v,a])=>[v,a,nonempty && (label==='inner'||label==='nonlex'||a===1n) ? 1n : null]);
    for (let pass = 0; pass < 2; pass++) {
      if(pass) statement.reset();
      starts = 0;
      const rows = [];
      let rc;
      while((rc=await statement.step()) === 'row') rows.push(tables.map((_,i)=>statement.column(i)));
      assert.equal(rc,'done');
      if(label==='nonlex') assert.deepEqual(rows.sort(),expected.sort());
      else assert.deepEqual(rows,expected);
      if((label==='inner'||label==='nonlex') && !nonempty) assert.equal(starts,0);
      else assert.ok(starts>0);
    }
  });
}
