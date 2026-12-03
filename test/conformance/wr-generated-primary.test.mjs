import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';

const fixture=name=>readFileSync(new URL('../fixtures/wr-generated-primary/'+name,import.meta.url));
const cases=JSON.parse(fixture('cases.json'));
const native=JSON.parse(fixture('native.json'));
const exact=new Set(['v','stored','star']);
const joinedCases=JSON.parse(fixture('joined-cases.json'));
const joinedNative=JSON.parse(fixture('joined-native.json'));
const integer=value=>({type:'integer',value:String(value)});
const text=value=>({type:'text',utf8Hex:Buffer.from(value).toString('hex')});
const typed=(stmt,i)=>{
  const type=stmt.columnType(i),value=stmt.column(i);
  if(type==='integer'){assert.equal(typeof value,'bigint');return integer(value);}
  if(type==='text'){assert.equal(typeof value,'string');return text(value);}
  if(type==='null'){assert.equal(value,null);return {type};}
  assert.fail(`unexpected ${type} in primary-reader fixture`);
};

for(const encoding of ['UTF-8','UTF-16le','UTF-16be']){
  test(`${encoding}: ordinary WR primary generated reads, pinned native parity`,async t=>{
    let image;
    t.mock.method(globalThis,'fetch',async()=>new Response(image));
    for(const [name,sql] of Object.entries(cases)){
      image=fixture(encoding+(exact.has(name)?'-exact':'')+'.db');
      const db=await open('https://fixture.invalid/wr.db');
      let stmt;
      try{
        stmt=db.prepare(sql).statement;assert.ok(stmt,name);
        for(let run=0;run<2;run++){
          assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),native[name].meta,name);
          const rows=[];let rc;
          while((rc=await stmt.step())==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>typed(stmt,i)));
          assert.equal(rc,'done',name);
          assert.deepEqual(rows,native[name].rows,name);
          if(run===0)stmt.reset();
        }
      }finally{stmt?.finalize();db.close();}
    }
  });

  test(`${encoding}: WR primary LEFT readers, pinned native parity`,async t=>{
    const image=fixture(encoding+'.db');
    t.mock.method(globalThis,'fetch',async()=>new Response(image));
    for(const [name,sql] of Object.entries(joinedCases))await t.test(name,async()=>{
      const db=await open('https://fixture.invalid/wr.db');
      let stmt;
      try{
        stmt=db.prepare(sql).statement;assert.ok(stmt,name);
        for(let run=0;run<2;run++){
          assert.deepEqual(Array.from({length:stmt.columnCount},(_,i)=>stmt.columnMetadata(i)),joinedNative[name].meta,name);
          const rows=[];let rc;
          while((rc=await stmt.step())==='row')rows.push(Array.from({length:stmt.columnCount},(_,i)=>typed(stmt,i)));
          assert.equal(rc,'done',name);
          assert.deepEqual(rows,joinedNative[name].rows,name);
          if(run===0)stmt.reset();
        }
      }finally{stmt?.finalize();db.close();}
    });
  });

  test(`${encoding}: LEFT seek, SELF, and synthetic body use the same reader`,()=>{
    const storage=ImmutableStorage.open(fixture(encoding+'.db'));
    try{
      const schema=loadSchemaGraph({[storageOwner]:storage}),database=btreeFromStorage(storage);
      for(const [name,sql] of Object.entries(joinedCases)){
        const {ops}=compileTableSelect(parseSql(sql).statement,schema,database,100);
        const guards=ops.filter(op=>op.code==='IfNullRow');
        assert.equal(guards.length,name==='leftPredicate'||name==='leftAliases'?2:1,name);
        assert.equal(new Set(guards.map(op=>op.p1)).size,name==='leftAliases'?2:1,name);
        for(const guard of guards){
          const pc=ops.indexOf(guard),reader=guard.p1;
          assert.ok(ops.slice(0,pc).some(op=>op.code==='OpenIndex'&&op.p2===reader&&op.p1===2&&op.physical.index.origin==='primary-key'),name);
          assert.ok(ops.slice(0,pc).some(op=>op.code==='IndexSeekPrefix'&&op.p1===reader),name);
          const nullPC=ops.findIndex((op,i)=>i>pc&&op.code==='NullRow'&&op.p1===reader);
          assert.ok(nullPC>pc,name);
          const reentry=ops[nullPC+2];
          assert.ok(reentry?.code==='Goto'&&reentry.p2<nullPC,name);
          const body=ops.slice(pc+1,guard.p2);
          assert.deepEqual(body.filter(op=>op.code==='Column').map(op=>[op.p3,op.p1]),[[reader,1]],name);
          assert.ok(body.some(op=>op.code==='TypeCheck'&&op.p1===guard.p3),name);
        }
        if(name==='leftSort')assert.ok(ops.some(op=>op.code==='SorterInsert'),name);
        assert.ok(!ops.some(op=>op.code==='DeferredIndexSeek'||op.code==='NotFound'),name);
      }
    }finally{storage.close();}
  });

  test(`${encoding}: actual primary reader, slots and generated lowering`,()=>{
    for(const [name,sql] of Object.entries(cases)){
      const storage=ImmutableStorage.open(fixture(encoding+(exact.has(name)?'-exact':'')+'.db'));
      try{
        const program=compileTableSelect(parseSql(sql).statement,loadSchemaGraph({[storageOwner]:storage}),btreeFromStorage(storage),100);
        const ops=program.ops, get=code=>ops.filter(op=>op.code===code);
        const columns=get('Column'), guards=get('IfNullRow');
        if(name==='exists'){
          assert.ok(get('IndexSeekPrefix').length,name);
          assert.equal(columns.length+guards.length,0,name);
          continue;
        }
        const [reader]=get('OpenIndex');
        assert.equal(get('OpenIndex').length,1,name);
        assert.equal(reader.p1,2,name);
        assert.equal(reader.physical.index.origin,'primary-key',name);
        assert.equal(get('NotFound').length+get('DeferredIndexSeek').length+get('DeferredSeek').length,0,name);
        assert.ok(columns.every(op=>(op.p3??0)===reader.p2),name);
        if(name==='stored'){
          assert.deepEqual(columns.map(op=>op.p1),[0,1,2,3],name);
          assert.equal(guards.length,0,name);
          continue;
        }
        const [guard]=guards;
        assert.equal(guards.length,1,name);
        assert.equal(guard.p1,reader.p2,name);
        const beforeGuard=ops.slice(ops.indexOf(reader)+1,ops.indexOf(guard));
        const position=beforeGuard.find(op=>op.code==='IndexSeekPrefix'||op.code==='IndexRewind');
        assert.ok(position,name);
        assert.equal(position.p1,reader.p2,name);
        if(name==='seek'||name==='scalar')assert.equal(position.code,'IndexSeekPrefix',name);
        const body=ops.slice(ops.indexOf(guard)+1,guard.p2);
        assert.deepEqual(body.filter(op=>op.code==='Column').map(op=>op.p1),[exact.has(name)?0:1],name);
        assert.ok(body.some(op=>exact.has(name)?op.code==='Binary'&&op.op==='*':op.code==='TypeCheck'&&op.p1===guard.p3),name);
        if(name==='sort')assert.ok(get('SorterInsert').length,name);
      }finally{storage.close();}
    }
  });
}
