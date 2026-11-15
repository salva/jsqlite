// Actual static app through an independently installed, identity-checked runtime.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
const root = path.resolve(process.env.JSQLITE_DEMO_ROOT);
const { chromium } = await import(pathToFileURL(process.env.JSQLITE_PLAYWRIGHT ?? '/opt/saivage-jsqlite2/node_modules/playwright/index.mjs').href);
const evidence = JSON.parse(fs.readFileSync(path.join(root,'examples/browser/report/expected.json')));
const types = {'.html':'text/html','.js':'text/javascript','.json':'application/json'};
const server = http.createServer((req,res) => {
 const file = path.resolve(root,'.'+new URL(req.url,'http://local').pathname);
 if (!file.startsWith(root+'/') || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
 res.setHeader('Content-Type',types[path.extname(file)] ?? 'application/octet-stream');
 fs.createReadStream(file).pipe(res);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin = `http://127.0.0.1:${server.address().port}`;
let browser;
try {
 browser = await chromium.launch({headless:true,executablePath:process.env.JSQLITE_CHROMIUM});
 console.log('browser',browser.version(),'node',process.version,process.platform);
 const page = await browser.newPage(); const errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin+'/examples/browser/index.html');
 await page.waitForFunction(()=>!document.querySelector('#report-run').disabled);
 for(const scale of evidence.scales) {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,'examples/browser/report',scale.fixture))).digest('hex'),scale.sha256);
  await page.selectOption('#report-scale',scale.id);
  assert.deepEqual(JSON.parse(await page.textContent('#report-expected')),scale);
  for(const mode of ['normal','cap','cancel','normal']) {
   const start = performance.now();
   await page.click(`#report-${mode==='normal'?'run':mode}`);
   await page.waitForFunction(()=>!document.querySelector('#report-run').disabled);
   const result = JSON.parse(await page.textContent('#report-actual'));
   assert.equal(result.pass,true,JSON.stringify(result));
   assert.deepEqual(result.cases,scale.cases.map(({id,metadata,runs})=>({id,metadata,runs})));
   assert.equal(result.events.at(-1),'closed');
   assert.equal(result.events.filter(e=>e==='finalized').length,7);
   if(mode!=='normal') {
    assert.equal(result.events.filter(e=>e===`control:${mode==='cap'?'limit':'cancelled'}`).length,28);
    assert.equal(result.events.filter(e=>e==='reset-after-error').length,28);
   }
   console.log('PASS app',scale.id,mode,'full typed/metadata/error/reset/rebind/cleanup',Math.round(performance.now()-start),'ms');
  }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS report same-handle controls and subsequent app reuse; cancellation is PREABORT, not midwork');
} finally { await browser?.close();await new Promise(r=>server.close(r)); }
