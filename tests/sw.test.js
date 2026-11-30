// sw.js: network first, offline copy keyed by path, only this app's own files.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function loadSW({ online }) {
  const store = new Map(), handlers = {};
  const ctx = {
    URL, location: new URL('http://localhost:8000/sw.js'),
    self: { addEventListener: (t, f) => (handlers[t] = f), skipWaiting() {}, clients: { claim: async () => {} } },
    caches: {
      open: async () => ({ put: async (k, r) => store.set(k, r) }),
      match: async k => store.get(k),
    },
    fetch: async req => {
      if (!online.value) throw new TypeError('Failed to fetch');
      return { ok: true, body: 'fresh ' + req.url, clone() { return { body: 'cached ' + req.url }; } };
    },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'sw.js'), 'utf8'), ctx);
  // returns the response the worker gives, or 'not handled' (browser fetches normally)
  const request = async (url, method = 'GET') => {
    let p = null;
    handlers.fetch({ request: { url, method }, respondWith: x => (p = x) });
    if (!p) return 'not handled';
    const r = await p; await new Promise(r => setImmediate(r));
    return r && r.body;
  };
  return { request, store };
}

test('sw: online → fresh file from the server, copy kept; offline → the copy', async () => {
  const online = { value: true };
  const sw = loadSW({ online });
  assert.equal(await sw.request('http://localhost:8000/src/app.js'), 'fresh http://localhost:8000/src/app.js');
  online.value = false;
  assert.equal(await sw.request('http://localhost:8000/src/app.js'), 'cached http://localhost:8000/src/app.js');
});

test('sw: live-reload ?t= URLs hit the same offline copy', async () => {
  const online = { value: true };
  const sw = loadSW({ online });
  await sw.request('http://localhost:8000/src/style.css?t=1');
  online.value = false;
  assert.equal(await sw.request('http://localhost:8000/src/style.css?t=2'), 'cached http://localhost:8000/src/style.css?t=1');
});

test('sw: leaves Google, Soniox, POSTs and the reload channel alone', async () => {
  const sw = loadSW({ online: { value: true } });
  assert.equal(await sw.request('https://translate.googleapis.com/translate_a/single?q=x'), 'not handled');
  assert.equal(await sw.request('http://localhost:8000/__reload'), 'not handled');
  assert.equal(await sw.request('http://localhost:8000/x', 'POST'), 'not handled');
  assert.equal(sw.store.size, 0);
});
