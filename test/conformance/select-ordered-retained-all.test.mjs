import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {lowerOrdinaryCtes} from '../../src/internal/cte.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {resolveExpressionSelect} from '../../src/internal/resolve.ts';
import {compileSelect} from '../../src/internal/select-compiler.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {startFixtureServer} from './fixture-server.mjs';
import {openFixture,privateAccounting} from './public-api-adapter.mjs';

// SQLite 3.53.4 prepare_v2/step/reset on the subquery images in each encoding.
const bounded='SELECT a FROM (SELECT a FROM t1 LIMIT 2)';
const tail=' UNION ALL SELECT 20 ORDER BY 1';
const witness=bounded+' WHERE a>?1'+tail;
const reverse='SELECT 20 AS a UNION ALL '+bounded+' WHERE a>?1 ORDER BY 1';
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
  ['right retained arm',reverse,transient,replay],
  ['right drain',reverse.replace('20 AS','0 AS'),transient,[[[0],[0,1,3]],[[100],[0]]]],
  ['ties, A first',witness.replace('SELECT 20','SELECT 3'),origin,[[[0],[1,3,3]],[[2],[3,3]]]],
  ['empty scalar arm',witness.replace('SELECT 20','SELECT 20 WHERE 0'),origin,[[[0],[1,3]],[[100],[]]]],
  ['reverse bounds',reverse+' LIMIT 1 OFFSET 1',transient,[[[0],[3]],[[2],[20]],[[100],[]]]],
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
    // Rows alone pass with the old single global sorter. Observe dispatched
    // operations on the actual filtered arm, including before first suspension.
    for(const sql of [witness,reverse]){
      const s=db.prepare(sql).statement;
      try{
        s.bind(1,0n);
        assert.equal(await s.step(),'row');
        assert.equal(s.column(0),1n);
        const {executedOps:reached,sorterRows}=privateAccounting(s);
        for(const op of ['OpenRead','Yield','SorterInsert','SorterSort','CompareJump']){
          assert.ok(reached.includes(op),`before first row: ${op}`);
        }
        assert.equal(sorterRows,2); // The singleton other arm must not insert.
        assert.ok(reached.includes('ScanCursorClose')); // Retained child finished before publication.
        for(const [options,message] of [[{signal:AbortSignal.abort()},/execution was cancelled/],
          [{maxWorkUnits:1},/exceeds maxWorkUnits/]]){
          await assert.rejects(()=>s.step(options),message);
          assert.equal(privateAccounting(s).openCursors,0);
          assert.throws(()=>s.reset(),message);
          s.bind(1,0n);
          assert.equal(await s.step(),'row');
        }
        s.reset();
        s.bind(1,100n);
        assert.equal(await s.step(),'row');
        assert.equal(s.column(0),20n);
        assert.equal(await s.step(),'done');
      }finally{s.finalize();}
    }
    // Equal numeric keys with distinguishable payloads prove A wins ties.
    for(const [sql,expect] of [[witness.replace('SELECT 20','SELECT 3.0'),[1n,3n,3]],
      [reverse.replace('20 AS','3.0 AS'),[1n,3,3n]]]){
      const s=db.prepare(sql).statement;
      try{
        s.bind(1,0n);
        for(const value of expect){assert.equal(await s.step(),'row');assert.equal(s.column(0),value);}
        assert.equal(await s.step(),'done');
      }finally{s.finalize();}
    }
    // Observe release before the enclosing compound publishes its own tail.
    // The same integer overflow is immediate in a demanded merge arm, but
    // deferred in the sequential outer UNION ALL tail.
    const overflow='abs(-9223372036854775808)';
    const err={code:1,extendedCode:1,message:'integer overflow'};
    const deferred=`SELECT d.a FROM (${witness}) d UNION ALL SELECT ${overflow}`;
    for(const [sql,rows,throws] of [
      [witness.replace('SELECT 20',`SELECT ${overflow}`),[],true],
      [reverse.replace('20 AS',`${overflow} AS`),[],true],
      [witness.replace('SELECT 20',`SELECT ${overflow}`)+' LIMIT 0',[],false],
      [`SELECT d.a FROM (${witness} LIMIT 1 OFFSET 1) d UNION ALL SELECT 99`,[3n,99n],false],
      [deferred,[1n,3n,20n],true],
    ]){
      const s=db.prepare(sql).statement;
      try{
        s.bind(1,0n);
        for(const row of rows){assert.equal(await s.step(),'row');assert.equal(s.column(0),row);}
        if(rows.at(-1)===99n){
          assert.equal(privateAccounting(s).openCursors,0);
          assert.ok(privateAccounting(s).executedOps.includes('PrivateCursorClose'));
        }
        if(throws){await assert.rejects(()=>s.step(),err);assert.throws(()=>s.reset(),err);}
        else{
          assert.equal(await s.step(),'done');
          if(!rows.length)assert.ok(!privateAccounting(s).executedOps.includes('OpenRead'));
          s.reset();
        }
      }finally{s.finalize();}
    }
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

