import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {open} from '../../src/index.ts';
const members=JSON.parse(readFileSync(new URL('sqlf0006-cases.json',import.meta.url)));
const fixtures=new URL('../fixtures/sqlf0004/',import.meta.url);
const manifest=JSON.parse(readFileSync(new URL('manifest.json',fixtures)));
const bag=rows=>rows.map(JSON.stringify).sort();
test('SQLF0006 physical CASE/vector identity and resolved boolean keyword controls',async()=>{
 const index=JSON.parse(readFileSync(new URL('sqlf0006-members.json',import.meta.url)));
 assert.equal(index.members.length,127);
 assert.equal(index.members.filter(x=>x.complete).length,124);
 assert.equal(index.counts['selected-physical-scalar-case'],18);
 const originals=new Set(index.members.filter(x=>x.disposition==='selected-physical-scalar-case').map(x=>`seed${x.seed}/query${x.query}/${x.encoding}`));
 const cases=manifest.flatMap(member=>{
  const file=fileURLToPath(new URL(member.path,fixtures));
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'),member.sha256);
  return members.filter(member=>!member.encoding||member.encoding===file.split('/').at(-1).replace('.db','')).map(({id,sql,fixture,sha256})=>{
   const actual=fixture?fileURLToPath(new URL(fixture,new URL('../fixtures/sqlf0006/',import.meta.url))):file;
   if(fixture)assert.equal(createHash('sha256').update(readFileSync(actual)).digest('hex'),sha256);
   if(id!=='control')assert.ok(originals.delete(`${id}/${file.split('/').at(-1).replace('.db','')}`),id);
   return {file:actual,sql};
  });
 });
 assert.equal(originals.size,0,'every selected original must run');
 assert.equal(cases.length,42,'18 originals plus24 controls');
 // resolve.c TK_IS sees keyword identity through COLLATE, without turning
 // numeric literals, CAST, unary + or ordinary calls into boolean keywords.
 const rhs=['TRUE','FALSE','(TRUE COLLATE binary)','(FALSE COLLATE binary)',
  '(TRUE COLLATE nocase COLLATE rtrim)','0','1','CAST(TRUE AS INTEGER)','+TRUE','likely(TRUE)'];
 const expressions=['NULL','0','1','2'].flatMap(left=>['IS','IS NOT'].flatMap(op=>rhs.map(right=>`${left} ${op} ${right}`)));
 for(const member of manifest){
  const file=fileURLToPath(new URL(member.path,fixtures));
  for(const from of ['t0','t0,t1'])cases.push({file,sql:`SELECT ${expressions.join(',')} FROM ${from} LIMIT 1`});
 }
 assert.equal(cases.length,48,'42 existing comparisons plus six wrapper matrices');
 assert.ok(process.env.SQLF_NATIVE_LIBRARY,'explicit pinned native library required');
 const oracle=spawnSync('python3',['-B',fileURLToPath(new URL('sqlf0004-native.py',import.meta.url)),process.env.SQLF_NATIVE_LIBRARY],{input:JSON.stringify(cases),encoding:'utf8',timeout:80000,maxBuffer:8*1024*1024});
 assert.equal(oracle.status,0,oracle.stderr||String(oracle.error));
 const expected=JSON.parse(oracle.stdout);
 for(const [i,{file,sql}] of cases.entries()){
  const bytes=readFileSync(file),previous=globalThis.fetch;
  globalThis.fetch=async()=>new Response(bytes,{status:200});
  let db,statement;
  try{
   db=await open('https://sqlf0006.invalid/original.db');statement=db.prepare(sql).statement;
   const metadata=Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i));
   const rows=async()=>{const out=[];while(await statement.step()==='row')out.push(Array.from({length:statement.columnCount},(_,j)=>{const type=statement.columnType(j),value=statement.column(j);return [type,typeof value==='bigint'?value.toString():value instanceof Uint8Array?Buffer.from(value).toString('hex'):value];}));return out;};
   const first=await rows();statement.reset();const reset=await rows();
   assert.deepEqual(metadata,expected[i].metadata,sql);
   assert.deepEqual(bag(first),bag(expected[i].rows),sql);
   assert.deepEqual(bag(reset),bag(expected[i].reset),sql);
   assert.deepEqual(bag(first),bag(reset),sql);
  }finally{statement?.finalize();if(db)await db.closeDeferred();globalThis.fetch=previous;}
 }
});
