import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {open} from '../../src/index.ts';
import {substituteResolvedColumns,qualifyResolvedSource,spliceResolvedSource} from '../../src/internal/select-substitute.ts';
import * as wherePlanning from '../../src/internal/where-plan.ts';
import {parseSql} from '../../src/internal/parse.ts';import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {analyzeWhere,rightJoinResidual,btreeLoops,sourceBit,wherePathSolver,wherePathChoiceWidth,logEstAdd,planWhere,ROWID_NEEDED,WherePlanningUnsupportedError} from '../../src/internal/where-plan.ts';
import {PrivateBlobkeyPages,PrivateBlobkeyCursor} from '../../src/internal/private-blobkey-pages.ts';
import {PrivateKeyVmCursor} from '../../src/internal/private-key-vm.ts';
import {PrivateStateByteBudget} from '../../src/internal/private-state.ts';
import {PrivateBloomFilter} from '../../src/internal/private-bloom.ts';
import {VdbeStatement} from '../../src/internal/vdbe.ts';
import {Mem,memFromPublic} from '../../src/internal/mem.ts';
import {packRecord,recordSize} from '../../src/internal/record-pack.ts';
import {physicalIndex,columnTypeEstimate,sqliteLogEst} from '../../src/internal/schema.ts';
const col=(name,type,extra={})=>Object.freeze({name,declaredType:type,affinity:type==='TEXT'?'text':type==='REAL'?'real':type==='BLOB'?'blob':'integer',szEst:columnTypeEstimate(type).szEst,defaultExpr:null,generatedExpr:null,defaultIndex:null,notNull:false,primaryKeyPosition:null,unique:false,collation:null,generatedStorage:null,checks:[],...extra});
// Synthetic schema carries build.c/schema.ts default estimates, not ad-hoc planner costs.
// sqlite3DefaultRowEst: nRowLogEst=200, equality prefixes33/32; row widths use szEst.
function schema(encoding='utf-8',withoutRowid=false,aNotNull=false){const id=col('id','INTEGER',{primaryKeyPosition:1}),a=col('a','TEXT',{collation:'NOCASE',notNull:aNotNull}),b=col('b','REAL'),blob=col('blob','BLOB');const t={nRowLogEst:200,hasStat1:false,integerPrimaryKey:withoutRowid?null:id,szTabRow:sqliteLogEst(BigInt(([id,a,b,blob].reduce((n,c)=>n+c.szEst,0)+(withoutRowid?0:1))*4)),kind:'table',name:'t',tableName:'t',rootPage:2,sql:'',columns:Object.freeze([id,a,b,blob]),indexes:[],withoutRowid,primaryKey:Object.freeze([id]),storageKey:Object.freeze([]),checks:Object.freeze([]),foreignKeys:Object.freeze([]),referencedBy:Object.freeze([])};const i={rowLogEst:Object.freeze([200,33,32]),szIdxRow:sqliteLogEst(BigInt((a.szEst+b.szEst+id.szEst)*4)),hasStat1:false,unordered:false,noSkipScan:false,kind:'index',name:'i_ab',tableName:'t',rootPage:3,sql:'',table:t,terms:Object.freeze([{column:a,expression:null,expressionSql:null,descending:false,collation:'NOCASE',nulls:null},{column:b,expression:null,expressionSql:null,descending:true,collation:null,nulls:null}].map(Object.freeze)),unique:false,origin:'create',physical:null};i.physical=physicalIndex(i,encoding);const iblob={...i,rowLogEst:Object.freeze([200,33]),szIdxRow:sqliteLogEst(BigInt((blob.szEst+id.szEst)*4)),name:'i_blob',rootPage:4,terms:Object.freeze([Object.freeze({column:blob,expression:null,expressionSql:null,descending:false,collation:null,nulls:null})]),physical:null};iblob.physical=physicalIndex(iblob,encoding);t.indexes.push(i,iblob);Object.freeze(t.indexes);return {tables:new Map([['t',t]]),t,i,iblob,id,a,b,blob};}
test('automatic partial-build predicates use the source-owned table-constant walker',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  const cases=[
   ['SELECT o.id FROM t o WHERE o.b>0',0,true],
   ['SELECT o.id FROM t o WHERE abs(o.b)>0',0,true],
   ['SELECT o.id FROM t o WHERE sqlite_version()>o.a',0,true],
   ['SELECT o.id FROM t o WHERE random()>o.b',0,false],
   ['SELECT o.id FROM t o WHERE (SELECT 1)>o.b',0,false],
   ['SELECT o.id FROM t o CROSS JOIN t u WHERE u.b>o.b',0,false],
   ['SELECT o.id FROM t o LEFT JOIN t u ON u.b>0 WHERE u.b>1',1,false],
   ['SELECT o.id FROM t o LEFT JOIN t u ON u.b>0',1,true],
   ['SELECT o.id FROM t o LEFT JOIN t u ON u.b>0',0,false],
   ['SELECT o.id FROM t o RIGHT JOIN t u ON o.b>0',0,false],
   ['SELECT abs(o.b) AS v FROM t o WHERE v>0',0,true],
  ];
  for(const [sql,ordinal,expected] of cases){
   const plan=resolve(sql,s),terms=analyzeWhere(plan,true).clause.terms;
   const owning=sql.includes('WHERE')?terms.find(term=>!term.virtual&&term.origin.kind==='where'):terms.find(term=>!term.virtual);
   assert.equal(wherePlanning.automaticIndexBuildPredicate(owning,plan,ordinal),expected,`${encoding}: ${sql}`);
   assert.equal(wherePlanning.automaticIndexBuildPredicate({...owning,virtual:true},plan,ordinal),false);
  }
  const plan=resolve('SELECT o.id,u.id FROM t o JOIN t u ON u.b=o.b WHERE u.id>0 AND random()>u.b',s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
  const descriptor=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(),encoding,plan);
  assert.equal(descriptor.buildPredicates.length,1);
  assert.ok(Object.isFrozen(descriptor.buildPredicates));
  assert.equal(wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(),encoding).buildPredicates.length,0);
 }
});

test('automatic ready commuted duplicates retain first eligible key provenance',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['o.b=u.b AND u.b=v.b','u.b=o.b AND v.b=u.b']){
  const s=schema(encoding),plan=resolve(`SELECT u.id FROM t o CROSS JOIN t u CROSS JOIN t v WHERE ${predicate}`,s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidates=wherePlanning.automaticIndexCandidates(source,1,clause,context);
  assert.equal(candidates.length,2);
  const ready=candidates.find(c=>(c.prereq&sourceBit(2))===0n),blocked=candidates.find(c=>(c.prereq&sourceBit(2))!==0n);
  assert.ok(ready);assert.ok(blocked);
  assert.equal(wherePlanning.automaticIndexDescriptor(blocked,clause,sourceBit(2),new Set(),encoding,plan),null);
  for(const notReady of [sourceBit(2),0n]){
   const d=wherePlanning.automaticIndexDescriptor(ready,clause,notReady,new Set([s.id]),encoding,plan);
   assert.equal(d.keys.length,1);
   const first=clause.terms.find(t=>wherePlanning.termCanDriveAutomaticIndex(t,source,1,notReady|sourceBit(1)));
   assert.equal(d.keys[0].term,first);
   assert.equal(d.prereq,ready.prereq|first.prereqRight);
   assert.equal(d.keys[0].column,s.b);assert.equal(d.keys[0].affinity,'real');
   assert.ok(Object.isFrozen(d.keys));assert.ok(Object.isFrozen(d.keys[0]));
  }
 }
});

test('automatic conflicting collations follow first ready term through commutation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const reversed of [false,true]){
  const s=schema(encoding);
  const predicate=reversed?'v.b COLLATE RTRIM=u.b AND o.b COLLATE NOCASE=u.b':'u.b=v.b COLLATE RTRIM AND u.b=o.b COLLATE NOCASE';
  const plan=resolve(`SELECT u.id FROM t o CROSS JOIN t u CROSS JOIN t v WHERE ${predicate}`,s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidates=wherePlanning.automaticIndexCandidates(source,1,clause,context);
  const ready=candidates.find(c=>(c.prereq&sourceBit(2))===0n);assert.ok(ready);
  // Native WHERE analysis appends commutations in reverse original order;
  // the first ready u.b term wins when both inputs are ready.
  for(const [notReady,expected] of [[sourceBit(2),'nocase'],[0n,reversed?'nocase':'rtrim']]){
   const d=wherePlanning.automaticIndexDescriptor(ready,clause,notReady,new Set(),encoding,plan);
   assert.equal(d.keys.length,1);assert.equal(d.keys[0].collation,expected);
   assert.equal(d.keyInfo.terms[0].collation,expected);
  }
 }
});

test('automatic high WR coverage follows resolved references not implicit PK alone',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding,true);
  const columns=Object.freeze(Array.from({length:66},(_,i)=>col(`c${i}`,'INTEGER')));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[65]]);s.t.indexes=[];
  for(const [suffix,high] of [['',false],[' WHERE abs(u.c64)>0',true],[' WHERE 0<abs(u.c64)',true],[' WHERE abs(o.c64)>0',false]]){
   const plan=resolve(`SELECT count(*) FROM t o CROSS JOIN t u ON u.c1=o.c0${suffix}`,s);
   const clause=analyzeWhere(plan).clause,source=plan.sources[1];
   const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
   const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
   const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(),encoding,plan);
   assert.deepEqual(d.fields,high?[columns[1],columns[63],columns[64],columns[65]]:[columns[1]],suffix);
   assert.equal(d.keyInfo.totalFieldCount,high?4:1);
  }
 }
});

test('automatic generated references expand colUsed for stored and virtual columns',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const storage of ['stored','virtual'])for(const count of [4,66]){
  const s=schema(encoding,true);
  const expression=resolve('SELECT 1',s).result[0].expression;
  const columns=Object.freeze(Array.from({length:count},(_,i)=>Object.freeze({...col(`c${i}`,'INTEGER'),...(i===2?{generatedExpr:expression,generatedStorage:storage}:{})})));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[count-1]]);s.t.indexes=[];
  for(const [suffix,expand] of [['',false],[' WHERE abs(u.c2)>0',true],[' WHERE abs(o.c2)>0',false]]){
   const plan=resolve(`SELECT count(*) FROM t o CROSS JOIN t u ON u.c1=o.c0${suffix}`,s);
   const clause=analyzeWhere(plan).clause,source=plan.sources[1];
   const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
   const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
   const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(),encoding,plan);
   const expected=expand?[columns[1],...columns.filter((_,i)=>i!==1)]:count>=64?[columns[1]]:[columns[1],columns[count-1]];
   assert.deepEqual(d.fields,expected,`${storage}/${count}/${suffix}`);
   assert.equal(d.keyInfo.totalFieldCount,expected.length);
  }
 }
});

test('automatic generated driving keys retain collation affinity and high-key alias provenance',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const storage of ['stored','virtual'])for(const at of [2,63])for(const reverse of [false,true]){
  const s=schema(encoding,true),expression=resolve('SELECT 1',s).result[0].expression;
  const columns=Object.freeze(Array.from({length:66},(_,i)=>Object.freeze({...col(`c${i}`,'TEXT',{collation:'NOCASE'}),...(i===at?{generatedExpr:expression,generatedStorage:storage}:{})})));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[65]]);s.t.indexes=[];
  const eq=reverse?`o.c0=u.c${at} COLLATE RTRIM`:`u.c${at} COLLATE RTRIM=o.c0`;
  const plan=resolve(`SELECT count(*) FROM t o CROSS JOIN t u ON ${eq} AND u.c64=o.c1`,s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
  assert.ok(candidate);
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(),encoding,plan);
  // Native commuted virtual terms follow original terms in the clause.
  const indices=reverse?(at===63?[64]:[64,2]):(at===63?[63]:[2,64]);
  assert.deepEqual(d.keys.map(k=>k.columnIndex),indices);
  const generatedKey=d.keys.find(k=>k.columnIndex===at);
  if(generatedKey){assert.equal(generatedKey.collation,'rtrim');assert.equal(generatedKey.affinity,'text');}
  assert.equal(d.keys[0].term.left.source,source);assert.equal(d.prereq,1n);
  const expected=[...indices.map(i=>columns[i]),...columns.filter((_,i)=>i>=63||!indices.includes(i))];
  assert.deepEqual(d.fields,expected);assert.equal(d.keyInfo.totalFieldCount,expected.length);
  assert.equal(d.bloom,false);
 }
});

test('generated USING references keep covering ownership separate from build safety',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const join of ['INNER','LEFT','RIGHT','FULL']){
  const s=schema(encoding,true),expression=resolve('SELECT 1',s).result[0].expression;
  const columns=Object.freeze(Array.from({length:66},(_,i)=>Object.freeze({...col(`c${i}`,'INTEGER'),...(i===2?{generatedExpr:expression,generatedStorage:'stored'}:{})})));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[65]]);s.t.indexes=[];
  const plan=resolve(`SELECT c2 FROM t o ${join} JOIN t u USING(c1,c2) WHERE abs(c2)>0`,s);
  const clause=analyzeWhere(plan,{includeRightTerms:true}).clause;
  const use=plan.columnUses.find(use=>use.expression===plan.result[0].expression.reduction);
  assert.ok(use);
  const owners=(use.mergedSources??[use]).map(ref=>plan.sources.indexOf(ref.source));
  assert.deepEqual(owners,join==='FULL'?[0,1]:join==='RIGHT'?[1]:[0]);
  const residual=clause.terms.find(term=>!term.virtual&&term.origin.kind==='where');
  assert.ok(residual,JSON.stringify({join,terms:clause.terms.map(t=>[t.origin,t.virtual])}));
  // FULL's coalesce is not table-constant; RIGHT's drain-side restrictions
  // and LEFT nullable-side restrictions are independent of covering bits.
  assert.equal(wherePlanning.automaticIndexBuildPredicate(residual,plan,0),join==='INNER'||join==='LEFT');
  assert.equal(wherePlanning.automaticIndexBuildPredicate(residual,plan,1),join==='RIGHT');
 }
});

test('automatic rowid aliases use one identity tail not a duplicate IPK payload',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const name of ['id','rowid','_rowid_','oid'])for(const explicit of [false,true]){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve(`SELECT u.${name} FROM t o CROSS JOIN t u ON u.b=o.b`,s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  assert.equal(plan.columnUses.find(use=>use.expression===plan.result[0].expression.reduction).columnIndex,-1);
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set(explicit?[s.id]:[]),encoding,plan);
  assert.deepEqual(d.fields,[s.b,null]);assert.equal(d.keyInfo.totalFieldCount,2);
 }
});

test('automatic generated ALLBITS retains IPK payload independently of rowid tail',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const storage of ['stored','virtual'])for(const width of [4,66])for(const generated of [false,true]){
  const s=schema(encoding),expression=resolve('SELECT 1',s).result[0].expression;
  const columns=Object.freeze(Array.from({length:width},(_,i)=>Object.freeze({...col(`c${i}`,'INTEGER'),...(i===2?{generatedExpr:expression,generatedStorage:storage}:{}),...(i===0?{primaryKeyPosition:1}:{})})));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[0]]);s.t.integerPrimaryKey=columns[0];s.t.indexes=[];
  const plan=resolve(`SELECT u.c0 FROM t o CROSS JOIN t u ON u.c1=o.c1${generated?' WHERE abs(u.c2)>0':''}`,s);
  const clause=analyzeWhere(plan).clause,source=plan.sources[1];
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(source,1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([columns[0]]),encoding,plan);
  assert.deepEqual(d.fields,generated?[columns[1],...columns.filter((_,i)=>i!==1),null]:[columns[1],null]);
  assert.equal(d.keyInfo.totalFieldCount,generated?width+1:2);
 }
});

test('automatic rowid equality cannot drive keys even beside ordinary equality or hints',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const name of ['id','rowid','_rowid_','oid'])for(const reverse of [false,true])for(const hint of ['', ' NOT INDEXED',' INDEXED BY i_ab']){
  const s=schema(encoding);
  const eq=reverse?`o.id=u.${name}`:`u.${name}=o.id`;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  for(const ordinary of [false,true]){
   const plan=resolve(`SELECT u.${name} FROM t o CROSS JOIN t u${hint} ON ${eq}${ordinary?' AND u.b=o.b':''}`,s);
   const clause=analyzeWhere(plan).clause,source=plan.sources[1];
   const candidates=wherePlanning.automaticIndexCandidates(source,1,clause,context);
   assert.equal(candidates.length,hint||!ordinary?0:1);
   if(candidates.length){
    assert.equal(candidates[0].seed.left.columnIndex,2);
    const d=wherePlanning.automaticIndexDescriptor(candidates[0],clause,0n,new Set([s.id]),encoding,plan);
    assert.deepEqual(d.keys.map(key=>key.columnIndex),[2]);assert.deepEqual(d.fields,[s.b,null]);
   }
  }
 }
});

test('generated IPK descriptor composes with packed prefix edges and identity reads',async()=>{
 const control={async checkpoint(){}};
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const storage of ['stored','virtual']){
  const s=schema(encoding),expression=resolve('SELECT 1',s).result[0].expression;
  const columns=Object.freeze(Array.from({length:4},(_,i)=>col(`c${i}`,'INTEGER',i===2?{generatedExpr:expression,generatedStorage:storage}:i===0?{primaryKeyPosition:1}:{})));
  s.t.columns=columns;s.t.primaryKey=Object.freeze([columns[0]]);s.t.integerPrimaryKey=columns[0];s.t.indexes=[];
  const plan=resolve('SELECT u.c0 FROM t o CROSS JOIN t u ON u.c1=o.c1 WHERE abs(u.c2)>0',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([columns[0]]),encoding,plan);
  assert.deepEqual(d.fields,[columns[1],columns[0],columns[2],columns[3],null]);
  for(let reset=0;reset<2;reset++){
   const limits={maxEntries:200,maxKeyBytes:10000,maxBytes:1000000},budget=new PrivateStateByteBudget(limits.maxBytes);
   const arena=await PrivateBlobkeyPages.open(budget,control,()=>{},limits),vm=new PrivateKeyVmCursor(arena,new PrivateBlobkeyCursor(arena,d.keyInfo,limits),d.keyInfo);
   const key=new Mem(),out=new Mem();key.setInt64(2n);
   try{
    // Record serial-type1 in each field; IPK payload and identity tail agree.
    // Three groups make GT/LT exercise neighbors rather than just EOF.
    for(let id=2;id<122;id++){const prefix=id<12?1:id<112?2:3;await vm.insert(Uint8Array.from([6,1,1,1,1,1,prefix,id,1,7,id]),control);}
    for(const [op,id] of [['SeekGE',12],['SeekGT',112],['SeekLE',111],['SeekLT',11]]){
     assert.equal(await vm.seekBound([key],op,control),true);
     for(const field of [1,4]){await vm.column(field,out,control);assert.equal(out.integerValue(),BigInt(id));}
    }
    assert.equal(await vm.seekBound([key],'SeekGE',control),true);
    for(let id=12;id<112;id++){
     assert.equal(await vm.boundJump([key],'IdxGT',control),false);
     for(const field of [1,4]){await vm.column(field,out,control);assert.equal(out.integerValue(),BigInt(id));}
     assert.equal(await vm.next(control),true);
    }
    assert.equal(await vm.boundJump([key],'IdxGT',control),true);
   }finally{key.release();out.release();vm.close();arena.close();}
   assert.equal(budget.usedBytes,0);
  }
 }
});

test('automatic TEXT descriptor composes encoding collation and packed identity order',async()=>{
 const control={async checkpoint(){}};
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const collation of ['NOCASE','RTRIM']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve(`SELECT u.id FROM t o CROSS JOIN t u ON u.a COLLATE ${collation}=o.a`,s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.id]),encoding,plan);
  assert.deepEqual(d.fields,[s.a,null]);assert.equal(d.bloom,false,'all TEXT keys have no native filter');
  const values=collation==='NOCASE'?['é','É','é','Ω','ω','é']:['é','é ','é  ','É','Ω','é\t'];
  for(let reset=0;reset<2;reset++){
   const limits={maxEntries:100,maxKeyBytes:10000,maxBytes:1000000},budget=new PrivateStateByteBudget(limits.maxBytes);
   const arena=await PrivateBlobkeyPages.open(budget,control,()=>{},limits),vm=new PrivateKeyVmCursor(arena,new PrivateBlobkeyCursor(arena,d.keyInfo,limits),d.keyInfo);
   const probe=memFromPublic('é',encoding),out=new Mem();
   try{
    for(let i=values.length-1;i>=0;i--){const text=memFromPublic(values[i],encoding),id=memFromPublic(BigInt(i+1),encoding);try{await vm.insert(packRecord([text,id],encoding),control);}finally{text.release();id.release();}}
    const expected=collation==='NOCASE'?[1n,3n,6n]:[1n,2n,3n];
    assert.equal(await vm.seekBound([probe],'SeekGE',control),true);
    for(const id of expected){assert.equal(await vm.boundJump([probe],'IdxGT',control),false);await vm.column(1,out,control);assert.equal(out.integerValue(),id);assert.equal(await vm.next(control),true);}
    assert.equal(await vm.boundJump([probe],'IdxGT',control),true);
    assert.equal(await vm.seekBound([probe],'SeekLE',control),true);await vm.column(1,out,control);assert.equal(out.integerValue(),expected.at(-1));
   }finally{probe.release();out.release();vm.close();arena.close();}
   assert.equal(budget.usedBytes,0);
  }
 }
});

test('mixed automatic descriptor composes live affinity Bloom and authoritative packed seek',async()=>{
 const control={async checkpoint(){}};
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve('SELECT u.id FROM t o CROSS JOIN t u ON u.a COLLATE NOCASE=o.a AND u.b=o.b',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.id]),encoding,plan);
  assert.equal(d.bloom,true);assert.deepEqual(d.fields,[s.a,s.b,null]);
  const limits={maxEntries:100,maxKeyBytes:10000,maxBytes:1000000},budget=new PrivateStateByteBudget(limits.maxBytes);
  const arena=await PrivateBlobkeyPages.open(budget,control,()=>{},limits),vm=new PrivateKeyVmCursor(arena,new PrivateBlobkeyCursor(arena,d.keyInfo,limits),d.keyInfo),filter=await PrivateBloomFilter.open(budget,10000,control);
  try{
   for(const [id,a,b] of [[1n,'é',1n],[2n,'é',1.5],[3n,'É',1n],[4n,'é',null]]){
    const fields=[a,b,id].map(v=>memFromPublic(v,encoding));
    try{d.keys.forEach((key,i)=>fields[i].applyAffinity(key.affinity,encoding));filter.add(fields.slice(0,2));await vm.insert(packRecord(fields,encoding),control);}finally{fields.forEach(v=>v.release());}
   }
   for(const [a,b,expected] of [['é','01',1n],['é','1.5',2n],['É','1',3n],['missing','1',null],['é','9',null]]){
    const probe=[a,b].map(v=>memFromPublic(v,encoding)),out=new Mem();
    try{
     if(b==='01')assert.equal(filter.absent(probe),true,'unaffinitized text must not be used for numeric Filter probe');
     d.keys.forEach((key,i)=>probe[i].applyAffinity(key.affinity,encoding));
     const absent=filter.absent(probe);if(expected!==null)assert.equal(absent,false);
     if(a==='missing')assert.equal(absent,false,'TEXT hash collision requires authoritative seek');
     let actual=null;
     if(!absent&&await vm.seekBound(probe,'SeekGE',control)&&!await vm.boundJump(probe,'IdxGT',control)){await vm.column(2,out,control);actual=out.integerValue();}
     assert.equal(actual,expected);
    }finally{probe.forEach(v=>v.release());out.release();}
   }
  }finally{filter.close();vm.close();arena.close();}
  assert.equal(budget.usedBytes,0);
 }
});

test('mixed descriptor build failures after FilterAdd preserve first error refund and independent survivor',async t=>{
 const control={async checkpoint(){}};
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve('SELECT u.id FROM t o CROSS JOIN t u ON u.a COLLATE NOCASE=o.a AND u.b=o.b',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.id]),encoding,plan);
  assert.equal(d.bloom,true);
  const limits={maxEntries:100,maxKeyBytes:10000,maxBytes:1000000},budget=new PrivateStateByteBudget(limits.maxBytes);
  async function owner(){const arena=await PrivateBlobkeyPages.open(budget,control,()=>{},limits);return {arena,vm:new PrivateKeyVmCursor(arena,new PrivateBlobkeyCursor(arena,d.keyInfo,limits),d.keyInfo),filter:await PrivateBloomFilter.open(budget,10000,control)};}
  const survivor=await owner(),fields=['é',1.5,7n].map(v=>memFromPublic(v,encoding)),out=new Mem();
  d.keys.forEach((key,i)=>fields[i].applyAffinity(key.affinity,encoding));
  const packed=packRecord(fields,encoding),probe=fields.slice(0,2);
  try{
   survivor.filter.add(probe);await survivor.vm.insert(packed,control);
   // Warm retained positioning metadata before measuring failing-owner refunds.
   assert.equal(await survivor.vm.seekBound(probe,'SeekGE',control),true);
   await survivor.vm.column(2,out,control);assert.equal(out.integerValue(),7n);
   async function run(failAt){
    // Survivor probes below may retain their own additional page/path leases.
    // Compare around this owner's lifetime, not across survivor operations.
    const baseline=budget.usedBytes;
    const failed=await owner();let calls=0;const primary=new Error(`packed build checkpoint ${failAt}`);
    const interrupted={checkpoint(){if(++calls===failAt)throw primary}};
    try{
     // where.c constructs the packed record, publishes FilterAdd, then IdxInsert.
     // A positive bit here survives a failed insert until execution disposal;
     // it is never a successful build or permission to resume that mutation.
     failed.filter.add(probe);assert.equal(failed.filter.absent(probe),false);
     if(failAt){await assert.rejects(failed.vm.insert(packed,interrupted),error=>error===primary);assert.equal(failed.vm.cacheStale,true);}
     else await failed.vm.insert(packed,interrupted);
    }finally{failed.filter.close();failed.vm.close();failed.arena.close();}
    assert.equal(budget.usedBytes,baseline);
    assert.equal(survivor.filter.absent(probe),false);
    assert.equal(await survivor.vm.seekBound(probe,'SeekGE',control),true);
    assert.equal(await survivor.vm.boundJump(probe,'IdxGT',control),false);
    await survivor.vm.column(2,out,control);assert.equal(out.integerValue(),7n);
    return calls;
   }
   const checkpoints=await run(0);assert.ok(checkpoints>0);t.diagnostic(`${encoding}: ${checkpoints} insertion checkpoints after FilterAdd`);
   for(let failAt=1;failAt<=checkpoints;failAt++)await run(failAt);
  }finally{fields.forEach(v=>v.release());out.release();survivor.filter.close();survivor.vm.close();survivor.arena.close();}
  assert.equal(budget.usedBytes,0);
 }
});

