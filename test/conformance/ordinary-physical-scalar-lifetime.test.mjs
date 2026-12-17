import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase,IndexCursor} from '../../src/internal/btree.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {RowSet} from '../../src/internal/rowset.ts';

const cases=[
 {name:'ordinary secondary',child:'(SELECT i FROM t WHERE a=o.i)',roots:[4]},
 {name:'OR sorted Mem',child:'(SELECT i FROM t WHERE a=o.i OR b=o.i ORDER BY -i LIMIT 1 OFFSET 1)',roots:[4,5],rowset:true},
 {name:'OR early Exists',child:'EXISTS(SELECT i FROM t WHERE a=o.i OR b=o.i LIMIT 1 OFFSET 1)',roots:[4],rowset:true,early:true},
 {name:'OR error fallback',child:'(SELECT i FROM t WHERE a=o.i OR b=o.i ORDER BY abs(-9223372036854775808+i*0))',roots:[4],rowset:true,error:true},
 {name:'matched RIGHT',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=r.i WHERE r.a=o.i AND r.i<8)',roots:[],matched:true,early:true},
 {name:'unmatched RIGHT early',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=0 WHERE r.a=o.i AND r.i<8)',roots:[4,4],drain:true,early:true},
 {name:'unmatched RIGHT exhausted',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=0 WHERE r.a=o.i AND r.i<8 LIMIT 1 OFFSET 99)',roots:[4,4],drain:true},
];
const encodings=['UTF-8','UTF-16le','UTF-16be'];
function py(script,args,input){
 const library=process.env.SQLF_NATIVE_LIBRARY;
 assert.ok(library,'SQLF_NATIVE_LIBRARY must name the pinned oracle');
 const p=spawnSync('/usr/bin/python3.12',['-B',fileURLToPath(new URL(script,import.meta.url)),library,...args],{input,encoding:'utf8',timeout:80000});
 assert.equal(p.status,0,p.stderr||String(p.error));
 return p.stdout;
}

