import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Public ESM/real Fetch probe. Expected rows/metadata are native-only receipts.
const root = resolve(process.env.JSQLITE_DEMO_ROOT || '.');
const fixtureRoot = resolve(process.env.JSQLITE_INSPECTION_FIXTURES || `${root}/examples/browser/inspection`);
const evidence = JSON.parse(await readFile(`${fixtureRoot}/expected.json`, 'utf8'));
const { open } = await import(pathToFileURL(`${root}/dist/index.js`));
const hex = b => Buffer.from(b).toString('hex');
function cell(s,i) {
  const type = s.columnType(i), v = s.column(i);
  if (type === 'null') return {type};
  if (type === 'integer') return {type,value:String(v)};
  if (type === 'text') return {type,utf8Hex:hex(new TextEncoder().encode(v))};
  if (type === 'blob') return {type,hex:hex(v)};
  const b = new Uint8Array(8); new DataView(b.buffer).setFloat64(0,v);
  return {type,ieee754be:hex(b)};
}
const server = createServer(async (req,res) => {
  try { res.end(await readFile(`${fixtureRoot}/${decodeURIComponent(req.url.slice(1))}`)); }
  catch { res.writeHead(404).end(); }
});
await new Promise(r => server.listen(0,'127.0.0.1',r));
try {
 for (const scale of evidence.scales) {
  const b = await readFile(`${fixtureRoot}/${scale.fixture}`);
  assert.equal(createHash('sha256').update(b).digest('hex'),scale.sha256);
  let db,st;
  try {
   db = await open(`http://127.0.0.1:${server.address().port}/${scale.fixture}`,{timeoutMs:10000,limits:{maxFileBytes:1048576,maxRows:1000,maxWorkUnits:10000000}});
   for (const c of scale.cases) {
    try {
     st = db.prepare(c.sql).statement;
     assert.deepEqual(Array.from({length:st.columnCount},(_,i)=>st.columnMetadata(i)),c.metadata,`${scale.id} ${c.id} metadata`);
     for (const run of c.runs) {
      st.reset();st.clearBindings();run.bindings.forEach((v,i)=>st.bind(i+1,BigInt(v)));
      const rows=[];while(await st.step({timeoutMs:10000})==='row') rows.push(c.metadata.map((_,i)=>cell(st,i)));
      assert.deepEqual(rows,run.rows,`${scale.id} ${c.id} typed rows`);
     }
     console.log('PASS',scale.id,c.id,c.runs.length);
    } finally { const owned=st;st=undefined;owned?.finalize(); }
   }
   for(const e of scale.nativeErrors) {
    assert.throws(()=>db.prepare(e.sql),error=>error.kind==='sqlite' && error.code===e.resultCode && error.message===e.message);
   }
  } finally { st?.finalize();db?.close(); }
 }
} finally { await new Promise(r=>server.close(r)); }
