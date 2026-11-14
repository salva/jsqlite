// Dev-only native comparison: public prepared API, no alternate evaluator.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const root=process.env.JSQLITE_DEMO_ROOT ?? process.cwd();
const {open}=await import(pathToFileURL(`${root}/dist/index.js`));
const expected=JSON.parse(fs.readFileSync(`${root}/examples/browser/catalog/expected.json`));
function cell(s,i){const type=s.columnType(i),v=s.column(i);if(type==='null')return {type};if(type==='integer')return {type,value:String(v)};if(type==='text')return {type,utf8Hex:Buffer.from(v).toString('hex')};if(type==='blob')return {type,hex:Buffer.from(v).toString('hex')};const b=Buffer.alloc(8);b.writeDoubleBE(v);return {type,ieee754be:b.toString('hex')};}
import http from 'node:http';
const server=http.createServer((req,res)=>{const name=req.url.slice(1);if(!['small.sqlite','larger.sqlite'].includes(name)){res.writeHead(404).end();return;}res.end(fs.readFileSync(`${root}/examples/browser/catalog/${name}`));});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
try { for(const scale of expected.scales){
 const start=performance.now();const db=await open(`http://127.0.0.1:${server.address().port}/${scale.fixture}`,{limits:{maxWorkUnits:10000000,maxRows:1000,maxFileBytes:1048576}});
 try{for(const c of scale.cases){let st;try{
  st=db.prepare(c.sql).statement;assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i)),c.metadata);
  for(const run of c.runs){st.reset();st.clearBindings();run.bindings.forEach((v,i)=>st.bind(i+1,BigInt(v)));const rows=[];while(await st.step()==='row')rows.push(Array.from({length:st.columnCount},(_,i)=>cell(st,i)));assert.deepEqual(rows,run.rows,`${scale.id}/${c.id}`);}
 }finally{st?.finalize();}}
 }finally{db.close();}
 console.log('PASS',scale.id,scale.albumRows,scale.trackRows,scale.bytes,'ms',performance.now()-start);
} } finally { await new Promise(r=>server.close(r)); }
