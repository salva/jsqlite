import assert from 'node:assert/strict';
import test from 'node:test';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture} from './public-api-adapter.mjs';

// SQLite 3.53.4 prepare_v2/step/reset on the subquery images in each encoding.
const bounded='SELECT a FROM (SELECT a FROM t1 LIMIT 2)';
const tail=' UNION ALL SELECT 20 ORDER BY 1';
const witness=bounded+' WHERE a>?1'+tail;
const joined='FROM t1 x JOIN t1 y ON y.a=x.a WHERE x.a<?1';
const retainedJoin=`(SELECT x.a AS a ${joined}${tail}) d`;
const origin=['a','INTEGER','main','t1','a'];
const transient=['a',null,null,null,null];
const metadataFields=['name','declaredType','database','table','origin'];
const replay=[[[0],[1],true],[[0],[1,3,20]],[[1],[3,20]],[[100],[20]]];
const joinedReplay=[[[5],[1],true],[[0],[20]],[[100],[1,3,5,7,20]],[[5],[1,3,20]]];
const cases=[
  ['joined Output',`SELECT x.a AS a ${joined}${tail}`,origin,joinedReplay],
  ['joined coroutine, direct',`SELECT d.a FROM ${retainedJoin}`,transient,joinedReplay],
  ['joined coroutine, renamed',`SELECT d.a AS v FROM ${retainedJoin}`,['v',null,null,null,null],joinedReplay],
  ['outer expression',`SELECT d.a+0 AS a FROM ${retainedJoin}`,transient,joinedReplay],
  ['computed inner arm',`SELECT d.a FROM (SELECT x.a+0 AS a ${joined}${tail}) d`,transient,joinedReplay],
  ['direct physical',`SELECT x.a AS a ${joined}`,origin,[[[5],[1,3]]]],
  ['retained physical',`SELECT d.a FROM (${bounded}) d`,origin,[[[],[1,3]]]],
  ['different terminal origin',`SELECT d.a AS v FROM (SELECT x.a AS a ${joined} UNION ALL SELECT x FROM t2 ORDER BY 1) d`,['v','INTEGER','main','t2','x'],[[[0],[1,1,3,9]]]],
  ['Output',witness,origin,replay],
  ['enclosing reader',`SELECT d.a FROM (${witness}) d`,transient,replay],
  ['right retained arm','SELECT 20 AS a UNION ALL '+bounded+' WHERE a>?1 ORDER BY 1',transient,replay],
  ['inner bounds','SELECT a FROM (SELECT a FROM t1 ORDER BY a DESC LIMIT ?2 OFFSET ?3) WHERE a>?1'+tail,origin,
    [[[0,2,1],[3],true],[[0,2,1],[3,5,20]],[[0,0,1],[20]],[[0,-1,1],[1,3,5,20]],[[0,2,100],[20]]]],
  ['empty sorter','SELECT a FROM (SELECT a FROM t1 LIMIT 0) WHERE a>?1 UNION ALL SELECT 20 WHERE 0 ORDER BY 1',origin,[[[0],[]]]],
  ['compound drain bounds',witness+' LIMIT ?2 OFFSET ?3',origin,
    [[[0,2,1],[3],true],[[0,2,1],[3,20]],[[0,0,1],[]],[[0,-1,1],[3,20]],[[0,2,100],[]]]],
  ['retained merge',bounded+tail,origin,[[[],[1,3,20]]]],
  ['physical merge','SELECT a FROM t1 WHERE a>?1'+tail,origin,[[[0],[1,3,5,7,20]]]],
  ['ordinary retained filter',bounded+' WHERE a>?1',origin,[[[0],[1,3]],[[100],[]]]],
  ['child LIMIT type error','SELECT a FROM (SELECT a FROM t1 LIMIT ?2) WHERE a>?1'+tail,origin,
    [[[0,'oops'],[],false,20],[[0,2],[1,3,20]]]],
];

for(const enc of ['utf8','utf16le','utf16be'])test(`retained ordered ALL destinations and lifecycle (${enc})`,async()=>{
  const bridge=await startFixtureServer(new URL('../fixtures',import.meta.url).pathname);
  let db;
  try{
    db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${enc}`));
    assert.throws(()=>db.prepare(`SELECT d.missing+0 FROM ${retainedJoin}`),
      {code:1,extendedCode:1,message:'no such column: d.missing'});
    for(const [name,sql,metadata,cycles] of cases){
      const s=db.prepare(sql).statement;
      try{
        assert.equal(s.columnCount,1,name);
        assert.deepEqual(metadataFields.map(key=>s.columnMetadata(0)[key]),metadata,name);
        for(const [bindings,expected,early,errorCode] of cycles){
          bindings.forEach((value,i)=>s.bind(i+1,typeof value==='number'?BigInt(value):value));
          if(errorCode){
            const error={code:errorCode,extendedCode:errorCode,message:'datatype mismatch'};
            await assert.rejects(()=>s.step(),error,name);
            assert.throws(()=>s.reset(),error,name);
            continue;
          }
          const rows=[];
          let state;
          while((state=await s.step())==='row'){
            rows.push([s.columnType(0),s.column(0)]);
            if(early)break;
          }
          assert.equal(state,early?'row':'done',name);
          assert.deepEqual(rows,expected.map(v=>['integer',BigInt(v)]),name);
          s.reset();
        }
      }finally{s.finalize();}
    }
  }finally{
    db?.closeDeferred();
    await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));
  }
});