test('physical scalar special-access producer exits',async t=>{
 const dir=mkdtempSync(join(tmpdir(),'scalar-exit-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 py('./ordinary-physical-scalar-lifetime-fixture.py',[dir]);
 const inputs=encodings.flatMap(enc=>cases.map(({child,error})=>({file:join(dir,enc+'.db'),sql:`SELECT o.i,${child} AS s FROM outer_t o`,error})));
 const expected=JSON.parse(py('../select/sqlf0004-native.py',[],JSON.stringify(inputs)));
 for(const [i,c] of inputs.entries()){
  const encIndex=Math.floor(i/cases.length),{name,roots,rowset,error,matched,drain,early}=cases[i%cases.length];
  await t.test(`${encodings[encIndex]}: ${name}`,async t=>{
   let statement,program;
   const finish=SelectProgramBuilder.prototype.finish;
   t.mock.method(SelectProgramBuilder.prototype,'finish',function(){return program=finish.call(this);});
   const opened=[],releases=[],readers=[],removed=[];
   const observed=new WeakMap();
   const index=BtreeDatabase.prototype.indexCursor;
   t.mock.method(BtreeDatabase.prototype,'indexCursor',function(root){
    const cursor=index.call(this,root);
    opened.push(root);
    if(drain){
     assert.ok(!observed.has(cursor),'a correlated invocation acquires a fresh reader');
     observed.set(cursor,[]);
     readers.push(cursor);
    }
    return cursor;
   });
   if(drain){
    for(const method of ['first','next','seekKey','clearPosition']){
     const move=IndexCursor.prototype[method];
     t.mock.method(IndexCursor.prototype,method,function(...args){
      const result=move.apply(this,args);
      observed.get(this)?.push([method,result]);
      return result;
     });
    }
    // Observe removal from the VM slot, not GC or physical I/O. Only record
    // deletions of the exact readers acquired by this invocation's statement.
    const remove=Map.prototype.delete;
    t.mock.method(Map.prototype,'delete',function(slot){
     const cursor=this.get(slot), deleted=remove.call(this,slot);
     if(deleted&&observed.has(cursor))removed.push([slot,cursor]);
     return deleted;
    });
   }
   const drop=RowSet.prototype.delete;
   t.mock.method(RowSet.prototype,'delete',function(){
    const a=statement.privateAccounting();
    drop.call(this);
    releases.push({rowset:this,bytes:a.ownedBytes-statement.privateAccounting().ownedBytes,ops:a.executedOps});
   });
   const bytes=readFileSync(c.file);
   assert.equal(bytes.readUInt32BE(56),encIndex+1);
   t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
   const db=await open('https://fixture.invalid/special.db');
   try{
    statement=db.prepare(c.sql).statement;
    assert.deepEqual([0,1].map(i=>statement.columnMetadata(i)),expected[i].metadata);
    const slots=[];
    if(drain){
     const secondary=program.filter(op=>op.code==='OpenIndex'&&op.p1===4);
     assert.equal(secondary.length,2,'matched scan and fresh drain each select root 4');
     slots.push(...secondary.map(op=>op.p2));
     assert.equal(new Set(slots).size,2,'same root, distinct slots');
     const rhs=program.filter(op=>op.code==='OpenRead'&&op.p1===3);
     assert.equal(rhs.length,1,'joined scan owns the RHS reader; the drain borrows it');
     assert.ok(!slots.includes(rhs[0].p2));
     const nullRow=program.findIndex(op=>op.code==='NullRow'&&op.p1===slots[0]);
     assert.ok(program.indexOf(secondary[0])<nullRow&&nullRow<program.indexOf(secondary[1]),'fresh access follows matched-side invalidation');
     const publication=program.findIndex(op=>op.code==='ResultRow');
     for(const slot of [rhs[0].p2,...slots]){
      const closes=program.filter(op=>op.code==='ScanCursorClose'&&op.p1===slot);
      assert.equal(closes.length,1,`one close for owned slot ${slot}`);
      assert.ok(program.indexOf(closes[0])<publication);
     }
     const membership=program.find(op=>op.code==='Found');
     assert.ok(membership,'fresh scan probes RIGHT membership');
     const membershipCloses=program.filter(op=>op.code==='PrivateCursorClose'&&op.p1===membership.p1);
     assert.equal(membershipCloses.length,1);
     assert.ok(program.indexOf(membershipCloses[0])<publication);
    }
    for(const phase of ['rows','reset']){
     const rows=[];
     opened.length=releases.length=readers.length=removed.length=0;
     if(error){
      await assert.rejects(statement.step(),e=>e.code===1&&e.message===expected[i][phase].error);
      const {executedOps}=statement.privateAccounting();
      assert.ok(executedOps.includes('RowSetTest'));
      assert.ok(!executedOps.includes('ScanCursorClose')&&!executedOps.includes('Halt'),'error uses fallback');
      assert.deepEqual(opened,roots);
      assert.equal(releases.length,1);
      assert.ok(releases[0].bytes>0);
     }else{
      while(await statement.step()==='row'){
       const {openCursors,ownedBytes,executedOps,chargedBytes,refundedBytes}=statement.privateAccounting();
       rows.push([0,1].map(i=>{const type=statement.columnType(i);return [type,type==='integer'?String(statement.columnInteger(i)):statement.column(i)];}));
       const n=rows.length;
       assert.deepEqual(opened,Array.from({length:n},()=>roots).flat(),'reached access roots before outer row');
       if(drain){
        const [matchedReader,freshReader]=readers.slice((n-1)*2);
        assert.notStrictEqual(matchedReader,freshReader);
        assert.deepEqual(observed.get(matchedReader)[0],['first',true]);
        assert.ok(observed.get(matchedReader).some(([method,result])=>method==='next'&&!result),'matched-side scan exhausts');
        assert.deepEqual(observed.get(matchedReader).at(-1),['clearPosition',undefined],'matched reader is invalidated before the fresh continuation');
        assert.deepEqual(observed.get(freshReader)[0],['seekKey',true],'fresh drain actually positions');
        assert.equal(removed.length,2*n,'both readers leave their slots before each outer row');
        for(const [i,reader] of [matchedReader,freshReader].entries()){
         const [slot,released]=removed[(n-1)*2+i];
         assert.equal(slot,slots[i]);
         assert.strictEqual(released,reader);
        }
        assert.ok(executedOps.includes('Found')&&executedOps.includes('PrivateCursorClose'),'drain probes and releases membership');
       }
       assert.ok(!executedOps.includes('Halt')&&executedOps.includes('ScanCursorClose'));
       assert.equal(executedOps.includes('RowSetTest'),!!rowset);
       if(early||drain)assert.equal(executedOps.includes('DecrJumpZero'),!!early,'stop versus exhaustion');
       if(matched||drain){
        assert.equal(executedOps.includes('IdxInsert'),!!matched,'match identity');
        assert.equal(executedOps.includes('NullRow'),!!drain,'unmatched continuation');
       }
       assert.equal(openCursors,1,'only the enclosing scan survives publication');
       assert.equal(ownedBytes,0,'no producer reservation survives publication');
       assert.equal(refundedBytes,chargedBytes);
       assert.equal(releases.length,rowset?n:0,'RowSet refunded on this invocation, not on re-entry');
       if(rowset){
        assert.equal(new Set(releases.map(event=>event.rowset)).size,n);
        assert.ok(releases.at(-1).bytes>0&&!releases.at(-1).ops.includes('Halt'));
       }
      }
      assert.deepEqual(rows,expected[i][phase]);
      assert.equal(releases.length,rowset?rows.length:0,'Halt adds no RowSet release');
     }
     assert.equal(statement.privateAccounting().openCursors,0);
     assert.equal(statement.privateAccounting().ownedBytes,0);
     const releaseCount=releases.length, removalCount=removed.length;
     if(drain)assert.equal(removalCount,2*rows.length,'Halt adds no secondary slot release');
     if(error)assert.throws(()=>statement.reset(),e=>e.code===1&&e.message===expected[i][phase].error);
     else statement.reset();
     assert.equal(releases.length,releaseCount,'reset is not a second release');
     if(drain)assert.equal(removed.length,removalCount,'reset adds no secondary slot release');
    }
   }finally{
    try{statement?.finalize();}catch(e){if(!error||e.code!==1)throw e;}
    finally{await db.close();}
   }
  });
 }
});
