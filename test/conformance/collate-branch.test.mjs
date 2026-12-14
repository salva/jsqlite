import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {compileScalarSelect} from '../../src/internal/vdbe.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';

// Pinned native controls on the same fixtures, not canonical test credit.
const overflow='abs(-9223372036854775808)';
const rowOverflow='abs(-9223372036854775808+(id-id))';
const and=`?1 AND ${overflow}`;
const wrapped=`((${and}) COLLATE binary)`;
const fails=e=>e.code===1&&e.extendedCode===1&&e.message==='integer overflow';
const moduleChild='(SELECT abs(-9223372036854775808+(j.value-j.value)))';
const compoundJoin='SELECT 7 AS x FROM (SELECT id FROM o UNION ALL SELECT id FROM o) d JOIN o b ON';
const compoundRowError='abs(-9223372036854775808+(d.id-d.id))';
const compoundBound=`((SELECT ${overflow}) AND d.id<?1)`;
const cases=[
 ...[`${compoundRowError} AND d.id<?1`,compoundBound].flatMap((predicate,index)=>[
  [`compound arm bound ${index} raw`,`${compoundJoin} (${predicate})`,0n,'done'],
  [`compound arm bound ${index} wrapped`,`${compoundJoin} ((${predicate}) COLLATE binary)`,0n,'done'],
 ]),
 ['compound arm bound numeric text',`${compoundJoin} ${compoundBound}`,'0','done'],
 ['compound arm bound fractional real',`${compoundJoin} ${compoundBound}`,0.5,'done'],
 ['compound arm bound NULL',`${compoundJoin} ${compoundBound}`,null,'done'],
 ['compound arm bound reached SELECT',`${compoundJoin} ${compoundBound}`,1.5,'error'],
 ['compound arm bound nonnumeric text',`${compoundJoin} ${compoundBound}`,'not numeric','error'],
 ['compound arm bound commuted inclusive',`${compoundJoin} ((SELECT ${overflow}) AND ?1>=d.id)`,1n,'error'],
 ['compound LIMIT fences arm bounds',`SELECT 7 AS x FROM (SELECT id FROM o UNION ALL SELECT id FROM o LIMIT 1) d JOIN o b ON ${compoundBound}`,0n,'error'],
 ['compound arm bound keeps accepted rows',`${compoundJoin} (1 AND d.id<?1) LIMIT 1`,2n,7n],
 // I-C92 source order is deliberate: the rejecting guard is written second.
 ['mixed WHERE correlated term follows ready guard',`SELECT 7 AS x FROM o JOIN json_each('[0]') j ON o.id=1 WHERE ((${moduleChild} AND j.value<?1) COLLATE binary)`,0n,'done'],
 ['mixed INNER ON correlated term follows ready guard',`SELECT 7 AS x FROM o JOIN json_each('[0]') j ON ((${moduleChild} AND j.value<?1) COLLATE binary) WHERE o.id=1`,0n,'done'],
 ['mixed LEFT ON rejects before marking matched',`SELECT 7 AS x FROM o LEFT JOIN json_each('[0]') j ON ((${moduleChild} AND j.value<?1) COLLATE binary) WHERE o.id=1`,0n,7n],
 ['mixed LEFT ON invariant guard still rejects a match, not its outer row',`SELECT 7 AS x FROM o LEFT JOIN json_each('[0]') j ON ((${moduleChild} AND ?1) COLLATE binary) WHERE o.id=1`,0n,7n],
 ['mixed LEFT ON empty module reaches null extension without testing ON',`SELECT 7 AS x FROM o LEFT JOIN json_each('[]') j ON ((${moduleChild} AND j.value<?1) COLLATE binary) WHERE o.id=1`,1n,7n],
 ['mixed INNER ON evaluates the correlated term when the guard passes',`SELECT 7 AS x FROM o JOIN json_each('[0]') j ON ((${moduleChild} AND j.value<?1) COLLATE binary) WHERE o.id=1`,1n,'error'],
 ['spooled INNER ON deterministic term runs before derived-ready guard',`${compoundJoin} ((d.id<?1 AND ${overflow}) COLLATE binary)`,0n,'error'],
 ['spooled INNER ON invariant guard runs before uncorrelated subquery',`${compoundJoin} (((SELECT ${overflow}) AND ?1) COLLATE binary)`,0n,'done'],
 ['linked aggregate WHERE correlated term follows rejecting guard',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE (((SELECT abs(-9223372036854775808+(d.v-d.v))) AND d.v<?1) COLLATE binary)) AS x`,0n,null],
 ['physical fixed rowid rejects before deterministic overflow',`SELECT 7 AS x FROM o WHERE id=1 AND ((id<?1 AND ${overflow}) COLLATE binary)`,0n,'done'],
 ['physical fixed rowid rejects before uncorrelated SELECT',`SELECT 7 AS x FROM o WHERE id=1 AND (((SELECT ${overflow}) AND id<?1) COLLATE binary)`,0n,'done'],
 ['physical earlier invariant error stays reached',`SELECT 7 AS x FROM o WHERE id=1 AND ((${overflow} AND id<?1) COLLATE binary)`,0n,'error'],
 ['physical fixed rowid preserves integer affinity',`SELECT 7 AS x FROM o WHERE 1=id AND (((SELECT ${overflow}) AND id<?1) COLLATE binary)`,'0','done'],
 ['physical fixed rowid admits a reached error',`SELECT 7 AS x FROM o WHERE id=1 AND (((SELECT ${overflow}) AND id<?1) COLLATE binary)`,2n,'error'],
 ['physical COLLATE at the raw WHERE root does not supply a rowid fact',`SELECT 7 AS x FROM o WHERE (id=1 AND (((SELECT ${overflow}) AND id<?1) COLLATE binary)) COLLATE binary`,0n,'error'],
 ['physical fixed rowid rejects a NULL bound',`SELECT 7 AS x FROM o WHERE id=1 AND (((SELECT ${overflow}) AND id<?1) COLLATE binary)`,null,'done'],
 ['no-FROM WHERE retains uncorrelated term order',`SELECT 7 AS x WHERE (((SELECT ${overflow}) AND ?1) COLLATE binary)`,0n,'error'],
 ['searched CASE',`SELECT CASE WHEN ${wrapped} THEN 1 ELSE 7 END AS x`,0n,'error'],
 ['bare WHEN',`SELECT CASE WHEN ${and} THEN 1 ELSE 7 END AS x`,0n,7n],
 ['IF',`SELECT if(${wrapped},1,7) AS x`,0n,'error'],
 ['IIF',`SELECT iif(${wrapped},1,7) AS x`,null,'error'],
 ['unreached WHEN',`SELECT CASE WHEN ?1=0 THEN 7 WHEN ${wrapped} THEN 1 END AS x`,0n,7n],
 ['NOT polarity',`SELECT CASE WHEN NOT ((?1 OR ${overflow}) COLLATE binary) THEN 1 ELSE 7 END AS x`,1n,'error'],
 ['projection',`SELECT ${wrapped} AS x`,0n,'error'],
 ['bare WHERE',`SELECT 7 AS x WHERE ${and}`,0n,'done'],
 ['wrapped WHERE',`SELECT 7 AS x WHERE ${wrapped}`,0n,'done'],
 ['wrapped WHERE NULL',`SELECT 7 AS x WHERE ${wrapped}`,null,'done'],
 ['wrapped WHERE true',`SELECT 7 AS x WHERE ${wrapped}`,1n,'error'],
 ['WHERE subquery',`SELECT 7 AS x WHERE ((?1 AND (SELECT ${overflow})) COLLATE binary)`,0n,'done'],
 ['unsplit WHERE OR',`SELECT 7 AS x WHERE ((?1 OR ${overflow}) COLLATE binary)`,1n,7n],
 ['nested WHERE value boundary',`SELECT 7 AS x WHERE ${wrapped} OR ?1`,0n,'error'],
 ['linked singleton WHERE',`SELECT (SELECT 7 WHERE ${wrapped}) AS x`,0n,null],
 ['linked physical WHERE',`SELECT (SELECT 7 FROM o WHERE ((id<?1 AND ${rowOverflow}) COLLATE binary)) AS x`,0n,null],
 ['physical WHERE',`SELECT 7 AS x FROM o WHERE ((id<?1 AND ${rowOverflow}) COLLATE binary)`,0n,'done'],
 ['derived producer WHERE',`SELECT (SELECT v FROM (SELECT 1 AS v WHERE ${wrapped} LIMIT 1)) AS x`,0n,null],
 ['compound WHERE',`SELECT (SELECT 7 WHERE ${wrapped} UNION ALL SELECT 8) AS x`,0n,8n],
 ['linked derived aggregate WHERE',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE ((d.v<?1 AND abs(-9223372036854775808+(d.v-d.v))) COLLATE binary)) AS x`,0n,null],
 ['linked derived aggregate deterministic-first raw AND',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE (abs(-9223372036854775808+(d.v-d.v)) AND d.v<?1)) AS x`,0n,'error'],
 ['linked derived aggregate deterministic-first COLLATE',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE ((abs(-9223372036854775808+(d.v-d.v)) AND d.v<?1) COLLATE binary)) AS x`,0n,'error'],
 ['linked derived aggregate uncorrelated-first raw AND',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE ((SELECT ${overflow}) AND d.v<?1)) AS x`,0n,null],
 ['linked derived aggregate uncorrelated-first COLLATE',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE (((SELECT ${overflow}) AND d.v<?1) COLLATE binary)) AS x`,0n,null],
 ['linked derived aggregate uncorrelated-first NULL bound',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE (((SELECT ${overflow}) AND d.v<?1) COLLATE binary)) AS x`,null,null],
 ['linked derived aggregate uncorrelated-first reached',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE (((SELECT ${overflow}) AND d.v<?1) COLLATE binary)) AS x`,2n,'error'],
 ['linked derived aggregate uncorrelated-first empty seek',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=99) d WHERE (((SELECT ${overflow}) AND d.v<?1) COLLATE binary)) AS x`,100n,null],
 ['linked derived aggregate successful seek',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE d.v<?1) AS x`,2n,1n],
 ['linked derived aggregate WHERE reached RHS',`SELECT (SELECT sum(d.v) FROM (SELECT id AS v FROM o WHERE id=1) d WHERE ((d.v<?1 AND abs(-9223372036854775808+(d.v-d.v))) COLLATE binary)) AS x`,2n,'error'],
 ['linked derived aggregate FILTER value boundary',`SELECT (SELECT sum(d.v) FILTER (WHERE ((d.v<?1 AND abs(-9223372036854775808+(d.v-d.v))) COLLATE binary)) FROM (SELECT id AS v FROM o WHERE id=1) d) AS x`,0n,'error'],
 ['JSON WHERE',`SELECT 7 AS x FROM json_each('[0]') WHERE ((value<?1 AND abs(-9223372036854775808+(value-value))) COLLATE binary)`,0n,'done'],
 ['JSON aggregate input WHERE',`SELECT count(*) AS x FROM json_each('[0]') WHERE ((value<?1 AND abs(-9223372036854775808+(value-value))) COLLATE binary)`,0n,0n],
 ['mixed projection value',`SELECT (?1 AND abs(-9223372036854775808+(j.value-j.value))) AS x FROM o JOIN json_each('[0]') j ON o.id=1`,0n,'error'],
 ['mixed ORDER key value',`SELECT 7 AS x FROM o JOIN json_each('[0]') j ON o.id=1 ORDER BY (?1 AND abs(-9223372036854775808+(j.value-j.value)))`,0n,'error'],
 ['mixed JSON ON',`SELECT 7 AS x FROM o JOIN json_each('[0]') j ON ((j.value<?1 AND abs(-9223372036854775808+(j.value-j.value))) COLLATE binary) WHERE o.id=1`,0n,'done'],
 ['mixed JSON LEFT ON',`SELECT 7 AS x FROM o LEFT JOIN json_each('[0]') j ON ((j.value<?1 AND abs(-9223372036854775808+(j.value-j.value))) COLLATE binary) WHERE o.id=1 AND j.value IS NULL`,0n,7n],
 ['physical INNER ON',`SELECT 7 AS x FROM o a JOIN o b ON ((b.id<?1 AND abs(-9223372036854775808+(b.id-b.id))) COLLATE binary) WHERE a.id=1 AND b.id=1`,0n,'done'],
 ['spooled INNER ON',`SELECT 7 AS x FROM (SELECT id FROM o UNION ALL SELECT id FROM o) d JOIN o b ON (((b.id-b.id)<?1 AND abs(-9223372036854775808+(b.id-b.id))) COLLATE binary)`,0n,'done'],
 ['physical WHEN',`SELECT CASE WHEN ((id<?1 AND ${rowOverflow}) COLLATE binary) THEN 1 ELSE 7 END AS x FROM o WHERE id=1`,0n,'error'],
 ['direct target',`SELECT CAST((coalesce(?1,${overflow})) COLLATE binary AS INTEGER) AS x`,7n,7n],
];

