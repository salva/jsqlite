import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase,btreeFromConnection} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {planWhere} from '../../src/internal/where-plan.ts';
import {ImmutableStorage} from '../../src/internal/storage.ts';

const fixture=name=>readFileSync(new URL('../fixtures/'+name,import.meta.url));
const cases=JSON.parse(fixture('wr-selected-readers/cases.json'));
const native=JSON.parse(fixture('wr-selected-readers/native.json'));
const depVOp=op=>op.code==='OpenIndex'&&op.physical.index.name==='dep_v';
const column=(op,cursor,slot)=>op.code==='Column'&&op.p3===cursor&&op.p1===slot;

function checkCase5(ops,name){
  const mixed=name==='case5_left_mixed_generated_order';
  const left=name.startsWith('case5_left_');
  const pkOnly=name==='case5_common_pk_only';
  const childOpens=ops.filter(depVOp);
  assert.equal(childOpens.length,mixed?1:2);
  const secondary=childOpens[0].p2;
  const primary=ops.find(op=>op.code==='OpenIndex'&&op.physical.index.origin==='primary-key'&&op.physical.index.table.name==='dep').p2;
  assert.notEqual(secondary,primary);
  const calls=ops.filter(op=>op.code==='Gosub');
  assert.equal(calls.length,2);
  assert.equal(calls[0].p2,calls[1].p2);
  const entry=calls[0].p2;
  const bodyEnd=ops.findIndex((op,i)=>i>=entry&&op.code==='Return'&&op.p1===calls[0].p1);
  assert.ok(bodyEnd>entry);
  const body=ops.slice(entry,bodyEnd);
  assert.ok(body.some(op=>column(op,mixed?primary:secondary,mixed?0:1)),'common logical PK supply');
  if(pkOnly)return;
  const guards=body.map((op,i)=>op.code==='IfNullRow'?i:-1).filter(i=>i>=0);
  assert.equal(guards.length,2,'projection and expression ORDER each guard before VIRTUAL evaluation');
  for(const i of guards){
    assert.equal(body[i].p1,mixed?primary:secondary);
    assert.ok(body[i].p2>entry+i+1);
    assert.ok(column(body[i+1],primary,2),'uncovered s is read only after the guard');
  }
  if(left){
    const tail=ops.slice(bodyEnd);
    const reentry=tail.findIndex(op=>op.code==='Goto'&&op.p2>=entry&&op.p2<entry+guards[0]);
    assert.ok(reentry>=0);
    assert.ok(tail.slice(0,reentry).some(op=>op.code==='NullRow'&&op.p1===primary));
    assert.equal(tail.slice(0,reentry).some(op=>op.code==='NullRow'&&op.p1===secondary),!mixed);
  }
  if(mixed){
    const firstArm=ops.slice(ops.indexOf(childOpens[0]),ops.indexOf(calls[0]));
    assert.ok(firstArm.some(op=>column(op,secondary,0)),'covered generated residual on first arm');
    assert.ok(firstArm.some(op=>column(op,primary,2)),'uncovered STORED residual on first arm');
    const secondArm=ops.slice(ops.indexOf(calls[0])+1,ops.indexOf(calls[1]));
    assert.ok(secondArm.some(op=>op.code==='OpenIndex'&&op.p2===secondary&&op.physical.index.name==='dep_c'));
    assert.ok(secondArm.some((op,i)=>op.code==='IfNullRow'&&op.p1===primary&&column(secondArm[i+1],primary,2)));
  }
}

