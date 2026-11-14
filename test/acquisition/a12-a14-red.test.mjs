import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';
import {open} from '../../src/index.ts';
const root=new URL('../fixtures/',import.meta.url);
const current=JSON.parse(await readFile(new URL('CURRENT.json',root),'utf8'));
const bytes=await readFile(new URL(`generations/${current.generationId}/generated/empty.db`,root));
async function server(t,handler){
 const sockets=new Set();const s=http.createServer(handler);
 s.on('connection',x=>{sockets.add(x);x.on('close',()=>sockets.delete(x));});
 await new Promise(r=>s.listen(0,'127.0.0.1',r));
 t.after(async()=>{for(const x of sockets)x.destroy();await new Promise(r=>s.close(r));});
 return `http://127.0.0.1:${s.address().port}/db`;
}
const kind=k=>e=>{assert.equal(e.kind,k);assert.equal(e.code,null);return true;};
test('A12 identity complete file',async t=>{const u=await server(t,(_,r)=>{r.writeHead(200,{'content-length':bytes.length});r.end(bytes);});(await open(u)).close();});
test('A12 gzip complete file counts decoded bytes not encoded length',async t=>{const zipped=gzipSync(bytes);const u=await server(t,(_,r)=>{r.writeHead(200,{'content-encoding':'gzip','content-length':zipped.length});r.end(zipped);});(await open(u)).close();});
test('A12 decoded gzip cap remains enforced',async t=>{const zipped=gzipSync(bytes);const u=await server(t,(_,r)=>{r.writeHead(200,{'content-encoding':'gzip','content-length':zipped.length});r.end(zipped);});await assert.rejects(open(u,{limits:{maxFileBytes:bytes.length-1}}),kind('limit'));});
test('A12 identity truncation is transport',async t=>{const u=await server(t,(_,r)=>{r.writeHead(200,{'content-length':bytes.length});r.write(bytes.subarray(0,64));setImmediate(()=>r.destroy());});await assert.rejects(open(u),kind('transport'));});
test('A12 missing body is transport',async t=>{const u=await server(t,(_,r)=>{r.writeHead(204);r.end();});await assert.rejects(open(u),kind('transport'));});
async function teardown(t,headers,options,expected){
 let closed=false;
 const u=await server(t,(_,r)=>{r.on('close',()=>{closed=true;});r.writeHead(200,headers);r.write(bytes.subarray(0,64));});
 await assert.rejects(open(u,options),kind(expected));
 const until=performance.now()+1000;
 while(!closed&&performance.now()<until)await new Promise(r=>setTimeout(r,20));
 assert.equal(closed,true,'owned response not closed within 1000ms; not a permanent leak claim');
}
test('A13 unread oversized response teardown',t=>teardown(t,{'content-length':1000000},{limits:{maxFileBytes:4096}},'limit'));
test('A13 partially read cap failure teardown',t=>teardown(t,{}, {limits:{maxFileBytes:32}},'limit'));
test('A14 zero deadline prevents data URL publication',async()=>{await assert.rejects(open(`data:application/octet-stream;base64,${bytes.toString('base64')}`,{timeoutMs:0}),kind('timeout'));});
test('A14 preabort wins zero timeout',async()=>{const c=new AbortController();c.abort();await assert.rejects(open(`data:application/octet-stream;base64,${bytes.toString('base64')}`,{timeoutMs:0,signal:c.signal}),kind('cancelled'));});
test('A14 delayed body timeout',async t=>{const u=await server(t,(_,r)=>{r.writeHead(200);r.write(bytes.subarray(0,64));});await assert.rejects(open(u,{timeoutMs:25}),kind('timeout'));});