for(const [encoding,header] of [['utf8',1],['utf16le',2],['utf16be',3]]){
 test(`${encoding}: COLLATE value boundaries and WHERE conjuncts`,async t=>{
  const bytes=readFileSync(new URL(`../fixtures/or-rowid/${encoding}.db`,import.meta.url));
  assert.equal(bytes.readUInt32BE(56),header);
  const fetch=globalThis.fetch;globalThis.fetch=async()=>new Response(bytes);
  let db;try{db=await open('https://fixture.invalid/collate-branch.db');}finally{globalThis.fetch=fetch;}
  try{
   for(const [name,sql,binding,want] of cases)await t.test(name,async()=>{
    const {statement:s}=db.prepare(sql);
    try{
     assert.deepEqual(s.columnMetadata(0),{name:'x',declaredType:null,database:null,table:null,origin:null});
     s.bind(1,binding);
     for(let cycle=0;cycle<2;cycle++){
      if(want==='error'){
       await assert.rejects(s.step(),fails);
       assert.throws(()=>s.reset(),fails);
      }else{
       if(want!=='done'){
        assert.equal(await s.step(),'row');
        assert.deepEqual([s.columnType(0),s.column(0)],[want===null?'null':'integer',want]);
       }
       assert.equal(await s.step(),'done');s.reset();
      }
     }
    }finally{s.finalize();}
   });
  }finally{db.close();}
 });
}