test('descriptor MakeRecord covering payload admission fails before FilterAdd and cursor publication',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve('SELECT u.blob FROM t o CROSS JOIN t u ON u.a COLLATE NOCASE=o.a AND u.b=o.b',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.blob]),encoding,plan);
  assert.deepEqual(d.fields,[s.a,s.b,s.blob,null]);assert.equal(d.bloom,true);
  const ops=[
   {code:'FilterInit',p1:8,bytes:10000},{code:'String8',p1:new TextEncoder().encode('é'),p2:1},{code:'Integer',p1:1n,p2:2},
   {code:'Blob',p1:new Uint8Array(6000),p2:3},{code:'Integer',p1:7n,p2:4},
   {code:'Integer',p1:0n,p2:7},{code:'Filter',p1:8,p2:8,p3:1,p4:2},{code:'Halt'},
   {code:'ResultRow',p1:7,p2:1},
   {code:'MakeRecord',p1:1,p2:4,p3:5},
   // Native source loads typed fields; VM still admits any UTF encoding scratch.
   {code:'Integer',p1:1n,p2:7},{code:'ResultRow',p1:7,p2:1},
   {code:'FilterAdd',p1:8,p3:1,p4:2},{code:'OpenEphemeral',p1:0,keyInfo:d.keyInfo},
   {code:'IdxInsert',p1:0,p2:5},{code:'Halt'}];
  function owner(maxBytes){return new VdbeStatement({encoding,registers:9,parameters:[],columns:[{name:'phase'}],maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes},ops},()=>{},()=>()=>{},()=>{});}
  // 10128 bytes are occupied by FilterInit. Reject a packed payload before
  // publication, rather than relying on a later Btree capacity failure.
  // Preserve the original cap as an early input-admission negative: it
  // cannot reach MakeRecord because FilterInit already owns all 10128 units.
  const original=owner(10128);
  try{
   let primary;await assert.rejects(original.step(),e=>{primary=e;return e.kind==='limit'});
   await assert.rejects(original.step(),e=>e===primary);
   assert.throws(()=>original.reset(),e=>e===primary);
  }finally{original.finalize();}
  // Native MakeRecord retains live input registers. String8('é') already
  // owns two database-encoded bytes; Blob owns6000. No MakeRecord conversion
  // scratch is needed for this producer (vdbe.c String8 converts before use).
  const failed=owner(10128+6002),survivor=owner(1000000);
  try{
   assert.equal(await survivor.step(),'row');assert.equal(survivor.column(0),0n);
   for(let run=0;run<2;run++){
    assert.equal(await failed.step(),'row');assert.equal(failed.column(0),0n);
    let primary;await assert.rejects(failed.step(),error=>{primary=error;return error.kind==='limit'});
    const rejected=failed.privateAccounting();
    assert.ok(rejected.executedOps.includes('MakeRecord'));
    assert.ok(!rejected.executedOps.includes('FilterAdd'));
    assert.ok(!rejected.executedOps.includes('OpenEphemeral'));
    assert.equal(rejected.ownedBytes,0);assert.equal(rejected.chargedBytes,rejected.refundedBytes);
    await assert.rejects(failed.step(),error=>error===primary);
    assert.throws(()=>failed.reset(),error=>error===primary);
   }
   assert.equal(await survivor.step(),'row');assert.equal(survivor.column(0),1n);
   assert.equal(await survivor.step(),'done');
  }finally{failed.finalize();survivor.finalize();}
 }
});

test('descriptor MakeRecord exact admission separates conversion scratch and retained bytes',async t=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve('SELECT u.blob FROM t o CROSS JOIN t u ON u.a COLLATE NOCASE=o.a AND u.b=o.b',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.blob]),encoding,plan);
  assert.deepEqual(d.fields,[s.a,s.b,s.blob,null]);
  const fields=['é',1n,new Uint8Array(6000),7n].map(v=>memFromPublic(v,encoding));
  let scratch,charge;
  try{
   scratch=fields.reduce((n,v)=>n+v.recordConversionBytes(undefined,encoding),0);
   fields[0].changeEncoding(encoding);charge=recordSize(fields)+64;
   // Four serial types, one is a 2-byte varint; header6, é2, 1 is
   // zero payload, BLOB6000, rowid7 is one byte =>6009 bytes.
   assert.equal(charge,6073);assert.equal(packRecord(fields,encoding).length,6009);
   assert.equal(scratch,0,'String8 has already converted the live input to database encoding');
  }finally{fields.forEach(v=>v.release());}
  // Preserve both pre-register-accounting threshold formulas as negatives.
  for(const oldCap of [10128+scratch+charge,10128+charge*2]){
   const vm=new VdbeStatement({encoding,registers:9,parameters:[],columns:[],maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes:oldCap},ops:[
    {code:'FilterInit',p1:8,bytes:10000},{code:'String8',p1:new TextEncoder().encode('é'),p2:1},
    {code:'Blob',p1:new Uint8Array(6000),p2:3},{code:'Integer',p1:1n,p2:2},{code:'Integer',p1:7n,p2:4},
    {code:'MakeRecord',p1:1,p2:4,p3:5},{code:'MakeRecord',p1:1,p2:4,p3:5},{code:'Halt'}]},()=>{},()=>()=>{},()=>{});
   try{let primary;await assert.rejects(vm.step(),e=>{primary=e;return e.kind==='limit'});assert.throws(()=>vm.reset(),e=>e===primary);}finally{vm.finalize();}
  }
  // Same-output replacement allocates a new immutable byte array; unlike
  // native reusable Mem.zMalloc, old/new packed owners coexist until publish.
  // String8 and Blob retain6002 input bytes alongside both packed outputs.
  const inputBytes=6002;
  const replacementThreshold=10128+inputBytes+charge*2;
  for(const delta of [-1,0]){
   const ops=[{code:'FilterInit',p1:8,bytes:10000},{code:'String8',p1:new TextEncoder().encode('é'),p2:1},
    {code:'Integer',p1:1n,p2:2},{code:'Blob',p1:new Uint8Array(6000),p2:3},{code:'Integer',p1:7n,p2:4},
    {code:'MakeRecord',p1:1,p2:4,p3:5},{code:'ResultRow',p1:4,p2:1},
    {code:'Integer',p1:9n,p2:4},{code:'MakeRecord',p1:1,p2:4,p3:5},
    // Retired record charge must be reusable while replacement stays live.
    {code:'FilterInit',p1:8,bytes:10000+charge},{code:'ResultRow',p1:4,p2:1},{code:'Halt'}];
   const vm=new VdbeStatement({encoding,registers:9,parameters:[],columns:[{name:'identity'}],maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes:replacementThreshold+delta},ops},()=>{},()=>()=>{},()=>{});
   try{for(let run=0;run<2;run++){
    assert.equal(await vm.step(),'row');assert.equal(vm.column(0),7n);
    const first=vm.privateAccounting();
    assert.equal(first.memBytes,inputBytes);assert.equal(first.recordBytes,charge);
    assert.equal(first.scratchBytes,0);assert.equal(first.ownedBytes,10128+inputBytes+charge);
    if(delta<0){let primary;await assert.rejects(vm.step(),e=>{primary=e;return e.kind==='limit'});await assert.rejects(vm.step(),e=>e===primary);assert.throws(()=>vm.reset(),e=>e===primary);}
    else{assert.equal(await vm.step(),'row');assert.equal(vm.column(0),9n);
     const replaced=vm.privateAccounting();assert.equal(replaced.recordBytes,charge);
     assert.equal(replaced.recordHighwaterBytes,charge*2);assert.equal(replaced.memBytes,inputBytes);
     assert.equal(await vm.step(),'done');if(!run)vm.reset();}
    const ended=vm.privateAccounting();assert.equal(ended.ownedBytes,0);
    assert.equal(ended.chargedBytes,ended.refundedBytes);
   }}finally{vm.finalize();}
  }
  t.diagnostic(`${encoding}: same-output replacement threshold ${replacementThreshold}`);
   // Exercise actual conversion scratch independently of String8's no-op
   // packing: numeric affinity scans nonnumeric TEXT then retains it.
   const text=memFromPublic('é',encoding);
   let numericScratch;try{numericScratch=text.recordConversionBytes('numeric',encoding);}finally{text.release();}
   assert.equal(numericScratch,72);
   const threshold=10128+inputBytes+numericScratch+charge;t.diagnostic(`${encoding}: threshold ${threshold}, scratch ${numericScratch}, retained ${charge}`);
  for(const delta of [-1,0]){
   const ops=[{code:'FilterInit',p1:8,bytes:10000},{code:'String8',p1:new TextEncoder().encode('é'),p2:1},
    {code:'Integer',p1:1n,p2:2},{code:'Blob',p1:new Uint8Array(6000),p2:3},{code:'Integer',p1:7n,p2:4},
    {code:'MakeRecord',p1:1,p2:4,p3:5,p4Affinity:['numeric']},
    // Spend released scan scratch on replacement filter while record stays live.
    {code:'FilterInit',p1:8,bytes:10000+numericScratch},{code:'FilterAdd',p1:8,p3:1,p4:2},
    {code:'Integer',p1:0n,p2:7},{code:'Filter',p1:8,p2:12,p3:1,p4:2},
    {code:'ResultRow',p1:7,p2:1},{code:'Halt'},
    {code:'Integer',p1:1n,p2:7},{code:'ResultRow',p1:7,p2:1},{code:'Halt'}];
   const vm=new VdbeStatement({encoding,registers:9,parameters:[],columns:[{name:'absent'}],maxWorkUnits:100000,maxResultBytes:10000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes:threshold+delta},ops},()=>{},()=>()=>{},()=>{});
   try{for(let run=0;run<2;run++){
    if(delta<0){let primary;await assert.rejects(vm.step(),e=>{primary=e;return e.kind==='limit'});assert.throws(()=>vm.reset(),e=>e===primary);}
    else{assert.equal(await vm.step(),'row');assert.equal(vm.column(0),0n);
     const packed=vm.privateAccounting();assert.equal(packed.recordBytes,charge);
     assert.equal(packed.scratchBytes,0);assert.equal(packed.scratchHighwaterBytes,numericScratch);
     assert.equal(packed.memBytes,inputBytes);
     assert.equal(await vm.step(),'done');if(!run)vm.reset();}
    const ended=vm.privateAccounting();assert.equal(ended.ownedBytes,0);assert.equal(ended.chargedBytes,ended.refundedBytes);
   }}finally{vm.finalize();}
  }
 }
});

test('descriptor packed replacement publication reaches inserted identity and covering bytes',async()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);s.t.indexes=[];
  const plan=resolve('SELECT u.blob FROM t o CROSS JOIN t u ON u.a COLLATE NOCASE=o.a AND u.b=o.b',s),clause=analyzeWhere(plan).clause;
  const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
  const candidate=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
  const d=wherePlanning.automaticIndexDescriptor(candidate,clause,0n,new Set([s.blob]),encoding,plan);
  assert.deepEqual(d.fields,[s.a,s.b,s.blob,null]);
  const payload=new Uint8Array(6100);for(let i=0;i<payload.length;i++)payload[i]=(i*37+11)&255;
  const ops=[{code:'OpenEphemeral',p1:0,keyInfo:d.keyInfo},
   {code:'String8',p1:new TextEncoder().encode('old'),p2:1},{code:'Integer',p1:1n,p2:2},{code:'Blob',p1:new Uint8Array(6000),p2:3},{code:'Integer',p1:7n,p2:4},
   {code:'MakeRecord',p1:1,p2:4,p3:5},
   {code:'String8',p1:new TextEncoder().encode('éΩ'),p2:1},{code:'Integer',p1:2n,p2:2},{code:'Blob',p1:payload,p2:3},{code:'Integer',p1:9n,p2:4},
   {code:'MakeRecord',p1:1,p2:4,p3:5},
   {code:'String8',p1:new TextEncoder().encode('later'),p2:1},{code:'Integer',p1:99n,p2:2},{code:'Blob',p1:new Uint8Array(1),p2:3},{code:'Integer',p1:11n,p2:4},
   {code:'IdxInsert',p1:0,p2:5,consumeRecord:true},
   {code:'Rewind',p1:0,p2:23},
   {code:'Column',p1:0,p2:6,p3:0},{code:'Column',p1:1,p2:7,p3:0},{code:'Column',p1:2,p2:8,p3:0},{code:'Column',p1:3,p2:9,p3:0},
   {code:'ResultRow',p1:6,p2:4},{code:'Halt'}];
  const vm=new VdbeStatement({encoding,registers:10,parameters:[],columns:['a','b','blob','rowid'].map(name=>({name})),maxWorkUnits:100000,maxResultBytes:100000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes:1000000},ops},()=>{},()=>()=>{},()=>{});
  try{for(let run=0;run<2;run++){
   assert.equal(await vm.step(),'row');assert.equal(vm.column(0),'éΩ');assert.equal(vm.column(1),2n);assert.deepEqual(vm.column(2),payload);assert.equal(vm.column(3),9n);
   assert.equal(await vm.step(),'done');if(!run)vm.reset();
  }}finally{vm.finalize();}
 }
});

test('packed VM Rewind empty and cleared owners branch before Column',async()=>{
 const s=schema('utf-8');s.t.indexes=[];
 const plan=resolve('SELECT u.blob FROM t o CROSS JOIN t u ON u.a=o.a',s),clause=analyzeWhere(plan).clause;
 const context={enabled:true,orOptimization:false,rightJoinDrain:false,orSubclause:false,correlated:false,recursive:false,ephemeral:false,costMultiplier:0n,sourcePrereq:0n};
 const c=wherePlanning.automaticIndexCandidates(plan.sources[1],1,clause,context)[0];
 const d=wherePlanning.automaticIndexDescriptor(c,clause,0n,new Set([s.blob]),'utf-8',plan);
 const ops=[{code:'OpenEphemeral',p1:0,keyInfo:d.keyInfo},{code:'Rewind',p1:0,p2:3},{code:'Halt'},
  {code:'Column',p1:0,p2:1,p3:0},{code:'ResultRow',p1:1,p2:1},{code:'ClearEphemeral',p1:0},
  {code:'Rewind',p1:0,p2:8},{code:'Halt'},{code:'Column',p1:0,p2:1,p3:0},{code:'ResultRow',p1:1,p2:1},{code:'Halt'}];
 const vm=new VdbeStatement({encoding:'utf-8',registers:2,parameters:[],columns:[{name:'empty'}],maxWorkUnits:100000,maxResultBytes:1000,privateStateLimits:{maxEntries:10,maxKeyBytes:10000,maxBytes:100000},ops},()=>{},()=>()=>{},()=>{});
 try{for(let run=0;run<2;run++){for(let row=0;row<2;row++){assert.equal(await vm.step(),'row');assert.equal(vm.column(0),null);}assert.equal(await vm.step(),'done');if(!run)vm.reset();}}finally{vm.finalize();}
});

test('ripe term scheduling retains correlation separately from cursor coverage',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  const plan=resolve('SELECT o.id,u.id FROM t o CROSS JOIN t u WHERE (SELECT x.a FROM t x WHERE x.id=o.id)=1 AND o.a IS NOT NULL AND o.blob IS NOT NULL',s);
  const terms=analyzeWhere(plan).clause.terms.filter(term=>!term.virtual);
  assert.deepEqual(terms.map(term=>term.variableSelect),[true,false,false]);
  assert.deepEqual(terms.map(term=>wherePlanning.termCoveredByIndex(plan,term.expression.reduction,plan.sources[0],s.i.physical)),[true,true,false]);
  const uncorrelated=resolve('SELECT o.id,u.id FROM t o CROSS JOIN t u WHERE (SELECT x.a FROM t x WHERE x.id=1)=1',s);
  assert.equal(analyzeWhere(uncorrelated).clause.terms[0].variableSelect,false);
  const alias=resolve('SELECT (SELECT x.a FROM t x WHERE x.id=o.id) AS v FROM t o CROSS JOIN t u WHERE v=1',s);
  assert.equal(analyzeWhere(alias).clause.terms[0].variableSelect,true);
  const rowid=resolve('SELECT o.id,u.id FROM t o CROSS JOIN t u WHERE o.id>0',s);
  assert.equal(wherePlanning.termCoveredByIndex(rowid,analyzeWhere(rowid).clause.terms[0].expression.reduction,rowid.sources[0],s.i.physical),true);
 }
});
const resolve=(sql,s)=>expandAndResolveSelect(parseSql(sql).statement,s);
test('nested compound substitution visits every resolved arm without capturing local aliases',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  const transient={...s.t,name:'o',tableName:'o',rootPage:0,indexes:[],columns:[col('k','INTEGER')]};
  const source=parseSql(`SELECT o.k,u.id FROM (SELECT id AS k FROM t) AS o CROSS JOIN t AS u
   WHERE u.id IN (SELECT o.k WHERE o.k>0 UNION ALL SELECT o.k WHERE o.k<10 UNION ALL SELECT o.id FROM t AS o WHERE o.id>0)` ).statement;
  const plan=expandAndResolveSelect(source,s,null,0,new Map([[0,transient]]));
  const mapped=spliceResolvedSource(plan,resolve('SELECT id AS k FROM t',s),0);
  const rebound=expandAndResolveSelect(mapped,s),child=rebound.nested[0];
  assert.equal(child.compoundArms.length,3);
  for(const arm of child.compoundArms.slice(0,2)){
   assert.equal(arm.result[0].source,rebound.sources[0]);
   assert.ok(arm.columnUses.length>=2);
   assert.ok(arm.columnUses.every(use=>use.source===rebound.sources[0]&&use.selectDepth===1));
  }
  const shadow=child.compoundArms[2];
  assert.equal(shadow.result[0].source,shadow.sources[0]);
  assert.ok(shadow.columnUses.every(use=>use.source===shadow.sources[0]&&use.selectDepth===0));
  assert.equal(child.source.arms[0].result[0].tokens[0].text,JSON.stringify(mapped.from.items[0].alias));  assert.equal(child.source.arms[1].result[0].tokens[0].text,JSON.stringify(mapped.from.items[0].alias));  assert.equal(child.source.arms[2].result[0].tokens[0].text,'o');
 }
});
test('derived substitution preflight retains resolved identity across caller ON and nested scopes',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  // select.c sqlite3ExpandSubquery installs a transient Table before
  // resolveSelectStep; substExpr later matches iTable/iColumn, not SQL names.
  // Supply that same descriptor boundary without invoking the still-red
  // multi-source flattening route or treating a derived alias as schema data.
  const transient=Object.freeze({...s.t,name:'o',tableName:'o',rootPage:0,indexes:Object.freeze([]),columns:Object.freeze([col('k','INTEGER')])});
  const sql=`SELECT o.k,u.id FROM (SELECT id AS k FROM t) AS o LEFT JOIN t AS u
   ON (u.a,u.b) IN (SELECT x.a,x.b FROM t AS x WHERE x.id=o.k)
   WHERE o.k IN (SELECT x.id FROM t AS x WHERE x.id=k)`;
  const source=parseSql(sql).statement;
  assert.ok(source.from.derived,'retain generated producer owner');
  const plan=expandAndResolveSelect(source,s,null,0,new Map([[0,transient]]));
  const owner=plan.sources[0];
  const spliced=spliceResolvedSource(plan,resolve('SELECT id AS k FROM t WHERE a IS NOT NULL',s),0);
  assert.equal(spliced.from.derived,undefined);
  assert.equal(spliced.from.items.length,2);
  assert.equal(spliced.from.items[1].joinFromLeft.left,true);
  assert.equal(spliced.result[0].alias,'k');
  assert.throws(()=>spliceResolvedSource(plan,resolve('SELECT DISTINCT id AS k FROM t',s),0),/eligibility/);
  assert.throws(()=>spliceResolvedSource(plan,resolve('SELECT * FROM t',s),0),/explicit/);
  assert.ok(spliced.where.tokens.some(token=>token.text==='AND'));
  const splicePlan=expandAndResolveSelect(spliced,s);
  assert.equal(splicePlan.result[0].source,splicePlan.sources[0]);
  for(const child of splicePlan.nested)assert.ok(child.columnUses.some(use=>use.source===splicePlan.sources[0]&&use.selectDepth===1));
  const collisionSource=parseSql(sql.replace('t AS x','t AS __flatten_0').replaceAll('x.a','__flatten_0.a').replaceAll('x.b','__flatten_0.b').replace('x.id=o.k','__flatten_0.id=o.k')).statement;
  const collisionPlan=expandAndResolveSelect(collisionSource,s,null,0,new Map([[0,transient]]));
  const collisionSplice=spliceResolvedSource(collisionPlan,resolve('SELECT id AS k FROM t',s),0);
  assert.equal(collisionSplice.from.items[0].alias,'__flatten_1');
  const collisionResolved=expandAndResolveSelect(collisionSplice,s);
  assert.ok(collisionResolved.nested[0].columnUses.some(use=>use.source===collisionResolved.sources[0]));
  assert.equal(owner.table,transient);
  assert.equal(plan.result[0].source,owner);
  assert.equal(plan.nested.length,2,'ON and WHERE have separate linked NameContexts');
  for(const child of plan.nested){
   const refs=child.columnUses.filter(use=>use.source===owner);
   assert.ok(refs.length>0,'qualified ON and bare WHERE both resolve to actual transient owner');
   assert.ok(refs.every(use=>use.columnIndex===0&&use.selectDepth===1));
   assert.equal(child.correlated,true);
  }
  const replacements=parseSql('SELECT t.id FROM t').statement.result;
  // Producer bare columns must keep their original owner after being moved
  // below a child that has its own table with the same column name.
  const producerPlan=resolve('SELECT id AS k FROM t WHERE a IS NOT NULL',s);
  const qualifiedProducer=qualifyResolvedSource(producerPlan,producerPlan.sources[0],'fresh producer');
  const moved=substituteResolvedColumns(plan,owner,qualifiedProducer.result);
  const movedFrom=Object.freeze(Object.assign([...moved.from],{...moved.from,items:Object.freeze([{...producerPlan.source.from.items[0],alias:'fresh producer'},moved.from.items[1]])}));
  // Expression substitution does not splice SrcItems. The old descriptor
  // still declares k, not the physical producer's id: retain this negative.
  assert.throws(()=>expandAndResolveSelect({...moved,from:movedFrom},s),/no such column: fresh producer.id/);
  // flattenSubquery's caller replaces both SrcItem and subquery ownership.
  const {derived:oldDerived,derivedSources:oldDerivedSources,...movedPhysicalFrom}=movedFrom;
  assert.equal(oldDerived.index,0);
  assert.ok(!oldDerivedSources?.some(item=>item.index!==0));
  const physical=Object.freeze(Object.assign([...movedFrom],movedPhysicalFrom));
  const movedPlan=expandAndResolveSelect({...moved,from:physical},s);
  assert.equal(movedPlan.sources[0].table,s.t);
  assert.equal(movedPlan.result[0].source,movedPlan.sources[0]);
  for(const child of movedPlan.nested)assert.ok(child.columnUses.some(use=>use.source===movedPlan.sources[0]&&use.selectDepth===1));
  const qualifiedFrom=Object.freeze(Object.assign([...qualifiedProducer.from],{...qualifiedProducer.from,items:Object.freeze([{...qualifiedProducer.from.items[0],alias:'fresh producer'}])}));
  const qualifiedPlan=expandAndResolveSelect({...qualifiedProducer,from:qualifiedFrom},s);
  assert.ok(qualifiedPlan.columnUses.every(use=>use.source===qualifiedPlan.sources[0]));
  assert.equal(qualifiedPlan.result[0].columnIndex,-1);
  const hiddenRowidTable={...s.t,columns:Object.freeze([...s.t.columns,col('rowid','TEXT')])};
  const hiddenRowidSchema={...s,tables:new Map([['t',hiddenRowidTable]])};
  const hiddenPlan=resolve('SELECT id FROM t',hiddenRowidSchema);
  const hiddenQualified=qualifyResolvedSource(hiddenPlan,hiddenPlan.sources[0],'p');
  const hiddenFrom=Object.freeze(Object.assign([...hiddenQualified.from],{...hiddenQualified.from,items:Object.freeze([{...hiddenQualified.from.items[0],alias:'p'}])}));
  assert.equal(expandAndResolveSelect({...hiddenQualified,from:hiddenFrom},hiddenRowidSchema).result[0].columnIndex,-1,'named rowid must not capture the INTEGER PRIMARY KEY');
  const substituted=substituteResolvedColumns(plan,owner,replacements);
  assert.deepEqual(substituted.result[0].tokens.map(token=>token.text),['t','.','id']);
  const physicalFrom=Object.freeze(Object.assign([...substituted.from],{...substituted.from,items:Object.freeze([parseSql('SELECT id FROM t').statement.from.items[0],substituted.from.items[1]])}));
  assert.throws(()=>expandAndResolveSelect({...substituted,from:physicalFrom},s),/no such column: t.id/);
  const {derived:reboundDerived,derivedSources:reboundDerivedSources,...reboundFrom}=physicalFrom;
  assert.equal(reboundDerived.index,0);
  assert.ok(!reboundDerivedSources?.some(item=>item.index!==0));
  const rebound=expandAndResolveSelect({...substituted,from:Object.freeze(Object.assign([...physicalFrom],reboundFrom))},s);
  assert.equal(rebound.result[0].source,rebound.sources[0]);
  for(const child of rebound.nested)assert.ok(child.columnUses.some(use=>use.source===rebound.sources[0]&&use.columnIndex===-1&&use.selectDepth===1),JSON.stringify(child.columnUses.map(use=>({name:use.source.alias??use.source.tableName,depth:use.selectDepth,col:use.columnIndex,tokens:use.expression.signature}))));
  assert.throws(()=>substituteResolvedColumns(plan,plan.sources[1],replacements),/transient rowid/);
  // A spelling collision in a child is local, not an enclosing reference.
  const shadow=parseSql('SELECT o.k FROM (SELECT id AS k FROM t) AS o CROSS JOIN t AS u WHERE o.k IN (SELECT o.id FROM t AS o)').statement;
  const shadowPlan=expandAndResolveSelect(shadow,s,null,0,new Map([[0,transient]]));
  assert.equal(shadowPlan.nested[0].correlated,false);
  const shadowMapped=substituteResolvedColumns(shadowPlan,shadowPlan.sources[0],replacements);
  assert.equal(shadowMapped.where.reduction.children.find(node=>node.kind==='reduction'&&node.signature.startsWith('select ::=')).semantic.result[0].tokens.map(token=>token.text).join(''),'o.id');
  const collated=expandAndResolveSelect(parseSql('SELECT (o.k COLLATE NOCASE) FROM (SELECT id AS k FROM t) AS o CROSS JOIN t AS u').statement,s,null,0,new Map([[0,transient]]));
  assert.ok(substituteResolvedColumns(collated,collated.sources[0],replacements).result[0].tokens.some(token=>token.text==='NOCASE'));
  assert.ok(shadowPlan.nested[0].columnUses.every(use=>use.source!==shadowPlan.sources[0]));
  // Replacing unresolved bare names before this check would silently choose
  // the producer when the correct native result is an ambiguity error.
  const ambiguous=Object.freeze({...transient,columns:Object.freeze([col('id','INTEGER')])});
  assert.throws(()=>expandAndResolveSelect(parseSql('SELECT id FROM (SELECT id FROM t) AS o CROSS JOIN t AS u').statement,s,null,0,new Map([[0,ambiguous]])),/ambiguous column name: id/);
 }
});
test('correlated vector field prerequisites survive LEFT and OR clause ownership',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const placement of ['where','left-on','left-where','or']){
  const s=schema(encoding),atom="(u.a,u.b) IN (SELECT x.a,x.b FROM t AS x WHERE x.id=o.id)";
  const predicate=placement==='or'?`(${atom} AND u.id>0) OR (${atom} AND u.id<0)`:atom;
  const join=placement.startsWith('left')?'LEFT JOIN':'CROSS JOIN';
  const sql=`SELECT o.id,u.id FROM t AS o ${join} t AS u INDEXED BY i_ab ${placement==='left-on'?`ON ${predicate}`:placement==='left-where'?`ON u.id=o.id WHERE ${predicate}`:`WHERE ${predicate}`}`;
  const resolved=resolve(sql,s),planned=planWhere(resolved,{neededColumns:[new Set([s.id]),new Set([s.id])],orderBy:[]});
  let witnessed=0;
  // Child IDs are clause-local, including recursive OR/AND owners.
  const visit=clause=>{for(const parent of clause.terms){
   if(parent.info?.clause)visit(parent.info.clause);
   const children=clause.terms.filter(t=>t.parentId===parent.id&&t.inField!==undefined);
   if(!children.length)continue;witnessed++;
   assert.deepEqual(children.map(t=>t.inField),[0,1],sql);
   assert.deepEqual(parent.childIds,children.map(t=>t.id),sql);
   assert.equal(children[0].inSelectRhs,children[1].inSelectRhs,sql);
   for(const child of children){
    assert.equal(child.inSelectRhs.prereq,sourceBit(0),sql);
    assert.equal(child.prereqRight,sourceBit(0),sql);
    assert.equal(child.left.source,resolved.sources[1],sql);
    assert.equal(child.outerJoinSafe.mayOmitResidual,false,sql);
    assert.equal(child.origin.kind,placement==='left-on'?'join-on':'where',sql);
   }
  }};visit(planned.analysis.clause);
  assert.ok(witnessed>0,sql);
  const rhs=planned.path.loops.find(loop=>loop.sourceOrdinal===1);assert.ok(rhs,sql);
  assert.equal(rhs.prereq&sourceBit(0),sourceBit(0),sql);
  assert.ok(planned.path.loops.findIndex(loop=>loop.sourceOrdinal===0)<planned.path.loops.indexOf(rhs),sql);
 }
});
test('vector SELECT-IN OR arms retain multi-or candidate admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding),request={neededColumns:[new Set([s.a])],orderBy:[]};
  assert.ok(planWhere(resolve("SELECT a FROM t WHERE a IN (SELECT 'x') OR a='y'",s),request).path.loops.some(loop=>loop.kind==='multi-or'));
  const vector=planWhere(resolve("SELECT a FROM t INDEXED BY i_ab WHERE (b,a) IN (SELECT 1.5,'x') OR (a,b) IN (SELECT 'y',2.5)",s),request);
  assert.ok(vector.path.loops.some(loop=>loop.kind==='multi-or'),`${encoding}: vector field children must admit OR branches, not a forced full index scan`);
 }
});
test('whereLoopInsert keeps the cheaper represented IN/range proposal',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  const r=resolve("SELECT a FROM t INDEXED BY i_ab WHERE a IN ('x','y') AND a >= 'w' AND a < 'z' AND b >= 1.5 AND b < 3.0",s);
  const analyzed=analyzeWhere(r);
  const caps=btreeLoops(r.sources[0],0,analyzed.clause,{forcedIndex:s.i,neededColumns:new Set([s.a]),orderBy:[]}).filter(loop=>loop.kind==='index').map(loop=>loop.capability);
  assert.ok(caps.some(cap=>cap.equalitySlots[0]?.operator==='in'&&cap.lower?.operator==='ge'&&cap.upper?.operator==='lt'&&cap.lower?.fieldOrdinal===1&&cap.upper?.fieldOrdinal===1),`${encoding}: IN prefix with second-slot bounds`);
  assert.equal(caps.length,1,`${encoding}: dominated same-sort first-slot range is discarded`);
 }
});
// whereLoopFindLesser compares equal-sort costs: default index selectivity may
// dominate an IPK range; keep the independently driven NOT INDEXED rowid control.
test('production split/analyze commutes operands and derives rowid/range masks',()=>{const s=schema(),r=resolve("SELECT a FROM t WHERE 5 < id AND a COLLATE nocase = 'x' AND b <= 1.5",s),a=analyzeWhere(r);assert.equal(a.clause.terms.length,3);assert.equal(a.clause.terms[0].operator,'gt');assert.equal(a.clause.terms[0].originalIndexedOperand,'right');assert.equal(a.clause.terms[0].left.rowid,true);assert.equal(a.clause.terms[1].effectiveCollation,'nocase');assert.equal(a.clause.terms[2].rightAffinity,null);const loops=btreeLoops(r.sources[0],0,a.clause,{forcedIndex:null,neededColumns:new Set([s.a,s.blob]),orderBy:[]});assert.equal(loops.length,1);assert.equal(loops[0].capability.index,s.i);assert.equal(loops[0].capability.equalitySlots.length,1);const rowOnly=resolve('SELECT a FROM t NOT INDEXED WHERE 5 < id',s);const rowLoops=btreeLoops(rowOnly.sources[0],0,analyzeWhere(rowOnly).clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]});assert.equal(rowLoops[0].kind,'rowid');assert.equal(rowLoops[0].capability.rowidLower.term.operator,'gt');
const onlyB=analyzeWhere(resolve('SELECT a FROM t WHERE b>1',s));const bLoop=btreeLoops(r.sources[0],0,onlyB.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[]});assert.deepEqual(bLoop.map(x=>x.kind),['index']);assert.ok(bLoop.slice(1).every(x=>x.capability.covering&&x.capability.constrainedFields===0));const selected=planWhere(r,{neededColumns:[new Set([s.a,s.blob])],orderBy:[]});assert.equal(selected.path.loops[0].capability.index,s.i);assert.equal(selected.path.loops[0].capability.equalitySlots[0].term,selected.analysis.clause.terms[1]);});
test('gates NOT INDEXED, forced full index and pointless index; RIGHT/FULL fallback unchanged',()=>{const s=schema(),r=resolve('SELECT a FROM t',s),a=analyzeWhere(r);assert.deepEqual(btreeLoops(r.sources[0],0,a.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[]}).map(x=>x.kind),['index']);assert.deepEqual(btreeLoops(r.sources[0],0,a.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[{sourceOrdinal:0,column:s.a,descending:false,collation:'nocase'}]}).map(x=>x.capability.index),[s.iblob,s.i]);assert.deepEqual(btreeLoops(r.sources[0],0,a.clause,{forcedIndex:s.i,neededColumns:new Set(),orderBy:[]}).map(x=>x.kind),['index']);assert.deepEqual(btreeLoops(r.sources[0],0,a.clause,{forcedIndex:null,notIndexed:true,neededColumns:new Set(),orderBy:[]}).map(x=>x.kind),['table-scan']);const row=resolve('SELECT a FROM t WHERE id=1',s),rowAnalysis=analyzeWhere(row);assert.deepEqual(btreeLoops(row.sources[0],0,rowAnalysis.clause,{forcedIndex:null,notIndexed:true,neededColumns:new Set(),orderBy:[]}).map(x=>x.kind),['rowid']);assert.throws(()=>btreeLoops(r.sources[0],0,a.clause,{forcedIndex:s.i,notIndexed:true,neededColumns:new Set(),orderBy:[]}),WherePlanningUnsupportedError);const rr=resolve('SELECT t.a FROM t RIGHT JOIN t AS u ON t.id=u.id',s);assert.deepEqual(analyzeWhere(rr),{clause:{split:'and',terms:[],outer:null},plannerEligible:false,fallback:'right-full'});});
test('all encodings flow analysis through admission, candidate and selected identity',()=>{for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [sql,affinity,operator,orientation] of [["SELECT a FROM t WHERE a='01'",null,'eq','left'],["SELECT a FROM t WHERE 'z'=a COLLATE nocase",null,'eq','right'],["SELECT a FROM t WHERE a='x' AND b=9007199254740991",null,'eq','left'],["SELECT a FROM t WHERE a='x' AND b<9007199254740991.5",null,'lt','left'],["SELECT a FROM t WHERE blob=x'00ff'",null,'eq','left'],["SELECT a FROM t WHERE a = NULL",null,'eq','left'],["SELECT a FROM t WHERE a IS NULL",null,'is-null','left']]){const s=schema(encoding),r=resolve(sql,s),analysis=analyzeWhere(r),term=analysis.clause.terms.at(-1),loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]}),candidate=loops.find(x=>x.kind==='index'&&(x.capability.equalitySlots.some(a=>a.term===term)||x.capability.lower?.term===term||x.capability.upper?.term===term));assert.equal(s.i.physical.keyInfo.encoding,encoding);assert.equal(term.rightAffinity,affinity);assert.equal(term.operator,operator);assert.equal(term.originalIndexedOperand,orientation);assert.ok(candidate);const admission=candidate.capability.equalitySlots.find(a=>a.term===term)??(candidate.capability.lower?.term===term?candidate.capability.lower:candidate.capability.upper);assert.equal(admission.physicalIndex,sql.includes('blob=')?s.iblob.physical:s.i.physical);assert.equal(admission.term,term);if(sql.includes('= NULL'))assert.equal(admission.comparison.kind,'comparison');if(sql.includes('IS NULL'))assert.equal(admission.comparison.kind,'is-null');const selected=planWhere(r,{neededColumns:[new Set([s.a])],orderBy:[]});assert.ok(selected.path.loops[0].capability?.physicalIndex);assert.equal(selected.path.loops[0].capability.physicalIndex.keyInfo.encoding,encoding);}});
test('LEFT provenance prerequisites and N-best LogEst path selection',()=>{const s=schema(),r=resolve('SELECT t.a FROM t LEFT JOIN t AS u ON u.a=t.a WHERE t.id>0',s),a=analyzeWhere(r),on=a.clause.terms.find(x=>x.origin.kind==='join-on');assert.ok(on);assert.equal(on.prereqRight,sourceBit(0));assert.equal(on.outerJoinSafe.mayOmitResidual,false);assert.equal(logEstAdd(10n,10n),20n);const mk=(source,n,prereq,cost,rows)=>Object.freeze({source,sourceOrdinal:n,prereq,capability:null,kind:'table-scan',setupCost:0n,runCost:cost,outputRows:rows,terms:Object.freeze([])});const p=wherePathSolver([[mk(r.sources[0],0,0n,20n,10n)],[mk(r.sources[1],1,sourceBit(0),5n,1n)]],2);assert.deepEqual(p.loops.map(x=>x.sourceOrdinal),[0,1]);});

