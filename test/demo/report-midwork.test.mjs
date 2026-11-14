import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createServer} from 'node:http';
import {pathToFileURL} from 'node:url';
const root=process.env.JSQLITE_DEMO_ROOT;
const {open}=await import(pathToFileURL(`${root}/dist/index.js`));
const dir=`${root}/examples/browser/report`;
const evidence=JSON.parse(await readFile(`${dir}/expected.json`,'utf8'));
const server=createServer(async(req,res)=>{try{res.end(await readFile(`${dir}/${req.url.slice(1)}`));}catch{res.writeHead(404).end();}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const original=Object.getOwnPropertyDescriptor(globalThis,'crypto');
try {
 for(const scale of evidence.scales) {
  let db,st,abort,calls=0;
  Object.defineProperty(globalThis,'crypto',{configurable:true,value:{getRandomValues(a){
   calls++;new DataView(a.buffer,a.byteOffset,a.byteLength).setBigInt64(0,BigInt(calls));abort?.();return a;
  }}});
  try {
   db=await open(`http://127.0.0.1:${server.address().port}/${scale.fixture}`);
   const c=scale.cases.find(c=>c.id==='active-progress');
   st=db.prepare(c.sql).statement;
   assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i)),c.metadata);
   c.runs[0].bindings.forEach((v,i)=>st.bind(i+1,BigInt(v)));
   const controller=new AbortController();assert.equal(controller.signal.aborted,false);
   abort=()=>controller.abort('after correlated physical sale child progress');
   let saved;
   try{while(await st.step({signal:controller.signal})==='row'){}assert.fail('expected midwork cancellation');}
   catch(e){saved=e;assert.equal(e.kind,'cancelled');}
   assert.ok(calls>0,'must execute child random() before cancellation');abort=undefined;
   await assert.rejects(st.step(),e=>e===saved);
   assert.throws(()=>st.reset(),e=>e===saved);
   calls=0;const rows=[];
   while(await st.step()==='row')rows.push([{type:'integer',value:String(st.column(0))},{type:'text',utf8Hex:Buffer.from(st.column(1),'utf8').toString('hex')}]);
   assert.deepEqual(rows,c.runs[0].rows);assert.ok(calls>0);
   st.reset();st.clearBindings();c.runs[2].bindings.forEach((v,i)=>st.bind(i+1,BigInt(v)));
   assert.equal(await st.step(),'done');st.reset();
   console.log('PASS actual midwork correlated physical child',scale.id,'saved identity/reset/clear/rebind/reuse');
  } finally {abort=undefined;try{st?.finalize();}finally{db?.close();}}
 }
} finally {
 if(original)Object.defineProperty(globalThis,'crypto',original);else delete globalThis.crypto;
 await new Promise(r=>server.close(r));
}