function compileFixtureProgram(sql){
 const storage=ImmutableStorage.open(readFileSync('test/fixtures/or-rowid/utf8.db'));
 const db=btreeFromStorage(storage);
 return compileSelect(parseSql(sql).statement,loadSchemaGraph({[storageOwner]:storage}),db,db.encoding,100,10_000_000,1_000_000_000,{maxEntries:100,maxBytes:1_000_000,maxKeyBytes:1_000_000},false).ops;
}

test('fixed rowid comparison rejects before positioning without removing the rowid seek',()=>{
 const ops=compileFixtureProgram(cases.find(([name])=>name==='physical fixed rowid rejects before uncorrelated SELECT')[1]);
 const affinity=ops.findIndex(op=>op.code==='Affinity'&&op.affinity==='integer');
 const comparison=ops.findIndex(op=>op.code==='Binary'&&op.op==='<'&&op.affinity==='integer');
 const reject=comparison+1;
 const open=ops.findIndex(op=>op.code==='OpenRead');
 const seek=ops.findIndex(op=>op.code==='SeekRowid');
 const fn=ops.findIndex(op=>op.code==='Function');
 assert(affinity>=0&&comparison>affinity&&open>reject&&seek>open&&fn>seek);
 assert.equal(ops[reject].code,'IfNot');
 assert.equal(ops[ops[reject].p2].code,'Halt');
});