test('LEFT barriers constrain every production candidate for ON and WHERE orientations',()=>{const s=schema();for(const sql of ["SELECT t.a FROM t LEFT JOIN t AS u ON u.id=t.id WHERE u.id>0","SELECT t.a FROM t LEFT JOIN t AS u ON t.id=u.id WHERE 0<u.id"]){const r=resolve(sql,s),selection=planWhere(r,{neededColumns:[new Set([s.a]),new Set([s.id])],orderBy:[]});assert.deepEqual(selection.path.loops.map(x=>x.sourceOrdinal),[0,1]);const rhs=selection.path.loops[1];assert.equal(rhs.prereq&sourceBit(0),sourceBit(0));assert.ok(selection.analysis.clause.terms.some(term=>term.origin.kind==='join-on'&&term.outerJoinSafe.mayOmitResidual===false));}const empty=resolve('SELECT t.a FROM t LEFT JOIN t AS u ON 0',s),emptyPlan=planWhere(empty,{neededColumns:[new Set([s.a]),new Set()],orderBy:[]});assert.deepEqual(emptyPlan.path.loops.map(x=>x.sourceOrdinal),[0,1]);assert.equal(emptyPlan.path.loops[1].prereq,sourceBit(0));});

test('pinned choice widths, dominance and prerequisite-delayed alternatives are deterministic',()=>{assert.deepEqual([1,2,3,9].map(wherePathChoiceWidth),[1,5,12,12]);const s=schema(),r=resolve('SELECT a FROM t',s),mk=(n,prereq,cost,rows,kind='table-scan')=>Object.freeze({source:{...r.sources[0],cursorId:n},sourceOrdinal:n,prereq,capability:null,kind,setupCost:0n,runCost:cost,outputRows:rows,terms:Object.freeze([])});const dominated=mk(0,0n,30n,30n),winner=mk(0,0n,30n,10n),later=mk(1,sourceBit(0),5n,1n);assert.equal(wherePathSolver([[dominated,winner],[later]],2).loops[0],winner);const groups=[[mk(0,0n,5n,60n),mk(0,0n,15n,0n)],[mk(1,0n,8n,20n)],[mk(2,sourceBit(1),2n,1n)]];const a=wherePathSolver(groups,3),b=wherePathSolver(groups,3);assert.deepEqual(a.loops.map(x=>[x.sourceOrdinal,x.runCost]),b.loops.map(x=>[x.sourceOrdinal,x.runCost]));assert.equal(a.ready,7n);const truncated=wherePathSolver(groups,3,1);assert.equal(truncated.ready,7n);assert.deepEqual(wherePathSolver(groups,3,1).loops,truncated.loops);});

// Covering-width alternatives may precede i_ab; certify the physical owner, not list position.
test('composite order skips equality-fixed prefix and rowid tail covers explicit need',()=>{const s=schema(),r=resolve("SELECT id FROM t WHERE a='x'",s),analysis=analyzeWhere(r);for(const [order,expected,reverse] of [[[[s.a,false],[s.b,true]],2,false],[[[s.a,true],[s.b,false]],2,true],[[[s.a,false]],1,false]]){const requirements=order.map(([column,descending])=>({sourceOrdinal:0,column,descending,collation:column===s.a?'nocase':'binary'}));const ix=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([ROWID_NEEDED]),orderBy:requirements}).find(x=>x.capability.index===s.i);assert.ok(ix);assert.equal(ix.capability.orderTermsSatisfied,expected);assert.equal(ix.capability.reverse,reverse);assert.equal(ix.capability.covering,true);assert.equal(ix.capability.needsTableLookup,false);}});

test('ordinal index exclusion preserves resolved owners and unrelated forced index candidates',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  const resolved=resolve("SELECT x.id,u.a FROM t AS x JOIN t AS u INDEXED BY i_ab ON u.a=x.a WHERE x.a='x' AND u.a='x'",s);
  const needed=resolved.sources.map(()=>new Set([s.a]));
  const ordinary=planWhere(resolved,{neededColumns:needed,orderBy:[]});
  assert.equal(ordinary.path.loops.find(loop=>loop.sourceOrdinal===0)?.kind,'index',`${encoding}: exclusion changes an eligible index path`);
  assert.ok(ordinary.analysis.clause.terms.some(term=>term.left?.source===resolved.sources[0]),`${encoding}: original first owner`);
  const excluded=planWhere(resolved,{neededColumns:needed,orderBy:[],excludedIndexSources:new Set([0])});
  assert.equal(excluded.analysis.clause.terms.some(term=>term.left?.source===resolved.sources[0]),true,`${encoding}: unchanged term owner`);
  assert.equal(excluded.path.loops.find(loop=>loop.sourceOrdinal===0)?.source,resolved.sources[0],`${encoding}: original source retained`);
  assert.equal(excluded.path.loops.find(loop=>loop.sourceOrdinal===0)?.kind!=='index',true,`${encoding}: first source excluded`);
  const forced=excluded.path.loops.find(loop=>loop.sourceOrdinal===1);
  assert.equal(forced?.source,resolved.sources[1],`${encoding}: unrelated owner retained`);
  assert.equal(forced?.kind,'index',`${encoding}: unrelated forced candidate retained`);
  assert.equal(forced?.capability?.physicalIndex,s.i.physical,`${encoding}: exact physical descriptor retained`);
  assert.throws(()=>planWhere(resolved,{neededColumns:needed,orderBy:[],excludedIndexSources:new Set([1])}),error=>error instanceof WherePlanningUnsupportedError&&/INDEXED BY and NOT INDEXED conflict/.test(error.message),`${encoding}: forced exclusion classification`);
 }
});

// where.c wherePathSatisfiesOrderBy WHERE_ONEROW preserves a later loop's order.
// The separate non-singleton multi-source test below still requires zero credit.
test('singleton IPK prefix preserves later local reverse order across source permutations',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  for(const sql of [
   "SELECT u.b FROM t AS x JOIN t AS u INDEXED BY i_ab ON u.a=x.a WHERE x.id=2 AND u.b>=1 ORDER BY u.b ASC",
   "SELECT u.b FROM t AS u INDEXED BY i_ab JOIN t AS x ON u.a=x.a WHERE x.id=2 AND u.b>=1 ORDER BY u.b ASC",
  ]){
   const resolved=resolve(sql,s),ordinal=resolved.sources.findIndex(source=>source.alias==='u');
   const requirement={sourceOrdinal:ordinal,column:s.b,descending:false,collation:'binary'};
   const selected=planWhere(resolved,{neededColumns:resolved.sources.map(()=>new Set([s.b])),orderBy:[requirement]});
   const inner=selected.path.loops.find(loop=>loop.sourceOrdinal===ordinal);
   assert.equal(inner.kind,'index',`${encoding}/${ordinal}: forced index selected`);
   assert.equal(inner.capability.physicalIndex,s.i.physical);
   assert.equal(inner.capability.reverse,true,`${encoding}/${ordinal}: declared DESC b needs local reverse`);
   assert.equal(inner.capability.orderTermsSatisfied,1,`${encoding}/${ordinal}: local physical order`);
   assert.equal(selected.path.orderTermsSatisfied,1,`${encoding}/${ordinal}: singleton IPK prefix preserves order`);assert.equal(selected.path.loops[0].kind,'rowid');assert.ok(selected.path.loops[0].capability.rowidEquality);
  }
 }
});

test('WITHOUT ROWID secondary layout appends immutable primary-key suffix and plans represented covering access',()=>{const s=schema('utf-8',true);assert.ok(s.i.physical);assert.deepEqual(s.i.physical.fields.map(field=>field.role),['declared','declared','primary-key-suffix']);assert.equal(s.i.physical.fields[2].column,s.id);assert.equal(s.i.physical.keyInfo,s.i.physical.keyInfo);assert.deepEqual(s.i.physical.keyInfo.terms[2],{collation:'binary',desc:false,nullsLarge:false});const r=resolve("SELECT a FROM t INDEXED BY i_ab WHERE a='x'",s),selected=planWhere(r,{neededColumns:[new Set([s.a])],orderBy:[]});assert.equal(selected.path.loops[0].kind,'index');assert.equal(selected.path.loops[0].capability.physicalIndex,s.i.physical);assert.equal(selected.path.loops[0].capability.covering,true);assert.equal(selected.path.loops[0].capability.needsTableLookup,false);const normal=schema(),normalResolved=resolve('SELECT a FROM t',normal),normalPlan=planWhere(normalResolved,{neededColumns:[new Set([normal.a])],orderBy:[]});assert.equal(normalPlan.path.loops[0].kind,'index');assert.equal(normalPlan.path.loops[0].capability.covering,true);});

test('LEFT outer-ON extraRight keeps preserved-side equality/range residual',()=>{const s=schema();for(const [on,kind] of [['t.id=1','rowid'],['t.a>\'m\'','index']]){const r=resolve(`SELECT t.a FROM t LEFT JOIN t AS u ON ${on}`,s),analysis=analyzeWhere(r),preserved=analysis.clause.terms.find(term=>term.origin.kind==='join-on'&&term.left?.sourceOrdinal===0);assert.ok(preserved);assert.equal(preserved.outerJoinSafe.mayDrive,false);const loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]});assert.equal(loops.some(loop=>loop.kind===kind&&loop.capability&&(loop.capability.rowidEquality?.term===preserved||loop.capability.lower?.term===preserved)),false);const selected=planWhere(r,{neededColumns:[new Set([s.a]),new Set()],orderBy:[]});assert.equal(selected.path.loops[0].capability?.rowidEquality?.term===preserved||selected.path.loops[0].capability?.lower?.term===preserved,false);const wr=resolve(`SELECT t.a FROM t LEFT JOIN t AS u ON 1 WHERE ${on}`,s),wa=analyzeWhere(wr),whereTerm=wa.clause.terms.find(term=>term.origin.kind==='where');assert.equal(whereTerm.outerJoinSafe.mayDrive,true);assert.ok(btreeLoops(wr.sources[0],0,wa.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]}).some(loop=>loop.kind===kind));}const right=resolve("SELECT t.a FROM t LEFT JOIN t AS u ON u.a='x'",s),rightAnalysis=analyzeWhere(right),rightTerm=rightAnalysis.clause.terms.find(term=>term.origin.kind==='join-on');assert.equal(rightTerm.outerJoinSafe.mayDrive,true);assert.ok(btreeLoops(right.sources[1],1,rightAnalysis.clause,{forcedIndex:null,sourcePrereq:sourceBit(0),neededColumns:new Set([s.a]),orderBy:[]}).some(loop=>loop.kind==='index'));});

test('both-column analysis publishes exact virtual commuted children and orientation-stable RHS admission',()=>{const s=schema();for(const join of ['JOIN','LEFT JOIN']){const seen=[];for(const on of ['t.a=u.a','u.a=t.a']){const r=resolve(`SELECT t.a FROM t ${join} t AS u ON ${on}`,s),analysis=analyzeWhere(r),parent=analysis.clause.terms.find(term=>!term.virtual),child=analysis.clause.terms.find(term=>term.virtual);assert.ok(parent&&child);assert.deepEqual(parent.childIds,[child.id]);assert.equal(child.parentId,parent.id);assert.equal(child.origin.kind,'derived');assert.equal(child.origin.reason,'commuted');assert.equal(child.operator,parent.operator);assert.equal(child.effectiveCollation,parent.effectiveCollation);assert.equal(child.left.sourceOrdinal,parent.left.sourceOrdinal===0?1:0);assert.equal(child.prereqRight,sourceBit(parent.left.sourceOrdinal));const rhs=analysis.clause.terms.find(term=>term.left?.sourceOrdinal===1);assert.ok(rhs);if(join==='LEFT JOIN')assert.equal(analysis.clause.terms.find(term=>term.left?.sourceOrdinal===0).outerJoinSafe.mayDrive,false);assert.equal(rhs.outerJoinSafe.mayDrive,true);const loops=btreeLoops(r.sources[1],1,analysis.clause,{forcedIndex:null,sourcePrereq:sourceBit(0),neededColumns:new Set([s.a]),orderBy:[]}),ix=loops.find(loop=>loop.kind==='index');assert.ok(ix);const admission=ix.capability.equalitySlots[0];assert.equal(admission.term,rhs);assert.equal(admission.field,s.i.physical.fields[0]);seen.push(admission.field);}assert.equal(seen[0],seen[1]);}});

test('three-source LEFT then INNER/CROSS barriers retain nullable side before later source',()=>{const s=schema();for(const tail of ['JOIN t AS v ON u.a=v.a','CROSS JOIN t AS v']){const r=resolve(`SELECT t.a FROM t LEFT JOIN t AS u ON t.a=u.a ${tail}`,s),selection=planWhere(r,{neededColumns:[new Set([s.a]),new Set([s.a]),new Set([s.a])],orderBy:[]});assert.deepEqual(selection.path.loops.map(loop=>loop.sourceOrdinal),[0,1,2]);const third=selection.path.loops[2];assert.equal(third.prereq&(sourceBit(0)|sourceBit(1)),sourceBit(0)|sourceBit(1));if(tail.startsWith('JOIN')){const parent=selection.analysis.clause.terms.find(term=>term.origin.kind==='join-on'&&term.origin.rightSource===2),nullable=selection.analysis.clause.terms.find(term=>term.parentId===parent?.id&&term.left?.sourceOrdinal===2);assert.ok(parent&&nullable);assert.equal(nullable.prereqRight,sourceBit(1));}}});

test('compare affinity follows expression affinity, not literal storage class, in every encoding',()=>{for(const encoding of ['utf-8','utf-16le','utf-16be']){const s=schema(encoding);for(const sql of ["SELECT a FROM t WHERE a=1","SELECT a FROM t WHERE 1=a","SELECT a FROM t WHERE a='nonnumeric'","SELECT a FROM t WHERE a=NULL","SELECT a FROM t WHERE NULL=a","SELECT a FROM t WHERE a='x' AND b='1'","SELECT a FROM t WHERE a='x' AND 'nonnumeric'=b","SELECT a FROM t WHERE a='x' AND b=9007199254740991","SELECT a FROM t WHERE a='x' AND 9007199254740991.5>b","SELECT a FROM t WHERE blob='text'","SELECT a FROM t WHERE x'00ff'=blob"]){const r=resolve(sql,s),analysis=analyzeWhere(r),term=analysis.clause.terms.at(-1),loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]}),ix=loops.find(loop=>loop.kind==='index'&&[...loop.capability.equalitySlots,loop.capability.lower,loop.capability.upper].some(a=>a?.term===term));assert.ok(ix,`${encoding}: ${sql}`);const admission=[...ix.capability.equalitySlots,ix.capability.lower,ix.capability.upper].find(a=>a?.term===term);assert.equal(admission.term,term);assert.equal(admission.physicalIndex.keyInfo.encoding,encoding);const selected=planWhere(r,{neededColumns:[new Set([s.a])],orderBy:[]});assert.ok(selected.path.loops[0].capability?.physicalIndex);}
 for(const sql of ["SELECT x.a FROM t AS x JOIN t AS y ON x.a=y.b","SELECT x.a FROM t AS x JOIN t AS y ON x.b=y.a","SELECT a FROM t WHERE a COLLATE binary='x'"]){const r=resolve(sql,s),analysis=analyzeWhere(r),target=analysis.clause.terms.find(term=>term.left?.sourceOrdinal===0),loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:[]});assert.equal(loops.some(loop=>loop.kind==='index'&&[...loop.capability.equalitySlots,loop.capability.lower,loop.capability.upper].some(a=>a?.term===target)),false,`${encoding}: ${sql}`);}}});

test('loop alternatives preserve exact admissions and are text-order invariant',()=>{const s=schema();for(const pair of [["t.a=u.a AND t.a='x'","t.a='x' AND t.a=u.a"],["t.a>u.a AND t.a>'m' AND t.a<'z'","t.a<'z' AND t.a>'m' AND t.a>u.a"]]){const selected=[];for(const predicates of pair){const r=resolve(`SELECT t.a FROM t JOIN t AS u ON 1 WHERE ${predicates}`,s),analysis=analyzeWhere(r),loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:s.i,neededColumns:new Set([s.a]),orderBy:[]}),indexLoops=loops.filter(loop=>loop.kind==='index');assert.ok(indexLoops.length>=1);assert.ok(indexLoops.some(loop=>loop.prereq===0n));for(const loop of indexLoops)for(const admission of [...loop.capability.equalitySlots,loop.capability.lower,loop.capability.upper].filter(Boolean))assert.equal(admission.term,analysis.clause.terms[admission.term.id]);selected.push(planWhere(r,{neededColumns:[new Set([s.a]),new Set()],orderBy:[]}).path.loops[0].prereq);}assert.deepEqual(selected,[0n,0n]);}const left=resolve("SELECT t.a FROM t LEFT JOIN t AS u ON t.a=u.a WHERE t.a='x'",s),lp=planWhere(left,{neededColumns:[new Set([s.a]),new Set()],orderBy:[]});assert.equal(lp.path.loops[0].prereq,0n);assert.equal(lp.path.loops[0].capability.equalitySlots[0].term.origin.kind,'where');});

test('multi-source path retains only the proven outer order prefix',()=>{const s=schema(),r=resolve('SELECT t.a FROM t JOIN t AS u ON 1',s),order=[{sourceOrdinal:1,column:s.a,descending:false,collation:'nocase'}],analysis=analyzeWhere(r),groups=r.sources.map((source,i)=>btreeLoops(source,i,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.a]),orderBy:order}));assert.ok(groups[1].some(loop=>loop.capability?.orderTermsSatisfied===1));const path=wherePathSolver(groups,2);assert.equal(path.orderTermsSatisfied,0);const reverse=[{sourceOrdinal:0,column:s.a,descending:true,collation:'nocase'},{sourceOrdinal:1,column:s.a,descending:false,collation:'nocase'}],rp=planWhere(r,{neededColumns:[new Set([s.a]),new Set([s.a])],orderBy:reverse}).path;
 // wherePathSatisfiesOrderBy returns the matched prefix when the outer
 // nonunique nullable key is not order-distinct. It cannot extend to u.a.
 assert.equal(rp.orderTermsSatisfied,1);assert.ok(rp.orderTermsSatisfied<reverse.length);
 const wrongCollation=reverse.map(term=>({...term,collation:'binary'}));
 assert.equal(planWhere(r,{neededColumns:[new Set([s.a]),new Set([s.a])],orderBy:wrongCollation}).path.orderTermsSatisfied,0);
 const single=resolve("SELECT a FROM t WHERE a='x'",s),sp=planWhere(single,{neededColumns:[new Set([s.a])],orderBy:[{sourceOrdinal:0,column:s.a,descending:true,collation:'nocase'}]}).path;assert.equal(sp.orderTermsSatisfied,1);});

test('covering analysis retains non-index residual reads instead of projection-only narrowing',()=>{
  for(const encoding of ['utf-8','utf-16le','utf-16be']){
    const s=schema(encoding);
    // i_ab contains a, b, and the rowid tail, but not blob. The projected
    // column alone is covered; the residual blob read is not.
    const r=resolve("SELECT a FROM t INDEXED BY i_ab WHERE a='x' AND blob=x'00ff'",s);
    const selection=planWhere(r,{neededColumns:[new Set([s.a,s.blob])],orderBy:[]});
    const loop=selection.path.loops[0];
    assert.equal(loop.kind,'index',encoding);
    assert.equal(loop.capability.physicalIndex,s.i.physical,encoding);
    assert.equal(loop.capability.covering,false,encoding);
    assert.equal(loop.capability.needsTableLookup,true,encoding);
    assert.ok(selection.analysis.clause.terms.some(term=>term.left?.column===s.blob&&!term.virtual),encoding);
  }
});

