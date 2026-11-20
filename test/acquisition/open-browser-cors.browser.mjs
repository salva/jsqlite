// Node runner; use an enrolled Playwright and Chromium, and an installed ESM dist.
// PW=<absolute Playwright entry> CH=<chromium> DIST=<dist directory> FIXTURE=<empty.db>
// node --test test/acquisition/open-browser-cors.browser.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import test from 'node:test';

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

test('installed browser open: CORS, default URL credentials, and recovery', { timeout: 30000 }, async () => {
  const { PW, CH, DIST, FIXTURE, MEMBER_MAP } = process.env;
  assert.ok(PW && CH && DIST && FIXTURE, 'provide enrolled PW, CH, DIST and FIXTURE');
  const { chromium } = await import(PW);
  const expected = MEMBER_MAP ? JSON.parse(await readFile(MEMBER_MAP, 'utf8')) : null;
  const bytes = await readFile(FIXTURE);
  const served = {}, requests = [], serverErrors = [], failures = [], consoleErrors = [];
  const servers = [];
  let browser, origin, target;
  async function listen(handler) {
    const server = createServer((req, res) => {
      Promise.resolve().then(() => handler(req, res)).catch(error => {
        serverErrors.push(String(error)); res.writeHead(500).end();
      });
    });
    const sockets = new Set();
    server.on('connection', socket => { sockets.add(socket); socket.once('close', () => sockets.delete(socket)); });
    servers.push({ server, sockets });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    return `http://127.0.0.1:${server.address().port}`;
  }
  const cookie = 'jsqlite_cors_probe=synthetic';
  function db(req, res, cors) {
    requests.push({ path: req.url, method: req.method, host: req.headers.host, origin: req.headers.origin ?? null,
      site: req.headers['sec-fetch-site'], mode: req.headers['sec-fetch-mode'], cookie: req.headers.cookie ?? null,
      status: 200, allowOrigin: cors ? origin : null });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': bytes.length,
      'Cache-Control': 'no-store', ...(cors ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Credentials': 'true', 'Vary': 'Origin' } : {}) });
    res.end(bytes);
  }
  try {
    origin = await listen(async (req, res) => {
      if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>Acquisition control</title>');
      if (req.url === '/favicon.ico') return res.writeHead(204).end();
      if (req.url === '/same-origin') return db(req, res, false);
      if (!/^\/dist\/(?:[\w-]+\/)*[\w.-]+\.js$/.test(req.url)) return res.writeHead(404).end();
      const key = req.url.slice(1);
      const module = await readFile(join(DIST, key.slice('dist/'.length)));
      const digest = sha(module);
      if (expected) assert.equal(digest, expected[key], key);
      served[key] = digest;
      res.writeHead(200, { 'Content-Type': 'text/javascript' }).end(module);
    });
    target = await listen((req, res) => {
      assert.ok(['/allowed', '/blocked', '/positive', '/recovery'].includes(req.url));
      db(req, res, req.url !== '/blocked');
    });
    assert.notEqual(origin, target);
    browser = await chromium.launch({ headless: true, executablePath: CH, timeout: 10000 });
    const context = await browser.newContext();
    await context.addCookies([{ name: 'jsqlite_cors_probe', value: 'synthetic', url: target + '/', sameSite: 'Strict' }]);
    const page = await context.newPage();
    page.on('requestfailed', req => failures.push({ url: req.url(), error: req.failure()?.errorText }));
    page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
    await page.goto(origin, { timeout: 10000 });
    const result = await page.evaluate(async ({ target }) => {
      const { open, JSQLiteError } = await import('/dist/index.js');
      // No Fetch, Request, Response, routing or browser policy substitution.
      (await open(`${target}/allowed`)).close();
      (await open('/same-origin')).close();
      (await open(`${target}/positive`, { fetchOptions: { credentials: 'include' } })).close();
      let error;
      try { (await open(`${target}/blocked`)).close(); }
      catch (e) { error = { typed: e instanceof JSQLiteError, kind: e.kind, name: e.name, cause: e.cause?.name }; }
      (await open(`${target}/recovery`)).close();
      return error;
    }, { target });
    console.log(JSON.stringify({ browser: browser.version(), node: process.version, origin, target, fixture: sha(bytes), fixtureBytes: bytes.length,
      modules: Object.keys(served).length, index: served['dist/index.js'], requests, failures, consoleErrors, result }));
    assert.deepEqual(serverErrors, []);
    assert.deepEqual(requests.map(r => [r.path, r.cookie, r.site]), [
      ['/allowed', null, 'same-site'], ['/same-origin', null, 'same-origin'], ['/positive', cookie, 'same-site'],
      ['/blocked', null, 'same-site'], ['/recovery', null, 'same-site'],
    ]);
    for (const r of requests.filter(r => r.path !== '/same-origin')) {
      assert.equal(r.origin, origin); assert.equal(r.host, new URL(target).host);
      assert.equal(r.mode, 'cors'); assert.equal(r.method, 'GET'); assert.equal(r.status, 200);
      assert.equal(r.allowOrigin, r.path === '/blocked' ? null : origin);
    }
    assert.equal(result?.typed, true); assert.equal(result.kind, 'transport'); assert.equal(result.cause, 'TypeError');
    assert.deepEqual(failures.filter(f => f.url === target + '/blocked').map(f => f.error), ['net::ERR_FAILED']);
    // Chromium can report ERR_ABORTED after successful decoded acquisition when
    // the response is already consumed; success is asserted by open/close above.
    assert.ok(failures.every(f => f.url === target + '/blocked' ||
      (requests.some(r => r.path === new URL(f.url).pathname) && f.error === 'net::ERR_ABORTED')));
    assert.ok(consoleErrors.some(text => text.includes(target + '/blocked') && text.includes('CORS policy')));
  } finally {
    try { await browser?.close(); } finally {
      await Promise.all(servers.map(({ server, sockets }) => new Promise(resolve => {
        server.close(resolve); for (const socket of sockets) socket.destroy();
      })));
      assert.ok(servers.every(({ server, sockets }) => !server.listening && [...sockets].every(socket => socket.destroyed)));
      console.log('browser closed; owned listeners closed and sockets destroyed');
    }
  }
});
