import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import test from 'node:test';
import {openFixture} from './public-api-adapter.mjs';

const expectedDigest='7651ba378ac2fcd0dfc3c66fb101f7a7eed3ba39a612ec642b96e20702061f15';
const fixture=process.env.CHINOOK_DB;if(!fixture)throw new Error('CHINOOK_DB is required');
const utf8=fs.readFileSync(fixture);assert.equal(crypto.createHash('sha256').update(utf8).digest('hex'),expectedDigest);
const sql='WITH top AS(SELECT AlbumId,count(*) AS n FROM Track GROUP BY AlbumId ORDER BY n DESC LIMIT 3) SELECT a.Title,t.n FROM top t JOIN Album a ON a.AlbumId=t.AlbumId ORDER BY t.n DESC';

async function open(body,run){const server=http.createServer((_q,r)=>{r.writeHead(200,{'Content-Length':body.length});r.end(body)});await new Promise((ok,no)=>server.listen(0,'127.0.0.1',e=>e?no(e):ok()));let db;try{db=await openFixture(new Request(`http://127.0.0.1:${server.address().port}/db`));await run(db)}finally{try{db?.closeDeferred()}catch{}await new Promise((ok,no)=>server.close(e=>e?no(e):ok()))}}
const nativeInputs=['CHINOOK_ORACLE_RECEIPT','CHINOOK_ORACLE_RECEIPT_SHA256','CHINOOK_ORACLE_LIBRARY_SHA256']
 .map(key=>{
  const value=process.env[key];
  if(!value)throw new Error(`${key} is required (see the fresh qualification recipe in docs/oracle.md)`);
  return value;
 });

function requireEncoding(body, encoding){
 assert.ok(body.length>=100 && body.subarray(0,16).equals(Buffer.from('SQLite format 3\0')),
  'wrong SQLite fixture magic');
 assert.equal(body.readUInt32BE(56),encoding,'wrong physical SQLite fixture encoding');
}

test('Chinook fixture guard rejects invalid magic and UTF-8 relabelled as UTF-16',()=>{
 assert.throws(()=>requireEncoding(Buffer.alloc(100),1),/fixture magic/);
 for(const code of [2,3])assert.throws(()=>requireEncoding(utf8,code),/physical SQLite fixture encoding/);
});

// Setup only: native writes derived fixtures before the public reader sees bytes.
requireEncoding(utf8,1);
const directory=fs.mkdtempSync(path.join(os.tmpdir(),'jsqlite-cte-lead-'));
const bodies={utf8};
try{
 const generator=fileURLToPath(new URL('../../tools/oracle/derive-chinook-cte.py',import.meta.url));
 const capture=execFileSync('python3',['-I',generator,fixture,directory,...nativeInputs,sql],{encoding:'utf8'});
 const native=JSON.parse(capture);
 assert.equal(crypto.createHash('sha256').update(utf8).digest('hex'),native.fixtures.utf8.sha256);
 for(const [name,code] of [['utf16le',2],['utf16be',3]]){
  const body=fs.readFileSync(path.join(directory,`${name}.sqlite`));
  requireEncoding(body,code);
  assert.equal(crypto.createHash('sha256').update(body).digest('hex'),native.fixtures[name].sha256);
  bodies[name]=body;
 }
 // Preserve the native report only after its hashes match the buffers to be served.
 const report=process.env.CHINOOK_FIXTURE_REPORT;
 if(report)fs.writeFileSync(report,capture);
}finally{fs.rmSync(directory,{recursive:true,force:true})}
for(const [encoding,body] of Object.entries(bodies))test(`B3 ${encoding} executes grouped limited CTE join`,async()=>open(body,async db=>{
 const statement=db.prepare(sql).statement;
 try{
  assert.deepEqual(Array.from({length:statement.columnCount},(_,i)=>statement.columnMetadata(i).name),['Title','n']);
  const rows=[];
  while(await statement.step()==='row'){
   assert.deepEqual([statement.columnType(0),statement.columnType(1)],['text','integer']);
   rows.push([statement.columnText(0),statement.columnInteger(1)]);
  }
  assert.deepEqual(rows,[['Greatest Hits',57n],['Minha Historia',34n],['Unplugged',30n]]);
 }finally{statement.finalize()}
 const reuse=db.prepare('SELECT 1').statement;try{assert.equal(await reuse.step(),'row');assert.equal(reuse.columnInteger(0),1n)}finally{reuse.finalize()}
}));
