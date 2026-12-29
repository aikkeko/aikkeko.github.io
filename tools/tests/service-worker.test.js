'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

function worker(host = 'aikkeko.github.io', network = async () => new Response('network')) {
  const handlers = {}, storage = new Map();
  const caches = {
    keys: async () => [...storage.keys()], delete: async key => storage.delete(key),
    open: async name => {
      if (!storage.has(name)) storage.set(name, new Map());
      const cache = storage.get(name);
      return { put: async (request, response) => cache.set(request.url || request, response),
        match: async request => cache.get(request.url || request),
        keys: async () => [...cache.keys()].map(url => ({ url })),
        delete: async request => cache.delete(request.url || request), addAll: async () => {} };
    },
    match: async key => { for (const cache of storage.values()) if (cache.has(key)) return cache.get(key); }
  };
  const context = vm.createContext({ self: { location: { hostname: host, origin: `https://${host}` },
    addEventListener: (name, fn) => { handlers[name] = fn; }, skipWaiting: async () => {},
    registration: { unregister: async () => {} }, clients: { claim: async () => {} } },
  caches, fetch: network, URL, Response, AbortController, setTimeout, clearTimeout, console });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../../source/sw.js'), 'utf8'), context);
  return { handlers, caches, context };
}

function requestAsset(w, pathname) {
  let response;
  const pending = [];
  w.handlers.fetch({
    request: { url: 'https://aikkeko.github.io' + pathname, method: 'GET', headers: new Headers() },
    waitUntil: promise => { pending.push(promise); },
    respondWith: promise => { response = promise; }
  });
  return { response, settle: () => Promise.all(pending) };
}

test('release assets are reused, while changed versions and unversioned assets still fetch', async () => {
  let calls = 0;
  const w = worker(undefined, async () => new Response(String(++calls)));
  const load = async path => {
    const asset = requestAsset(w, path);
    const response = await asset.response;
    await asset.settle();
    return response.clone().text();
  };
  assert.equal(await load('/js/utils.js?v=2026092301'), '1');
  assert.equal(await load('/js/utils.js?v=2026092301'), '1');
  assert.equal(await load('/js/utils.js?v=2026092302'), '2');
  assert.equal(await load('/cover.jpg'), '3');
  assert.equal(await load('/cover.jpg'), '3');
  assert.equal(await load('/cover.jpg'), '4');
  assert.equal(calls, 5);
  const cover = '/images/covers/' + 'd'.repeat(32) + '.webp';
  assert.equal(await load(cover), '6');
  assert.equal(await load(cover), '6');
  assert.equal(calls, 6);
});

test('cold asset delivery is independent of cache writes and storage failures', async () => {
  const w = worker();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  const open = w.caches.open;
  w.caches.open = async name => ({ ...await open(name), put: () => held });
  const first = requestAsset(w, '/main.css');
  try {
    // A network response must reach the reader even if cache.put has stalled.
    const timeout = new Promise(resolve => setImmediate(() => resolve(null)));
    const response = await Promise.race([first.response, timeout]);
    assert.ok(response);
    assert.equal(await response.text(), 'network');
  } finally {
    release();
    await first.settle();
  }
  w.caches.open = async () => { throw new Error('storage disabled'); };
  const second = requestAsset(w, '/main.js');
  assert.equal(await (await second.response).text(), 'network');
  await second.settle();
});

test('third-party embeds, APIs and local preview bypass the worker', () => {
  for (const url of ['https://giscus.app/client.js', 'https://player.bilibili.com/player.html', 'https://aikkeko.github.io/api/test']) {
    let intercepted = false;
    worker().handlers.fetch({ request: { url, method: 'GET', mode: 'cors', headers: new Headers() }, respondWith: () => { intercepted = true; } });
    assert.equal(intercepted, false, url);
  }
  let intercepted = false;
  worker('127.0.0.1').handlers.fetch({ request: { url: 'https://127.0.0.1/main.css', method: 'GET', headers: new Headers() }, respondWith: () => { intercepted = true; } });
  assert.equal(intercepted, false);
});

test('in-page article navigation saves the same offline copy as a direct visit', async () => {
  let online = true;
  const w = worker(undefined, async () => {
    if (!online) throw new Error('offline');
    return new Response('<main>article</main>');
  });
  const request = { url: 'https://aikkeko.github.io/article.html', method: 'GET', mode: 'same-origin',
    headers: new Headers({ 'X-Aike-Navigation': '1' }) };
  const actions = [];
  let result;
  const load = () => w.handlers.fetch({ request, respondWith: value => { result = value; },
    waitUntil: value => { actions.push(value); } });
  load();
  assert.equal(await (await result).text(), '<main>article</main>');
  await Promise.all(actions);
  online = false;
  request.mode = 'navigate';
  request.headers.delete('X-Aike-Navigation');
  load();
  assert.equal(await (await result).text(), '<main>article</main>');
});

test('image cache is capped and failed images never receive offline HTML', async () => {
  const w = worker();
  for (let i = 0; i < 65; i++) {
    await vm.runInContext(`saveResponse(IMAGES_CACHE, { url: 'https://aikkeko.github.io/${i}.png' }, new Response('image'))`, w.context);
  }
  // Exercise the worker under test, even before the next build has synced
  // site-version.json. validate-build checks the generated release marker.
  const cache = await w.caches.open(vm.runInContext('IMAGES_CACHE', w.context));
  assert.equal((await cache.keys()).length, 60);
  const offline = worker('aikkeko.github.io', async () => { throw new Error('offline'); });
  let response;
  offline.handlers.fetch({ request: { url: 'https://aikkeko.github.io/new.png', method: 'GET', headers: new Headers() },
    respondWith: promise => { response = promise; }, waitUntil: () => {} });
  await assert.rejects(response, /offline/);
});