for (const name of ['linked derived aggregate WHERE','linked aggregate WHERE correlated term follows rejecting guard','linked derived aggregate uncorrelated-first raw AND','linked derived aggregate uncorrelated-first COLLATE']){
 test(`${name}: fixed guard precedes input and rejects to aggregate finalization`,()=>{
  const ops=compileFixtureProgram(cases.find(([label])=>label===name)[1]);
  const cmp=ops.findIndex(op=>op.code==='Binary'&&op.op==='<'&&op.affinity==='integer');
  const open=ops.findIndex(op=>op.code==='OpenRead');
  const seek=ops.findIndex(op=>op.code==='SeekRowid');
  const fn=ops.findIndex(op=>op.code==='Function');
  const step=ops.findIndex(op=>op.code==='AggStep');
  assert(cmp>=0&&open>cmp+1&&seek>open&&fn>cmp+1&&step>Math.max(fn,seek));
  // Deterministic fixed arguments can make the call a pre-input term;
  // an attached SELECT remains positioned, even if uncorrelated.
  assert(name==='linked derived aggregate WHERE'?fn<open:fn>seek);
  const reject=ops[cmp+1];
  assert.equal(reject.code,'IfNot');
  const exit=ops[reject.p2];
  assert.equal(exit.code,'Goto');
  assert(exit.p2>step);
  assert.equal(ops[exit.p2].code,'ScanCursorClose');
  assert.equal(ops[exit.p2+1].code,'AggFinal');
  assert.equal(ops[seek].p2,exit.p2);
 });
}