test('only direct ordinary operands bind; same-source RHS including every IN member stays residual',()=>{
 const s=schema();
 for(const predicate of ['id+1=2','2=id+1','+id=2','CAST(id AS INTEGER)=2','abs(id)=2','a+1=2']){
  const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),analysis=analyzeWhere(r),term=analysis.clause.terms[0];
  assert.equal(term.left,null,predicate);assert.equal(term.outerJoinSafe.mayDrive,false,predicate);
  assert.equal(btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[]}).some(loop=>loop.capability?.rowidEquality||loop.capability?.equalitySlots.length||loop.capability?.lower||loop.capability?.upper),false,predicate);
 }
 for(const predicate of ['id=a','a=b','id IN (99,a)','a IN (\'x\',b)']){
  const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),analysis=analyzeWhere(r);
  for(const term of analysis.clause.terms){assert.equal(term.prereqRight,sourceBit(0),predicate);assert.equal(term.outerJoinSafe.mayDrive,false,predicate);}
  assert.equal(btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[]}).some(loop=>loop.capability?.rowidEquality||loop.capability?.equalitySlots.length||loop.capability?.lower||loop.capability?.upper),false,predicate);
 }
 for(const predicate of ['id=2','(id)=2','id COLLATE BINARY=2','2=id']){
  const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),term=analyzeWhere(r).clause.terms[0];assert.ok(term.left,predicate);assert.equal(term.prereqRight,0n);assert.equal(term.outerJoinSafe.mayDrive,true);
 }
});

test('rowid ORDER preserves persistent index identities before dominance, without claiming full order',()=>{
 // where.c:indexMightHelpWithOrderBy: iColumn<0 returns true before
 // nKeyCol matching. The covering blob candidate must not erase i_ab.
 const s=schema(),r=resolve("SELECT id FROM t WHERE a>'x' AND blob>x'00' ORDER BY id",s),analysis=analyzeWhere(r);
 const loops=btreeLoops(r.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[{sourceOrdinal:0,column:s.id,descending:false,collation:'binary',nulls:null}],resolved:r});
 const indexed=loops.filter(loop=>loop.kind==='index');
 assert.deepEqual(indexed.map(loop=>loop.capability.index.name),['i_ab','i_blob']);
 assert.deepEqual(indexed.map(loop=>loop.sortIdentity),[2,3]);
 assert.ok(indexed.every(loop=>loop.capability.orderTermsSatisfied===0),'potential ORDER identity is not a complete order proof');
});

// R1: whereLoopAddBtreeIndex's rc==SQLITE_OK exploration guard and
// whereLoopAddAll's SQLITE_DONE continuation. Observe producer access itself,
// not just the length of the post-built admissions. No public instrumentation.
test('production budget stops branching exploration before later index and permits next source increment',()=>{
 const s=schema();
 const resolved=resolve("SELECT id FROM t WHERE a='x' AND a='y' AND b=1 AND b=2",s);
 const analysis=analyzeWhere(resolved), original=s.iblob.physical;
 let laterIndexReads=0;
 Object.defineProperty(s.iblob,'physical',{configurable:true,get(){laterIndexReads++;return original;}});
 const budget={remaining:1n};
 const candidates=btreeLoops(resolved.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.id]),orderBy:[],resolved,planBudget:budget});
 assert.equal(budget.remaining,0n);
 assert.equal(candidates.length,1);
 assert.equal(laterIndexReads,0,'SQLITE_DONE must stop index exploration, not truncate an eagerly constructed list');
 // whereLoopAddAll adds its per-source increment after an abbreviated search.
 budget.remaining+=1000n;
 const next=schema(), nextResolved=resolve('SELECT id FROM t WHERE id=7',next);
 const continued=btreeLoops(nextResolved.sources[0],1,analyzeWhere(nextResolved).clause,{forcedIndex:null,neededColumns:new Set([next.id]),orderBy:[],planBudget:budget});
 assert.ok(continued.length>0);
 assert.ok(budget.remaining<1000n);
});

// Direct AddBtreeIndex controls retain original budgets/SQL; AddBtree's
// forced/covering full-scan debit is asserted independently below.
test('forced composite producer suspends recursion at budget boundary without constructing siblings',()=>{
 const s=schema(),resolved=resolve("SELECT id FROM t INDEXED BY i_ab WHERE a='x' AND a='y' AND b=1 AND b=2",s),analysis=analyzeWhere(resolved);
 let constructed=0;
 const needed={*[Symbol.iterator](){constructed++;yield s.id;}};
 const budget={remaining:1n};
 const candidates=wherePlanning.btreeIndexLoops(resolved.sources[0],0,resolved.sources[0].table.indexes[0],analysis.clause,{forcedIndex:s.i,neededColumns:needed,orderBy:[],resolved,planBudget:budget});
 assert.equal(constructed,4,'source parent OK recurses: parent, two child DONE proposals, next parent DONE');
 assert.equal(budget.remaining,0n);
 assert.equal(candidates.length,1);
 assert.equal(candidates[0].capability.equalitySlots.length,1);
 assert.ok(Object.isFrozen(candidates[0].capability.equalitySlots));
});

test('production duplicate drop consumes budget and preserves first admission before later source restart',()=>{
 const s=schema(),resolved=resolve('SELECT id FROM t WHERE id=7 AND id=8 AND id=9',s),analysis=analyzeWhere(resolved);
 const budget={remaining:3n};
 const candidates=btreeLoops(resolved.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set([s.id]),orderBy:[],planBudget:budget});
 assert.equal(budget.remaining,0n); // scan, replacement, duplicate drop
 assert.equal(candidates.length,1);
 assert.equal(candidates[0].capability.rowidEquality.term,analysis.clause.terms[0]);
 assert.equal(btreeLoops(resolved.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[],planBudget:budget}).length,0);
 budget.remaining+=1000n;
 assert.equal(btreeLoops(resolved.sources[0],0,analysis.clause,{forcedIndex:null,neededColumns:new Set(),orderBy:[],planBudget:budget}).length,1);
});

