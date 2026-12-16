import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {parseSql} from '../../src/internal/parse.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {btreeFromStorage} from '../../src/internal/btree.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {compileTableSelect,programControlTargets} from '../../src/internal/vdbe.ts';

// Full ops preserve every operand, target, shared reference and allocation hole.
// See docs/research/where-level-g30.md for the signed-integer migration.
// Canonical RIGHT reader and String8, plus selected-level reader opens,
// IfEmpty before index acquisition, and resolved ORDER result-slot reuse
// (docs/SQLITE_SOURCE_MAP.md). Capture is never acceptance by itself.
const cases=[
 ['reordered-inner','SELECT x.id,y.id FROM m x JOIN m y ON x.a=y.a WHERE y.id=1'],
 ['left-barrier','SELECT x.id,y.id FROM m x LEFT JOIN m y ON y.id=x.id AND y.b>2'],
 ['right-barrier','SELECT y.id,z.id FROM m x RIGHT JOIN m y ON x.id=-1 LEFT JOIN m z ON z.id=y.id'],
 ['multislot-in','SELECT x.id,y.id FROM m x JOIN m y INDEXED BY m_abc ON y.a IN (1,2) AND y.b IN (2,3) WHERE x.id=1'],
 ['prefix','SELECT x.id,y.id FROM m x JOIN m y INDEXED BY m_abc ON y.b=2 WHERE x.id=1'],
 ['auto-bloom','SELECT x.id,y.id FROM m x JOIN m y ON y.b=x.b JOIN m z ON z.a=y.a WHERE x.id<5'],
 ['selected-prefix','SELECT x.id,z.id,y.id FROM t x CROSS JOIN t z CROSS JOIN t y INDEXED BY ab WHERE x.id<3 AND z.id<3 AND y.b=199 AND y.c=0 ORDER BY x.id,z.id,y.id','../../docs/research/card-s-h/skiprange-UTF-8.db'],
 ['selected-borrow',"SELECT x.id,y.id FROM t x CROSS JOIN tiny z CROSS JOIN t y WHERE y.a=99 AND y.b=x.b AND y.s='cold' ORDER BY x.id,y.id",'../../docs/research/card-s-h/UTF-8.db'],
 ['two-filter-borrow',"SELECT x.id,r.id,y.id FROM t x CROSS JOIN tiny z CROSS JOIN t r JOIN t y WHERE r.a=99 AND r.b=x.b AND r.s='cold' AND y.a=98 AND y.b=x.b AND y.s='cold' ORDER BY x.id,r.id,y.id",'../../docs/research/card-s-h/UTF-8.db'],
];

function serialize(witnesses){
 const seen=new Map();
 return JSON.stringify(witnesses,function(key,v){
  if(typeof v==='bigint')return {$bigint:String(v)};
  if(v&&typeof v==='object'){
   if(seen.has(v))return {$ref:seen.get(v)};
   seen.set(v,seen.size);
  }
  return v;
 });
}

function assertRightDrain({ops}){
 // A fresh position in the parent's RHS reader, not another acquisition.
 const rhsOpens=ops.filter(op=>op.code==='OpenRead'&&op.p2===1);
 assert.deepEqual(rhsOpens,[{code:'OpenRead',p1:15,p2:1}]);
 assert.ok(ops.indexOf(rhsOpens[0])<44);
 assert.deepEqual(ops.slice(44),[
  {code:'NullRow',p1:0},
  {code:'Rewind',p1:1,p2:50},
  {code:'Rowid',p1:1,p2:3},
  {code:'Found',p1:33,keyStart:3,keyCount:1,jump:49},
  {code:'Gosub',p1:5,p2:19},
  {code:'Next',p1:1,p2:46},
  {code:'Halt'},
 ]);
 assert.equal(ops[19].code,'Integer');
 assert.deepEqual(ops[40],{code:'Return',p1:5,fallthrough:true});
}

function assertLiteralResiduals({ops},sites){
 for(const [pc,cursor,input,dest,result,exit] of sites){
  const [col,load,compare,branch]=ops.slice(pc-1,pc+3);
  assert.deepEqual(col,{code:'Column',p1:4,p2:input,p3:cursor});
  assert.deepEqual(load,{code:'String8',p1:Uint8Array.of(99,111,108,100),p2:dest});
  assert.deepEqual(compare,{code:'Binary',op:'=',p1:input,p2:dest,p3:result,collation:'binary',affinity:'text'});
  assert.deepEqual(branch,{code:'IfNot',p1:result,p2:exit,whenTrue:false,jumpIfNull:true,residual:true});
 }
}

