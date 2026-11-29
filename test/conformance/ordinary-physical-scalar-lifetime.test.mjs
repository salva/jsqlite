import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {open} from '../../src/index.ts';
import {BtreeDatabase} from '../../src/internal/btree.ts';
import {SelectProgramBuilder} from '../../src/internal/select-program.ts';
import {RowSet} from '../../src/internal/rowset.ts';

const cases=[
 {name:'ordinary secondary',child:'(SELECT i FROM t WHERE a=o.i)',roots:[4]},
 {name:'OR sorted Mem',child:'(SELECT i FROM t WHERE a=o.i OR b=o.i ORDER BY -i LIMIT 1 OFFSET 1)',roots:[4,5],rowset:true},
 {name:'OR early Exists',child:'EXISTS(SELECT i FROM t WHERE a=o.i OR b=o.i LIMIT 1 OFFSET 1)',roots:[4],rowset:true,early:true},
 {name:'OR error fallback',child:'(SELECT i FROM t WHERE a=o.i OR b=o.i ORDER BY abs(-9223372036854775808+i*0))',roots:[4],rowset:true,error:true},
 {name:'matched RIGHT',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=r.i WHERE r.a=o.i AND r.i<8)',roots:[],matched:true,early:true},
 {name:'unmatched RIGHT early',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=0 WHERE r.a=o.i AND r.i<8)',roots:[4],drain:true,early:true},
 {name:'unmatched RIGHT exhausted',child:'EXISTS(SELECT r.i FROM outer_t l RIGHT JOIN t r ON l.i=0 WHERE r.a=o.i AND r.i<8 LIMIT 1 OFFSET 99)',roots:[4],drain:true},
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
   const opened=[],releases=[];
   const index=BtreeDatabase.prototype.indexCursor;
   t.mock.method(BtreeDatabase.prototype,'indexCursor',function(root){opened.push(root);return index.call(this,root);});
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
    if(drain){
     const [secondary]=program.filter(op=>op.code==='OpenIndex'&&op.p1===4);
     assert.ok(secondary,'planner selected the physical secondary');
     const rhs=program.filter(op=>op.code==='OpenRead'&&op.p1===3);
     assert.equal(rhs.length,2,'join and drain open the same RHS alias');
     assert.equal(rhs[0].p2,rhs[1].p2);
     assert.notEqual(rhs[0].p2,secondary.p2);
     const closes=program.filter(op=>op.code==='ScanCursorClose');
     assert.equal(closes.filter(op=>op.p1===rhs[0].p2).length,1,'RHS alias closed by parent only');
     assert.equal(closes.filter(op=>op.p1===secondary.p2).length,1,'drain secondary has its own close');
     const publication=program.findIndex(op=>op.code==='ResultRow');
     assert.ok(program.indexOf(closes.find(op=>op.p1===secondary.p2))<publication);
    }
    for(const phase of ['rows','reset']){
     const rows=[];
     opened.length=releases.length=0;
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
     const releaseCount=releases.length;
     if(error)assert.throws(()=>statement.reset(),e=>e.code===1&&e.message===expected[i][phase].error);
     else statement.reset();
     assert.equal(releases.length,releaseCount,'reset is not a second release');
    }
   }finally{
    try{statement?.finalize();}catch(e){if(!error||e.code!==1)throw e;}
    finally{await db.close();}
   }
  });
 }
});
