import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {ImmutableStorage,storageOwner} from '../../src/internal/storage.ts';
import {loadSchemaGraph} from '../../src/internal/schema.ts';
import {parseSql} from '../../src/internal/parse.ts';
import {expandAndResolveSelect} from '../../src/internal/resolve.ts';
import {analyzeWhere,btreeLoops,planWhere,whereLoopInsertCandidates} from '../../src/internal/where-plan.ts';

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