function assertSelected({ops},descending,bounds){
 const opens=ops.filter(op=>op.code==='OpenIndex');
 assert.deepEqual(opens.map(({p1,p2})=>[p1,p2]),bounds.some(([,cursor])=>cursor===35)?[[3,34],[3,35]]:[[3,34]]);
 const physical=opens[0].physical;
 for(const op of opens)assert.equal(op.physical,physical,'shared physical layout');
 assert.equal(physical.index.physical,physical);
 const {keyInfo}=physical;
 assert.deepEqual(physical.fields.map(f=>[f.role,f.column?.name,f.descending,f.collation]),[
  ['declared','a',false,'binary'],['declared','b',descending,'binary'],['rowid-tail',undefined,false,'binary'],
 ]);
 assert.equal(keyInfo.totalFieldCount,3,'physical record width');
 assert.equal(keyInfo.keyFieldCount,3,'comparator width');
 assert.equal(keyInfo.seekFieldCount,3,'live seek capacity');
 assert.deepEqual(keyInfo.terms.map(t=>[t.collation,t.desc,t.nullsLarge]),[
  ['binary',false,false],['binary',descending,false],['binary',false,false],
 ]);
 assert.equal(ops.filter(op=>op.code==='IndexSeekPrefix'||op.code==='IndexPrefixEnd').length,bounds.length);
 for(const [pc,cursor,keys,affinities,exit,strict] of bounds){
  const op=ops[pc];
  assert.equal(op.code,strict===undefined?'IndexPrefixEnd':'IndexSeekPrefix');
  assert.equal(op.p1,cursor);
  assert.equal(op.keyInfo,keyInfo,'bound uses opened reader KeyInfo');
  assert.deepEqual(op.keys,keys,'requested bound registers and arity');
  assert.deepEqual(op.affinities,affinities);
  assert.equal(op.p2,exit);
  if(strict!==undefined){assert.equal(op.strict,strict);assert.equal(op.reverse,false);}
 }
 return keyInfo;
}

function assertFilter({ops},pc,cursor,hashStart,exit,nextCode,nextCursor){
 const op=ops[pc];
 assert.equal(op.code,'Filter');
 assert.deepEqual([op.probeCursor,op.p3,op.p4,op.p2],[cursor,hashStart,2,exit]);
 assert.deepEqual([ops[op.p2].code,ops[op.p2].p1],[nextCode,nextCursor]);
}

const intNum=['integer','numeric'];
const twoFilterBounds=[
 [68,34,[23,24],intNum,111,false],[69,34,[23,24],intNum,111],
 [87,35,[37,38],intNum,110,false],[88,35,[37,38],intNum,110],
];

function assertTwoFilter(witness){
 const keyInfo=assertSelected(witness,true,twoFilterBounds);
 assertFilter(witness,58,34,25,111,'Next',1);
 assertFilter(witness,67,35,27,111,'Next',1);
 assert.deepEqual([witness.ops[110].code,witness.ops[110].p1],['IndexNext',34]);
 return keyInfo;
}