function checkMatchedRight(ops,expected,ownOn,indexedOn,virtual=true){
  const opens=ops.map((op,i)=>depVOp(op)?i:-1).filter(i=>i>=0);
  assert.equal(opens.length,2,'matched and separate fresh dep_v opens');
  const [matched,fresh]=opens;
  const selected=ops[matched].p2, reader=ops[fresh].p2;
  assert.deepEqual(opens.map(i=>ops[i].p1),expected.opens.filter(root=>root===10));
  assert.notEqual(selected,reader);
  assert.equal(ops[matched].physical,ops[fresh].physical,'same immutable index descriptor, distinct readers');
  assert.ok(ops.slice(matched,fresh).some(op=>op.code==='NullRow'&&op.p1===selected),'null stale matched reader');
  const entry=ops.findIndex((op,i)=>i>fresh&&op.code==='Gosub');
  assert.ok(entry>fresh);
  const body=ops[entry].p2;
  assert.ok(body>matched&&body<fresh);
  const drain=ops.slice(fresh,entry);
  const position=drain.findIndex(op=>op.code==='NotFound');
  assert.ok(position>0);
  assert.equal(drain.filter(op=>op.code==='NotFound').length,1);
  const {p1:primary,keyStart,keyCount,jump}=drain[position];
  assert.equal(keyCount,1);
  const canonicalOp=op=>op.code==='OpenIndex'&&op.p2===primary&&op.physical.index.origin==='primary-key'&&op.physical.index.table.name==='dep';
  assert.equal(ops.filter(canonicalOp).length,1,'canonical reader is acquired only by the matched pass');
  assert.ok(ops.slice(0,fresh).some(canonicalOp));
  assert.ok(column(drain[position-1],reader,1));
  assert.equal(drain[position-1].p2,keyStart);
  const [identity,found]=drain.slice(position+1);
  assert.ok(column(identity,reader,1));
  assert.equal(found.code,'Found');
  assert.equal(found.keyStart,identity.p2);
  assert.equal(found.keyCount,1);
  assert.equal(found.jump,jump);
  assert.ok(jump>entry);
  assert.ok(!drain.some(op=>column(op,primary,2)),'fresh identity/filter never evaluates own ON');

  const scanStarts=(op,cursor)=>['IndexRewind','IndexLast'].includes(op.code)&&op.p1===cursor;
  assert.ok(ops.slice(matched,body).some(op=>scanStarts(op,selected)),'matched scan positions selected reader');
  assert.ok(drain.some(op=>scanStarts(op,reader)),'fresh scan positions its own reader');
  const normal=ops.slice(matched,body);
  const miss=normal.findIndex(op=>op.code==='NotFound'&&op.p1===primary);
  assert.ok(miss>0&&column(normal[miss-1],selected,1));
  assert.equal(normal[miss-1].p2,normal[miss].keyStart);
  assert.equal(normal[miss].keyCount,1);
  const track=normal.findIndex(op=>op.code==='Found'&&op.p1===found.p1);
  assert.ok(track>miss,'match tracking follows primary positioning and ON');
  if(indexedOn){
    const read=normal.findIndex((op,i)=>i>miss&&i<track&&column(op,selected,0));
    assert.ok(read>miss,'indexed VIRTUAL in own ON before Match');
    assert.deepEqual(normal.slice(read-2,read).map(op=>[op.code,op.p1,op.p3]),[
      ['IfNullRow',primary,normal[read].p2],['IfNullRow',selected,normal[read].p2],
    ]);
    assert.ok(column(ops[normal[read-1].p2],primary,2),'SELF fallback depends on canonical STORED slot');
  }
  const onReads=normal.slice(miss,track).filter(op=>column(op,primary,2));
  assert.equal(onReads.length,Number(ownOn||indexedOn));
  if(ownOn){
    const [constant,equal,branch]=normal.slice(normal.indexOf(onReads[0])+1);
    assert.deepEqual([constant.code,constant.p1],['Integer',40n]);
    assert.deepEqual([equal.code,equal.op,equal.p1,equal.p2],['Binary','=',onReads[0].p2,constant.p2]);
    assert.deepEqual([branch.code,branch.p1,branch.jumpIfNull],['IfNot',equal.p3,true]);
    assert.equal(ops[branch.p2].p2,normal[miss].jump,'ON rejection goes to loop continuation');
  }
  assert.equal(normal.slice(track).filter(op=>column(op,primary,2)).length,0);

  const end=ops.findIndex((op,i)=>i>=body&&op.code==='Return'&&op.p1===ops[entry].p1);
  assert.ok(end>body&&end<fresh,'fresh Gosub enters the matched output body');
  const guarded=[];
  for(let i=body;i<end;i++){
    const op=ops[i];
    if(column(op,selected,0))guarded.push(i);
  }
  assert.equal(guarded.length>0,virtual,'matched VIRTUAL supplied from dep_v slot 0 when read by the body');
  for(const read of guarded){
    const [canonical,secondary]=ops.slice(read-2,read);
    assert.deepEqual([canonical.code,canonical.p1,canonical.p3],['IfNullRow',primary,ops[read].p2]);
    assert.deepEqual([secondary.code,secondary.p1,secondary.p3],['IfNullRow',selected,ops[read].p2]);
    assert.ok(secondary.p2>read&&canonical.p2>secondary.p2&&canonical.p2<=end);
    assert.ok(column(ops[secondary.p2],primary,2),'null stale reader falls back to STORED dependency');
  }
}

