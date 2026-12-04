import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {open} from '../../src/index.ts';
import {btreeFromConnection} from '../../src/internal/btree.ts';
import {compileTableSelect} from '../../src/internal/vdbe.ts';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {analyzeWhere,btreeLoops,planWhere,rightJoinResidual,whereLoopInsertCandidates} from '../../src/internal/where-plan.ts';

const native=JSON.parse(readFileSync(new URL('../../docs/research/wr-matched-native.json',import.meta.url)));
const resolve=(sql,schema)=>expandAndResolveSelect(parseSql(sql).statement,schema);
const cost=loop=>[loop.setupCost,loop.runCost,loop.outputRows];

for(const enc of ['utf8','utf16le','utf16be']){
 const bytes=readFileSync(new URL(`./fixtures/advanced-index-${enc}.db`,import.meta.url));
 const withFresh=fn=>{
  const c=native.cases.find(c=>c.encoding===enc&&c.name==='right-not-indexed');
  assert.equal(createHash('sha256').update(bytes).digest('hex'),c.fixtureSha256);
  assert.ok(c.eqp.includes('SCAN r USING INDEX wr_c'));
  const storage=ImmutableStorage.open(bytes);
  try{
   const schema=loadSchemaGraph({[storageOwner]:storage});
   const joined=resolve(c.sql,schema),original=joined.sources[1];
   const input=resolve('SELECT 1 FROM wr r NOT INDEXED',schema),source=input.sources[0];
   // Preserve ON/projection/ORDER demand, but not the ON predicate or the
   // destination SELECT/ORDER itself (wherecode.c SrcItem copy).
   const columnUses=joined.columnUses.filter(use=>use.source===original&&use.selectDepth===0).map(use=>({...use,source}));
   const resolved={...input,result:[],columnUses};
   const demand=new Set(columnUses.map(use=>source.table.columns[use.columnIndex]));
   assert.deepEqual([...demand].map(col=>col.name).sort(),['a','b','c']);
   fn({resolved,source,demand,schema});
  }finally{storage.close();}
 };

 test(`fresh WR copies whole row comparison before first slice (${enc})`,()=>withFresh(({schema})=>{
  const query=resolve("SELECT r.a FROM m RIGHT JOIN wr r ON 0 WHERE (r.a,r.b) IS ('Alpha',1) AND r.b>0",schema);
  const terms=analyzeWhere(query,true,false).clause.terms;
  assert.deepEqual(terms.map(t=>[t.id,t.rowValueRole??null,t.virtual,t.operator,t.left?.column?.name??null]),[
   [0,'whole',true,null,null],[1,null,false,'gt','b'],[2,null,false,null,null],
   [3,'slice',false,'is','a'],[4,'slice',false,'is','b'],
  ]);
  // Exact original slots make readiness and ON filtering independent of
  // the position of the first appended boundary term.
  const filtered=resolve("SELECT r.a FROM m RIGHT JOIN wr r ON (r.c,r.b) IS (m.b,1) CROSS JOIN m later ON m.id>0 WHERE r.c IS NOT NULL AND (r.a,later.id)=('Alpha',1) AND r.b>0",schema);
  const all=analyzeWhere(filtered,true,false).clause.terms;
  assert.equal(all[1].rowValueRole,'whole');
  assert.equal(all[1].prereqAll,6n);
  assert.equal(all[3].rowValueRole,'whole');
  assert.equal(all[3].origin.kind,'join-on');
  assert.deepEqual(rightJoinResidual(filtered,1).map(t=>t.id),[0,2]);
  assert.deepEqual(rightJoinResidual(filtered,0),[]);
  const ordinary=resolve("SELECT r.a FROM m RIGHT JOIN wr r ON 0 WHERE r.c IS NOT NULL AND r.b>0",schema);
  assert.equal(analyzeWhere(ordinary,true,false).clause.terms[3].virtual,true);
  assert.deepEqual(rightJoinResidual(ordinary,1).map(t=>t.id),[0,1]);
  const vectorIn=resolve('SELECT r.a FROM m RIGHT JOIN wr r ON r.c=m.b WHERE (r.a,r.b) IN (SELECT w.a,w.b FROM wr w) AND r.b>0',schema);
  const inTerms=analyzeWhere(vectorIn,true,false).clause.terms;
  const inFields=inTerms.filter(t=>t.inField!==undefined);
  assert.deepEqual(inFields.map(t=>[t.operator,t.virtual,t.inField,t.parentId,t.rowValueRole]),[['in',true,0,0,undefined],['in',true,1,0,undefined]]);
  assert.deepEqual(inTerms[0].childIds,inFields.map(t=>t.id));
  assert.deepEqual(rightJoinResidual(vectorIn,1).map(t=>t.id),[0,1]);
 }));

 test(`fresh WR publishes OR and row slices in reverse analysis order (${enc})`,()=>withFresh(({schema})=>{
  const tuple="(r.a,r.b) IS ('Alpha',1)", or="(r.c='x' OR r.c='y')";
  const orders=[];
  for(const [where,parent] of [[`${tuple} AND ${or}`,1],[`${or} AND ${tuple}`,0]]){
   const query=resolve(`SELECT r.a FROM m RIGHT JOIN wr r ON 0 WHERE ${where}`,schema);
   const terms=analyzeWhere(query,true,false).clause.terms;
   const derived=terms.find(t=>t.operator==='in');
   assert.equal(derived?.parentId,parent);
   assert.ok(terms[parent].childIds.includes(derived.id));
   assert.deepEqual(rightJoinResidual(query,1).map(t=>t.id),[0,1]);
   orders.push(terms.slice(3).map(t=>t.rowValueRole??t.operator));
  }
  // whereexpr.c analyzes original slots in reverse and appends each
  // original's derivatives immediately, before analyzing the previous slot.
  assert.deepEqual(orders,[['in','slice','slice'],['slice','slice','in']]);
 }));

 test(`fresh WR tuple selects the complete physical PK (${enc})`,async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;
  try{
   db=await open('https://fixture.invalid/fresh.db');
   const sql="SELECT r.a FROM m RIGHT JOIN wr r ON 0 WHERE (r.a,r.b) IS ('Alpha',1) AND r.b>0";
   const {ops}=compileTableSelect(parseSql(sql).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER);
   const nullLeft=ops.findIndex(op=>op.code==='NullRow');
   assert.ok(nullLeft>=0);
   const fresh=ops.slice(nullLeft);
   const primary=ops.slice(0,nullLeft).find(op=>op.code==='OpenIndex'&&op.p1===2);
   assert.ok(primary,'matched pass owns the canonical reader');
   assert.ok(!fresh.some(op=>op.code==='OpenIndex'&&op.p2===primary.p2),'fresh pass borrows the canonical reader');
   assert.ok(fresh.some(op=>op.code==='IndexSeekPrefix'&&op.p1===primary.p2),'fresh range positions the canonical reader');
   assert.equal(fresh.some(op=>op.code==='IndexRewind'),false);
   const stmt=db.prepare(sql).statement;
   try{
    for(let cycle=0;cycle<2;cycle++){
     assert.equal(await stmt.step(),'row');
     assert.deepEqual([stmt.column(0),stmt.columnType(0)],['Alpha','text']);
     assert.equal(await stmt.step(),'done');stmt.reset();
    }
   }finally{stmt.finalize();}
  }finally{db?.close();globalThis.fetch=fetch;}
 });

 test(`joined WR slice keeps independent parameter predicates (${enc})`,async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;
  try{
   db=await open('https://fixture.invalid/fresh.db');
   const from='SELECT l.id,r.a,r.b FROM m l';
   const rows=Array.from({length:5},(_,i)=>[BigInt(i+1),'Alpha',1n]);
   const check=async(sql,names,cycles,seekSlot)=>{
    const stmt=db.prepare(`${from} ${sql} ORDER BY 1,2,3`).statement;
    try{
     for(const [bindings,expected] of cycles){
      for(const [slot,value] of bindings)stmt.bind(slot,value);
      const actual=[];let rc;
      while((rc=await stmt.step())==='row')actual.push([stmt.column(0),stmt.column(1),stmt.column(2)]);
      assert.equal(rc,'done');assert.deepEqual(actual,expected,sql);stmt.reset();
     }
     assert.equal(stmt.parameterCount,names.length,sql);
     for(const [i,name] of names.entries())assert.equal(stmt.parameterName(i+1),name,sql);
    }finally{stmt.finalize();}
    if(seekSlot!==undefined){
     const {ops}=compileTableSelect(parseSql(`${from} ${sql} ORDER BY 1,2,3`).statement,loadSchemaGraph(db),btreeFromConnection(db),Number.MAX_SAFE_INTEGER);
     assert.ok(ops.some(op=>op.code==='OpenIndex'&&op.physical.index.rootPage===2));
     assert.ok(ops.some(op=>op.code==='IndexSeekPrefix'));
     // Once for the seek, once for the independent residual; not a replay
     // of the selected slice in the ready body.
     const variables=ops.map((op,i)=>({op,i})).filter(({op})=>op.code==='Variable');
     assert.deepEqual(variables.map(({op})=>op.p1).sort(),[1,2]);
     const seek=ops.findIndex(op=>op.code==='IndexSeekPrefix');
     assert.ok(variables[0].i<seek&&seek<variables[1].i);
     assert.equal(variables[0].op.p1,seekSlot);
    }
   };
   await check("CROSS JOIN wr r WHERE (r.a,r.b)=('Alpha',?) AND r.b=?",[null,null],[[[[1,1n]],[]],[[],[]],[[[2,2n]],[]],[[[2,1n]],rows]],2);
   await check("CROSS JOIN wr r WHERE (r.a,r.b)=('Alpha',?) AND +r.b=?",[null,null],[[[[1,1n]],[]],[[[2,2n]],[]],[[[2,1n]],rows]],1);
   await check("CROSS JOIN wr r WHERE (r.a,r.b)=('Alpha',:key) AND r.b=?2",[':key','?2'],[[[[':key',1n],['?2',2n]],[]],[[['?2',1n]],rows]]);
   const nullRows=rows.map(([id])=>[id,null,null]);
   await check("LEFT JOIN wr r ON (r.a,r.b)=('Alpha',?) AND r.b=?",[null,null],[[[[1,1n]],nullRows],[[[2,2n]],nullRows],[[[2,1n]],rows]]);
   await check("CROSS JOIN wr r WHERE (r.c>0 AND (r.a,r.b)=('Alpha',?) AND r.b=?) OR (r.a,r.b)=('beta',1)",[null,null],[[[[1,1n],[2,2n]],rows.map(([id])=>[id,'beta',1n])],[[[2,1n]],rows.flatMap(row=>[row,[row[0],'beta',1n]])]]);
  }finally{db?.close();globalThis.fetch=fetch;}
 });

 test(`resolved row IS fields compare Boolean values, not truthiness (${enc})`,async()=>{
  const fetch=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes);
  let db;
  try{
   db=await open('https://fixture.invalid/fresh.db');
   for(const from of ['wr r','m RIGHT JOIN wr r ON 0'])for(const [predicate,expected] of [
    ['(r.b+1,r.b) IS (true,1)',[]],['r.b+1 IS true AND r.b IS 1',[['Alpha','text'],['beta','text']]],
   ]){
    const stmt=db.prepare(`SELECT r.a FROM ${from} WHERE ${predicate} ORDER BY r.a`).statement;
    try{
     for(let cycle=0;cycle<2;cycle++){
      const rows=[];let rc;
      while((rc=await stmt.step())==='row')rows.push([stmt.column(0),stmt.columnType(0)]);
      assert.equal(rc,'done');assert.deepEqual(rows,expected);stmt.reset();
     }
    }finally{stmt.finalize();}
   }
  }finally{db?.close();globalThis.fetch=fetch;}
 });

 test(`fresh WR WHERE zero missing-column cost still requires primary supply (${enc})`,()=>withFresh(({resolved,demand})=>{
  const options={neededColumns:[demand],orderBy:[]};
  const ordinary=planWhere(resolved,options).path.loops[0];
  assert.equal(ordinary.capability.index.name,'wr_c');
  assert.equal(ordinary.capability.covering,true);
  const loop=planWhere(resolved,{...options,rightJoinDrain:true}).path.loops[0];
  const cap=loop.capability;
  assert.equal(cap.index.name,'wr_c');
  assert.equal(cap.constrainedFields,0);
  // Pinned fresh optimizer trace: flags 0x200, cost 0,213,200.
  assert.deepEqual(cost(loop),[0n,213n,200n]);
  assert.equal(cap.covering,false);
  assert.equal(cap.needsTableLookup,true);
  assert.ok(Object.isFrozen(cap));
  assert.deepEqual(cap.physicalIndex.primaryKeyFields,[1,2]);
  assert.deepEqual(cap.physicalIndex.fields.slice(1).map(f=>[f.column.name,f.collation]),[['a','nocase'],['b','binary']]);
 }));

 test(`fresh qualifier remains distinct from ordinary rowid NOT INDEXED (${enc})`,()=>withFresh(({schema})=>{
  const named=resolve('SELECT r.payload FROM wr r INDEXED BY wr_c',schema);
  const wr=planWhere(named,{neededColumns:[new Set([named.sources[0].table.columns[3]])],orderBy:[],rightJoinDrain:true}).path.loops[0];
  assert.equal(wr.capability.index.name,'wr_c');
  assert.equal(wr.capability.needsTableLookup,true);
  assert.deepEqual(cost(wr),[0n,225n,200n]);
  const rowid=resolve('SELECT m.b FROM m NOT INDEXED',schema);
  const base=planWhere(rowid,{neededColumns:[new Set([rowid.sources[0].table.columns[2]])],orderBy:[],rightJoinDrain:true}).path.loops[0];
  assert.equal(base.kind,'table-scan');
  assert.equal(base.capability.index,null);
  assert.equal(base.capability.physicalIndex,null);
 }));

 test(`fresh schema-wide coverage still participates in subset costing (${enc})`,()=>{
  // Unchanged legacy-sort image has the schema-wide secondary wi on w.
  const encoding={utf8:'UTF-8',utf16le:'UTF-16le',utf16be:'UTF-16be'}[enc];
  const image=readFileSync(new URL(`../fixtures/wr-legacy-sort/${encoding}.db`,import.meta.url));
  const storage=ImmutableStorage.open(image);
  try{
   const graph=loadSchemaGraph({[storageOwner]:storage});
   const all=resolve('SELECT 1 FROM w INDEXED BY wi',graph);
   const seekInput=resolve('SELECT 1 FROM w INDEXED BY sqlite_autoindex_w_2 WHERE b=1',graph);
   const options={neededColumns:[new Set(all.sources[0].table.columns)],orderBy:[],rightJoinDrain:true};
   const weak=planWhere(all,options).path.loops[0];
   const strong=planWhere(seekInput,options).path.loops[0];
   assert.equal(strong.capability.constrainedFields,1);
   assert.equal(weak.capability.covering,false);
   assert.equal(weak.capability.needsTableLookup,true);
   const scan={...weak,runCost:10n,outputRows:200n};
   const seek={...strong,source:weak.source,runCost:20n,outputRows:30n};
   // where.c:2682–2685: an IDX_ONLY scan is not a proper subset
   // of a different non-IDX_ONLY seek, even with no scan constraints.
   const candidates=whereLoopInsertCandidates([scan,seek]);
   assert.equal(candidates.find(loop=>loop.capability.index.name==='sqlite_autoindex_w_2').runCost,20n);
  }finally{storage.close();}
 });

 test(`fresh WR partial facts clear only eligible missing demand (${enc})`,()=>withFresh(({schema})=>{
  // Cost-only descriptor overlays; do not read index pages under a changed
  // predicate. The real schema, columns, width and encoding stay unchanged.
  for(const [predicate,expected] of [["payload='x'",213n],["payload IS ('x'||'y') AND b=1",213n],
   ["payload='x' COLLATE NOCASE",225n],["payload= a",225n],["payload IS NULL",225n],
   ["payload IS TRUE",225n],["payload IS TRUE COLLATE BINARY",225n],
   ["payload=lower('X')",213n],["'x'=payload",225n]]){
   const resolved=resolve(`SELECT 1 FROM wr AS r WHERE ${predicate.replaceAll('payload','r.payload')}`,schema);
   const source=resolved.sources[0], original=source.table.indexes.find(index=>index.name==='wr_c');
   const partial={...original,partialWhere:resolve(`SELECT 1 FROM wr WHERE ${predicate}`,schema).source.where};
   const fakeSource={...source,table:{...source.table,indexes:[partial]}};
   const input={...resolved,sources:[fakeSource],columnUses:resolved.columnUses.map(use=>({...use,source:fakeSource}))};
   const demand=new Set([source.table.columns[3]]);
   const {clause}=analyzeWhere(input);
   const loops=btreeLoops(fakeSource,0,clause,{resolved:input,neededColumns:demand,orderBy:[],rightJoinDrain:true,forcedIndex:null});
   const scan=loops.find(loop=>loop.capability.index===partial);
   assert.ok(scan,predicate);
   assert.equal(scan.capability.constrainedFields,0,predicate);
   assert.equal(scan.capability.needsTableLookup,true,predicate);
   assert.equal(scan.runCost,expected,predicate);
  }
  // Demand alone is not evidence that the index predicate holds.
  const unrelated=resolve('SELECT 1 FROM wr AS r WHERE r.c>0',schema);
  const source=unrelated.sources[0], original=source.table.indexes.find(index=>index.name==='wr_c');
  const partial={...original,partialWhere:resolve("SELECT 1 FROM wr WHERE payload='x'",schema).source.where};
  const fakeSource={...source,table:{...source.table,indexes:[partial]}};
  const input={...unrelated,sources:[fakeSource],columnUses:unrelated.columnUses.map(use=>({...use,source:fakeSource}))};
  assert.ok(btreeLoops(fakeSource,0,analyzeWhere(input).clause,{resolved:input,neededColumns:new Set(source.table.columns),
   orderBy:[],rightJoinDrain:true,forcedIndex:null}).every(loop=>loop.capability.index!==partial));
 }));

 test(`fresh WR partial scan costs follow stored AND association (${enc})`,()=>withFresh(({schema})=>{
  // Hold query terms, demand and physical width fixed; substitute only the
  // parsed schema predicate on a planner-only descriptor. No index page reads.
  const resolved=resolve("SELECT 1 FROM wr AS r WHERE r.payload='x' AND r.b=1 AND r.a<>'xx'",schema);
  const source=resolved.sources[0], original=source.table.indexes.find(index=>index.name==='wr_c');
  const incomplete=resolve("SELECT 1 FROM wr AS r WHERE r.payload='x' AND r.b=1",schema);
  const demand=new Set([source.table.columns.find(col=>col.name==='payload')]);
  const scanFor=(query,partial)=>{
   const rhs=query.sources[0];
   const fakeSource={...rhs,table:{...rhs.table,indexes:[partial]}};
   const input={...query,sources:[fakeSource],columnUses:query.columnUses.map(use=>({...use,source:fakeSource}))};
   const {clause}=analyzeWhere(input);
   return btreeLoops(fakeSource,0,clause,{resolved:input,neededColumns:demand,orderBy:[],
    rightJoinDrain:true,forcedIndex:null}).find(loop=>loop.capability.index===partial);
  };
  const observed=[];
  for(const predicate of ["payload='x' AND b=1 AND a<>'xx'","payload='x' AND (b=1 AND a<>'xx')",
   "b=1 AND (payload='x' AND a<>'xx')"]){
   const ddl=parseSql(`CREATE INDEX wr_partial ON wr(c) WHERE ${predicate}`).statement;
   const partial={...original,partialWhere:ddl.indexWhere};
   const scan=scanFor(resolved,partial);
   assert.ok(scan,predicate);
   assert.equal(scan.capability.constrainedFields,0,predicate);
   assert.equal(scan.plannerIndexOnly,false,predicate);
   assert.equal(scan.capability.covering,false,predicate);
   assert.equal(scan.capability.needsTableLookup,true,predicate);
   assert.equal(scanFor(incomplete,partial),undefined,`unproved: ${predicate}`);
   observed.push(scan.runCost);
  }
  // where.c:3926–3961 visits the right subtree, then checks only the
  // immediate left. Payload is hidden, immediate, or in the right subtree.
  assert.deepEqual(observed,[225n,213n,213n]);
 }));

 test(`fresh WR WHERE missing demand competes at a cost (${enc})`,()=>withFresh(({resolved,source,demand})=>{
  demand.add(source.table.columns.find(col=>col.name==='payload'));
  const plan=planWhere(resolved,{neededColumns:[demand],orderBy:[],rightJoinDrain:true});
  const loop=plan.path.loops[0];
  assert.equal(loop.capability.index.origin,'primary-key');
  assert.deepEqual(cost(loop),[0n,215n,200n]);
  assert.equal(loop.capability.needsTableLookup,false);
  // A budget admitting only the first proposal observes wr_c's insertion
  // template before the primary dominates it in the unrestricted planner.
  assert.equal(source.table.indexes[0].name,'wr_c');
  const first=btreeLoops(source,0,plan.analysis.clause,{resolved,neededColumns:demand,orderBy:[],
   rightJoinDrain:true,notIndexed:true,forcedIndex:null,planBudget:{remaining:1n}});
  assert.equal(first.length,1);
  assert.equal(first[0].capability.index.name,'wr_c');
  assert.equal(first[0].capability.needsTableLookup,true);
  assert.deepEqual(cost(first[0]),[0n,225n,200n]);
 }));
}