test('WhereLevel representation preserves full emitted ops, targets and allocation',()=>{
 const storage=ImmutableStorage.open(fs.readFileSync(new URL('./fixtures/advanced-index-utf8.db',import.meta.url)));
 try{
  const owner={[storageOwner]:storage},schema=loadSchemaGraph(owner),database=btreeFromStorage(storage);
  const witnesses=cases.map(([name,sql,fixture])=>{
   const extra=fixture?ImmutableStorage.open(fs.readFileSync(new URL(fixture,import.meta.url))):undefined;
   try{
   const select=parseSql(sql).statement;assert.equal(select?.kind,'select');
   const p=compileTableSelect(select,extra?loadSchemaGraph({[storageOwner]:extra}):schema,extra?btreeFromStorage(extra):database,100);
   if(name==='reordered-inner')assert.equal(p.ops.find(op=>op.code==='SeekRowid')?.p1,1,'FROM source 1 is outermost');
   const witness={name,sql,registers:p.registers,ops:p.ops,targets:programControlTargets(p)};
   if(name==='right-barrier')assertRightDrain(witness);
   if(name==='selected-prefix'){
    assertSelected(witness,false,[
     [46,34,[22],['blob'],73,true],
     [55,34,[22,23],['blob','integer'],46,false],
     [56,34,[22,23],['blob','integer'],46],
    ]);
    assertFilter(witness,54,34,24,46,'IndexSeekPrefix',34);
   }
   if(name==='selected-borrow'){
    assertSelected(witness,true,[[38,34,[13,14],intNum,53,false],[39,34,[13,14],intNum,53]]);
    assertFilter(witness,37,34,15,53,'Next',1);
    assertLiteralResiduals(witness,[[18,2,8,9,10,22],[42,2,17,18,19,46]]);
   }
   if(name==='two-filter-borrow'){
    assertTwoFilter(witness);
    assertLiteralResiduals(witness,[[21,2,10,11,12,25],[39,3,18,19,20,43],[78,2,34,35,36,82],[97,3,42,43,44,101]]);
   }
   return witness;
   }finally{extra?.close()}
  });
  const file=process.env.WHERE_LEVEL_BASELINE??new URL('./cases/where-level-emission.json',import.meta.url);
  if(process.env.CAPTURE_WHERE_LEVEL==='1'){
   assert.ok(!fs.existsSync(file),'never overwrite a baseline');
   fs.writeFileSync(file,serialize(witnesses),{flag:'wx'});
  }else {
   const baseline=fs.readFileSync(file,'utf8');
   const assertBaseline=value=>assert.equal(serialize(value),baseline);
   assertBaseline(witnesses);

   // Perturb compiler objects before serialization. Copy only the edited
   // slots: deep cloning here would change unrelated aliases and prototypes.
   const substitute=(name,patch)=>witnesses.map(w=>w.name===name?{...w,...patch(w)}:w);
   const mutateOps=(name,edits)=>substitute(name,w=>{
    const ops=w.ops.map((op,pc)=>edits.has(pc)?{...op,...edits.get(pc)(op)}:op);
    return {ops,targets:programControlTargets({ops})};
   });
   assertBaseline(mutateOps('right-barrier',new Map()));
   assertBaseline(mutateOps('selected-borrow',new Map()));
   assertBaseline(mutateOps('two-filter-borrow',new Map()));
   const reject=(name,...edits)=>{
    const projected=mutateOps(name,new Map(edits));
    assert.throws(()=>assertBaseline(projected),assert.AssertionError);
   };
   reject('selected-borrow',[18,()=>({p1:Uint8Array.of(99,111,108,101)})]);
   reject('selected-borrow',[18,op=>({p2:op.p2+1})]);
   reject('right-barrier',[48,op=>({p2:op.p2+1})]);
   reject('right-barrier',[45,op=>({p2:op.p2-1})]);
   assert.throws(()=>assertBaseline(substitute('right-barrier',w=>({registers:w.registers+1}))),assert.AssertionError);
   reject('right-barrier',[11,op=>({p3:op.p3+1})]);
   reject('two-filter-borrow',[8,op=>({physical:{...op.physical}})]);
   reject('two-filter-borrow',[68,op=>({keys:op.keys.slice(0,1),affinities:op.affinities.slice(0,1)})]);
   reject('two-filter-borrow',[58,()=>({p2:110})],[67,()=>({p2:110})]);
   reject('selected-prefix',[4,()=>({p2:73})]);
   reject('selected-prefix',[67,()=>({p1:2})]);

   // A private-slot capacity regression leaves full JSON and requested
   // arities unchanged. Exercise the live check on the actual compiled key.
   const two=witnesses.find(w=>w.name==='two-filter-borrow');
   const keyInfo=assertTwoFilter(two);
   const proto=Object.getPrototypeOf(keyInfo);
   const capacity=Object.getOwnPropertyDescriptor(proto,'seekFieldCount');
   Object.defineProperty(proto,'seekFieldCount',{...capacity,get(){
    return this===keyInfo?2:capacity.get.call(this);
   }});
   try{
    assertBaseline(witnesses);
    assert.throws(()=>assertTwoFilter(two),{code:'ERR_ASSERTION',message:/live seek capacity/});
   }finally{
    Object.defineProperty(proto,'seekFieldCount',capacity);
   }
   assertTwoFilter(two);
   assertBaseline(witnesses);
  }
 }finally{storage.close()}
});
