import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {open} from '../../src/index.ts';
const root=new URL('../fixtures/',import.meta.url);
const current=JSON.parse(await readFile(new URL('CURRENT.json',root),'utf8'));
const bytes=await readFile(new URL(`generations/${current.generationId}/generated/empty.db`,root));
const kind=k=>e=>{assert.equal(e.kind,k);return true;};
async function server(t,handler){
 const sockets=new Set(),s=http.createServer(handler);
 s.on('connection',x=>{sockets.add(x);x.on('close',()=>sockets.delete(x));});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(async()=>{for(const x of sockets)x.destroy();await new Promise(r=>s.close(r));});
 return `http://127.0.0.1:${s.address().port}/db`;
}
async function mock(t,fn,body){const original=globalThis.fetch;globalThis.fetch=fn;try{await body();}finally{globalThis.fetch=original;}}
// Tests that replace Fetch run serially; real network tests above remain essential.
test('A12 truncated gzip HTTP framing is transport',async t=>{
 const complete=gzipSync(bytes),zipped=complete.subarray(0,20);
 const u=await server(t,(_,r)=>{r.writeHead(200,{'content-encoding':'gzip','content-length':complete.length});r.write(zipped);setImmediate(()=>r.destroy());});
 await assert.rejects(open(u),kind('transport'));
});
test('A12 gzip encoded size may exceed decoded cap',async t=>{
 const zipped=gzipSync(bytes,{level:0});assert.ok(zipped.length>bytes.length);
 const u=await server(t,(_,r)=>{r.writeHead(200,{'content-encoding':'gzip','content-length':zipped.length});r.end(zipped);});
 (await open(u,{limits:{maxFileBytes:bytes.length}})).close();
});
test('A13 HTTP header rejection explicitly tears down unread response',async t=>{
 let closed=false;const u=await server(t,(_,r)=>{r.on('close',()=>closed=true);r.writeHead(503);r.write('not a db');});
 await assert.rejects(open(u),kind('transport'));
 const end=performance.now()+1000;while(!closed&&performance.now()<end)await new Promise(r=>setTimeout(r,20));
 assert.equal(closed,true,'bounded 1000ms teardown observation');
});
test('A13 cancellation failure preserves primary; owned signal aborted',async t=>{
 let signal,cancelled=0;
 await mock(t,async r=>{signal=r.signal;return new Response(new ReadableStream({cancel(){cancelled++;throw Error('cancel cleanup');}}),{status:503});},async()=>{await assert.rejects(open('https://example.invalid/db'),e=>{assert.equal(e.kind,'transport');assert.match(e.message,/HTTP 503/);return true;});});
 assert.equal(signal.aborted,true);assert.equal(cancelled,1);
});
test('A14 entry-relative expiry during Request construction prevents Fetch',async t=>{
 let fetched=0;
 const options={timeoutMs:5,fetchOptions:{get headers(){const until=performance.now()+12;while(performance.now()<until){}return {};}}};
 await mock(t,async()=>{fetched++;return new Response(bytes);},async()=>{await assert.rejects(open('https://example.invalid/db',options),kind('timeout'));});
 assert.equal(fetched,0);
});
test('A14 late stream completion cannot publish before timer delivery',async t=>{
 await mock(t,async()=>new Response(new ReadableStream({start(c){c.enqueue(bytes);},pull(c){const until=performance.now()+15;while(performance.now()<until){}c.close();}})),async()=>{await assert.rejects(open('https://example.invalid/db',{timeoutMs:5}),kind('timeout'));});
});
test('A14 observable caller abort wins at response checkpoint',async t=>{
 const c=new AbortController();await mock(t,async()=>{c.abort();return new Response(bytes,{status:503});},async()=>{await assert.rejects(open('https://example.invalid/db',{signal:c.signal,timeoutMs:1000}),kind('cancelled'));});
});
test('A14 timeout selected before cleanup abort stays timeout',async t=>{
 const c=new AbortController();let cancelled=0;
 await mock(t,async()=>{const until=performance.now()+12;while(performance.now()<until){}return new Response(new ReadableStream({cancel(){cancelled++;c.abort();}}));},async()=>{await assert.rejects(open('https://example.invalid/db',{signal:c.signal,timeoutMs:5}),kind('timeout'));});
 assert.equal(cancelled,1);
});
test('Fetch defaults, Request inheritance, ignored fetchOptions.signal and CORS hidden encoding',async t=>{
 const ignored=new AbortController();ignored.abort();let count=0;
 await mock(t,async request=>{
  count++;assert.equal(request.signal.aborted,false);
  assert.equal(request.credentials,count===1?'omit':'include');
  assert.equal(request.cache,'default');assert.equal(request.redirect,'follow');
  const r=new Response(bytes,{headers:{'content-length':'3'}});
  // Browser Fetch can expose length but hide Content-Encoding on CORS responses.
  Object.defineProperty(r,'type',{value:'cors'});return r;
 },async()=>{
  (await open('https://example.invalid/db',{fetchOptions:{signal:ignored.signal}})).close();
  (await open(new Request('https://example.invalid/db',{credentials:'include'}))).close();
 });assert.equal(count,2);
});