function checkCompositeRight(ops,expected){
  const opens=ops.filter(op=>op.code==='OpenIndex'&&op.physical.index.name==='wr_c');
  assert.equal(opens.length,2,'matched and fresh composite readers');
  assert.deepEqual(opens.map(op=>op.p1),expected.opens.filter(root=>root===3));
  const [matched,fresh]=opens.map(op=>op.p2);
  assert.notEqual(matched,fresh);
  const split=ops.indexOf(opens[1]);
  assert.ok(ops.slice(0,split).some(op=>op.code==='NullRow'&&op.p1===matched));
  const gosub=ops.findIndex((op,i)=>i>split&&op.code==='Gosub');
  assert.ok(gosub>split);
  const found=ops[gosub-1];
  assert.equal(found.code,'Found');
  assert.equal(found.keyCount,2);
  const slots=(reader,key)=>[['Column',reader,1,key],['Column',reader,2,key+1]];
  const fields=(start,end)=>ops.slice(start,end).map(op=>[op.code,op.p3,op.p1,op.p2]);
  assert.deepEqual(fields(gosub-3,gosub-1),slots(fresh,found.keyStart));
  const position=gosub-4;
  assert.equal(ops[position].code,'NotFound');
  assert.equal(ops[position].keyCount,2);
  assert.equal(ops[position].jump,found.jump);
  assert.deepEqual(fields(position-2,position),slots(fresh,ops[position].keyStart));
  const seek=ops.findIndex(op=>op.code==='IndexSeekPrefix'&&op.p1===matched);
  const track=ops.findIndex(op=>op.code==='Found'&&op.p1===found.p1);
  assert.ok(seek>=0&&track>seek&&track<ops[gosub].p2);
  assert.equal(ops[track].keyCount,2);
  assert.deepEqual(fields(track-2,track),slots(matched,ops[track].keyStart));
  const on=ops.findIndex((op,i)=>i>seek&&op.code==='Integer'&&op.p1===2n);
  assert.ok(on>seek&&on<track-2);
  assert.equal(ops[on+1].op,'=');
  assert.equal(ops[on+2].code,'IfNot');
  assert.equal(ops[track+2].code,'IdxInsert');
  assert.equal(ops[track+2].keyCount,2);
}

function checkNotIndexed(ops,expected){
  const opens=ops.filter(op=>op.code==='OpenIndex'||op.code==='OpenRead');
  assert.deepEqual(opens.map(op=>op.p1).sort((a,b)=>a-b),[...expected.opens].sort((a,b)=>a-b));
  const reader=opens.find(op=>op.p1===expected.scan).p2;
  assert.ok(ops.some(op=>['Rewind','IndexRewind'].includes(op.code)&&(op.p1??0)===reader),'actual scan cursor');
  assert.equal(ops.some(op=>op.code==='SorterOpen'),expected.sort);
  const misses=ops.filter(op=>op.code==='NotFound');
  assert.equal(misses.length,Number(expected.primaryFetch));
  if(expected.primaryFetch){
    const [seek]=misses, at=ops.indexOf(seek);
    const primary=opens.find(op=>op.p1===2).p2;
    assert.equal(seek.p1,primary);
    assert.equal(seek.keyCount,1);
    assert.ok(column(ops[at-1],reader,1));
    assert.equal(ops[at-1].p2,seek.keyStart);
    assert.ok(ops.slice(at+1).some(op=>column(op,reader,0)),'ordered c from secondary');
    assert.ok(ops.slice(at+1).some(op=>op.code==='Column'&&(op.p3??0)===primary&&op.p1===2),'uncovered STORED value from primary');
  }else if(expected.scan===6){
    for(const slot of [0,1])assert.ok(ops.some(op=>column(op,reader,slot)));
  }
}

