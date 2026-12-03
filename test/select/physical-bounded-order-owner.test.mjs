import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {open} from '../../src/index.ts';

test('physical bounded ORDER admission, gates and lifecycle against pinned SQLite', async () => {
const fixture=mkdtempSync(join(tmpdir(),'physical-bounded-order-'));
try {
const native=spawnSync('python3',['-B',fileURLToPath(new URL('./physical-bounded-order-native.py',import.meta.url)),resolve(process.env.SQLF_NATIVE_LIBRARY)],{cwd:fixture,encoding:'utf8',timeout:80000});
assert.equal(native.status,0,native.stderr);
const cases=native.stdout.trim().split('\n').map(JSON.parse);
const failure=e=>({rc:e.code??null,message:e.message,kind:e.kind??null});
for(const c of cases){
 for(const capacity of (c.name==='safe'||c.name==='ties'||c.name==='unbounded')?[null,3,2]:[null]){
  const bytes=readFileSync(join(fixture,c.enc+'.db')), saved=globalThis.fetch;let db;
  try {globalThis.fetch=async()=>new Response(bytes);db=await open('https://fixture.invalid/bounded.db',capacity===null?{}:{limits:{maxPrivateEntries:capacity}});}finally{globalThis.fetch=saved;}
  const out={name:c.name,enc:c.enc,capacity};const causalChecks=[];let st;
  try{st=db.prepare(c.sql).statement;out.prepare=0;}catch(e){Object.assign(out,{prepare:e.code??null,message:e.message,kind:e.kind});}
  if(st){out.meta=Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i));out.runs=[];
   const run=async()=>{const rows=[];let status={rc:101,message:null};try{while(await st.step()==='row')rows.push(Array.from({length:st.columnCount},(_,i)=>{const t=st.columnType(i),v=st.column(i);return [t,t==='integer'?String(v):v]}));}catch(e){status=failure(e);}return {rows,...status};};
   for(const values of c.binds){
    st.clearBindings();values.forEach((v,i)=>st.bind(i+1,v));
    const r=await run();
    const accounting=st.privateAccounting();
    const {executedOps:ops}=accounting;
    assert.equal(accounting.openCursors,0,c.name);
    assert.equal(accounting.ownedBytes,0,c.name);
    assert.equal(accounting.chargedBytes,accounting.refundedBytes,c.name);
    if(capacity===null)causalChecks.push(()=>{
     const before=(a,b)=>assert.ok(ops.includes(a)&&ops.indexOf(a)<ops.indexOf(b),`${c.name}: ${a} < ${b}; ${ops.join(",")}`);
     const tableFill=()=>{
      assert.equal(ops.includes('EphemeralSort'),false,c.name);
      before('NewRowid','Insert');before('Insert','AggReset');before('AggReset','AggStep');
     };
     if(c.name==='retained-limit-child'){
      // A genuine child producer keeps its caller's already-open destination.
      before('OpenEphemeral','InitCoroutine');
      before('InitCoroutine','MustBeInt');
      if(values.includes('bad'))assert.equal(ops.includes('OpenRead'),false,c.name);
      else {before('MustBeInt','OpenRead');before('OpenRead','NewRowid');tableFill();}
      return;
     }
     if(c.name.startsWith('retained-')){
      const eager=c.name.endsWith('-eager');
      const demanded=c.name.endsWith('-sort')||eager;
      const position=/^retained-(flattened|view)-/.test(c.name)?'SeekRowidRange':'Rewind';
      assert.ok(ops.includes('OpenEphemeral'),c.name);
      assert.equal(ops.includes('SorterOpen'),demanded,c.name);
      if(demanded)before('SorterOpen','OpenEphemeral');
      before('OpenEphemeral','MustBeInt');
      assert.equal(ops.includes('SorterAdmit'),false,c.name);
      if(values.includes('bad')){
       assert.equal(ops.includes('OpenRead'),false,c.name);
       assert.equal(ops.includes('SorterSort'),false,c.name);
       assert.equal(ops.includes('OffsetLimit'),false,c.name);
       assert.equal(ops.includes('Rewind'),values[0]==='0',c.name);
       assert.equal(ops.includes('Insert'),false,c.name);
       if(values[0]==='0')before('AggReset','Rewind'); // only the retained table is scanned
      }else if(c.name==='retained-scalar'){
       assert.equal(ops.includes('OpenRead'),false,c.name);
       before('MustBeInt','IfPos');before('IfPos','AggReset');before('AggReset','Rewind');
       assert.equal(ops.includes('Insert'),false,c.name); // OFFSET consumes the singleton
      }else{
       before('MustBeInt','OpenRead');before('OpenRead',position);
       if(eager){
        before(position,'Function');assert.equal(ops.includes('EphemeralSort'),false,c.name);
        assert.equal(accounting.sorterRows,4,c.name);
       }else {before(position,'NewRowid');if(demanded)before('SorterData','NewRowid');tableFill();}
      }
     }else if(['plain','rowid','index','partial'].includes(c.name)){
      assert.equal(ops.includes('SorterOpen'),false,c.name);
      if(c.name==='index')assert.ok(ops.includes('IndexRewind'),c.name);
     }else if(c.name==='safe'){
      before('SorterOpen','MustBeInt');
      if(values.includes('bad')){
       assert.equal(ops.includes('OpenRead'),false);
       assert.equal(ops.includes('SorterSort'),false);
       assert.equal(accounting.highwaterEntries,0);
       if(values[0]==='0')assert.equal(ops.includes('OffsetLimit'),false);
      }else{
       before('SorterOpen','Rewind');before('SorterAdmit','Function');
       if(values[0]==='2'){
        before('IfPos','SorterData');before('SorterData','ResultRow');
        assert.equal(accounting.sorterRows,4,'three initial rows and one replacement');
        assert.equal(accounting.highwaterEntries,3,'capacity includes OFFSET');
       }
      }
     }else if(c.name==='unbounded'){
      before('SorterOpen','Rewind');
      assert.equal(ops.includes('SorterAdmit'),false);
     }else if(c.name==='guard'||c.name==='empty'){
      before('SorterOpen','SorterSort');
      assert.equal(ops.includes('OpenRead'),c.name==='empty');
      assert.equal(ops.includes('SorterData'),false);
     }
    });
    try{st.reset();r.reset=0;}catch(e){r.reset=e.code??null;r.resetMessage=e.message;}
    out.runs.push(r);
   }
   await run();try{st.finalize();out.finalize=0;}catch(e){out.finalize=e.code??null;out.finalizeMessage=e.message;}
  }
  try{await db.close();out.close=0;}catch(e){out.close=failure(e);}
  const label=`${c.enc}/${c.name}/${capacity}`;
  if(capacity===null || (capacity===3 && c.name==='ties')){
   const {sql,binds,...expected}=c;
   if(capacity===null)assert.deepEqual(JSON.parse(JSON.stringify(out, (k,v)=>['capacity','kind','resetMessage','finalizeMessage'].includes(k)?undefined:v)),expected,label);
   else assert.deepEqual(out.runs,c.runs,label);
  }else if(capacity===2 || c.name==='unbounded'){
   assert.equal(out.runs[0].message,'sorter exceeds entry limit',label);
  }else{
   // LIMIT+OFFSET fits capacity, and a losing payload cannot override DONE.
   assert.deepEqual(out.runs[0],c.runs[0],label);
  }
  causalChecks.forEach(check=>check());
 }
}
} finally {rmSync(fixture,{recursive:true,force:true});}
});