test('compound-derived INNER ON separates invariant and positioned reject edges',()=>{
 const invariant=compileFixtureProgram(cases.find(([name])=>name.includes('deterministic term runs before'))[1]);
 const fill=invariant.findIndex(op=>op.code==='SorterOpen');
 const fn=invariant.findIndex(op=>op.code==='Function');
 const reject=invariant.findIndex((op,i)=>i>fn&&op.code==='IfNot');
 assert(fn>=0&&reject>fn&&reject<fill);
 assert.equal(invariant[invariant[reject].p2].code,'Halt');

 const positioned=compileFixtureProgram(`${compoundJoin} ((d.id<?1 AND (SELECT ${overflow})) COLLATE binary)`);
 const data=positioned.findIndex(op=>op.code==='SorterData');
 const guard=positioned.findIndex((op,i)=>i>data&&op.code==='IfNot');
 const subroutine=positioned.findIndex((op,i)=>i>data&&op.code==='Function');
 const secondRewind=positioned.findIndex((op,i)=>i>data&&op.code==='Rewind');
 assert(data>=0&&data<guard&&guard<subroutine&&subroutine<secondRewind);
 assert.equal(positioned[positioned[guard].p2].code,'SorterNext');
});

test('compound rowid end exhausts each arm before delivery; ON stays on the consumer',()=>{
 const ops=compileFixtureProgram(`${compoundJoin} (${compoundBound} COLLATE binary)`);
 const sort=ops.findIndex(op=>op.code==='SorterSort');
 const ends=ops.flatMap((op,i)=>i<sort&&op.code==='Binary'&&op.op==='<'&&op.affinity==='integer'?[i]:[]);
 assert.equal(ends.length,2);
 for(const [arm,cmp] of ends.entries()){
  const reject=ops[cmp+1];
  const rewind=ops.findLastIndex((op,i)=>i<cmp&&op.code==='Rewind');
  const key=ops.findIndex((op,i)=>i>rewind&&op.code==='Variable');
  const next=ops.findIndex((op,i)=>i>cmp&&op.code==='Next');
  assert(rewind>=0&&key>rewind&&key<ops[next].p2&&ops[next].p2<cmp);
  assert.equal(ops[ops[next].p2].code,'Rowid');
  assert.equal(reject.code,'IfNot');
  assert(next>cmp+1&&reject.p2===next+1);
  assert.equal(ops[reject.p2].code,arm===0?'OpenRead':'SorterSort');
 }
 assert(ops.slice(sort).some(op=>op.code==='Binary'&&op.op==='<'));
 assert(ops.findIndex(op=>op.code==='Function')>sort);
});

test('materialized derived ON rejects to the physical row advance',()=>{
 const sql=cases.find(([name])=>name==='spooled INNER ON')[1];
 const ops=compileFixtureProgram(sql);
 const data=ops.findIndex(op=>op.code==='SorterData');
 const fn=ops.findIndex(op=>op.code==='Function');
 const rejects=ops.map((op,i)=>[op,i]).filter(([op,i])=>i>data&&op.code==='IfNot');
 assert(data>=0&&rejects.length===2);
 assert(rejects[0][1]<fn&&fn<rejects[1][1]);
 assert.equal(rejects[0][0].p2,rejects[1][0].p2);
 assert.equal(ops[rejects[0][0].p2].code,'Next');
});

test('singleton WHERE owns separate rejection branches; CASE tests a value',()=>{
 const compile=sql=>compileScalarSelect(parseSql(sql).statement,'utf8').ops;
 const where=compile(`SELECT 7 AS x WHERE ${wrapped}`);
 const fn=where.findIndex(op=>op.code==='Function');
 const rejects=where.filter(op=>op.code==='IfNot');
 assert.equal(rejects.length,2);
 assert(where.indexOf(rejects[0])<fn&&fn<where.indexOf(rejects[1]));
 assert.equal(rejects[0].p2,rejects[1].p2);
 assert.equal(where[rejects[0].p2].code,'Halt');
 assert(!where.some(op=>op.code==='ShortCircuit'||op.code==='Boolean'));
 const searched=compile(`SELECT CASE WHEN ${wrapped} THEN 1 ELSE 7 END AS x`);
 const call=searched.findIndex(op=>op.code==='Function');
 const boolean=searched.findIndex(op=>op.code==='Boolean');
 const branch=searched.findIndex(op=>op.code==='IfNot');
 assert(call>=0&&call<boolean&&boolean<branch);
 assert.equal(searched[boolean].p3,searched[branch].p1);
 assert(!searched.some(op=>op.code==='ShortCircuit'));
});