for(const [encoding, suite] of Object.entries(native))test(encoding,async t=>{
  let image;
  t.mock.method(globalThis,'fetch',async()=>new Response(image));
  for(const [name,[file,sql]] of Object.entries(cases))await t.test(name.replace('two_wr_primary_fallback_','two_wr_matched_'),async accessTest=>{
    image=fixture(file.replace('{enc}',encoding).replace('{shortenc}',encoding.toLowerCase().replaceAll('-','')));
    const db=await open('https://fixture.invalid/wr.db');
    const btree=btreeFromConnection(db);
    let stmt;
    try{
      const expected=suite[name];
      if(expected.phase==='prepare'){
        assert.throws(()=>db.prepare(sql),{code:expected.code,extendedCode:expected.code,message:expected.message});
        return;
      }
      const parsed=parseSql(sql).statement,schema=loadSchemaGraph(db);
      if(name==='two_wr_composite'){
        const resolved=expandAndResolveSelect(parsed,schema);
        const plan=planWhere(resolved,{neededColumns:resolved.sources.map(s=>new Set(s.table.columns)),orderBy:[]});
        assert.deepEqual(plan.path.loops.map(l=>[l.sourceOrdinal,l.prereq]),[[0,0n],[1,1n]]);
        const ownerTerms=plan.analysis.clause.terms.filter(term=>term.outerOn&&term.joinOwner===1);
        assert.ok(ownerTerms.some(term=>term.left?.sourceOrdinal===0&&!term.outerJoinSafe.mayDrive));
        // g.b=2 has no expression reference to p; the preceding bit is from OuterON.
        assert.ok(ownerTerms.some(term=>term.left?.column?.name==='b'&&term.prereqAll===2n&&term.prereqRight===1n&&term.outerJoinSafe.mayDrive));
      }
      const ops=compileTableSelect(parsed,schema,btreeFromConnection(db),Number.MAX_SAFE_INTEGER).ops;
      if(name.startsWith('case5_'))checkCase5(ops,name);
      if(['forced_cover','forced_fetch','probe_cover','exact_cover','joined_probe_cover'].includes(name)){
        const opens=ops.filter(op=>op.code==='OpenIndex').map(op=>op.p1);
        assert.deepEqual(opens,expected.opens);
        assert.equal(ops.filter(op=>op.code==='NotFound').length,name==='forced_fetch'?1:0);
      }
      if(name==='forced_index_v'){
        assert.deepEqual(ops.filter(op=>op.code==='OpenIndex').map(op=>op.p1),expected.opens);
        assert.equal(ops.filter(op=>op.code==='NotFound').length,1);
        const reader=ops.find(op=>op.code==='OpenIndex'&&op.physical.index.name==='gen_v');
        assert.ok(ops.some(op=>op.code==='Column'&&op.p3===reader.p2&&op.p1===0),'indexed VIRTUAL payload');
      }
      if(name==='suffix_fetch'){
        assert.deepEqual(ops.filter(op=>op.code==='OpenIndex').map(op=>op.p1),expected.opens);
        const secondary=ops.find(op=>op.code==='OpenIndex'&&op.p1===3);
        const miss=ops.findIndex(op=>op.code==='NotFound');
        assert.ok(miss>=2);
        assert.equal(ops[miss].keyCount,2);
        assert.deepEqual(ops.slice(miss-2,miss).map(op=>[op.code,op.p3,op.p1]),[['Column',secondary.p2,1],['Column',secondary.p2,3]]);
      }
      if(name==='suffix_prefix'||name==='suffix_prefix_past_end'){
        assert.deepEqual(ops.filter(op=>op.code==='OpenIndex').map(op=>op.p1),expected.opens);
        assert.ok(ops.some(op=>op.code==='IndexSeekPrefix'&&op.keys.length===2),'two-field seek on primary');
      }
      if(name.startsWith('rowid_lhs_matched_'))checkMatchedRight(ops,expected,name.endsWith('_own_on'),name.endsWith('_indexed_on'));
      if(name.startsWith('two_wr_primary_fallback_')){
        checkMatchedRight(ops,expected,name.endsWith('_own_on'),false,
          name.endsWith('_virtual'));
      }
      if(name==='two_wr_canonical'){
        assert.ok(!ops.some(depVOp),'canonical matched and fresh access');
        const primary=ops.find(op=>op.code==='OpenIndex'&&op.physical.index.table.name==='dep').p2;
        const entry=ops.find(op=>op.code==='Gosub').p2;
        assert.ok(ops.slice(0,entry).some(op=>column(op,primary,2)),'own ON uses primary STORED');
        assert.ok(ops.slice(entry).some(op=>op.code==='IfNullRow'&&op.p1===primary));
        assert.ok(!ops.some(op=>op.code==='NotFound'&&op.p1===primary),'primary never seeks itself');
      }
      if(name==='two_wr_composite')checkCompositeRight(ops,expected);
      const accessControl=name.startsWith('not_indexed_');
      if(accessControl)checkNotIndexed(ops,expected);
      let boundaries,seeks;
      const pages=new Set();
      if(accessControl&&name!=='not_indexed_rowid_sort'){
        const read=ImmutableStorage.prototype.read;
        accessTest.mock.method(ImmutableStorage.prototype,'read',function(offset,length){
          if(length===this.pageSize&&offset%length===0)pages.add(offset/length+1);
          return read.call(this,offset,length);
        });
        const {indexBoundary,indexSeek}=BtreeDatabase.prototype;
        boundaries=accessTest.mock.method(BtreeDatabase.prototype,'indexBoundary',function(...args){return indexBoundary.apply(this,args);});
        seeks=accessTest.mock.method(BtreeDatabase.prototype,'indexSeek',function(...args){return indexSeek.apply(this,args);});
      }
      stmt=db.prepare(sql).statement;assert.ok(stmt);
      const limitError={kind:'limit',message:'statement exceeds maxWorkUnits'};
      if(accessControl){
        assert.ok(expected.opens.every(root=>!pages.has(root)),'no selected page read during prepare');
        assert.equal(boundaries?.mock.callCount()??0,0);
        assert.equal(seeks?.mock.callCount()??0,0);
        assert.equal(await stmt.step(),'row');
        await assert.rejects(stmt.step({maxWorkUnits:0}),limitError);
        assert.throws(()=>stmt.reset(),limitError);
      }
      for(let run=0;run<2;run++){
        boundaries?.mock.resetCalls();seeks?.mock.resetCalls();pages.clear();
        assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),expected.meta);
        const rows=[];let rc;
        while((rc=await stmt.step())==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>{
          const type=stmt.columnType(i), value=stmt.column(i);
          if(type==='integer'){assert.equal(typeof value,'bigint');return {type,value:String(value)};}
          if(type==='text'){assert.equal(typeof value,'string');return {type,utf8Hex:Buffer.from(value).toString('hex')};}
          assert.equal(type,'null');assert.equal(value,null);return {type};
        }));
        assert.equal(rc,'done');assert.deepEqual(rows,expected.rows);
        if(boundaries){
          assert.deepEqual([...pages].sort((a,b)=>a-b),[...expected.opens].sort((a,b)=>a-b));
          assert.deepEqual(boundaries.mock.calls.map(({arguments:[root]})=>root),[expected.scan]);
          assert.deepEqual(seeks.mock.calls.map(({arguments:args})=>[args[0],args[4]]),
            expected.primaryFetch?expected.rows.map(()=>[2,true]):[]);
        }
        if(!run)stmt.reset();
      }
    }finally{stmt?.finalize();db.close();}
    if(name.startsWith('not_indexed_'))assert.throws(()=>btree.assertOpen());
  });
});