test('resolved result aliases contribute substituted WHERE dependencies and bindings',()=>{
 const s=schema();
 const r=resolve('SELECT l.a AS direct,l.id+1 AS computed FROM t l JOIN t r ON computed=r.id AND direct=r.a',s);
 const terms=analyzeWhere(r).clause.terms.filter(term=>!term.virtual);
 assert.equal(terms.length,2);
 for(const term of terms)assert.equal(term.prereqAll,sourceBit(0)|sourceBit(1));
 assert.equal(terms[0].prereqRight,sourceBit(0));
 assert.equal(terms[1].left.sourceOrdinal,0,'direct alias retains its resolved column owner');
 const precedence=resolve('SELECT id AS a FROM t WHERE a=id',s);
 assert.equal(precedence.aliasUses.size,0,'source columns win over result aliases');
});
test('RightJoinLoop residual base boundary, readiness, origins and LTORJ',()=>{
 const s=schema();
 const r=resolve('SELECT x.id FROM t x RIGHT JOIN t y ON x.id=y.id JOIN t z ON z.id=y.id WHERE x.id=y.id AND y.id=3 AND z.id=4',s);
 const a=analyzeWhere(r,true).clause.terms;
 const virtual=a.findIndex(t=>t.virtual);assert.ok(virtual>=3);assert.ok(a.slice(virtual).every(t=>t.virtual));
 for(const t of a.filter(t=>t.virtual)){assert.ok(a[t.parentId].childIds.includes(t.id));assert.equal(t.origin.parentTerm,t.parentId)}
 const residual=rightJoinResidual(r,1);assert.equal(residual.length,2);assert.ok(residual.every(t=>t.origin.kind==='where'&&(t.prereqAll&~3n)===0n));
 const later=resolve('SELECT x.id FROM t x FULL JOIN t y ON x.id=y.id RIGHT JOIN t z ON z.id=y.id WHERE y.id=3',s);
 assert.equal(later.sources[1].leftOfRightJoin,true);assert.deepEqual(rightJoinResidual(later,1),[]);assert.equal(rightJoinResidual(later,2).length,1);
});
test('SELECT usage retains enclosing identity through nested and compound owners',()=>{
 const s=schema();
 const cases=[['(SELECT z.id)=3',4n],['EXISTS(SELECT 1 WHERE z.id=3)',4n],['3 IN(SELECT z.id)',4n],['(SELECT (SELECT z.id))=3',4n],['(SELECT y.id)=3',2n],['(SELECT x.id) IS NULL',1n],['EXISTS(SELECT 1 FROM t z WHERE z.id=3)',0n],['(SELECT 1 UNION ALL SELECT z.id)=3',4n]];
 for(const [predicate,mask] of cases){
  const r=resolve(`SELECT (SELECT x.id) FROM t x RIGHT JOIN t y ON x.id=-1 LEFT JOIN t z ON z.id=y.id WHERE ${predicate}`,s);
  const term=analyzeWhere(r,true).clause.terms.find(t=>t.origin.kind==='where');
  assert.equal(term.prereqAll,mask,predicate);
  assert.equal(rightJoinResidual(r,1).length,mask===4n?0:1,predicate);
 }
 const alias=resolve('SELECT (SELECT z.id) AS v FROM t x RIGHT JOIN t y ON x.id=-1 LEFT JOIN t z ON z.id=y.id WHERE v=3',s);
 assert.equal(analyzeWhere(alias,true).clause.terms[0].prereqAll,4n);
});
test('OR semantic graph owns stable parents, AND clauses, masks and original residual',()=>{
 const resolved=expandAndResolveSelect(parseSql('SELECT id FROM t WHERE a=? OR (b>? AND id<?)').statement,schema());
 const clause=analyzeWhere(resolved).clause,parent=clause.terms[0];
 assert.equal(parent.info?.kind,'or');assert.equal(parent.info.parentTerm,parent);
 assert.equal(parent.operator,null,'single-index admission operator is unchanged');
 assert.equal(parent.info.indexable,1n);assert.equal(parent.info.clause.split,'or');
 const and=parent.info.clause.terms[1];assert.equal(and.info.kind,'and');
 assert.equal(and.info.clause.outer,clause);
 assert.deepEqual(and.info.clause.terms.map(t=>t.operator),['gt','lt']);
 assert.equal(clause.terms[0].expression,parent.expression,'full OR remains residual');
 assert.ok(Object.isFrozen(parent.info));assert.ok(Object.isFrozen(parent.info.clause));
});
test('unindexable OR still owns analysis; nested OR under AND retains masks',()=>{
 for(const [sql,mask] of [['SELECT id FROM t WHERE a=? OR 1',0n],['SELECT id FROM t WHERE a=? OR (id>? AND (b>? OR id<?))',1n]]){
  const resolved=expandAndResolveSelect(parseSql(sql).statement,schema()),p=analyzeWhere(resolved).clause.terms[0];
  assert.equal(p.info?.kind,'or');assert.equal(p.info.indexable,mask);
 }
});
test('production OR cost publishes immutable parent union, no branch physical candidates',()=>{
 const r=expandAndResolveSelect(parseSql('SELECT id FROM t WHERE a=? OR id>?').statement,schema());
 const plan=planWhere(r,{neededColumns:[new Set([ROWID_NEEDED])],orderBy:[]}),loop=plan.path.loops[0];
 assert.equal(loop.kind,'multi-or');assert.equal(loop.capability,null);
 assert.equal(loop.orInfo.parentTerm,plan.analysis.clause.terms[0]);
 assert.equal(loop.terms.length,1);assert.equal(loop.terms[0],loop.orInfo.parentTerm);
 assert.equal(loop.sortIdentity,0);assert.equal(loop.setupCost,0n);assert.ok(Object.isFrozen(loop));
});
test('cost-only Btree producer bypasses ordinary list and shares construction budget',()=>{
 const r=expandAndResolveSelect(parseSql('SELECT id FROM t WHERE id>?').statement,schema()),clause=analyzeWhere(r).clause;
 const costs={a:[]},budget={remaining:20n};
 const loops=btreeLoops(r.sources[0],0,clause,{forcedIndex:null,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:budget,orSet:costs});
 assert.deepEqual(loops,[]);assert.ok(costs.a.length>0);assert.ok(budget.remaining<20n);
 const empty={a:[]},tiny={remaining:1n};
 btreeLoops(r.sources[0],0,clause,{forcedIndex:null,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:tiny,orSet:empty});
 assert.equal(tiny.remaining,0n);assert.deepEqual(empty.a,[],'unconstrained scan consumes budget but never contributes OR cost');
});
test('all encodings expose the same prelowering OR owner; recursive AND and zero-arm boundaries',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  for(const sql of ['SELECT id FROM t WHERE a=? OR id>?','SELECT id FROM t WHERE a=? OR (id>? AND (b>? OR id<?))']){
   const r=expandAndResolveSelect(parseSql(sql).statement,schema(encoding)),a=analyzeWhere(r),loops=btreeLoops(r.sources[0],0,a.clause,{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r});
   const union=loops.find(l=>l.kind==='multi-or');assert.ok(union,encoding+sql);
   assert.equal(union.orInfo,a.clause.terms[0].info);assert.equal(union.capability,null);assert.equal(union.sortIdentity,0);assert.equal(union.setupCost,0n);
  }
  const r=expandAndResolveSelect(parseSql('SELECT id FROM t WHERE id=? OR b=?').statement,schema(encoding)),a=analyzeWhere(r);
  assert.equal(btreeLoops(r.sources[0],0,a.clause,{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r}).some(l=>l.kind==='multi-or'),false,'unindexed arm must abandon');
 }
});
test('pinned AND indexable mask excludes OR-info (not an allowedOp) even if recursively costable',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? OR ((b=? OR id=?) AND 1)',schema());
 assert.equal(analyzeWhere(r).clause.terms[0].info.indexable,0n);
});
test('recursive production consumes the shared budget and never publishes partial union costs',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? OR (id>? AND (b>? OR id<?))',schema()),a=analyzeWhere(r);
 for(const remaining of [0,1,2,3,4,5,6,7,8,9,10]){
  const budget={remaining:BigInt(remaining)},costs={a:[]};
  assert.deepEqual(btreeLoops(r.sources[0],0,a.clause,{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:budget,orSet:costs}),[]);
  assert.ok(budget.remaining>=0n&&budget.remaining<=remaining);
  if(budget.remaining===0n)assert.deepEqual(costs.a,[],'DONE clears parent collector');
 }
});
test('OR clause has no outer link; AND arm outer links to enclosing main clause not OR sibling scope',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? OR (id>? AND b>?)',schema()),main=analyzeWhere(r).clause,info=main.terms[0].info;
 assert.equal(info.clause.outer,null,'exprAnalyzeOrTerm never installs OR pOuter');
 assert.equal(info.clause.terms[1].info.clause.outer,main,'pAndWC->pOuter = pWC');
});
test('cost-only insertion adjusts against shared enclosing ordinary loops before collecting',()=>{
 const r=resolve('SELECT id FROM t WHERE a=?',schema()),clause=analyzeWhere(r).clause,options={forcedIndex:null,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r};
 const constrained=btreeLoops(r.sources[0],0,clause,options).find(l=>l.kind==='index'&&l.capability.equalitySlots.length);
 assert.ok(constrained);
 const previous=Object.freeze({...constrained,runCost:0n,outputRows:10n,capability:Object.freeze({...constrained.capability,equalitySlots:[],lower:null,upper:null,constrainedFields:0})});
 const ordinary=[previous],costs={a:[]};
 btreeLoops(r.sources[0],0,clause,{...options,orSet:costs,ordinaryLoops:ordinary});
 assert.equal(costs.a.length,1);assert.equal(costs.a[0].rRun,0n);assert.equal(costs.a[0].nOut,9n);
 assert.deepEqual(ordinary,[previous],'cost-only builders never insert into shared ordinary list');
});
test('ordinary builder and copied OR builders read same pre-existing loop adjustment state',()=>{
 const r=resolve('SELECT id FROM t WHERE a=?',schema()),clause=analyzeWhere(r).clause,opts={forcedIndex:null,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r};
 const strong=btreeLoops(r.sources[0],0,clause,opts).find(l=>l.kind==='index'&&l.capability.equalitySlots.length);
 const weak=Object.freeze({...strong,runCost:0n,outputRows:10n,capability:Object.freeze({...strong.capability,equalitySlots:[],lower:null,upper:null,constrainedFields:0})});
 const ordinary=[weak];
 const adjusted=btreeLoops(r.sources[0],0,clause,{...opts,ordinaryLoops:ordinary}).find(l=>l.kind==='index'&&l.capability.equalitySlots.length);
 assert.equal(adjusted.runCost,0n);assert.equal(adjusted.outputRows,9n);assert.deepEqual(ordinary,[weak]);
});
test('two-way OR emits necessary virtual bound while retaining original truth residual',()=>{
 for(const [sql,operator] of [['a=? OR a<?','le'],['a>? OR a=?','ge'],['a<? OR a<?','lt']]){
  const r=resolve(`SELECT id FROM t WHERE ${sql}`,schema()),c=analyzeWhere(r).clause;
  // Separate anonymous parameters are not identical expressions in C.
  if(sql.includes('?'))assert.equal(c.terms.filter(t=>t.virtual).length,0);
 }
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=5 OR (a<5 AND b>2)',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'&&t.left.column.name==='a'));
 assert.equal(c.terms[0].operator,null);assert.equal(c.terms[0].virtual,false);
});
test('pinned combine admission uses indexable and total OR nTerm, not original-arm count',()=>{
 const unindexed=analyzeWhere(resolve('SELECT id FROM t WHERE 1=2 OR 1<2',schema())).clause;
 assert.equal(unindexed.terms.filter(t=>t.virtual).length,0,'zero indexable prevents combines');
 const copied=analyzeWhere(resolve('SELECT t.id FROM t AS t JOIN t AS u WHERE t.a=u.a OR t.a<=u.a',schema())).clause;
 assert.ok(copied.terms[0].info.clause.terms.length>2);
 assert.equal(copied.terms.filter(t=>t.virtual).length,0,'commuted children make nTerm exceed2');
});
test('combine families retain exact strict/equality ties and reject opposing direction or operand proofs',()=>{
 for(const [predicate,expected] of [['a=5 OR a<5','le'],['a>5 OR a=5','ge'],['a<5 OR a<=5','le'],['a>5 OR a>=5','ge'],['a<5 OR a<5','lt'],['a>=5 OR a>=5','ge'],['a=5 OR a=5','eq'],['a<5 OR a>5',null],['a<5 OR a<6',null],['a=5 OR b<5',null],['a IS 5 OR a<5',null],['5=a OR a<5',null],['a COLLATE BINARY=5 OR a COLLATE NOCASE<5',null]]){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema())).clause;
  assert.deepEqual(c.terms.filter(t=>t.virtual&&t.operator!=='in').map(t=>t.operator),expected?[expected]:[],predicate);
  assert.ok(Object.isFrozen(c.terms));assert.equal(c.terms[0].virtual,false);
 }
});
test('combine compares resolved column cursor/column identity independent of qualifiers and recursive arithmetic',()=>{
 for(const predicate of ['a=5 OR t.a<5','t.a=(u.b+1) OR t.a<(u.b+1)']){
  const c=analyzeWhere(resolve(`SELECT t.id FROM t ${predicate.includes("u.b")?"JOIN t AS u":""} WHERE ${predicate}`,schema())).clause;
  assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),predicate);
 }
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a COLLATE BINARY=5 OR t.a<5',schema())).clause;
 assert.equal(c.terms.filter(t=>t.virtual).length,0,'COLLATE difference is nonzero exprCompare');
});
test('OR operand comparison never equates distinct anonymous variables inside argument/list carriers or SELECTs',()=>{
 for(const rhs of ['abs(?)','(b IN (?))','(SELECT 5)']){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${rhs} OR a<${rhs}`,schema())).clause;
  assert.equal(c.terms.filter(t=>t.virtual).length,0,rhs);
 }
});
test('combine resolves columns recursively through function argument and IN list carriers',()=>{
 for(const rhs of [['abs(u.b)','abs(u.b)'],['(u.b IN (u.a,1))','(u.b IN (u.a,1))']]){
  const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=${rhs[0]} OR t.a<${rhs[1]}`,schema())).clause;
  assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs.join(' / '));
 }
});
test('exprAnalyzeOrTerm stops AND info construction once stored-order indexable reaches zero',()=>{
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE 1 OR (a=5 AND b=2)',schema())).clause;
 const info=c.terms[0].info;
 assert.equal(info.indexable,0n);
 assert.equal(info.clause.terms[1].info,undefined,'later non-single arm is retained but not given AND ownership after zero');
 const reversed=analyzeWhere(resolve('SELECT id FROM t WHERE (a=5 AND b=2) OR 1',schema())).clause.terms[0].info;
 assert.equal(reversed.indexable,0n);
 assert.equal(reversed.clause.terms[0].info.kind,'and','already visited ownership is retained');
});
test('OR overlap loses single eligibility but AND allowedOp retains cursor masks',()=>{
 for(const predicate of ['a=b OR a=5','a<b OR a=5']){
  const info=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema())).clause.terms[0].info;
  assert.equal(info.indexable,1n,predicate);
  assert.equal(info.clause.terms[0].info.kind,'and',predicate);
 }
 const andInfo=analyzeWhere(resolve('SELECT id FROM t WHERE (a=b AND b=a) OR a=5',schema())).clause.terms[0].info;
 assert.equal(andInfo.indexable,1n,'AND uses allowedOp/leftCursor, not WO_SINGLE opMask');
});
test('overlapping comparison OR arms own AND info despite retaining ordinary operator evidence',()=>{
 const info=analyzeWhere(resolve('SELECT id FROM t WHERE a=b OR a=5',schema())).clause.terms[0].info;
 const arm=info.clause.terms[0];
 assert.equal(arm.info?.kind,'and','WO_EQUIV lacks WO_SINGLE and must take non-single ownership branch');
 assert.equal(arm.info.clause.outer.terms[0],info.parentTerm);
 assert.equal(info.indexable,1n,'AND allowedOp includes same-table comparison left cursor');
});
test('necessary combine maps normalized operator back to retained right-indexed operand order',()=>{
 for(const [sql,expected] of [['5=a OR 5<a','<='],['5=a OR 5>a','>=']]){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE ${sql}`,schema())).clause;
  const bound=c.terms.find(t=>t.virtual);
  assert.ok(bound,sql);
  assert.equal(bound.expression.reduction.children.find(c=>c.kind==='terminal').value.text,expected,sql);
  assert.equal(bound.operator,expected==='<='?'ge':'le',sql);
  assert.equal(bound.originalIndexedOperand,'right');
 }
});
test('necessary combines reject non-WO_SINGLE overlapping operands within AND arms',()=>{
 for(const predicate of ['a=b OR a<b','(a=b AND id>0) OR (a<b AND id>1)']){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema())).clause;
  assert.equal(c.terms.filter(t=>t.virtual).length,0,predicate);
 }
});
test('necessary combine integer identity follows EP_IntValue boundary, not all int64 values',()=>{
 for(const [rhs1,rhs2,expected] of [['5','0x5',true],['2147483648','0x80000000',false],['1_000','1000',true]]){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${rhs1} OR a<${rhs2}`,schema())).clause;
  assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${rhs1}/${rhs2}`);
 }
});
test('necessary integer proof uses GetInt32 hex prefix and sign-bit branches',()=>{
 for(const [rhs1,rhs2,expected] of [['0x1_0','1',false],['0x1_0','16',true],['0x000000005','5',true],['0x80000000','2147483648',false]]){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${rhs1} OR a<${rhs2}`,schema())).clause;
  assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${rhs1}/${rhs2}`);
 }
});
test('necessary combine compares dequoted COLLATE names without quote delimiters',()=>{
 for(const rhs of ['"NOCASE"','[NOCASE]','`NOCASE`']){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a COLLATE NOCASE=5 OR a COLLATE ${rhs}<5`,schema())).clause;
  assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('necessary combine function name proof follows dequoted TK_FUNCTION names',()=>{
 for(const name of ['"ABS"','[ABS]','`ABS`']){
  const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=abs(u.b) OR t.a<${name}(u.b)`,schema())).clause;
  assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),name);
 }
});
test('function proof retains different names and DISTINCT after dequoting',()=>{
 for(const rhs of ['length(u.b)','abs(DISTINCT u.b)']){
  const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=abs(u.b) OR t.a<${rhs}`,schema())).clause;
  assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('function ALL and omitted distinct produce the same Expr flags for combine',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=abs(u.b) OR t.a<abs(ALL u.b)',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('actual recursive cost production stops capability traversal on exhaustion and propagates errors',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? OR (id>? AND (a>? OR id<?))',schema()),a=analyzeWhere(r);
 let visits=0;
 const needed={*[Symbol.iterator](){visits++;yield ROWID_NEEDED;}};
 const budget={remaining:1n},costs={a:[]};
 btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:budget,orSet:costs});
 assert.equal(budget.remaining,0n);assert.equal(visits,1,'scan returns OK at zero; next reached index proposal attempts DONE');assert.deepEqual(costs.a,[]);
 budget.remaining=1000n;
 btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:budget,orSet:costs});
 assert.ok(visits>0);assert.ok(costs.a.length>0,'replenished builder resumes production, not a sticky DONE');
 const sentinel=new Error('capability construction failure');let entries=0;
 const throwing={*[Symbol.iterator](){entries++;throw sentinel;}};
 assert.throws(()=>btreeLoops(r.sources[0],0,a.clause,{neededColumns:throwing,orderBy:[],resolved:r,planBudget:{remaining:1000n},orSet:{a:[]}}),e=>e===sentinel);
 assert.equal(entries,1,'error prevents later capability/source exploration');
});
test('suspended capability enumeration does not resume after last permitted insertion',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? AND a=? AND a=?',schema()),a=analyzeWhere(r);
 let visits=0,closed=0;
 const needed={*[Symbol.iterator](){visits++;try{yield ROWID_NEEDED;}finally{closed++;}}};
 const budget={remaining:2n};
 const loops=btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:budget});
 assert.equal(budget.remaining,0n);assert.equal(visits,2,'source zero debit is OK, next insertion returns DONE');assert.equal(closed,2);
 assert.ok(loops.some(l=>l.kind==='index'));
 visits=0;closed=0;budget.remaining=2n;const costs={a:[]};
 btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:budget,orSet:costs});
 assert.equal(visits,2,'pOrSet constructs only the next proposal before insertion returns DONE');assert.equal(closed,2);assert.equal(costs.a.length,0);
 const later=resolve('SELECT id FROM t WHERE id=?',schema());budget.remaining+=1000n;
 const laterLoops=btreeLoops(later.sources[0],0,analyzeWhere(later).clause,{neededColumns:needed,orderBy:[],resolved:later,planBudget:budget});
 assert.ok(laterLoops.some(l=>l.kind==='rowid'),'replenished construction budget admits later source proposals');
});
test('necessary bounds compare semantic NE and EQ opcodes rather than token aliases',()=>{
 for(const [x,y] of [['u.b!=1','u.b<>1'],['u.b=1','u.b==1'],['abs(u.b!=1)','abs(u.b<>1)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('necessary comparison opcode proof does not merge different operators',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b!=1) OR t.a<(u.b=1)',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('CAST token identity is case sensitive in necessary operand proof',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=CAST(u.b AS INTEGER) OR t.a<CAST(u.b AS integer)',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('CAST dequotes type tokens without folding or dropping operand identity',()=>{
 for(const [x,y,expected] of [['INTEGER','"INTEGER"',true],['INTEGER','[INTEGER]',true],['INTEGER','`INTEGER`',true],['"INTEGER"','"integer"',false],['INTEGER','TEXT',false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=CAST(u.b AS ${x}) OR t.a<CAST(u.b AS ${y})`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${x}/${y}`);
 }
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=CAST(u.b AS INTEGER) OR t.a<CAST(u.a AS INTEGER)',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('necessary operand proof uses produced IS/ISNOT opcodes for DISTINCT aliases',()=>{
 for(const [x,y] of [['u.b IS u.a','u.b IS NOT DISTINCT FROM u.a'],['u.b IS NOT u.a','u.b IS DISTINCT FROM u.a']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('IS alias proof keeps opposite null-equality and operand identities distinct',()=>{
 for(const rhs of ['u.b IS DISTINCT FROM u.a','u.a IS NOT DISTINCT FROM u.b']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IS u.a) OR t.a<(${rhs})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
 }
});
test('necessary operand proof compares produced nullable ISNULL and NOTNULL aliases',()=>{
 for(const [x,y] of [['u.b IS NULL','u.b ISNULL'],['u.b IS NOT NULL','u.b NOTNULL'],['u.b NOT NULL','u.b NOTNULL']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('nullable test operand proof retains opcode and child distinctions',()=>{
 for(const rhs of ['u.b NOTNULL','u.a ISNULL']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IS NULL) OR t.a<(${rhs})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
 }
});
test('null-test literal folding produces integer operands for necessary bounds',()=>{
 for(const [x,y] of [['1 ISNULL','0'],['-1 NOTNULL','1'],["'x' IS NULL",'0'],["X'01' NOT NULL",'1'],['1.0 IS NOT NULL','1']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('null-test literal folding does not evaluate other opcodes',()=>{
 for(const rhs of ['NULL ISNULL','(1+1) ISNULL','CAST(1 AS INTEGER) ISNULL','1 NOTNULL']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t WHERE t.a=(1 ISNULL) OR t.a<(${rhs})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('unary sign proof follows parser replacement of existing UPLUS',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=(-+u.b) OR t.a<(-u.b)',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('unary sign replacement retains minus chains and child ownership',()=>{
 for(const [lhs,rhs,want] of [['++u.b','+u.b',true],['-++u.b','-u.b',true],['+-u.b','-u.b',false],['- -u.b','u.b',false],['-+u.b','-u.a',false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${lhs}) OR t.a<(${rhs})`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),want,`${lhs}/${rhs}`);
 }
});
test('named variable operand proof retains case-sensitive SQLite variable identity',()=>{
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=:X OR a<:x',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('actual capabilities generators close through IteratorClose at budget boundary and error',()=>{
 const r=resolve('SELECT id FROM t WHERE a=? AND a=? AND a=?',schema()),a=analyzeWhere(r);
 const proto=Object.getPrototypeOf(Object.getPrototypeOf((function*(){})()));
 const original=proto.return;let closes=0;
 proto.return=function(value){closes++;return original.call(this,value);};
 try{
  const needed=new Set([ROWID_NEEDED]);
  wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:{remaining:2n}});
  assert.equal(closes,1,'own DONE closes suspended whereScanNext while capability frames finish naturally');
  closes=0;
  const costs={a:[]};
  wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:{remaining:2n},orSet:costs});
  assert.equal(closes,1,'own DONE closes suspended constraint scan while capability frames finish naturally');
  assert.equal(costs.a.length,0,'next attempted insertion clears pOrSet on DONE');

  closes=0;
  const sentinel=new Error('needed columns sentinel');
  const failing={*[Symbol.iterator](){throw sentinel;}};
  assert.throws(()=>wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],a.clause,{neededColumns:failing,orderBy:[],resolved:r,planBudget:{remaining:1000n}}),e=>e===sentinel);
  // Capability throw unwinds its suspended term scanner via IteratorClose.
  assert.equal(closes,1,'internal generation error closes scanner without resuming proposals');
 }finally{proto.return=original;}
});
test('production AddAll replenishes shared budget after exhausted source and continues later source',()=>{
 const predicates=[...Array.from({length:150},()=> 't.a=?'),...Array.from({length:150},()=> 't.b=?'),'u.a=?'];
 const r=resolve(`SELECT t.id,u.id FROM t JOIN t AS u WHERE ${predicates.join(' AND ')}`,schema());
 let first=0,later=0,closed=0;
 const needed0={*[Symbol.iterator](){first++;try{yield ROWID_NEEDED;}finally{closed++;}}};
 const needed1={*[Symbol.iterator](){later++;yield ROWID_NEEDED;}};
 const selected=planWhere(r,{neededColumns:[needed0,needed1],orderBy:[]});
 assert.equal(first,21002,'21000 includes scan; child DONE ignored, next child and next parent constructed before owning DONE');
 assert.equal(closed,first);
 assert.ok(later>0,'second source resumes capability production after +1000 budget');
 assert.ok(selected.path.loops.some(l=>l.sourceOrdinal===1&&l.kind==='index'));
});
// Equal-width unordered optional indexes exclude full scans while preserving
// constrained arm recursion. Own insertion DONE closes its suspended scanner.
test('nested OR copied builders close suspended arm inventory on mid-arm exhaustion',()=>{
 const s=schema();s.i.szIdxRow=s.t.szTabRow;s.iblob.szIdxRow=s.t.szTabRow;s.i.unordered=true;s.iblob.unordered=true;
 const r=resolve('SELECT id FROM t WHERE a=? OR (a=? AND (a=? OR a=?))',s),a=analyzeWhere(r);
 const proto=Object.getPrototypeOf(Object.getPrototypeOf((function*(){})()));
 const original=proto.return;let closes=0,visits=0;
 proto.return=function(value){closes++;return original.call(this,value);};
 try{
  const needed={*[Symbol.iterator](){visits++;yield ROWID_NEEDED;}};
  const budget={remaining:5n},costs={a:[]};
  btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:budget,orSet:costs});
  assert.equal(budget.remaining,0n);
  assert.ok(visits>1,'recursive arms reached after enclosing inventory');
  assert.equal(closes,1,'own DONE breaks one suspended whereScanNext; recursive capability frames finish naturally');
  assert.deepEqual(costs.a,[],'incomplete arm cannot publish an OR cost');
 }finally{proto.return=original;}
});
test('necessary bound variable identity requires token spelling as well as assigned slot',()=>{
 // expr.c ExprCompare first checks zToken via strcmp, then iColumn.
 // AssignVarNumber aliases numbered spellings, but that is not Expr identity.
 for(const [x,y,expected] of [['?01','?1',false],['?0002','?2',false],['?1','?1',true],['?1','?2',false]]){
  const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${x} OR a<${y}`,schema())).clause;
  assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${x}/${y}`);
 }
});
test('necessary boolean operand proof retains produced TK_TRUEFALSE token case',()=>{
 for(const [x,y,expected] of [['true','TRUE',false],['false','FALSE',false],['true','true',true],['false','false',true],['true','false',false]]){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${x} OR a<${y}`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${x}/${y}`);
 }
});
test('necessary operand proof follows NOT BETWEEN semantic wrapper',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b NOT BETWEEN 1 AND 2) OR t.a<(NOT (u.b BETWEEN 1 AND 2))',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('BETWEEN proof retains wrapper polarity and list order',()=>{
 for(const rhs of ['u.b BETWEEN 1 AND 2','NOT (u.b BETWEEN 2 AND 1)','NOT (u.a BETWEEN 1 AND 2)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b NOT BETWEEN 1 AND 2) OR t.a<(${rhs})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('necessary operands compare produced NOT parent for multi-item IN',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b NOT IN (1,2)) OR t.a<(NOT (u.b IN (1,2)))',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('multi-item NOT IN operand proof preserves polarity, list order and variable positions',()=>{
 for(const [x,y] of [['u.b NOT IN (1,2)','u.b IN (1,2)'],['u.b NOT IN (1,2)','NOT (u.b IN (2,1))'],['u.b NOT IN (?,2)','NOT (u.b IN (?,2))'],['u.b NOT IN (1,2)','NOT (u.a IN (1,2))']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('necessary operands follow singleton constant IN equality and unary-plus production',()=>{
 for(const [x,y] of [['u.b IN (1)','u.b=+1'],['u.b NOT IN (1)','NOT (u.b=+1)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('singleton IN proof retains unary-plus affinity boundary and nonconstant exclusions',()=>{
 for(const [x,y] of [['u.b IN (1)','u.b=1'],['u.b IN (1)','u.b=+2'],['u.b NOT IN (1)','u.b=+1'],['u.b IN (u.a)','u.b=+u.a'],['u.b IN (?)','u.b=+?']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('necessary operand proof compares resolved and constructed truth opcodes by retained token',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  for(const [x,y,expected] of [
   ['u.b IN ()','false',true],['u.b NOT IN ()','true',true],
   ['u.b IN ()','FALSE',false],['u.b IN ()','0',false],
   ['abs(u.b) IN ()','false AND abs(u.b)',true],['abs(u.b) IN ()','false',false],
   ['u.b IN (FALSE)','u.b=+FALSE',true],['u.b IN (FALSE)','u.b=+false',false],
   ['(SELECT u.a) IN ()','false',true],['(SELECT u.a)','(SELECT u.a)',false],
   ['u.b IN ((SELECT u.a))','u.b=+(SELECT u.a)',false],
   ['u.b IN ((SELECT u.a))','u.b IN (SELECT u.a)',false],
   ['u.b IN ((1,2) IN ((1,2)))','u.b=+((1,2) IN ((1,2)))',false],
  ]){
   const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,s)).clause;
   assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${encoding}: ${x}/${y}`);
  }
 }
});
test('necessary operand proof follows empty IN boolean production without functions',()=>{
 for(const [x,y] of [['u.b IN ()','false'],['u.b NOT IN ()','true']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('empty IN operand proof preserves function lhs and boolean token identity',()=>{
 for(const [x,y] of [['abs(u.b) IN ()','false'],['(u.b+abs(u.a)) NOT IN ()','true'],['u.b IN ()','true'],['u.b IN ()','FALSE'],['u.b NOT IN ()','false']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('empty IN operand proof preserves function lhs in ordered boolean production',()=>{
 for(const [x,y] of [['abs(u.b) IN ()','false AND abs(u.b)'],['abs(u.b) NOT IN ()','true OR abs(u.b)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('function-bearing empty IN proof retains operand order, operator and child',()=>{
 for(const [x,y] of [['abs(u.b) IN ()','abs(u.b) AND false'],['abs(u.b) NOT IN ()','true AND abs(u.b)'],['abs(u.b) IN ()','false AND abs(u.a)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('singleton IN constant proof walks signed and arithmetic RHS',()=>{
 for(const rhs of ['-1','1+2','(1*2)+3']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton arithmetic IN proof does not evaluate or admit column or volatile children',()=>{
 for(const [rhs,other] of [['1+2','3'],['1+2','2+1'],['u.a+1','u.a+1'],['random()+2','random()+2']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${rhs}/${other}`);
 }
});
test('singleton IN mode-one constant walk admits retained named and numbered variables',()=>{
 for(const rhs of [':bound','?1',':bound+1']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton variable IN proof keeps token-before-slot and distinct bind positions',()=>{
 for(const [x,y] of [[':bound',':other'],[':bound',':BOUND'],['?01','?1'],['?1','?2'],['?','?'],['?+1','?+1']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${x})) OR t.a<(u.b=+(${y}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('singleton IN constant proof walks CAST child without evaluating it',()=>{
 const rhs='CAST(1 AS INTEGER)';
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('singleton IN CAST walk retains type token, child and nonconstant exclusions',()=>{
 for(const [rhs,other] of [['CAST(1 AS INTEGER)','CAST(1 AS integer)'],['CAST(1 AS INTEGER)','CAST(2 AS INTEGER)'],['CAST(u.a AS INTEGER)','CAST(u.a AS INTEGER)'],['CAST(random() AS INTEGER)','CAST(random() AS INTEGER)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${rhs}/${other}`);
 }
});
test('singleton IN constant walker prunes produced unquoted boolean IDs',()=>{
 for(const rhs of ['true','FALSE']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton boolean IN proof retains case token and quoted ID exclusion',()=>{
 for(const [rhs,other] of [['true','TRUE'],['true','false'],['"true"','"true"']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${rhs}/${other}`);
 }
});
test('singleton IN mode-one walk continues through boolean and comparison nodes',()=>{
 for(const rhs of ['NOT 1','1=2','1<2','1 AND 2','1 OR 2','1 IS NULL','1 COLLATE NOCASE']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton boolean/comparison constant walk retains child rejection and structural identity',()=>{
 for(const [rhs,other] of [['NOT u.a','NOT u.a'],['1=u.a','1=u.a'],['random() AND 2','random() AND 2'],['1<2','2>1'],['1 COLLATE NOCASE','1 COLLATE BINARY']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${rhs}/${other}`);
 }
});
test('singleton IN constant walker visits BETWEEN left and both ordered bounds',()=>{
 for(const rhs of ['1 BETWEEN 0 AND 2','1 NOT BETWEEN 0 AND 2']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton BETWEEN constant walk rejects nonconstant left and either bound',()=>{
 for(const rhs of ['u.a BETWEEN 0 AND 2','1 BETWEEN u.a AND 2','1 NOT BETWEEN 0 AND u.a','1 BETWEEN random() AND 2']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton IN constant proof visits nested IN scalar and list children',()=>{
 for(const rhs of ['1 IN (2,3)','1 NOT IN (2,3)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('nested IN constant proof retains scalar/list rejection, order and SELECT exclusion',()=>{
 for(const [rhs,other] of [['u.a IN (2,3)','u.a IN (2,3)'],['1 IN (u.a,3)','1 IN (u.a,3)'],['1 NOT IN (2,u.a)','1 NOT IN (2,u.a)'],['1 IN (2,3)','1 IN (3,2)'],['1 IN (SELECT 2)','1 IN (SELECT 2)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${rhs}/${other}`);
 }
});
test('singleton IN constant walk includes nested singleton scalar children',()=>{
 for(const rhs of ['1 IN (2)','1 NOT IN (2)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('nested singleton IN constant proof rejects scalar and RHS columns',()=>{
 for(const rhs of ['u.a IN (2)','1 IN (u.a)','1 NOT IN (random())']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton constant proof sees nested empty IN production drop function-free lhs',()=>{
 for(const rhs of ['u.a IN ()','u.a NOT IN ()']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('nested empty IN constant proof preserves function-bearing and SELECT exclusions',()=>{
 for(const [rhs,expected] of [['abs(u.a) IN ()',false],['random() NOT IN ()',false],['abs(1) NOT IN ()',true],['(SELECT u.a) IN ()',true],['(SELECT u.a)',false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,rhs);
 }
});
test('singleton IN mode-one CASE walk includes optional operand and ordered WHEN THEN ELSE list',()=>{
 for(const rhs of ['CASE WHEN 1 THEN 2 END','CASE 1 WHEN 1 THEN 2 ELSE 3 END']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('CASE constant walk rejects each nonconstant carrier and retains ordered branches',()=>{
 for(const [rhs,other] of [['CASE u.a WHEN 1 THEN 2 END','CASE u.a WHEN 1 THEN 2 END'],['CASE WHEN u.a THEN 2 END','CASE WHEN u.a THEN 2 END'],['CASE WHEN 1 THEN u.a END','CASE WHEN 1 THEN u.a END'],['CASE WHEN 1 THEN 2 ELSE u.a END','CASE WHEN 1 THEN 2 ELSE u.a END'],['CASE WHEN 1 THEN 2 ELSE 3 END','CASE WHEN 1 THEN 3 ELSE 2 END']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton IN constant walk continues through postfix null-test opcodes',()=>{
 for(const rhs of ['1 ISNULL','1 NOTNULL','1 NOT NULL',':bound ISNULL']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton postfix null-test proof preserves nonconstant child and opcode identity',()=>{
 for(const [rhs,other] of [['u.a ISNULL','u.a ISNULL'],['random() NOTNULL','random() NOTNULL'],[':bound ISNULL',':bound NOTNULL'],[':bound ISNULL',':other ISNULL']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton IN constant proof walks produced DISTINCT FROM alias opcodes',()=>{
 for(const [rhs,other] of [['1 IS DISTINCT FROM 2','1 IS NOT 2'],['1 IS NOT DISTINCT FROM 2','1 IS 2']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('DISTINCT FROM constant admission retains child exclusions and polarity',()=>{
 for(const [rhs,other] of [['u.a IS DISTINCT FROM 2','u.a IS NOT 2'],['1 IS NOT DISTINCT FROM u.a','1 IS u.a'],['1 IS DISTINCT FROM 2','1 IS 2'],['1 IS NOT DISTINCT FROM 2','1 IS NOT 2']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('parser AND folds produced false empty-IN child before singleton constant walk',()=>{
 for(const rhs of ['(1 IN ()) AND u.a','u.a AND (1 IN ())']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('produced false AND proof preserves HasFunc and immediate-flag boundaries',()=>{
 for(const [rhs,expected] of [['(1 IN ()) AND abs(u.a)',false],['0 AND u.a',true],['((1 IN ()) OR 1) AND u.a',false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<0`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),false,rhs);
 const d=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.equal(d.terms.some(t=>t.virtual&&t.operator==='le'),expected,rhs);
 }
});
test('returned ExprInt32 zero retains IsFalse for enclosing parser AND',()=>{
 const rhs='((1 IN ()) AND 1) AND u.a';
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('literal ISNULL ExprInt32 false flag folds enclosing parser AND',()=>{
 for(const rhs of ['(1 ISNULL) AND u.a','u.a AND ((-2) IS NULL)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('null-test false flags require literal opcode and retain function exclusion',()=>{
 for(const rhs of ['(:bound ISNULL) AND u.a','(1 NOTNULL) AND u.a','(NULL ISNULL) AND u.a','(1 ISNULL) AND abs(u.a)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('nested null tests inspect parser-produced child opcode before AND proof',()=>{
 for(const rhs of ['((1 ISNULL) ISNULL) AND u.a','((-(1 ISNULL)) ISNULL) AND u.a']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('nested null-test opcode proof does not treat TRUEFALSE or variables as INTEGER',()=>{
 for(const rhs of ['((1 IN ()) ISNULL) AND u.a','((:bound ISNULL) ISNULL) AND u.a','((abs(1) ISNULL) ISNULL) AND u.a']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(0))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton IN mode1 walks unary BITNOT without evaluation',()=>{
 for(const rhs of ['~1','~:bound','~(1+2)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('singleton IN scalar admission unwraps parentheses before vector exclusion',()=>{
 for(const lhs of ['((u.a,u.b))','(((u.a,u.b)))']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${lhs} IN (1)) OR t.a<(${lhs}=+(1))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),lhs);
 }
});
test('singleton IN constant walker traverses VECTOR list independently of lhs scalar gate',()=>{
 for(const rhs of ['(1,2)','(:bound,2)']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${rhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('VECTOR constant walk visits every element and retains ordered operand identity',()=>{
 for(const [rhs,other] of [['(u.a,2)','(u.a,2)'],['(1,u.a)','(1,u.a)'],['(1,random())','(1,random())'],['(1,2)','(2,1)']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IN (${rhs})) OR t.a<(u.b=+(${other}))`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('CAST empty typetoken compares its retained empty token',()=>{
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=CAST(1 AS) OR a<CAST(1 AS)',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('CAST empty type identity retains child and excludes named type',()=>{
 for(const [rhs,other] of [['CAST(1 AS)','CAST(2 AS)'],['CAST(1 AS)','CAST(1 AS INTEGER)']]){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${rhs} OR a<${other}`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
 }
});
test('CAST multi-token type identity uses exact typetoken span including trivia',()=>{
 for(const type of ['DOUBLE PRECISION','DECIMAL(10, 2)','DOUBLE /*é*/ PRECISION']){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=CAST(1 AS ${type}) OR a<CAST(1 AS ${type})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),type);
 }
});
test('CAST typetoken span does not normalize case, spaces, comments or parameters',()=>{
 for(const [x,y] of [['DOUBLE PRECISION','DOUBLE  PRECISION'],['DOUBLE PRECISION','double precision'],['DOUBLE /*a*/ PRECISION','DOUBLE /*b*/ PRECISION'],['DECIMAL(10,2)','DECIMAL(10, 2)'],['DECIMAL(10,2)','DECIMAL(11,2)']]){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=CAST(1 AS ${x}) OR a<CAST(1 AS ${y})`,schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),`${x}/${y}`);
 }
});
test('necessary bound STRING ExprAlloc compares dequoted value, not grammar quote spelling',()=>{
 for(const [x,y] of [["'abc'","'abc'"],["'a''b'","'a''b'"]]){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=${x} OR a<${y}`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
 }
});
test('CAST quoted first typename follows Dequote closing delimiter truncation',()=>{
 for(const type of ['"DOUBLE" PRECISION',"'DOUBLE' PRECISION",'`DOUBLE` PRECISION','[DOUBLE] PRECISION']){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=CAST(1 AS ${type}) OR a<CAST(1 AS "DOUBLE")`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),type);
 }
});
test('CAST quoted typetoken truncation preserves escaped delimiter and case identity',()=>{
 for(const [x,y,expected] of [['"DO""UBLE" PRECISION','"DO""UBLE"',true],["'DO''UBLE'(10)","'DO''UBLE'",true],['"Double" PRECISION','"DOUBLE"',false],['DOUBLE "PRECISION"','DOUBLE',false]]){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE a=CAST(1 AS ${x}) OR a<CAST(1 AS ${y})`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,`${x}/${y}`);
 }
});
test('zero-argument function STAR and empty list share source ExprFunction production',()=>{
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=random(*) OR a<random()',schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('STAR null argument list obeys ordinary function arity and name proof',()=>{
 for(const sql of ['SELECT abs(*) FROM t','SELECT coalesce(*) FROM t'])assert.throws(()=>resolve(sql,schema()),/wrong number of arguments/);
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=random(*) OR a<sqlite_version()',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('IS parenthesized NULL uses produced null opcode rather than raw rhs tokens',()=>{
 for(const [x,y] of [['u.b IS (NULL)','u.b ISNULL'],['u.b IS NOT ((NULL))','u.b NOTNULL']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),x);
 }
});
test('LIKE infix operand follows function production argument reversal',()=>{
 const c=analyzeWhere(resolve("SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b LIKE 'x') OR t.a<like('x',u.b)",schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('infix function operand retains NOT, escape argument and stored reversal',()=>{
 for(const [x,y,expected] of [["u.b NOT LIKE 'x'","NOT like('x',u.b)",true],["u.b LIKE 'x' ESCAPE '!'","like('x',u.b,'!')",true],["u.b GLOB 'x'","glob('x',u.b)",true],["u.b LIKE 'x'","like(u.b,'x')",false],["u.b NOT LIKE 'x'","like('x',u.b)",false],["u.b LIKE 'x' ESCAPE '!'","like('x',u.b,'?')",false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='le'),expected,x);
 }
});
test('infix HasFunc retains lhs in empty IN production',()=>{
 for(const [x,y] of [["(u.b LIKE 'x') IN ()","false AND (u.b LIKE 'x')"],["(u.b GLOB 'x') NOT IN ()","true OR (u.b GLOB 'x')"]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),x);
 }
});
test('infix HasFunc prevents false child AND deletion',()=>{
 const c=analyzeWhere(resolve("SELECT t.id FROM t JOIN t AS u WHERE t.a=((1 IN ()) AND (u.b LIKE 'x')) OR t.a<0",schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('TK_NULL operand identity ignores spelling through function and CASE lists',()=>{
 for(const [x,y] of [['NULL','null'],['coalesce(u.b,NULL)','coalesce(u.b,null)'],['CASE u.b WHEN NULL THEN 1 ELSE 2 END','CASE u.b WHEN null THEN 1 ELSE 2 END']]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(${x}) OR t.a<(${y})`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),x);
 }
});
test('false-child AND observes recursively produced children under arithmetic wrappers',()=>{
 const c=analyzeWhere(resolve("SELECT t.id FROM t JOIN t AS u WHERE t.a=((u.b + ((1 IN ()) AND 2)) ISNULL) OR t.a<((u.b+0) ISNULL)",schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'));
});
test('infix HasFunc propagates through CASE CAST and ordered argument carriers',()=>{
 for(const lhs of ["CASE u.b WHEN 1 THEN u.b LIKE 'x' ELSE 0 END","CAST((u.b LIKE 'x') AS INT)","coalesce(u.b GLOB 'x',0)"]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=((${lhs}) IN ()) OR t.a<(false AND (${lhs}))`,schema())).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='le'),lhs);
 const d=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=((1 IN ()) AND (${lhs})) OR t.a<0`,schema())).clause;
 assert.ok(!d.terms.some(t=>t.virtual&&t.operator==='le'),lhs);
 }
});
test('OR equality produces clause-owned virtual IN retaining original residual',()=>{
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE a=1 OR a=2',schema())).clause;
 const parent=c.terms.find(t=>t.info?.kind==='or');
 const child=c.terms.find(t=>t.virtual&&t.operator==='in'&&t.parentId===parent.id);
 assert.ok(child);assert.ok(parent.childIds.includes(child.id));
 assert.equal(parent.expression.tokens.filter(t=>t.text.toUpperCase()==='OR').length,1);
 assert.equal(child.prereqRight,0n);
});
test('OR-IN proof retains orientation, affinity and join provenance',()=>{
 for(const [predicate,expected] of [['1=a OR 2=a',true],['a=1 OR b=2',false],['a=1 OR a<2',false],['a=u.b OR a=2',false],['a=u.a OR a=2',true],['a=1 OR (a=2 AND b>0)',false]]){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE ${predicate.replaceAll('a=','t.a=').replaceAll('b=','t.b=').replaceAll('=a','=t.a').replace('a<','t.a<').replace('b>','t.b>')}`,schema())).clause;
 assert.equal(c.terms.some(t=>t.virtual&&t.operator==='in'),expected,predicate);
 }
 const c=analyzeWhere(resolve('SELECT t.id FROM t LEFT JOIN t AS u ON u.a=1 OR u.a=2',schema())).clause;
 const child=c.terms.find(t=>t.virtual&&t.operator==='in');assert.ok(child);
 assert.equal(child.origin.kind,'join-on');assert.equal(child.outerJoinSafe.mayOmitResidual,false);
});
test('OR-IN two-cursor retry clears marked first-cursor entries and keeps stored list order',()=>{
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a OR t.blob=u.a',schema())).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='in')); // mismatched affinities even on retry
 const d=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a OR t.id=u.id',schema())).clause;
 assert.ok(!d.terms.some(t=>t.virtual&&t.operator==='in')); // neither cursor has one common column
 const e=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a OR u.a=t.a',schema())).clause;
 const child=e.terms.find(t=>t.virtual&&t.operator==='in');assert.ok(child);
 assert.equal(child.left.sourceOrdinal,0);
 assert.equal(child.prereqRight,sourceBit(1));
});
test('OR-IN production proof and ordinary admission run in all encodings',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve("SELECT id FROM t WHERE a='x' OR 'y'=a",s);
 const a=analyzeWhere(r),child=a.clause.terms.find(t=>t.virtual&&t.operator==='in');assert.ok(child);
 const loops=[...btreeLoops(r.sources[0],0,a.clause,{forcedIndex:null,neededColumns:new Set([s.id]),orderBy:[]})];
 assert.ok(loops.some(l=>l.capability?.equalitySlots.some(e=>e.term===child)),encoding);
 }
});
test('OR-IN retry chooses second cursor and publishes marked RHS in clause order',()=>{
 const s=schema();s.t.columns=Object.freeze(s.t.columns.map(c=>c===s.b?Object.freeze({...c,affinity:'text'}):c));
 const c=analyzeWhere(resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a OR t.b=u.a',s)).clause;
 const child=c.terms.find(t=>t.virtual&&t.operator==='in');assert.ok(child);
 assert.equal(child.left.sourceOrdinal,1);assert.equal(child.left.columnIndex,1);
 assert.equal(child.prereqRight,sourceBit(0));
 assert.equal(child.expression.tokens.map(t=>t.text).join(' '),'u . a IN ( t . b , t . a )');
});
test('OR-IN three-arm retry preserves RHS order through commuted permutations',()=>{
 // whereexpr.c exprAnalyzeOrTerm clears TERM_OK on retry, selects one
 // cursor/column across all equalities, then emits marked RHS in stored order.
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding);
  s.t.columns=Object.freeze(s.t.columns.map(c=>c===s.b?Object.freeze({...c,affinity:'text'}):c));
  const atoms=[['t.a=u.a','t . a'],['u.a=t.b','t . b'],['t.b=u.a','t . b']];
  for(const order of [[0,1,2],[2,0,1],[1,2,0],[2,1,0]]){
   const predicate=order.map(i=>atoms[i][0]).join(' OR ');
   const clause=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE ${predicate}`,s)).clause;
   const parent=clause.terms.find(term=>term.info?.kind==='or');assert.ok(parent);
   const children=clause.terms.filter(term=>term.virtual&&term.operator==='in'&&term.parentId===parent.id);
   assert.equal(children.length,1,predicate);const child=children[0];
   assert.equal(child.left.sourceOrdinal,1);assert.equal(child.left.columnIndex,1);
   assert.equal(child.prereqRight,sourceBit(0));
   // Native term storage keeps original arms first, then appends copies as
   // the original arms are analyzed in reverse (whereexpr.c:719–723).
   const storedOrder=[...order.filter(i=>i===1),...order.filter(i=>i!==1).reverse()];
   assert.equal(child.expression.tokens.map(t=>t.text).join(' '),`u . a IN ( ${storedOrder.map(i=>atoms[i][1]).join(' , ')} )`,predicate);
   assert.ok(parent.childIds.includes(child.id));
   // Original arms and copied orientations survive production; the virtual
   // IN cannot replace residual ownership or deduplicate the duplicate RHS.
   const base=parent.info.clause.terms.filter(term=>!term.virtual);
   assert.equal(base.length,3);assert.ok(base.every(term=>term.operator==='eq'));
   assert.equal(parent.expression.tokens.filter(t=>t.text.toUpperCase()==='OR').length,2);
  }
 }
});
test('Case5 runtime factoring separates subquery/virtual scope from cost outer ownership',()=>{
 const s=schema();
 const r=resolve("SELECT t.id FROM t WHERE (a='x' OR (blob=X'01' AND b>0)) AND id>0 AND b=(SELECT max(u.b) FROM t AS u) AND a='y'",s);
 const clause=analyzeWhere(r).clause;
 const parent=clause.terms.find(term=>term.info?.kind==='or');assert.ok(parent);
 const originals=clause.terms.filter(term=>!term.virtual);
 const scalar=originals.find(term=>term.expression.tokens.some(token=>token.text.toUpperCase()==='SELECT'));assert.ok(scalar);
 const admitted=originals.filter(term=>term!==parent&&term!==scalar&&term.operator!==null);
 assert.equal(admitted.length,2);
 const originalTerms=[...clause.terms],childTerms=[...parent.info.clause.terms];
 for(const arm of childTerms.filter(term=>!term.virtual)){
  const cost=wherePlanning.orArmClause(arm,0,clause);
  const runtime=wherePlanning.orRuntimeArmClause(arm,0,clause);assert.ok(cost);assert.ok(runtime);
  assert.deepEqual(runtime.outer.terms,admitted);
  assert.equal(runtime.outer.outer,null);
  assert.ok(!runtime.outer.terms.includes(scalar));
  assert.ok(runtime.outer.terms.every(term=>!term.virtual));
  const owned=arm.info?.kind==='and'?arm.info.clause.terms:[arm];
  assert.deepEqual(runtime.terms,owned);
  assert.ok(runtime.terms.every((term,i)=>term===owned[i]));
  assert.equal(cost.outer,clause);
  assert.notEqual(runtime.outer,cost.outer);
 }
 // Construction must not mutate clause-owned residuals or replace original
 // seek/RHS identities when making the separate xN AND w runtime scope.
 assert.deepEqual(clause.terms,originalTerms);
 assert.deepEqual(parent.info.clause.terms,childTerms);
});
function expressionIndexSchema(){
 const s=schema(),expression=resolve('SELECT b+1 FROM t',s).result[0].expression;
 const index={...s.i,name:'i_expr',terms:Object.freeze([{column:null,expression,expressionSql:'b+1',descending:false,collation:null,nulls:null}]),physical:null};
 index.physical=physicalIndex(index,'utf-8');s.t.indexes=Object.freeze([...s.t.indexes,index]);return s;
}
test('OR-IN expression-index producer compares XN_EXPR operands rather than rejecting sentinel',()=>{
 const s=expressionIndexSchema();
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE b+1=2 OR b+1=3',s)).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='in'&&t.left.columnIndex===-2));
});
test('OR-IN XN_EXPR equality proof rejects different fields and collation nodes',()=>{
 const s=expressionIndexSchema(),expression=resolve('SELECT b+2 FROM t',s).result[0].expression;
 const index={...s.i,name:'i_expr2',terms:Object.freeze([{column:null,expression,expressionSql:'b+2',descending:false,collation:null,nulls:null}]),physical:null};
 index.physical=physicalIndex(index,'utf-8');s.t.indexes=Object.freeze([...s.t.indexes,index]);
 for(const predicate of ['b+1=2 OR b+2=3','(b+1) COLLATE BINARY=2 OR (b+1) COLLATE NOCASE=3']){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,s)).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='in'),predicate);
 }
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (b+1)=2 OR b+1=3',s)).clause;
 assert.ok(c.terms.some(t=>t.virtual&&t.operator==='in'));
});
test('nested copied OR builders share exhaustion and unwind errors at later recursive visits',()=>{
 const s=schema(),r=resolve('SELECT id FROM t WHERE a=? OR (a=? AND (blob=? OR (blob=? AND (a=? OR a=?))))',s),a=analyzeWhere(r);
 // Capability construction is suspended. Observe actual copied-builder visits,
 // not an eager inventory. Every injection has a distinct sentinel identity.
 let visits=0,live=0;
 const needed={*[Symbol.iterator](){visits++;live++;try{yield ROWID_NEEDED;}finally{live--;}}};
 btreeLoops(r.sources[0],0,a.clause,{neededColumns:needed,orderBy:[],resolved:r,planBudget:{remaining:200n}});
 assert.ok(visits>4);assert.equal(live,0);
 for(let stop=1;stop<=visits;stop++){
  let entered=0,active=0;const sentinel=new Error(`recursive needed ${stop}`);
  const throwing={*[Symbol.iterator](){entered++;active++;try{if(entered===stop)throw sentinel;yield ROWID_NEEDED;}finally{active--;}}};
  assert.throws(()=>btreeLoops(r.sources[0],0,a.clause,{neededColumns:throwing,orderBy:[],resolved:r,planBudget:{remaining:200n}}),e=>e===sentinel);
  assert.equal(active,0,`unwind ${stop}`);
 }
 for(let remaining=1;remaining<=20;remaining++){
  const budget={remaining:BigInt(remaining)};let active=0;
  const bounded={*[Symbol.iterator](){active++;try{yield ROWID_NEEDED;}finally{active--;}}};
  btreeLoops(r.sources[0],0,a.clause,{neededColumns:bounded,orderBy:[],resolved:r,planBudget:budget});
  assert.equal(active,0,`budget ${remaining}`);assert.ok(budget.remaining>=0n&&budget.remaining<=remaining);
 }
});
test('OR arm index scan traverses owning outer clause without copying residual ownership',()=>{
 const s=schema(),r=resolve("SELECT id FROM t WHERE a='x' AND (b=1 OR b=2)",s),main=analyzeWhere(r).clause;
 const parent=main.terms.find(t=>t.info?.kind==='or'),arm=parent.info.clause.terms[0];
 const temp={terms:Object.freeze([arm]),outer:main,split:'and'};
 const loops=btreeLoops(r.sources[0],0,temp,{neededColumns:new Set([s.id]),orderBy:[],resolved:r});
 const composite=loops.find(l=>l.capability?.equalitySlots.length===2);
 assert.ok(composite,'whereScanNext reaches outer a equality for b arm');
 assert.ok(composite.capability.equalitySlots.some(e=>e.term===arm));
 assert.ok(composite.capability.equalitySlots.some(e=>e.term===main.terms[0]));
 assert.deepEqual(composite.terms,[arm],'residual ownership stays local');
});
test('outer constraint scan unions prerequisites without admitting sibling OR arms',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND (t.b=1 OR t.b=2)',s),main=analyzeWhere(r).clause;
 const parent=main.terms.find(t=>t.info?.kind==='or'),arm=parent.info.clause.terms[0];
 const temp={terms:Object.freeze([arm]),outer:main,split:'and'};
 const loops=btreeLoops(r.sources[0],0,temp,{neededColumns:new Set([s.id]),orderBy:[],resolved:r});
 const loop=loops.find(l=>l.capability?.equalitySlots.length===2);assert.ok(loop);assert.equal(loop.prereq,sourceBit(1));
 assert.ok(!loop.capability.equalitySlots.some(e=>e.term===parent.info.clause.terms[1]));
 assert.equal(parent.info.clause.outer,null);
});

test('OR direct arm handoff owns exactly one term and selects its cursor orientation',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a OR t.a=u.a',s),main=analyzeWhere(r).clause;
 const or=main.terms.find(t=>t.info?.kind==='or').info;
 const original=or.clause.terms.find(t=>!t.virtual),commuted=or.clause.terms.find(t=>t.parentId===original.id);
 assert.ok(commuted);
 assert.equal(typeof wherePlanning.orArmClause,'function');
 const direct=wherePlanning.orArmClause(original,0,main);
 assert.deepEqual(direct.terms,[original]);assert.equal(direct.outer,main);
 assert.equal(wherePlanning.orArmClause(original,1,main),null);
 const reversed=wherePlanning.orArmClause(commuted,1,main);
 assert.deepEqual(reversed.terms,[commuted]);assert.equal(reversed.outer,main);
});
test('production OR cost visits matching stored commutations once in stored order',async()=>{
 const {whereOrAccumulate}=await import('../../src/internal/where-or-cost.ts');
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
  const s=schema(encoding),r=resolve('SELECT u.id FROM t JOIN t AS u WHERE t.a<u.a OR t.a>u.a',s),main=analyzeWhere(r).clause;
  const info=main.terms.find(t=>t.info?.kind==='or').info;
  const arms=info.clause.terms.map(t=>wherePlanning.orArmClause(t,1,main)).filter(Boolean);
  assert.equal(arms.length,2);assert.ok(arms.every(c=>c.terms.length===1&&c.terms[0].virtual));
  const expected={a:[]};let first=true,spent=0n;
  for(const clause of arms){
   const current={a:[]},budget={remaining:100n};
   btreeLoops(r.sources[1],1,clause,{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:budget,orSet:current});
   assert.ok(current.a.length);spent+=100n-budget.remaining;
   assert.ok(whereOrAccumulate(expected,current,first,logEstAdd));first=false;
  }
  const actual={a:[]},budget={remaining:100n};
  btreeLoops(r.sources[1],1,main,{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:budget,orSet:actual});
  assert.deepEqual(actual.a,expected.a.map(c=>({...c,rRun:c.rRun+1n})));
  const enclosingBudget={remaining:100n};
  btreeLoops(r.sources[1],1,wherePlanning.whereClause(main.terms.filter(t=>t.info!==info)),{neededColumns:new Set([ROWID_NEEDED]),orderBy:[],resolved:r,planBudget:enclosingBudget,orSet:{a:[]}});
  assert.equal(100n-budget.remaining,spent+(100n-enclosingBudget.remaining)+BigInt(expected.a.length),'enclosing inventory, stored arms and parent publications');
  assert.ok(actual.a.every(c=>c.prereq===sourceBit(0)));
 }
});
test('exprAnalyze produces equivalence ownership only after source affinity collseq and ON proof',()=>{
 for(const [predicate,expected] of [['t.a=u.a',true],['t.b=u.id',true],['t.blob=u.b',false],['t.a COLLATE NOCASE=u.a',false],['t.a IS u.a',true]]){
  const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE ${predicate}`,schema())).clause;
  const pair=c.terms.filter(t=>t.left);
  assert.equal(pair.length,2);
  assert.ok(pair.every(t=>t.equivalence===expected),predicate);
 }
 const c=analyzeWhere(resolve('SELECT t.id FROM t LEFT JOIN t AS u ON t.a=u.a',schema())).clause;
 assert.ok(c.terms.filter(t=>t.left).every(t=>t.equivalence===false),'EP_OuterON excludes transitive producer');
});
test('fixed-slot equivalence scan resets outer position and excludes reverse equality cycles',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=?',s),c=analyzeWhere(r).clause;
 assert.equal(typeof wherePlanning.scanWhereTerms,'function');
 const lhs=c.terms[0].left;
 const terms=[...wherePlanning.scanWhereTerms(c,lhs,r,t=>t.operator==='eq')];
 assert.equal(terms.length,2);
 assert.equal(terms[0],c.terms[0]);assert.equal(terms[1],c.terms[1]);
 const temp=wherePlanning.whereClause([c.terms[0]],c);
 assert.deepEqual([...wherePlanning.scanWhereTerms(temp,lhs,r,t=>t.operator==='eq')],[c.terms[0],c.terms[0],c.terms[1]],'stored scopes scanned rather than identity deduped');
 const left=analyzeWhere(resolve('SELECT t.id FROM t LEFT JOIN t AS u ON t.a=u.a WHERE u.a=?',s)).clause;
 assert.equal([...wherePlanning.scanWhereTerms(left,left.terms.find(t=>t.left?.sourceOrdinal===0).left,resolve('SELECT t.id FROM t LEFT JOIN t AS u ON t.a=u.a WHERE u.a=?',s),()=>true)].length,1);
});
test('copied outer-ON flag survives one-term and relocated scanner clauses',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t LEFT JOIN t AS u ON t.a=u.a JOIN t AS v WHERE v.a=u.a',s),main=analyzeWhere(r).clause;
 const on=main.terms.find(t=>t.origin.kind==='join-on'&&t.origin.join==='left');
 const copied=main.terms.find(t=>t.parentId===on.id);
 const link=main.terms.find(t=>t.origin.kind==='where'&&t.left?.sourceOrdinal===2);
 assert.ok(copied);assert.ok(link);
 // tempWC borrows stored terms. Local ordinal is not the original parent ID;
 // the expression's EP_OuterON belongs to the copy itself.
 const temp=wherePlanning.whereClause([link,copied]);
 assert.deepEqual([...wherePlanning.scanWhereTerms(temp,link.left,r,()=>true)],[link]);
 assert.equal(on.outerOn,true);assert.equal(copied.outerOn,true);assert.equal(link.outerOn,false);
});
test('whereScanNext raw RHS reverse-cycle proof does not skip COLLATE like expansion',()=>{
 const r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=t.a COLLATE NOCASE',schema()),c=analyzeWhere(r).clause;
 const target=c.terms[0].left,wrapped=c.terms[1];
 assert.equal(wrapped.left.sourceOrdinal,1);
 assert.ok([...wherePlanning.scanWhereTerms(c,target,r,t=>t.operator==='eq')].includes(wrapped),'raw TK_COLLATE is not TK_COLUMN for reverse-cycle exclusion');
});
test('actual pOrSet cost construction consumes transitive column scanner without synthetic terms',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=?',s),c=analyzeWhere(r).clause;
 const budget={remaining:200n},set={a:[]};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:budget});
 assert.ok(set.a.some(v=>v.prereq===0n),'transitive constant index alternative retains RHS prereq0, not intermediate cursor');
 const ordinary=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[]});
 assert.ok(ordinary.some(l=>l.capability?.equalitySlots.length&&l.prereq===0n),'ordinary scalar transitive admission retains original RHS ready mask');
 }
});
test('pOrSet zero remaining still reaches next equality scan before DONE',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t WHERE a=? AND a=?',s),c=analyzeWhere(r).clause;
 s.i.szIdxRow=s.t.szTabRow;s.iblob.szIdxRow=s.t.szTabRow;s.i.unordered=true;s.iblob.unordered=true;
 const sentinel=new Error('late scanner RHS must remain suspended');
 const late={...c.terms[1]};Object.defineProperty(late,'expression',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0]],wherePlanning.whereClause([late])),budget={remaining:2n},set={a:[]};
 assert.throws(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:budget}),e=>e===sentinel);
 assert.equal(budget.remaining,0n);
});
test('pOrSet range proposal suspends scanner before later outer RHS when budget exhausts',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t WHERE a>? AND a>?',s),c=analyzeWhere(r).clause;
 const sentinel=new Error('late range RHS must remain suspended'),late={...c.terms[1]};
 Object.defineProperty(late,'expression',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0]],wherePlanning.whereClause([late])),budget={remaining:2n},set={a:[]};
 assert.doesNotThrow(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:budget}));
 assert.equal(budget.remaining,0n);
});
test('pOrSet equality prefix OK enters deeper field even at zero remaining',()=>{
 const s=schema(),r=resolve('SELECT t.id FROM t WHERE a=? AND b=?',s),c=analyzeWhere(r).clause;
 const sentinel=new Error('deeper field must remain suspended'),late={...c.terms[1]};
 Object.defineProperty(late,'expression',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0]],wherePlanning.whereClause([late])),budget={remaining:2n},set={a:[]};
 assert.throws(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:budget}),e=>e===sentinel);
 assert.equal(budget.remaining,0n);
});
test('transitive pOrSet ISNULL bypasses comparison affinity and collseq admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a IS NULL',s),c=analyzeWhere(r).clause;
 const nullTerm=c.terms.find(t=>t.operator==='is-null');assert.ok(nullTerm);
 // ISNULL has no RHS comparison. Poison comparison-only annotations to prove
 // the source gate never consumes them after equivalence expansion.
 const annotated={...nullTerm};
 Object.defineProperty(annotated,'rightAffinity',{get(){throw new Error('ISNULL RHS affinity read');}});
 Object.defineProperty(annotated,'effectiveCollation',{get(){throw new Error('ISNULL collseq read');}});
 const clause=wherePlanning.whereClause(c.terms.map(t=>t===nullTerm?Object.freeze(annotated):t));
 const set={a:[]},budget={remaining:200n};
 btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:budget});
 assert.ok(set.a.some(v=>v.prereq===0n),'WO_ISNULL exempts affinity as well as collseq');
 }
});
test('pOrSet unordered index excludes range operators but retains equality',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const predicate of ['a>?','a<?','a=?']){
 const s=schema(encoding);s.i.unordered=true;
 const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),c=analyzeWhere(r).clause,set={a:[]};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:{remaining:200n}});
 assert.equal(set.a.length>0,predicate==='a=?',`${encoding}: ${predicate}`);
 const ordinary=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],forcedIndex:s.i});
 assert.ok(ordinary.every(l=>!l.capability?.lower&&!l.capability?.upper),'same primitive excludes ordinary unordered range admission');
 }
 }
});

test('NOT NULL index field excludes ISNULL cost and ordinary admission, not IS equality',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['a IS NULL','a IS ?']){
 const s=schema(encoding,false,true),r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),c=analyzeWhere(r).clause,set={a:[]};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:{remaining:200n}});
 assert.equal(set.a.length>0,predicate==='a IS ?',`${encoding}: ${predicate}`);
 const ordinary=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],forcedIndex:s.i});
 assert.ok(ordinary.every(l=>l.capability.equalitySlots.every(a=>a.operator!=='is-null')));
 }
});
test('transitive pOrSet retains semantic producer mayDrive rejection',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=?',s),c=analyzeWhere(r).clause;
 const constant=c.terms.find(t=>t.left?.sourceOrdinal===1&&t.prereqRight===0n);assert.ok(constant);
 const clause=wherePlanning.whereClause(c.terms.map(t=>t===constant?Object.freeze({...t,outerJoinSafe:Object.freeze({mayDrive:false,mayOmitResidual:false})}):t)),set={a:[]};
 btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:{remaining:200n}});
 assert.ok(set.a.every(v=>v.prereq!==0n),'transitive cost must not bypass producer safety contract');
 }
});
test('LEFT target index costs accept only terms owned by its ON cursor',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT t.id FROM t LEFT JOIN t AS u ON u.b=t.b WHERE u.a=?',s),c=analyzeWhere(r).clause,set={a:[]};
 btreeLoops(r.sources[1],1,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:{remaining:200n}});
 assert.ok(set.a.every(v=>v.prereq!==1n),'WHERE equality cannot drive LEFT nullable target');
 const ordinary=btreeLoops(r.sources[1],1,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],forcedIndex:s.i});
 assert.ok(ordinary.every(l=>l.capability.equalitySlots.every(a=>a.term.origin.kind!=='where')));
 const on=resolve('SELECT t.id FROM t LEFT JOIN t AS u ON t.a=u.a',s),onClause=analyzeWhere(on).clause;
 const copied=onClause.terms.find(t=>t.virtual&&t.left?.sourceOrdinal===1);assert.ok(copied);assert.equal(copied.joinOwner,1);
 for(const owner of [1,2]){
 const borrowed=wherePlanning.whereClause([Object.freeze({...copied,joinOwner:owner})]),cost={a:[]};
 btreeLoops(on.sources[1],1,borrowed,{resolved:on,neededColumns:new Set([s.id]),orderBy:[],orSet:cost,planBudget:{remaining:200n}});
 assert.equal(cost.a.length>0,owner===1,'borrowed copied ON retains owning cursor');
 }

 }
});
test('LEFT rowid costs use same target ON ownership gate as persistent indexes',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const onOwned of [false,true]){
 const s=schema(encoding),r=resolve(onOwned?'SELECT t.id FROM t LEFT JOIN t AS u ON u.id=t.id':'SELECT t.id FROM t LEFT JOIN t AS u ON u.b=t.b WHERE u.id=?',s),c=analyzeWhere(r).clause,set={a:[]};
 btreeLoops(r.sources[1],1,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],orSet:set,planBudget:{remaining:200n}});
 assert.equal(set.a.length>0,onOwned,'LEFT rowid constraint must belong to target ON');
 const loops=btreeLoops(r.sources[1],1,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[]});
 assert.equal(loops.some(l=>l.kind==='rowid'),onOwned);
 }
});
test('pOrSet rowid lower prefix inserts before upper recursion at budget boundary',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id>? AND id<?',s),c=analyzeWhere(r).clause,set={a:[]},budget={remaining:2n};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:budget});
 assert.equal(budget.remaining,0n);assert.equal(set.a.length,0,'next pair insertion returns DONE');
 const mixed=resolve('SELECT id FROM t WHERE id>? AND id=?',s),mixCost={a:[]},mixBudget={remaining:2n};
 btreeLoops(mixed.sources[0],0,analyzeWhere(mixed).clause,{resolved:mixed,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:mixCost,planBudget:mixBudget});
 assert.equal(mixCost.a.length,0,'later equality reaches insertion DONE after stored first range');
 const full={a:[]},fullBudget={remaining:5n};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:full,planBudget:fullBudget});
 assert.equal(fullBudget.remaining,1n,'scan, lower, lower+upper, upper-only constructions');
 assert.equal(full.a[0].nOut,140n);

 }
});
test('rowid cost budget suspends lookup before later outer safety annotation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id>?',s),local=analyzeWhere(r).clause,base=local.terms[0];
 let reads=0;const late=Object.freeze({...base,id:99,get outerJoinSafe(){reads++;throw new Error('late rowid admission');}});
 const clause=wherePlanning.whereClause(local.terms,wherePlanning.whereClause([late])),set={a:[]},budget={remaining:2n};
 assert.throws(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:budget}));
 assert.equal(reads,1);assert.equal(set.a[0].nOut,180n);assert.equal(budget.remaining,0n);
 }
});
test('rowid upper restart filters opMask before semantic safety reads',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id>? AND id<?',s),c=analyzeWhere(r).clause,[lower,upper]=c.terms;
 let reads=0;const skipped=Object.freeze({...lower,id:99,get outerJoinSafe(){reads++;throw new Error('masked lower safety');}});
 const clause=wherePlanning.whereClause([lower,skipped,upper]),set={a:[]},budget={remaining:3n};
 assert.throws(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:budget}));
 assert.equal(reads,1,'upper restart skips lower, then enclosing scan resumes it after OK');assert.equal(budget.remaining,0n);assert.equal(set.a[0].nOut,139n);
 }
});
test('rowid cost rejects source-self prerequisites before safety admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id=?',s),c=analyzeWhere(r).clause,base=c.terms[0];
 let reads=0;const self=Object.freeze({...base,prereqRight:1n,get outerJoinSafe(){reads++;throw new Error('self rowid safety');}}),set={a:[]},budget={remaining:4n};
 assert.doesNotThrow(()=>btreeLoops(r.sources[0],0,wherePlanning.whereClause([self]),{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:budget}));
 assert.equal(reads,0);assert.equal(set.a.length,0);assert.equal(budget.remaining,3n);
 const allowed={a:[]};btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:allowed,planBudget:{remaining:4n}});
 assert.equal(allowed.a.length,1);
 }
});
test('cost rowid scanner follows column equivalence retaining original RHS prerequisites',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.id=u.id AND u.id=?',s),c=analyzeWhere(r).clause,set={a:[]};
 assert.equal(c.terms[0].equivalence,true);
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:{remaining:100n}});
 assert.ok(set.a.some(v=>v.prereq===0n),'sPk whereScanNext discovers other-cursor constant');
 const cross=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.id=u.b AND u.b=?',s),crossCosts={a:[]};
 btreeLoops(cross.sources[0],0,analyzeWhere(cross).clause,{resolved:cross,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:crossCosts,planBudget:{remaining:100n}});
 assert.ok(crossCosts.a.some(v=>v.prereq===0n),'equivalent nonrowid LHS is not relabeled or rejected');
 const mismatch=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.id=u.a AND u.a=?',s),mismatchCosts={a:[]};
 assert.equal(analyzeWhere(mismatch).clause.terms[0].equivalence,false,'numeric/text NOCASE lacks equivalence proof');
 btreeLoops(mismatch.sources[0],0,analyzeWhere(mismatch).clause,{resolved:mismatch,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:mismatchCosts,planBudget:{remaining:100n}});
 assert.ok(mismatchCosts.a.every(v=>v.prereq!==0n));


 const ordinary=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true});
 assert.ok(ordinary.some(l=>l.kind==='rowid'&&l.prereq===0n),'ordinary sPk shares source equivalence scanner with cost proposals');
 }
});
test('whereScanNext masked non-equivalence term does not inspect RHS expression',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id>? AND id<?',s),c=analyzeWhere(r).clause,[lower,upper]=c.terms;
 let reads=0;const masked=Object.freeze({...lower,get expression(){reads++;throw new Error('masked RHS');}});
 const terms=[...wherePlanning.scanWhereTerms(wherePlanning.whereClause([masked,upper]),lower.left,r,t=>t.operator==='lt')];
 assert.deepEqual(terms,[upper]);assert.equal(reads,0);
 }
});
test('pOrSet scan exhaustion precedes outer clause lookup inventory',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id=?',s),c=analyzeWhere(r).clause;let reads=0;
 const outer={outer:null,get terms(){reads++;throw new Error('outer lookup before scan exhaustion');}},clause=wherePlanning.whereClause(c.terms,outer),set={a:[]},budget={remaining:1n};
 assert.doesNotThrow(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:set,planBudget:budget}));
 assert.equal(reads,0);assert.equal(budget.remaining,0n);assert.equal(set.a.length,0);
 }
});
test('WITHOUT ROWID construction never admits fake sPk rowid constraints',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding,true),r=resolve('SELECT id FROM t WHERE id=?',s),c=analyzeWhere(r).clause;
 // A borrowed rowid-shaped constraint must not create a cursor/index absent
 // from this table. whereLoopAddBtree selects pTab->pIndex, not sPk.
 const term={...c.terms[0],left:{...c.terms[0].left,column:null,columnIndex:-1,rowid:true}},clause=wherePlanning.whereClause([term]);
 const ordinary=btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true});
 assert.ok(ordinary.every(l=>l.kind!=='rowid'),'real primary storage only');
 const costs={a:[]};btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([s.id]),orderBy:[],notIndexed:true,orSet:costs,planBudget:{remaining:100n}});
 assert.equal(costs.a.length,0,'no constrained fake IPK cost');
 }
});
test('scanner raw reverse-cycle proof preserves parenthesized COLLATE opcode',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const r=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=(t.a COLLATE NOCASE)',schema(encoding)),c=analyzeWhere(r).clause,target=c.terms[0].left,wrapped=c.terms[1];
 assert.ok([...wherePlanning.scanWhereTerms(c,target,r,t=>t.operator==='eq')].includes(wrapped),'parentheses disappear in C but COLLATE does not in raw reverse test');
 }
});
test('whereRightSubexprIsColumn skips likely carriers for expansion but not raw reverse exclusion',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['likely(u.a)','unlikely(u.a)','likelihood(u.a,0.5)','likely((unlikely(u.a)))','abs(u.a)']){
 const r=resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=${rhs} AND u.a=?`,schema(encoding)),c=analyzeWhere(r).clause,target=c.terms[0].left;
 // Scanner contract control: producer affinity/equivalence of likely remains
 // separately incomplete. Supply WO_EQUIV to isolate C's RHS skip primitive.
 const seed={...c.terms[0],equivalence:true},clause=wherePlanning.whereClause([seed,...c.terms.slice(1)]);
 assert.equal([...wherePlanning.scanWhereTerms(clause,target,r,t=>t.operator==='eq')].includes(c.terms[1]),rhs!=='abs(u.a)','only likely carriers expand');
 const reverse=resolve('SELECT t.id FROM t JOIN t AS u WHERE t.a=u.a AND u.a=likely(t.a)',schema(encoding)),rc=analyzeWhere(reverse).clause;
 assert.ok([...wherePlanning.scanWhereTerms(rc,rc.terms[0].left,reverse,t=>t.operator==='eq')].includes(rc.terms[1]),'raw TK_FUNCTION is not excluded as TK_COLUMN');
 }
});
test('termIsEquivalence owns affinity and collation proof independent of RHS column shape',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const [sql,expected] of [['b=CAST(? AS REAL)',true],['b=CAST(? AS INTEGER)',true],['a=CAST(? AS TEXT)',false],['b=CAST(? AS TEXT)',false]]){
 const r=resolve(`SELECT id FROM t WHERE ${sql}`,schema(encoding)),c=analyzeWhere(r).clause;
 assert.equal(c.terms[0].equivalence,expected,sql);
 }
 }
});
test('scanner raw RHS uses resolved alias opcode rather than identifier carrier',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const expr of ['t.a COLLATE NOCASE','(t.a COLLATE NOCASE)','likely(t.a)','t.a']){
 const r=resolve(`SELECT ${expr} AS ta FROM t JOIN t AS u WHERE t.a=u.a AND u.a=ta`,schema(encoding)),c=analyzeWhere(r).clause;
 assert.equal([...wherePlanning.scanWhereTerms(c,c.terms[0].left,r,t=>t.operator==='eq')].includes(c.terms[1]),expr!=='t.a','copied COLLATE/function differs from copied TK_COLUMN');
 }
});
test('equivalence production consumes resolved alias expressions and copied COLLATE flags',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [expr,expected] of [['b',true],['CAST(? AS REAL)',true],['b COLLATE BINARY',false],['CAST(? AS TEXT)',false]]){
 const r=resolve(`SELECT ${expr} AS bb FROM t WHERE b=bb`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].equivalence,expected,expr);
 }
});
test('scanner expansion skips interleaved alias copies and likely carriers',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const expr of ['unlikely(u.a)','(unlikely(u.a))','unlikely(u.a) COLLATE NOCASE','abs(u.a)']){
 const r=resolve(`SELECT ${expr} AS ua FROM t JOIN t AS u WHERE t.a=likely(ua) AND u.a=?`,schema(encoding)),c=analyzeWhere(r).clause;
 const seed={...c.terms[0],equivalence:true},clause=wherePlanning.whereClause([seed,...c.terms.slice(1)]);
 assert.equal([...wherePlanning.scanWhereTerms(clause,c.terms[0].left,r,t=>t.operator==='eq')].includes(c.terms[1]),expr!=='abs(u.a)','resolved copy is inspected before next skip step');
 }
});
test('WhereSplit removes parenthesis carriers before AND arm ownership',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const predicate of ['(a=? AND b>?)','likely(a=? AND b>?)','(a=? AND b>?) COLLATE BINARY']){
 const r=resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding)),c=analyzeWhere(r).clause;
 assert.equal(c.terms.filter(t=>!t.virtual).length,2,predicate);
 }
 const ro=resolve('SELECT id FROM t WHERE (a=? AND b>?) OR id=?',schema(encoding)),co=analyzeWhere(ro).clause,info=co.terms[0].info;
 assert.equal(info.kind,'or');assert.equal(info.clause.terms[0].info.kind,'and');
 assert.equal(info.clause.terms[0].info.clause.terms.filter(t=>!t.virtual).length,2);
 }
});
test('WhereClauseInsert normalizes likely carriers for OR graph and ordinary arm admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const r=resolve('SELECT id FROM t WHERE likely(a=? OR b>?)',schema(encoding)),c=analyzeWhere(r).clause;
 assert.equal(c.terms[0].expression.reduction.signature,'expr ::= expr OR expr');
 assert.equal(c.terms[0].info?.kind,'or');
 const nested=resolve('SELECT id FROM t WHERE a=? OR likely(b>? OR id=?)',schema(encoding)),nc=analyzeWhere(nested).clause;
 assert.equal(nc.terms[0].info.clause.terms.filter(t=>!t.virtual).length,3);
 const arm=resolve('SELECT id FROM t WHERE a=? OR likely(b>?)',schema(encoding)),ac=analyzeWhere(arm).clause;
 assert.equal(ac.terms[0].info.clause.terms[1].operator,'gt');
 }
});
test('equivalence producer follows deferred likely operand affinity and collation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [lhs,rhs,expected] of [['b','likely(b)',true],['a','unlikely(a)',true],['b','likelihood(CAST(? AS REAL),0.5)',true],['a','likely(b)',false],['b','abs(b)',false]]){
 const r=resolve(`SELECT id FROM t WHERE ${lhs}=${rhs}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].equivalence,expected,`${lhs}=${rhs}`);
 }
});
test('deferred likely metadata follows resolved argument aliases recursively',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [expr,lhs,expected] of [['b','b',true],['a','a',true],['CAST(? AS REAL)','b',true],['b COLLATE BINARY','b',false],['a','b',false]]){
 const r=resolve(`SELECT ${expr} AS operand FROM t WHERE ${lhs}=likely(operand)`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].equivalence,expected,`${lhs}=likely(${expr})`);
 }
});
test('comparison collation production sees explicit COLLATE in resolved alias copies',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const [expr,predicate,expected] of [['a COLLATE BINARY','a=operand','binary'],['likely(a COLLATE BINARY)','a=operand','binary'],['a COLLATE BINARY','a COLLATE RTRIM=operand','rtrim'],['a','a=operand','nocase']]){
 const r=resolve(`SELECT ${expr} AS operand FROM t WHERE ${predicate}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].effectiveCollation,expected,expr+predicate);
 }
 }
});
test('comparison implicit collation follows deferred operands before right column fallback',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [lhs,rhs,expected] of [['likely(a)','b','nocase'],['CAST(a AS TEXT)','b','nocase'],['+a','b','nocase'],['abs(a)','b','binary'],['?','likely(a)','nocase']]){
 const r=resolve(`SELECT id FROM t WHERE ${lhs}=${rhs}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].effectiveCollation,expected,`${lhs}=${rhs}`);
 }
});
test('comparison RHS affinity production uses resolved expression metadata',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [rhs,expected] of [['CAST(? AS REAL)','real'],['likely(b)','real'],['+b',null],['abs(b)',null]]){
 const r=resolve(`SELECT id FROM t WHERE a=${rhs}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].rightAffinity,expected,rhs);
 const alias=resolve(`SELECT ${rhs} AS operand FROM t WHERE a=operand`,schema(encoding));
 assert.equal(analyzeWhere(alias).clause.terms[0].rightAffinity,expected,`alias ${rhs}`);
 }
});
test('IS NULL opcode production checks the RHS root not descendant NULL tokens',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [rhs,op] of [['(NULL)','is-null'],['CAST(NULL AS TEXT)','is'],['coalesce(NULL,?)','is'],['NULL+?','is'],['NULL COLLATE BINARY','is']]){
 const r=resolve(`SELECT id FROM t WHERE a IS ${rhs}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,op,rhs);
 }
});
test('IS NOT DISTINCT FROM shares IS operator production, DISTINCT remains residual',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [predicate,expected] of [['a IS NOT DISTINCT FROM ?','is'],['a IS NOT DISTINCT FROM (NULL)','is-null'],['a IS DISTINCT FROM ? ',null]]){
 const r=resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,expected,predicate);
 }
});

test('distinct spelling feeds equivalence and OR arm indexable production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const r=resolve('SELECT id FROM t WHERE b IS NOT DISTINCT FROM b',schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].equivalence,true);
 const or=resolve('SELECT id FROM t WHERE b IS NOT DISTINCT FROM ? OR b>?',schema(encoding));
 const parent=analyzeWhere(or).clause.terms[0];
 assert.equal(parent.info.kind,'or');
 assert.equal(parent.info.indexable,1n);
 }
});
test('necessary operand proof follows resolved noncolumn alias copies',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const [expr,rhs,expected] of [['CAST(u.b AS INTEGER)','CAST(u.b AS INTEGER)',true],['abs(u.b)','abs(u.b)',true],['u.b IS u.a','u.b IS NOT DISTINCT FROM u.a',true],['u.b COLLATE BINARY','u.b COLLATE NOCASE',false],['CAST(u.b AS INTEGER)','CAST(u.a AS INTEGER)',false]]){
 const r=resolve(`SELECT ${expr} AS operand FROM t JOIN t AS u WHERE t.a=operand OR t.a<(${rhs})`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms.some(t=>t.virtual&&t.operator==='le'),expected,expr+'/'+rhs);
 }
 }
});
test('resolved IS TRUE FALSE owns truth opcode not indexable IS equality',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['TRUE','FALSE','(TRUE)','likely(FALSE)','TRUE COLLATE BINARY']){
 const r=resolve(`SELECT id FROM t WHERE b IS ${rhs}`,schema(encoding));
 const term=analyzeWhere(r).clause.terms[0];
 assert.equal(term.operator,null,rhs);
 assert.equal(term.equivalence,false,rhs);
 }
});

test('IS truth production distinguishes integer and bound alias operands',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const rhs of ['1','b','CAST(TRUE AS INTEGER)']){
 const r=resolve(`SELECT id FROM t WHERE b IS ${rhs}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,'is',rhs);
 }
 const r=resolve('SELECT b AS operand FROM t WHERE b IS operand',schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,'is');
 const or=resolve('SELECT id FROM t WHERE b IS TRUE OR b>?',schema(encoding));
 assert.equal(analyzeWhere(or).clause.terms[0].info.indexable,0n);
 }
});
test('TRUE result alias resolves before builtin truth fallback for OR admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const name of ['TRUE','FALSE','"TRUE"']){
 const r=resolve(`SELECT b AS ${name} FROM t WHERE b IS ${name}`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,'is',name);
 assert.equal(r.aliasUses.size,1);
 }
 const s=schema(encoding);s.t.columns=Object.freeze([...s.t.columns,col('TRUE','REAL')]);
 const column=resolve('SELECT a AS TRUE FROM t WHERE b IS TRUE',s);
 assert.equal(column.aliasUses.size,0,'actual column precedes alias');
 assert.equal(analyzeWhere(column).clause.terms[0].operator,'is');
 }
});
test('necessary null opcode proof does not collapse descendant NULL carriers',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['CAST(NULL AS TEXT)','coalesce(NULL,u.b)','NULL+u.b']){
 const c=analyzeWhere(resolve(`SELECT t.id FROM t JOIN t AS u WHERE t.a=(u.b IS ${rhs}) OR t.a<(u.b ISNULL)`,schema(encoding))).clause;
 assert.ok(!c.terms.some(t=>t.virtual&&t.operator==='le'),rhs);
 }
});
test('IS empty IN produced TRUEFALSE is truth not equality admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['1 IN ()','1 NOT IN ()','b IN ()']){
 const r=resolve(`SELECT id FROM t WHERE b IS (${rhs})`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,null,rhs);
 }
});

test('IS empty IN function flag prevents TRUEFALSE replacement',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['abs(b) IN ()','abs(b) NOT IN ()','likely(b) IN ()']){
 const r=resolve(`SELECT id FROM t WHERE b IS (${rhs})`,schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].operator,'is',rhs);
 }
});
test('empty IN semantic term has no WO_IN after parser constant production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['b IN ()','b NOT IN ()','abs(b) IN ()']){
 const term=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(term.operator,null,predicate);
 }
});

test('empty IN physical IN admission removed while nonempty and HasFunc carriers survive',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const r=resolve('SELECT id FROM t WHERE b IN () OR b>?',schema(encoding));
 assert.equal(analyzeWhere(r).clause.terms[0].info.indexable,0n);
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE abs(b) NOT IN ()',schema(encoding))).clause;
 assert.equal(c.terms[0].info.kind,'or');
 assert.equal(c.terms[0].info.clause.terms[1].expression.reduction.signature,'expr ::= ID|INDEXED|JOIN_KW LP distinct exprlist RP');
 assert.equal(analyzeWhere(resolve('SELECT id FROM t WHERE b IN (?,?)',schema(encoding))).clause.terms[0].operator,'in');
 }
});
test('singleton constant IN term owns EQ not WO_IN after parser production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['1','?','1+2']){
 assert.equal(analyzeWhere(resolve(`SELECT id FROM t WHERE b IN (${rhs})`,schema(encoding))).clause.terms[0].operator,'eq',rhs);
 }
});
test('singleton production retains UPLUS and NOT while column/function RHS remains IN',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE b IN (?)',schema(encoding))).clause;
 assert.equal(c.terms[0].expression.reduction.signature,'expr ::= expr EQ|NE expr');
 assert.equal(c.terms[0].expression.reduction.children.filter(v=>v.kind==='reduction'&&v.signature.startsWith('expr ::='))[1].signature,'expr ::= PLUS|MINUS expr');
 assert.equal(analyzeWhere(resolve('SELECT id FROM t WHERE b NOT IN (1)',schema(encoding))).clause.terms[0].operator,null);
 for(const [rhs,expected] of [['a','in'],['random()','in'],['abs(1)','eq'],['?,?','in']])assert.equal(analyzeWhere(resolve(`SELECT id FROM t WHERE b IN (${rhs})`,schema(encoding))).clause.terms[0].operator,expected,rhs);
 }
});
test('singleton constant walker owns DISTINCT FROM grammar aliases in term production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['1 IS DISTINCT FROM 2','1 IS NOT DISTINCT FROM 2']){
 assert.equal(analyzeWhere(resolve(`SELECT id FROM t WHERE b IN (${rhs})`,schema(encoding))).clause.terms[0].operator,'eq',rhs);
 }
});
test('DISTINCT FROM shared opcode production retains nonconstant RHS and ISNOT residual',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const [rhs,expected] of [['a IS DISTINCT FROM 1','in'],['random() IS NOT DISTINCT FROM 2','in'],['abs(1) IS NOT DISTINCT FROM 2','eq']])assert.equal(analyzeWhere(resolve(`SELECT id FROM t WHERE b IN (${rhs})`,schema(encoding))).clause.terms[0].operator,expected,rhs);
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE b IS NOT DISTINCT FROM ?',schema(encoding))).clause;
 assert.equal(c.terms[0].expression.reduction.signature,'expr ::= expr IS expr');
 assert.equal(c.terms[0].operator,'is');
 assert.equal(analyzeWhere(resolve('SELECT id FROM t WHERE b IS DISTINCT FROM ?',schema(encoding))).clause.terms[0].operator,null);
 }
});
test('IS NULL shared semantic term has unary produced opcode and no RHS',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['b IS NULL','b IS NOT DISTINCT FROM NULL']){
 const n=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0].expression.reduction;
 assert.equal(n.signature,'expr ::= expr ISNULL|NOTNULL');
 assert.equal(n.children.filter(v=>v.kind==='reduction'&&v.signature.startsWith('expr ::=')).length,1);
 }
});
test('IS NOT NULL produced NOTNULL stays residual and descendant NULL stays binary',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const predicate of ['b IS NOT NULL','b IS DISTINCT FROM NULL']){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= expr ISNULL|NOTNULL');
 assert.equal(t.expression.tokens.at(-1).text,'NOTNULL');assert.equal(t.operator,null);
 }
 for(const rhs of ['CAST(NULL AS TEXT)','NULL COLLATE BINARY','coalesce(NULL,?)']){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE b IS ${rhs}`,schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= expr IS expr');assert.equal(t.operator,'is');
 }
 }
});
test('literal null-test term folds to ExprInt32 with no column admission',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['1 ISNULL','-1 IS NULL',"'x' NOTNULL"]){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= term');assert.equal(t.operator,null);
 }
});
test('literal null production inspects opcode not evaluated NULL or value',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const predicate of ['1 ISNULL','-1 ISNULL',"x'00' ISNULL"]){const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];assert.equal(t.expression.tokens[0].text,'0');}
 for(const predicate of ['1 NOTNULL',"'x' NOT NULL"]){const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];assert.equal(t.expression.tokens[0].text,'1');}
 for(const predicate of ['NULL ISNULL','CAST(1 AS TEXT) ISNULL','abs(1) ISNULL','b ISNULL'])assert.equal(analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0].expression.reduction.signature,'expr ::= expr ISNULL|NOTNULL');
 }
});
test('nested literal null-test production consumes child produced opcode',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['(1 ISNULL) ISNULL','-(1 ISNULL) ISNULL','(1 NOTNULL) NOTNULL']){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= term',predicate);
 assert.equal(t.expression.tokens[0].text,predicate.endsWith('NOTNULL')?'1':'0');
 }
});
test('nested null production retains nonliteral child opcodes without evaluation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['(b ISNULL) ISNULL','(NULL ISNULL) ISNULL','(CAST(1 AS TEXT) ISNULL) ISNULL','(abs(1) ISNULL) ISNULL']){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= expr ISNULL|NOTNULL',predicate);
 }
});
test('parser produced false AND prevents discarded column arm ownership',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (1 ISNULL) AND b=?',schema(encoding))).clause;
 assert.equal(c.terms.length,1);assert.equal(c.terms[0].operator,null);
 assert.equal(c.terms[0].expression.tokens[0].text,'0');
 }
});
test('shared AND production preserves raw zero and HasFunc and propagates produced false',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const predicate of ['(b IN ()) AND b=?','((1 ISNULL) AND b=?) AND a=?']){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause;
 assert.equal(c.terms.length,1,predicate);assert.equal(c.terms[0].expression.tokens[0].text,'0');
 }
 const raw=analyzeWhere(resolve('SELECT id FROM t WHERE 0 AND b=?',schema(encoding))).clause;
 assert.equal(raw.terms.length,1);
 assert.equal(raw.terms[0].operator,null);
 assert.equal(raw.terms[0].expression.tokens[0].text,'0');
 const func=analyzeWhere(resolve('SELECT id FROM t WHERE (1 ISNULL) AND abs(b)=?',schema(encoding))).clause;
 assert.ok(func.terms.some(t=>t.operator==='eq'));
 }
});
test('singleton IN consumes produced literal null-test RHS before constant proof',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const predicate of ['b IN (1 ISNULL)','b IN ((1 ISNULL) AND b=?)']){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 assert.equal(t.operator,'eq',predicate);
 }
});
test('singleton EQ retains produced zero RHS and HasFunc prevents deletion',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b IN ((1 ISNULL) AND b=?)',schema(encoding))).clause.terms[0];
 const es=t.expression.reduction.children.filter(c=>c.kind==='reduction'&&c.signature.startsWith('expr ::='));
 const child=es[1].children.find(c=>c.kind==='reduction');
 assert.equal(child.signature,'expr ::= term');
 const blocked=analyzeWhere(resolve('SELECT id FROM t WHERE b IN ((1 ISNULL) AND abs(b)=?)',schema(encoding))).clause.terms[0];
 assert.equal(blocked.operator,'in');
 }
});
test('singleton produced arithmetic child no longer owns discarded AND column',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b IN (((1 ISNULL) AND a=?) + 2)',schema(encoding))).clause.terms[0];
 assert.equal(t.operator,'eq');
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr AND expr'||v.children.some(visit));
 assert.equal(visit(t.expression.reduction),false);
 }
});
test('recursive singleton production preserves HasFunc arithmetic arm',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b IN (((1 ISNULL) AND abs(a)=?) + 2)',schema(encoding))).clause.terms[0];
 assert.equal(t.operator,'in');
 }
});
test('null-test producer retains produced child even when outer cannot fold',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE (((1 ISNULL) AND a=?) + b) ISNULL',schema(encoding))).clause.terms[0];
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr AND expr'||v.children.some(visit));
 assert.equal(t.expression.reduction.signature,'expr ::= expr ISNULL|NOTNULL');
 assert.equal(visit(t.expression.reduction),false);
 }
});
test('unfolded null-test keeps sign positioning and HasFunc child ownership',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE -(((1 ISNULL) AND a=?) + b) ISNULL',schema(encoding))).clause.terms[0];
 const es=t.expression.reduction.children.filter(c=>c.kind==='reduction'&&c.signature.startsWith('expr ::='));
 assert.equal(es[0].signature,'expr ::= PLUS|MINUS expr');
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr AND expr'||v.children.some(visit));
 assert.equal(visit(t.expression.reduction),false);
 const fn=analyzeWhere(resolve('SELECT id FROM t WHERE (((1 ISNULL) AND abs(a)=?) + b) ISNULL',schema(encoding))).clause.terms[0];
 assert.equal(visit(fn.expression.reduction),true);
 }
});
test('AND false production sees function removed by nested empty-IN production',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (1 ISNULL) AND ((1 IN ()) AND abs(a)=?)',schema(encoding))).clause;
 // HasFunc survives the inner AND; it must prevent outer false folding too.
 assert.ok(c.terms.some(t=>t.operator==='eq'));
 }
});
test('empty-IN HasFunc constant parent prevents redundant AND folding',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (abs(a) IN ()) AND b=?',schema(encoding))).clause;
 assert.ok(c.terms.some(t=>t.operator==='eq'));
 }
});
test('comparison semantic production drops parser-discarded arithmetic descendant',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b = (((1 ISNULL) AND a=?) + 2)',schema(encoding))).clause.terms[0];
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr AND expr'||v.children.some(visit));
 assert.equal(visit(t.expression.reduction),false);
 }
});
test('recursive comparison preserves HasFunc but receives folded zero under arithmetic',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const [predicate,keepsAnd] of [['b = (((1 ISNULL) AND abs(a)=?) + 2)',true],['b = ((0 AND a=?) + 2)',false]]){
 const t=analyzeWhere(resolve(`SELECT id FROM t WHERE ${predicate}`,schema(encoding))).clause.terms[0];
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr AND expr'||v.children.some(visit));
 assert.equal(visit(t.expression.reduction),keepsAnd);
 }
});
test('singleton IN does not scalarize parenthesized vector lhs',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE ((a,b)) IN (1)',schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= expr in_op LP exprlist RP');
 }
});
test('discarded comparison descendant removes other cursor prerequisites',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT t.id FROM t CROSS JOIN t AS u WHERE t.b = (((1 ISNULL) AND u.a=?) + 2)',schema(encoding))).clause.terms[0];
 assert.equal(t.prereqRight,0n);assert.equal(t.prereqAll,1n);
 }
});
test('nested singleton RHS production emits inner EQ rather than retained IN',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b IN (1 IN (2))',schema(encoding))).clause.terms[0];
 const visit=v=>v.kind==='reduction'&&(v.signature==='expr ::= expr in_op LP exprlist RP'||v.children.some(visit));
 assert.equal(visit(t.expression.reduction),false);
 }
});
test('AND parse-time HasFunc follows COLLATE node flags not raw descendants',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (1 ISNULL) AND (abs(a) COLLATE BINARY)',schema(encoding))).clause;
 assert.equal(c.terms.length,1);assert.equal(c.terms[0].expression.tokens[0].text,'0');
 }
});
test('COLLATE HasFunc barrier is retained through unary/arithmetic flags',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rhs of ['-(abs(a) COLLATE BINARY)','(abs(a) COLLATE BINARY)+1']){
 const c=analyzeWhere(resolve(`SELECT id FROM t WHERE (1 ISNULL) AND (${rhs})`,schema(encoding))).clause;
 assert.equal(c.terms.length,1);
 }
});
test('empty-IN produced truth observes COLLATE HasFunc barrier and keeps uncollated function',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (abs(a) COLLATE BINARY) IN ()',schema(encoding))).clause;
 assert.equal(c.terms.length,1);assert.equal(c.terms[0].operator,null);
 assert.equal(c.terms[0].expression.tokens[0].text.toLowerCase(),'false');
 const retained=analyzeWhere(resolve('SELECT id FROM t WHERE abs(a) IN ()',schema(encoding))).clause;
 assert.equal(retained.terms.length,2);
 const outer=analyzeWhere(resolve('SELECT id FROM t WHERE b IS ((abs(a) COLLATE BINARY) IN ())',schema(encoding))).clause;
 assert.equal(outer.terms[0].operator,null);
 }
});
test('singleton constant walker does not convert quoted TRUE identifier',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const t=analyzeWhere(resolve('SELECT id FROM t WHERE b IN ("true")',schema(encoding))).clause.terms[0];
 assert.equal(t.expression.reduction.signature,'expr ::= expr in_op LP exprlist RP');
 }
});
test('parent AND flags reflect produced null-test child deleting function-free subtree',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const c=analyzeWhere(resolve('SELECT id FROM t WHERE (1 ISNULL) AND ((1 IN ((abs(a) COLLATE BINARY) IN ())) ISNULL)',schema(encoding))).clause;
 assert.equal(c.terms.length,1);
 }
});
test('wide SELECT IN diagnostics are observed at public preparation, not inferred from WHERE',async t=>{
 let bytes;
 t.mock.method(globalThis,'fetch',async()=>new Response(bytes));
 for(const encoding of ['utf8','utf16le','utf16be']){
  bytes=readFileSync(new URL(`./fixtures/index-planner-${encoding}.db`,import.meta.url));
  const db=await open('https://fixture.invalid/width.db');
  try{
   assert.throws(()=>db.prepare('SELECT id FROM t WHERE (SELECT a,b FROM t) IN (1)'),/row value misused/);
   assert.throws(()=>db.prepare('SELECT id FROM t WHERE b IN ((SELECT a,b FROM t))'),/sub-select returns 2 columns - expected 1/);
  }finally{db.close();}
 }
});
test('scanner eleven-slot capacity expands before rejected acceptance and stops at boundary',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const names=Array.from({length:13},(_,i)=>`u${i}`);
 const from=names.map(n=>`t AS ${n}`).join(' CROSS JOIN ');
 const links=names.slice(0,-1).map((n,i)=>`${n}.a=${names[i+1]}.a`);
 const bounds=names.map(n=>`${n}.a=?`);
 const r=resolve(`SELECT u0.id FROM ${from} WHERE ${[...links,...bounds].join(' AND ')}`,schema(encoding));
 const c=analyzeWhere(r).clause,target=c.terms[0].left;
 const visited=[];
 const result=[...wherePlanning.scanWhereTerms(c,target,r,t=>{
  visited.push(t.left.sourceOrdinal);
  return !t.equivalence;
 })];
 assert.deepEqual(result.map(t=>t.left.sourceOrdinal),Array.from({length:11},(_,i)=>i));
 assert.equal(Math.max(...visited),10);
 assert.equal(new Set(result).size,11);
 }
});
test('scanner rejected acceptance expands equivalences across outer and closes on callback error',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const r=resolve('SELECT t.id FROM t CROSS JOIN t AS u CROSS JOIN t AS v WHERE t.a=u.a AND u.a=v.a AND v.a=?',schema(encoding));
 const c=analyzeWhere(r).clause;
 const original=c.terms.filter(t=>!t.virtual);
 const outer=wherePlanning.whereClause(original.slice(1));
 const local=wherePlanning.whereClause([original[0]],outer);
 const accepted=[...wherePlanning.scanWhereTerms(local,original[0].left,r,t=>!t.equivalence)];
 assert.deepEqual(accepted,[original[2]]);
 const sentinel=new Error('scanner callback');let calls=0;
 const it=wherePlanning.scanWhereTerms(local,original[0].left,r,()=>{calls++;throw sentinel;});
 assert.throws(()=>it.next(),e=>e===sentinel);
 assert.deepEqual(it.next(),{done:true,value:undefined});assert.equal(calls,1);
 assert.deepEqual([...wherePlanning.scanWhereTerms(local,original[0].left,r,t=>!t.equivalence)],accepted);
 }
});
test('nested pOrSet closes needed-column iterators and abandons exhausted accumulation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.i.szIdxRow=s.t.szTabRow;s.iblob.szIdxRow=s.t.szTabRow;s.i.unordered=true;s.iblob.unordered=true;
 const r=resolve('SELECT id FROM t WHERE a=? OR (id>? AND (a>? OR id<?))',s),c=analyzeWhere(r).clause;
 for(const limit of [2,5,10,20,100]){
 let entries=0,closed=0;
 const needed={*[Symbol.iterator](){entries++;try{yield ROWID_NEEDED;}finally{closed++;}}};
 const costs={a:[]},budget={remaining:BigInt(limit)};
 const loops=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:needed,orderBy:[],orSet:costs,planBudget:budget});
 assert.equal(entries,closed);assert.deepEqual(loops,[]);
 if(budget.remaining===0n)assert.deepEqual(costs.a,[]);
 }
 // Throw after outer ordinary proposals so error is encountered in copied builders.
 for(const failAt of [3,4,5]){
 let entries=0,closed=0,depth=0;const sentinel=new Error(`nested-needed-${failAt}`);
 const needed={*[Symbol.iterator](){entries++;try{if(entries===failAt){depth=(new Error().stack.match(/at btreeLoops/g)||[]).length;throw sentinel;}yield ROWID_NEEDED;}finally{closed++;}}};
 const costs={a:[]},budget={remaining:1000n};
 assert.throws(()=>btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:needed,orderBy:[],orSet:costs,planBudget:budget}),e=>e===sentinel);
 assert.equal(entries,failAt);assert.equal(closed,entries);assert.ok(budget.remaining>0n);assert.ok(depth>=2,`failure ${failAt} reaches copied builder`);
 }
 }
});
test('cost prefix recursion restores lower and upper flags before next equality prefix',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b>?2 AND b<?3 AND b=?4 AND a=?5',s),base=analyzeWhere(r).clause;
 const trace=[];
 const terms=base.terms.map(t=>({...t,get outerJoinSafe(){trace.push(t.id);return t.outerJoinSafe;}}));
 const c=wherePlanning.whereClause(terms),budget={remaining:1000n},costs={a:[]};
 wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],planBudget:budget,orSet:costs});
 assert.deepEqual(trace,[0,0,1,1,2,2,2,3,3,4,4,1,2,2,3],'first admissions read safety twice, cached admissions once');
 assert.equal(budget.remaining,990n,'two prefixes each insert prefix/lower/pair/upper/equality');
 assert.ok(costs.a.length>0);
 }
});
test('IN seek iteration cost counts expression-list entries not descendant commas',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);
 const cost=rhs=>{
 const r=resolve(`SELECT id FROM t WHERE a IN (${rhs})`,s),c=analyzeWhere(r).clause;
 return btreeLoops(r.sources[0],0,c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[]})[0];
 };
 const plain=cost('?1,?2');
 for(const rhs of ['coalesce(?1,?3),?2','coalesce(?1,coalesce(?3,?4)),?2']){
 const nested=cost(rhs);assert.equal(nested.runCost,plain.runCost);assert.equal(nested.outputRows,plain.outputRows);
 }
 }
});
test('range clamp precedes residual adjustment and unavailable residual prerequisites are ignored',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);
 const loop=(suffix)=>{
 const r=resolve(`SELECT t.id FROM t JOIN t AS u ON 1 WHERE t.a=?1 AND t.b>?2 AND t.b<?3 ${suffix}`,s),c=analyzeWhere(r).clause;
 return btreeLoops(r.sources[0],0,c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[]}).find(l=>l.capability?.lower&&l.capability?.upper);
 };
 const base=loop(''),local=loop('AND t.blob<>?4'),remote=loop('AND t.blob<>u.blob');
 assert.ok(base&&local&&remote);
 assert.equal(base.outputRows,10n,'prefix33 minus paired60 clamps to10');
 assert.equal(local.outputRows,9n,'residual is applied after range clamp');
 assert.equal(remote.outputRows,10n,'unavailable cursor prerequisite excludes residual');
 assert.equal(local.runCost,base.runCost,'residual does not reduce physical work');
 assert.equal(remote.runCost,base.runCost);
 }
});
test('residual equality cap consumes parser-produced ExprInt32 RHS',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),scan=rhs=>{
 const r=resolve(`SELECT id FROM t WHERE blob=(${rhs})`,s),c=analyzeWhere(r).clause;
 return btreeLoops(r.sources[0],0,c,{notIndexed:true,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[]})[0];
 };
 const zero=scan('0'),produced=scan('5 IS NULL');
 assert.equal(zero.outputRows,190n);assert.equal(produced.outputRows,zero.outputRows);
 assert.equal(produced.runCost,zero.runCost);
 assert.equal(scan('5 IN ()').outputRows,180n,'empty-IN produces TRUEFALSE, not EP_IntValue');
 }
});
test('small-table pOrSet range clamps retain saved-output minus bound count below ten',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const prefix of [0,1,4,10,11,33]){
 const s=schema(encoding);s.t.nRowLogEst=40;s.i.rowLogEst=Object.freeze([40,prefix,0]);
 const collect=tail=>{
 const r=resolve(`SELECT id FROM t WHERE a=?1 AND b>?2 ${tail}`,s),c=analyzeWhere(r).clause,costs={a:[]},budget={remaining:100n};
 wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:budget});
 return {costs,budget};
 };
 const one=collect(''),two=collect('AND b<?3');
 assert.equal(one.budget.remaining,98n);assert.equal(two.budget.remaining,96n);
 const expectedOne=BigInt(Math.min(prefix-1,Math.max(10,prefix-20)));
 const expectedTwo=BigInt(Math.min(prefix-2,Math.max(10,prefix-60)));
 assert.equal(one.costs.a[0].nOut,expectedOne);
 assert.equal(two.costs.a[0].nOut,expectedTwo);
 }
});
test('ISNULL prefix cost retains ten LogEst across deeper equality and range',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),collect=predicate=>{
 const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),c=analyzeWhere(r).clause,costs={a:[]};
 btreeLoops(r.sources[0],0,c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:{remaining:100n}});return costs.a[0];
 };
 assert.equal(collect('a IS NULL AND b=?1').nOut,42n);
 assert.equal(collect('a IS NULL AND b>?1').nOut,23n);
 assert.equal(collect('a IS NULL AND b>?1 AND b<?2').nOut,10n);
 }
});
test('admitted parenthesized IN retains immediate list cardinality',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),cost=predicate=>{
 const r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),c=analyzeWhere(r).clause;
 return btreeLoops(r.sources[0],0,c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[]})[0];
 };
 const plain=cost('a IN (?1,?2)'),wrapped=cost('((a IN (coalesce(?1,?3),?2)))');
 assert.equal(wrapped.runCost,plain.runCost);assert.equal(wrapped.outputRows,plain.outputRows);
 }
});
test('ISNULL arm output reaches parent OR; NOT NULL arm cannot masquerade as a scan',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const notNull of [false,true]){
 const s=schema(encoding,false,notNull),r=resolve('SELECT id FROM t WHERE (a IS NULL AND b>?1) OR blob=?2',s),c=analyzeWhere(r).clause;
 const parent=btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[]}).find(l=>l.kind==='multi-or');
 if(notNull)assert.equal(parent,undefined);
 else {assert.ok(parent);assert.equal(parent.outputRows,logEstAdd(23n,33n));assert.equal(parent.capability,null);}
 }
 }
});
test('ISNULL proposal budgets stop at prefix lower pair upper without eager later work',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a IS NULL AND b>?1 AND b<?2',s),c=analyzeWhere(r).clause;
 for(let n=0;n<=5;n++){
 const costs={a:[]},budget={remaining:BigInt(n)};
 const loops=wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],c,{resolved:r,forcedIndex:s.i,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:budget});
 assert.deepEqual(loops,[]);assert.equal(budget.remaining,BigInt(Math.max(0,n-4)));
 if(n<4)assert.deepEqual(costs.a,[],'next attempted insertion at zero returns DONE and clears costs');else assert.equal(costs.a[0].nOut,10n);
 }
 }
});
test('terminal exact-budget cost is distinct from a pending range continuation',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a IS NULL AND b<?1',s),c=analyzeWhere(r).clause;
 const costs={a:[]},budget={remaining:2n};
 wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],c,{resolved:r,forcedIndex:s.i,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:budget});
 assert.equal(budget.remaining,0n);assert.equal(costs.a[0].nOut,23n,'terminal upper proposal has no next constrained insertion');
 }
});
test('sPk cost DONE clears pending range while terminal equality retains exact budget',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 for(const [predicate,remaining,empty] of [['id>?1 AND id<?2',2,true],['id>?1 AND id<?2',3,true],['id=?1',2,false]]){
 const s=schema(encoding),r=resolve(`SELECT id FROM t WHERE ${predicate}`,s),c=analyzeWhere(r).clause,set={a:[]},budget={remaining:BigInt(remaining)};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget,notIndexed:true});
 assert.equal(budget.remaining,0n);assert.equal(set.a.length,empty?0:1,predicate+remaining);
 }
 }
});
test('completed sPk at zero continues AddBtree into persistent index DONE',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id=?1',s),c=analyzeWhere(r).clause;
 for(const notIndexed of [false,true]){
 const set={a:[]},budget={remaining:2n};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget,notIndexed});
 assert.equal(set.a.length,notIndexed?1:0,'optional covering index attempts insertion at zero unless suppressed');
 }
 }
});
test('cost scan OK at zero reaches sPk admission; initial DONE does not',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE id=?1',s),base=analyzeWhere(r).clause.terms[0],sentinel=new Error('sPk admission after scan OK');
 const term={...base,get outerJoinSafe(){throw sentinel;}},clause=wherePlanning.whereClause([term]);
 for(const remaining of [0n,1n]){
 const set={a:[]},run=()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],notIndexed:true,orSet:set,planBudget:{remaining:BigInt(remaining)}});
 if(remaining)assert.throws(run,e=>e===sentinel);else assert.doesNotThrow(run);
 assert.equal(set.a.length,0);
 }
 }
});
test('AddOr terminal last arm at zero attempts publication DONE instead of dropping sum',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.t.indexes=Object.freeze([]);
 const r=resolve('SELECT id FROM t WHERE id=?1 OR id>?2',s),c=analyzeWhere(r).clause;
 assert.ok(c.terms.some(t=>t.info?.kind==='or'&&t.info.indexable!==0n));
 for(const remaining of [5,6]){
 const set={a:[{prereq:0n,rRun:300n,nOut:200n}]},budget={remaining:BigInt(remaining)};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget});
 assert.equal(budget.remaining,0n);
 assert.equal(set.a.length,remaining===5?0:1,'5 constructs last arm then attempts parent at zero; 6 publishes parent');
 if(remaining===6)assert.ok(set.a[0].rRun<300n);
 }
 }
});
test('ignored recursive BtreeIndex DONE resumes enclosing equality scanner',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2 AND a=?3',s),c=analyzeWhere(r).clause;
 const sentinel=new Error('enclosing scan after ignored recursive DONE'),late={...c.terms[2]};
 Object.defineProperty(late,'outerJoinSafe',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0],c.terms[1],late]),set={a:[]},budget={remaining:1n};
 // Forced index isolates AddBtreeIndex: first a prefix returns OK at zero;
 // b recursion attempts DONE; caller ignores its rc and resumes a scan.
 assert.throws(()=>wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],clause,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget}),e=>e===sentinel);
 assert.equal(budget.remaining,0n);assert.equal(set.a.length,0);
 budget.remaining=0n;
 assert.doesNotThrow(()=>wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],clause,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget}));
 assert.equal(set.a.length,0);
 }
});
test('range child DONE restores lower rc; own lower DONE still runs upper recursion',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a>?1 AND a<?2 AND a>?3',s),c=analyzeWhere(r).clause;
 const sentinel=new Error('late enclosing lower admission'),late={...c.terms[2]};
 Object.defineProperty(late,'outerJoinSafe',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0],late,c.terms[1]]);
 for(const remaining of [0n,1n]){
 const set={a:[]},budget={remaining:BigInt(remaining)},run=()=>wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],clause,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget});
 if(remaining)assert.throws(run,e=>e===sentinel);else assert.doesNotThrow(run);
 assert.equal(budget.remaining,0n);assert.equal(set.a.length,0);
 }
 const upperSentinel=new Error('upper recursion even after own lower DONE'),upper={...c.terms[1]};
 Object.defineProperty(upper,'outerJoinSafe',{get(){throw upperSentinel;}});
 const pair=wherePlanning.whereClause([c.terms[0],upper]);
 assert.throws(()=>wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],pair,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:{a:[]},planBudget:{remaining:0n}}),e=>e===upperSentinel);
 }
});
test('AddOr arm DONE suppresses later parent discovery unlike successful zero-arm failure',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.t.indexes=Object.freeze([]);
 const r=resolve('SELECT id FROM t WHERE (id=?1 OR id=?2) AND (id=?3 OR id=?4)',s),c=analyzeWhere(r).clause;
 const parents=c.terms.filter(t=>t.info?.kind==='or');assert.equal(parents.length,2);
 const sentinel=new Error('later OR parent after DONE'),late={...parents[1]};
 Object.defineProperty(late,'info',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([parents[0],late]),set={a:[]};
 assert.doesNotThrow(()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:{remaining:2n}}));
 assert.equal(set.a.length,0);
 const completion={done:true};
 const scanClause=wherePlanning.whereClause([]);
 btreeLoops(r.sources[0],0,scanClause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:{remaining:1n},completion});
 assert.equal(completion.done,false,'successful unconstrained scan at zero is OK despite empty cost set');
 btreeLoops(r.sources[0],0,scanClause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:{remaining:0n},completion});
 assert.equal(completion.done,true,'attempted scan DONE is distinct and carrier resets each call');
 }
});
test('sPk ignored upper child DONE resumes enclosing lower just like real index',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.t.indexes=Object.freeze([]);
 const r=resolve('SELECT id FROM t WHERE id>?1 AND id>?2 AND id<?3',s),c=analyzeWhere(r).clause;
 const sentinel=new Error('sPk late enclosing lower'),late={...c.terms[1]};
 Object.defineProperty(late,'outerJoinSafe',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([c.terms[0],late,c.terms[2]]);
 for(const remaining of [1,2]){
 const costs={a:[]},completion={done:false},budget={remaining:BigInt(remaining)};
 const run=()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:budget,completion});
 if(remaining===2)assert.throws(run,e=>e===sentinel);else assert.doesNotThrow(run);
 assert.equal(costs.a.length,0);assert.equal(budget.remaining,0n);
 }
 const clean=wherePlanning.whereClause([c.terms[0],c.terms[2]]),completion={done:true};
 btreeLoops(r.sources[0],0,clean,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:{a:[]},planBudget:{remaining:2n},completion});
 assert.equal(completion.done,true,'standalone enclosing upper later attempts own DONE');
 }
});
test('ignored real-index child DONE returns OK empty costs; sPk own DONE still reads upper safety',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2',s),c=analyzeWhere(r).clause;
 const completion={done:true},costs={a:[]},budget={remaining:1n};
 wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],c,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:costs,planBudget:budget,completion});
 assert.equal(budget.remaining,0n);assert.equal(costs.a.length,0);
 assert.equal(completion.done,false,'own prefix OK survives ignored child DONE after enclosing scan ends');
 const rr=resolve('SELECT id FROM t WHERE id>?1 AND id<?2',s),cc=analyzeWhere(rr).clause,sentinel=new Error('sPk recursive upper safety after own DONE'),upper={...cc.terms[1]};
 Object.defineProperty(upper,'outerJoinSafe',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([cc.terms[0],upper]),state={done:false},set={a:[]};
 assert.throws(()=>btreeLoops(rr.sources[0],0,clause,{resolved:rr,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:{remaining:1n},completion:state}),e=>e===sentinel);
 assert.equal(set.a.length,0);assert.equal(state.done,true,'error is thrown, not swallowed by pre-existing DONE');
 }
});
test('AddOr OK zero-arm failure continues later parents while DONE stops',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.t.indexes=Object.freeze([]);
 const r=resolve('SELECT id FROM t WHERE ((id=?1 AND id>?2) OR id=?3) AND (id=?4 OR id=?5)',s),c=analyzeWhere(r).clause,parents=c.terms.filter(t=>t.info?.kind==='or');
 assert.equal(parents.length,2);
 const first=parents[0],arm=first.info.clause.terms.find(t=>t.info?.kind==='and');assert.ok(arm);
 const blocked=wherePlanning.whereClause(arm.info.clause.terms.map(t=>({...t,outerJoinSafe:{...t.outerJoinSafe,mayDrive:false}})),null);
 const arms=first.info.clause.terms.map(t=>t===arm?{...t,info:{...t.info,clause:blocked}}:t);
 const parent={...first,info:{...first.info,clause:wherePlanning.whereClause(arms,null)}};
 const sentinel=new Error('later parent after successful zero-arm'),late={...parents[1]};Object.defineProperty(late,'info',{get(){throw sentinel;}});
 const clause=wherePlanning.whereClause([parent,late]);
 for(const remaining of [1,2]){
 const set={a:[]},completion={done:false},run=()=>btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:{remaining:BigInt(remaining)},completion});
 if(remaining===2)assert.throws(run,e=>e===sentinel);else assert.doesNotThrow(run);
 assert.equal(set.a.length,0);
 if(remaining===1)assert.equal(completion.done,true);
 }
 }
});
test('nested OR publication DONE propagates distinct completion with shared budget',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.t.indexes=Object.freeze([]);
 const r=resolve('SELECT id FROM t WHERE ((id=?1 OR id=?2) AND id>?3) OR id=?4',s),c=analyzeWhere(r).clause;
 for(const remaining of [7,8,11,12,13,14]){
 // Stored dispatch: outer scan; AND scan/lower; first nested arm scan/eq/outer lower;
 // second nested arm scan/eq/outer lower; nested publication; last outer arm
 // scan/eq; outer publication. These are 13 inserts, not 11 SQL-arm inserts.
 let count=BigInt(remaining);const decrements=[];
 const set={a:[]},completion={done:false},budget={get remaining(){return count;},set remaining(value){decrements.push([count,value]);count=value;}};
 btreeLoops(r.sources[0],0,c,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget,completion});
 assert.deepEqual(decrements,Array.from({length:Math.min(remaining,13)},(_,i)=>[BigInt(remaining-i),BigInt(remaining-i-1)]));
 assert.equal(budget.remaining,BigInt(Math.max(0,remaining-13)));
 assert.equal(completion.done,remaining<13);
 assert.equal(set.a.length,remaining<13?0:1);
 }
 }
});
test('cost completion resets across calls and ignored child OK empty does not leak DONE',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2',s),clause=analyzeWhere(r).clause;
 const completion={done:false};
 for(const remaining of [0,1,0,2,1]){
 const set={a:[]},budget={remaining:BigInt(remaining)};
 wherePlanning.btreeIndexLoops(r.sources[0],0,r.sources[0].table.indexes[0],clause,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget,completion});
 assert.equal(completion.done,remaining===0);
 assert.equal(set.a.length,remaining===2?1:0);
 assert.equal(budget.remaining,0n);
 }
 }
});
test('empty rejected upper recursion preserves own OK at zero for sPk and real index',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be'])for(const rowid of [false,true]){
 const s=schema(encoding);if(rowid)s.t.indexes=Object.freeze([]);
 const r=resolve(`SELECT id FROM t WHERE ${rowid?'id':'a'}>?1 AND ${rowid?'id':'a'}<?2`,s),c=analyzeWhere(r).clause;
 const upper={...c.terms[1],outerJoinSafe:{...c.terms[1].outerJoinSafe,mayDrive:false}},clause=wherePlanning.whereClause([c.terms[0],upper]);
 const set={a:[]},completion={done:true},budget={remaining:rowid?2n:1n};
 (rowid?btreeLoops:(source,ordinal,clause,options)=>wherePlanning.btreeIndexLoops(source,ordinal,s.i,clause,options))(r.sources[0],0,clause,{forcedIndex:rowid?undefined:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:set,planBudget:budget,completion});
 assert.equal(budget.remaining,0n);assert.equal(completion.done,false);
 assert.equal(set.a.length,1,'no rejected upper proposal may clear retained lower cost');
 const onlyLower={a:[]};(rowid?btreeLoops:(source,ordinal,clause,options)=>wherePlanning.btreeIndexLoops(source,ordinal,s.i,clause,options))(r.sources[0],0,wherePlanning.whereClause([c.terms[0]]),{forcedIndex:rowid?undefined:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],orSet:onlyLower,planBudget:{remaining:rowid?2n:1n}});
 assert.equal(set.a[0].rRun,onlyLower.a[0].rRun);
 assert.equal(set.a[0].prereq,onlyLower.a[0].prereq);
 assert.equal(set.a[0].nOut,onlyLower.a[0].nOut-1n,'rejected seek upper remains residual for output adjustment');
 }
});

test('canonical NOTNULL retains opcode identity across schema and analyzed predicates',()=>{
 const predicate=sql=>parseSql(`SELECT a FROM t WHERE ${sql}`).statement.where;
 const identity=wherePlanning.expressionStructuralIdentity;
 const expected=identity(predicate('a IS NOT NULL'));
 for(const sql of ['a NOTNULL','a NOT NULL','(a) IS NOT (NULL)','(a NOTNULL)']){
  assert.equal(identity(predicate(sql)),expected,sql);
  const r=resolve(`SELECT a FROM t WHERE ${sql}`,schema());
  assert.equal(identity(analyzeWhere(r).clause.terms[0].expression),expected,`${sql}/analyzed`);
 }
 assert.notEqual(identity(predicate('a IS NULL')),expected);
 assert.notEqual(identity(predicate('b NOTNULL')),expected);
 assert.notEqual(identity(predicate('a IS NOT 1')),expected);
});

// where.c:4233–4290 and whereLoopInsert:2838–2844. A full-index
// proposal owns DONE, unlike an ignored recursive child return.
test('eligible full-index DONE retains distinct owning completion',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2',s),clause=analyzeWhere(r).clause;
 const completion={done:false},budget={remaining:0n},costs={a:[]};
 const loops=btreeLoops(r.sources[0],0,clause,{forcedIndex:s.i,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],planBudget:budget,completion,orSet:costs});
 assert.deepEqual(loops,[]);assert.deepEqual(costs.a,[]);
 assert.equal(completion.done,true);assert.equal(budget.remaining,0n);
 }
});

// whereLoopAddBtreeIndex initializes rc=OK, then inserts only admitted
// constraints or recursively admitted skips. It does not produce another
// full-index proposal on an empty term scan (AddBtree owns that proposal).
test('empty ineligible real-index recursion neither constructs nor debits a phantom scan',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding);s.i.szIdxRow=s.t.szTabRow;s.iblob.szIdxRow=s.t.szTabRow;
 const r=resolve('SELECT id FROM t WHERE b>?1',s),clause=analyzeWhere(r).clause;
 let entries=0;const needed={*[Symbol.iterator](){entries++;yield ROWID_NEEDED;}};
 const budget={remaining:10n},costs={a:[]},completion={done:true};
 btreeLoops(r.sources[0],0,clause,{resolved:r,neededColumns:needed,orderBy:[],planBudget:budget,completion,orSet:costs});
 assert.equal(entries,0);assert.equal(budget.remaining,9n,'only sPk table scan insertion');
 assert.deepEqual(costs.a,[]);assert.equal(completion.done,false);
 }
});

// Invoke the actual generator used by indexProposals, not AddBtree's forced
// full-scan admission. This isolates source child-return ownership without
// altering SQL or granting a test-only planner admission switch.
test('shared AddBtreeIndex owner restores parent OK after child DONE',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2',s),clause=analyzeWhere(r).clause;
 const result={ok:true},templates=[];
 for(const cap of wherePlanning.whereLoopAddBtreeIndex(s.i,[],0,new Set([ROWID_NEEDED]),[],r.sources[0],true,true,{clause,resolved:r,source:r.sources[0],result})){
 templates.push(cap.equalitySlots.length);
 result.ok=templates.length===1;
 }
 assert.deepEqual(templates,[1,2]);
 assert.equal(result.ok,true,'first prefix own OK survives ignored child DONE');
 }
});

test('shared recursive insertion owner debits exact budget and ignores child DONE',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE a=?1 AND b=?2',s),clause=analyzeWhere(r).clause;
 const budget={remaining:1n},completion={done:true},orSet={a:[]};
 const loops=wherePlanning.btreeIndexLoops(r.sources[0],0,s.i,clause,{resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],planBudget:budget,completion,orSet});
 assert.deepEqual(loops,[]);assert.equal(budget.remaining,0n);assert.deepEqual(orSet.a,[]);
 assert.equal(completion.done,false,'parent successful insertion owns OK after child clears exhausted OR set');
 }
});

test('AddBtree forced full-scan debit precedes the same isolated recursive owner',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve("SELECT id FROM t INDEXED BY i_ab WHERE a='x' AND a='y' AND b=1 AND b=2",s),clause=analyzeWhere(r).clause;
 const run=(produce,remaining,orSet)=>{
 let constructed=0;const needed={*[Symbol.iterator](){constructed++;yield s.id;}},budget={remaining},completion={done:false};
 const loops=produce(r.sources[0],0,clause,{forcedIndex:s.i,neededColumns:needed,orderBy:[],resolved:r,planBudget:budget,completion,orSet});
 return {constructed,budget,completion,loops};
 };
 const direct=(source,ordinal,clause,options)=>wherePlanning.btreeIndexLoops(source,ordinal,s.i,clause,options);
 const recursive=run(direct,1n),full=run(btreeLoops,2n);
 assert.equal(full.constructed,recursive.constructed+1,'one preceding full-index template');
 assert.equal(full.budget.remaining,recursive.budget.remaining);
 assert.equal(full.loops.length,recursive.loops.length);
 assert.equal(full.loops[0].capability.nEq,recursive.loops[0].capability.nEq);
 const terminal=run(btreeLoops,0n,{a:[]});
 assert.equal(terminal.constructed,1,'own full-scan DONE prevents entering recursive owner');
 assert.equal(terminal.completion.done,true);
 }
});
test('output RHS projection matches filtered Expr ordinal across carrier shapes',async()=>{
 const {readFileSync}=await import('node:fs');
 const source=readFileSync(new URL('../../src/internal/where-plan.ts',import.meta.url),'utf8');
 const body=source.match(/function expressionOperand\(node:ExprReduction,ordinal:number\):ExprReduction\|undefined \{([\s\S]*?)\n\}/)[1];
 const project=new Function('node','ordinal',body);
 const expr=n=>({kind:'reduction',signature:'expr ::= '+n,children:[]});
 const lhs=expr('lhs'),rhs=expr('rhs'),third=expr('third');
 const terminal={kind:'terminal',value:'='},nonExpr={kind:'reduction',signature:'exprlist ::= expr',children:[rhs]};
 for(const children of [[],[terminal],[lhs],[terminal,lhs,nonExpr,terminal,rhs,third],[nonExpr,rhs,lhs]]){
  const carrier={children};
  for(const ordinal of [0,1,2,3])assert.equal(project(carrier,ordinal),children.filter(x=>x.kind==='reduction'&&x.signature.startsWith('expr ::='))[ordinal]);
 }
 const carrier={children:[lhs,rhs]};assert.equal(project(carrier,1),rhs);
 carrier.children=[third,lhs];assert.equal(project(carrier,1),lhs);
});
test('nested SELECT function arguments contribute only enclosing source prerequisites',()=>{
 const r=resolve("SELECT o.id FROM t o CROSS JOIN t sibling WHERE EXISTS(SELECT 1 FROM json_each(json_array(o.id)) j WHERE j.value>0)",schema());
 const clause=analyzeWhere(r).clause;
 assert.equal(clause.terms[0].prereqAll,1n,'pFuncArg owns o, not child-local j or unrelated sibling');
 const constant=resolve("SELECT o.id FROM t o WHERE EXISTS(SELECT 1 FROM json_each('[1]') j WHERE j.value>0)",schema());
 assert.equal(analyzeWhere(constant).clause.terms[0].prereqAll,0n,'child locals do not enter enclosing MaskSet');
});
test('output RHS projection retains live carrier identity and progress ordering',()=>{
 for(const encoding of ['utf-8','utf-16le','utf-16be']){
 const s=schema(encoding),r=resolve('SELECT id FROM t WHERE blob=7',s),c=analyzeWhere(r).clause;
 const zero=analyzeWhere(resolve('SELECT id FROM t WHERE blob=0',s)).clause;
 const root=c.terms[0].expression.reduction;
 const operands=n=>n.children.filter(x=>x.kind==='reduction'&&x.signature.startsWith('expr ::='));
 const rhs=operands(root)[1],replacement=operands(zero.terms[0].expression.reduction)[1];
 const children=[...root.children],borrowed={...root,children};
 const term={...c.terms[0],expression:{...c.terms[0].expression,reduction:borrowed}};
 const clause=wherePlanning.whereClause([term]);
 const scan=progressCheck=>btreeLoops(r.sources[0],0,clause,{notIndexed:true,resolved:r,neededColumns:new Set([ROWID_NEEDED]),orderBy:[],planBudget:{remaining:10n,progressCheck}})[0];
 assert.equal(scan().outputRows,180n);
 let calls=0;const changed=scan(()=>{calls++;children[children.indexOf(rhs)]=replacement;});
 assert.ok(calls>0);assert.equal(changed.outputRows,190n);
 assert.equal(scan().outputRows,190n,'subsequent invocation observes live replacement, no identity memo');
 const sentinel=new Error('progress before operand read');
 assert.throws(()=>scan(()=>{throw sentinel;}),e=>e===sentinel);
 }
});