const fixtureRoot=new URL('../fixtures/',import.meta.url);
const generation=JSON.parse(readFileSync(new URL('CURRENT.json',fixtureRoot))).generationId;
const filtered=`${bounded} WHERE a>?1`;
const physical='SELECT x AS a FROM t2';
const physicalOrigin=['a','INTEGER','main','t2','x'];
const ordered=(a,b,bounds='LIMIT 1 OFFSET 1')=>`${a} UNION ALL ${b} ORDER BY 1 ${bounds}`;

for(const enc of ['utf8','utf16le','utf16be'])test(`retained ordered ALL arm capacities (${enc})`,async()=>{
  const bytes=readFileSync(new URL(`generations/${generation}/generated/subquery-${enc}.db`,fixtureRoot));
  const storage=ImmutableStorage.open(bytes),database=btreeFromStorage(storage);
  const schema=loadSchemaGraph({[storageOwner]:storage});
  const bridge=await startFixtureServer(fixtureRoot.pathname);
  const connections=[];
  try{
    const open=async maxPrivateEntries=>{
      const db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${enc}`),
        {limits:{maxPrivateEntries}});
      connections.push(db);
      return db;
    };
    const one=await open(1),two=await open(2),three=await open(3);
    const replay=async(db,sql,metadata,cycles,ops)=>{
      const s=db.prepare(sql).statement;
      try{
        if(metadata)assert.deepEqual(metadataFields.map(field=>s.columnMetadata(0)[field]),metadata,sql);
        for(const [bind,expected] of cycles){
          s.bind(1,BigInt(bind));
          const rows=[];
          while(await s.step()==='row'){
            rows.push([s.columnType(0),s.column(0)]);
            if(bind===0)assert.ok(privateAccounting(s).executedOps.includes('CompareJump'),sql);
          }
          assert.deepEqual(rows,expected.map(value=>['integer',BigInt(value)]),sql);
          for(const op of ops)assert.ok(privateAccounting(s).executedOps.includes(op),`${sql}: ${op}`);
          assert.equal(privateAccounting(s).openCursors,0,sql);
          s.reset();
        }
      }finally{s.finalize();}
    };
    // Pinned SQLite 3.53.4 on these exact images: typed rows, DONE, reset,
    // and five metadata fields. The host entry budgets are TS-only controls.
    await replay(one,ordered(filtered,'SELECT x FROM t2','LIMIT 1'),origin,[[100,[1]]],['SorterInsert']);
    const cases=[
      [ordered(filtered,physical),origin,1,two,[]],
      [ordered(physical,filtered),physicalOrigin,1,two,[]],
      [ordered(filtered,"SELECT value AS a FROM json_each('[4,3,2,1]')"),origin,2,two,['JsonTableClose']],
      [ordered(filtered,"SELECT cid AS a FROM pragma_table_info('t1')"),origin,1,two,['MetadataClose']],
      [ordered('SELECT x.x AS a FROM t2 x JOIN t2 y ON x.rowid=y.rowid',filtered),physicalOrigin,1,two,[]],
      // DISTINCT needs three ephemeral entries independently of the two-row sorter.
      [ordered(filtered,'SELECT DISTINCT x AS a FROM t2'),origin,3,three,['Found']],
    ];
    for(const [sql,metadata,emptyRetained,db,ops] of cases){
      const program=compileSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,database,database.encoding,
        100,1e7,1e9,{maxEntries:100,maxBytes:1e6,maxKeyBytes:1e6},false);
      const stores=program.ops.filter(op=>op.code==='SorterInsert');
      assert.equal(stores.length,2,sql);
      const capacity=program.ops.find(op=>op.code==='OffsetLimit').p2;
      assert.notEqual(stores[0].p1,stores[1].p1,sql);
      const capacities=stores.map(store=>{
        if(store.admittedSlot===undefined)return store.topN;
        const admit=program.ops.find(op=>op.code==='SorterAdmit'&&op.p1===store.p1&&op.slot===store.admittedSlot);
        assert.ok(admit,`${sql}: the store must use admission from its own cursor`);
        return admit.capacity;
      });
      assert.notEqual(capacities[0],capacities[1],sql);
      for(const localCapacity of capacities){
        // Both stores trace to LIMIT+OFFSET, via the merge's capacity copy.
        const local=program.ops.find(op=>op.code==='Copy'&&op.p2===localCapacity);
        assert.ok(local,`${sql}: sorter must receive its own capacity register`);
        assert.ok(program.ops.some(op=>op.code==='Copy'&&op.p1===capacity&&op.p2===local.p1),sql);
      }
      await replay(db,sql,metadata,[[0,[1]],[100,[emptyRetained]],[0,[1]]],['SorterInsert',...ops]);
    }
    const sql=ordered(filtered,physical);
    for(const [db,statement,message] of [
      [one,sql,'sorter exceeds entry limit'],
      [two,cases.at(-1)[0],'ephemeral index exceeds entry limit'],
    ]){
      const s=db.prepare(statement).statement;
      try{
        s.bind(1,100n);
        const error={kind:'limit',message};
        await assert.rejects(()=>s.step(),error);
        assert.throws(()=>s.reset(),error);
      }finally{s.finalize();}
    }
    const s=two.prepare(`SELECT d.a FROM (${sql}) d UNION ALL SELECT 99`).statement;
    try{
      s.bind(1,0n);
      assert.equal(await s.step(),'row');
      assert.equal(s.column(0),1n);
      assert.equal(await s.step(),'row');
      assert.equal(s.column(0),99n);
      assert.equal(privateAccounting(s).openCursors,0);
      assert.ok(privateAccounting(s).executedOps.includes('PrivateCursorClose'));
      assert.equal(await s.step(),'done');
      s.reset();
    }finally{s.finalize();}
  }finally{
    for(const db of connections)db.closeDeferred();
    await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));
  }
});

// SQLite 3.53.4: bare RHS VALUES cannot carry the compound ORDER BY.
// A SELECT over VALUES is the executable reverse, with different provenance.
for(const enc of ['utf8','utf16le','utf16be'])test(`positioned ordered ALL with VALUES (${enc})`,async()=>{
  const bridge=await startFixtureServer(fixtureRoot.pathname);
  let db,unbounded;
  const valueName=['column1',null,null,null,null];
  const wrapped=(values,predicate='')=>`SELECT column1 FROM (${values})${predicate}`;
  const three='VALUES(30),(20),(10)', two='VALUES(10),(20)';
  const bad='VALUES(10),(abs(-9223372036854775808))';
  const ints=(...xs)=>xs.map(x=>['integer',BigInt(x)]);
  try{
    db=await openFixture(new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${enc}`),{limits:{maxPrivateEntries:2}});
    const unboundedRequest=new Request(`http://127.0.0.1:${bridge.port}/fixture/${bridge.token}/subquery-${enc}`);
    unbounded=await openFixture(unboundedRequest);
    const verify=async(sql,metadata,cycles,check=()=>{},connection=db)=>{
      const s=connection.prepare(sql).statement;
      try{
        assert.deepEqual(metadataFields.map(k=>s.columnMetadata(0)[k]),metadata,sql);
        for(const [binding,expected] of cycles){
          s.bind(1,BigInt(binding));
          const rows=[];
          while(await s.step()==='row'){
            rows.push([s.columnType(0),s.column(0)]);
            check(privateAccounting(s),binding,rows.length);
          }
          assert.deepEqual(rows,expected,sql);
          assert.equal(await s.reset(),undefined);
        }
      }finally{s.finalize();}
    };
    assert.throws(()=>db.prepare(ordered(filtered,two,'')),{kind:'sqlite',code:1,extendedCode:1,message:'near "ORDER": syntax error'});
    for(const [sql,m] of [[ordered(three,filtered),valueName],[ordered(filtered,wrapped(three)),origin]]){
      await verify(sql,m,[[0,ints(3)],[100,ints(20)],[0,ints(3)]],(a,binding)=>{
        assert.equal(a.highwaterEntries,2); // per-store max, not number of attempts
        assert.equal(a.sorterRows,binding===0?5:3);
        for(const op of ['OpenRead','Yield','SorterInsert','SorterSort','SorterData'])assert.ok(a.executedOps.includes(op),op);
        assert.equal(a.executedOps.includes('CompareJump'),binding===0);
      });
    }
    for(const name of ['column1','a']){
      await verify(ordered(two,filtered,'').replace('ORDER BY 1',`ORDER BY ${name}`),valueName,[[0,ints(1,3,10,20)]]);
    }
    assert.throws(()=>db.prepare(ordered('VALUES(10)',filtered,'').replace('ORDER BY 1','ORDER BY column1')),
      {kind:'sqlite',code:1,extendedCode:1,message:'1st ORDER BY term does not match any column in the result set'});
    const tie='VALUES(3.0),(20)';
    await verify(ordered(tie,filtered,''),valueName,[[0,[...ints(1),['real',3],...ints(3,20)]]]);
    await verify(ordered(filtered,wrapped(tie),''),origin,[[0,[...ints(1,3),['real',3],...ints(20)]]]);
    const empty=wrapped(two,' WHERE column1<0');
    await verify(ordered(empty,filtered,''),valueName,[[0,ints(1,3)],[100,[]],[0,ints(1,3)]]);
    await verify(ordered(filtered,empty,''),origin,[[0,ints(1,3)],[100,[]],[0,ints(1,3)]]);
    await verify(ordered(two,filtered.replace('SELECT a','SELECT DISTINCT a'),''),valueName,[[0,ints(1,3,10,20)]]);
    const exposed=['column1','INTEGER','main','t1','a'];
    const retained=values=>`SELECT d.column1 FROM (${ordered(values,filtered,'').trimEnd()}) d`;
    const bytes=readFileSync(new URL(`generations/${generation}/generated/subquery-${enc}.db`,fixtureRoot));
    const schema=loadSchemaGraph({[storageOwner]:ImmutableStorage.open(bytes)});
    const verifyExposure=async(values,literal,affinity,rows)=>{
      const sql=`${retained(values)} WHERE d.column1=${literal}`;
      const resolved=resolveExpressionSelect(lowerOrdinaryCtes(parseSql(sql).statement),schema,0);
      assert.equal(resolved.sources[0].table.columns[0].affinity,affinity,sql);
      assert.deepEqual(metadataFields.map(k=>resolved.result[0].descriptor[k]),exposed,sql);
      await verify(sql,exposed,[[0,rows],[100,[]],[0,rows]],undefined,unbounded);
    };
    // Pinned native: generated column BLOB does not coerce '3'; raw single
    // VALUES has NONE, so the later INTEGER arm can supply affinity.
    await verifyExposure(two,"'3'",'blob',[]);
    await verifyExposure(two,'3','blob',ints(3));
    await verifyExposure('VALUES(10)',"'3'",'integer',ints(3));
    // The linked fallback EList participates in the datatype decision, even
    // when it has no affinity. A coroutine span uses its seed, not its payload.
    await verifyExposure('VALUES(10),((SELECT 20))',"'3'",'blob',[]);
    await verifyExposure('VALUES(10),(20),((SELECT 30))',"'3'",'blob',[]);
    const reverseRetained=`SELECT d.a FROM (${ordered(filtered,wrapped(two),'')}) d WHERE d.a=`;
    await verify(`${reverseRetained}'3'`,['a',null,null,null,null],[[0,[]],[100,[]],[0,[]]],undefined,unbounded);
    await verify(`${reverseRetained}3`,['a',null,null,null,null],[[0,ints(3)],[100,[]],[0,ints(3)]],undefined,unbounded);
    const continuation=`SELECT d.column1 FROM (${ordered(two,filtered)}) d UNION ALL SELECT 99`;
    await verify(continuation,['column1','INTEGER','main','t1','a'],[[0,ints(3,99)],[100,ints(20,99)],[0,ints(3,99)]],(a,_b,n)=>{
      if(n===2){assert.equal(a.openCursors,0);assert.equal(a.ownedBytes,0);}
    });
    for(const [expression,child] of [['d.column1+0',ordered(two,filtered)],['d.a+0',ordered(filtered,wrapped(two))]]){
      await verify(`SELECT ${expression} FROM (${child}) d UNION ALL SELECT 99`,[expression,null,null,null,null],[[0,ints(3,99)],[100,ints(20,99)],[0,ints(3,99)]],(a,b,n)=>{
        assert.equal(a.executedOps.includes('CompareJump'),b===0);
        if(n===2){assert.equal(a.openCursors,0);assert.equal(a.ownedBytes,0);}
      });
    }
    const deferred=db.prepare(`SELECT 99 UNION ALL SELECT d.column1+0 FROM (${ordered(bad,filtered,'')}) d`).statement;
    try{
      for(const b of [0,100,0]){
        deferred.bind(1,BigInt(b));
        assert.equal(await deferred.step(),'row');
        assert.equal(deferred.column(0),99n);
        assert.ok(!privateAccounting(deferred).executedOps.includes('SorterInsert'));
        await assert.rejects(deferred.step(),{kind:'sqlite',code:1,extendedCode:1,message:'integer overflow'});
        assert.throws(()=>deferred.reset(),{kind:'sqlite',code:1,extendedCode:1});
      }
    }finally{deferred.finalize();}
    const s=db.prepare(ordered(bad,filtered,'LIMIT 1')).statement;
    try{
      for(const b of [0,100,0]){
        s.bind(1,BigInt(b));
        await assert.rejects(s.step(),{kind:'sqlite',code:1,extendedCode:1,message:'integer overflow'});
        assert.ok(!privateAccounting(s).executedOps.includes('OpenRead'));
        assert.throws(()=>s.reset(),{kind:'sqlite',code:1,extendedCode:1});
      }
    }finally{s.finalize();}
    await verify(ordered(bad,filtered,'LIMIT 0'),valueName,[[0,[]],[100,[]]]);
    await verify(`SELECT d.column1 FROM (${ordered(bad,filtered,'')}) d LIMIT 0`,['column1','INTEGER','main','t1','a'],[[0,[]]]);
  }finally{
    unbounded?.closeDeferred();
    db?.closeDeferred();
    await new Promise((resolve,reject)=>bridge.server.close(e=>e?reject(e):resolve()));
  }
});
