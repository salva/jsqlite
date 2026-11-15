// A19 focused red check: public Fetch path, no compiler/dependency invocation.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {open} from '../../src/index.ts';
const fixtures={'UTF-8':'users-utf8.db','UTF-16le':'users-utf16le.db','UTF-16be':'users-utf16be.db'};
const cases=[
 ['2024-02-30',['+1 month'],'2024-03-30'],
 ['2024-02-29',['+1 month'],'2024-03-29'],
 ['2024-02-30',['+0 days','+1 month'],'2024-04-01'],
 ['2024-02-30',['+1 month','floor'],'2024-03-30'],
 ['2024-02-29',['+1 year','floor'],'2025-02-28'],
 ['2024-02-30 01:00+01:00',['+1 month'],'2024-04-01'],
 [null,['+1 month'],null],
];
let mismatches=0,observations=0;
for(const [encoding,file] of Object.entries(fixtures)){
 const body=fs.readFileSync(new URL('../fixtures/expression-cursor/'+file,import.meta.url));
 const server=http.createServer((q,r)=>{r.writeHead(200,{'Content-Length':body.length});r.end(body)});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let db;
 try{db=await open(new Request(`http://127.0.0.1:${server.address().port}/db`));
 for(const [input,mods,expected] of cases){
 const args=['?1',...mods.map((_,i)=>'?'+(i+2))].join(',');
 const sql=`SELECT date(${args}),datetime(${args}),julianday(${args}),strftime('%Y-%m-%d %H:%M:%S',${args})`;
 const st=db.prepare(sql).statement;
 try{let metadata;
 for(let execution=0;execution<2;execution++){
 const md=Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i));if(metadata)assert.deepEqual(md,metadata);metadata=md;
 st.bind(1,input);mods.forEach((v,i)=>st.bind(i+2,v));assert.equal(await st.step(),'row');
 const values=Array.from({length:st.columnCount},(_,i)=>({type:st.columnType(i),value:st.column(i)}));
 const match=values[0].value===expected;
 if(!match)mismatches++;observations++;
 console.log(JSON.stringify({encoding,input,mods,execution,expectedDate:expected,values,match,metadata}));
 assert.equal(await st.step(),'done');st.reset();}
 }finally{st.finalize();}}
 }finally{db?.closeDeferred();await new Promise(r=>server.close(r));}
}
console.log(JSON.stringify({observations,mismatches}));if(mismatches)process.exitCode=1;
