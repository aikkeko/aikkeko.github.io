'use strict';
// No browser or server. The only file read is the JavaScript being tested.
// The sandbox has no network, media, navigation or filesystem implementation.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const player = new vm.Script(fs.readFileSync(path.resolve(__dirname, '../source/js/reading-audio.js'), 'utf8'),
  { filename: 'reading-audio.js' });
const settled = () => new Promise(resolve => setImmediate(resolve));
const resource = 'http://localhost/audio/reading.json?v=123';
const muted = 'aike-music-muted';
const fakeBytes = [0, 1, 128, 255]; // Deliberately not a media file.

function element(...selectors) {
  const listeners = new Map(), attributes = new Map();
  return {
    textContent: '', dataset: {}, hidden: false, disabled: false,
    setAttribute(name, value) { attributes.set(name, String(value)); },
    getAttribute(name) { return attributes.get(name) ?? null; },
    hasAttribute(name) { return attributes.has(name); },
    removeAttribute(name) { attributes.delete(name); },
    matches(query) { return query.split(',').some(name => selectors.includes(name.trim())); },
    closest(query) { return this.matches(query) ? this : this.parentElement?.closest(query) || null; },
    contains(node) { return node === this || !!node?.parentElement && this.contains(node.parentElement); },
    addEventListener(name, callback, options) {
      if (!listeners.has(name)) listeners.set(name, new Map());
      listeners.get(name).set(callback, options);
    },
    removeEventListener(name, callback) { listeners.get(name)?.delete(callback); },
    emit(type, details = {}) {
      const event = { type, target: this, currentTarget: this, isTrusted: false, ...details };
      for (const [callback, options] of listeners.get(type) || []) {
        if (options?.signal?.aborted) continue;
        if (options?.once) this.removeEventListener(type, callback);
        callback.call(this, event);
      }
    }
  };
}

function setup(t, { state = 'running', ready = 'complete', storage = new Map(), wait, fail, hidden = false, blocked = false } = {}) {
  const log = { contexts: 0, resumes: 0, requests: [], forbidden: [], decodes: [], starts: [],
    gains: [], ramps: [], time: 0 };
  t.after(() => {
    assert.deepEqual(log.forbidden, [], 'No external player, navigation, object URL or download');
    for (const url of log.requests) {
      assert.doesNotMatch(url, /\.mp3/i);
      assert.equal(url, resource, 'Only the versioned same-origin JSON is allowed');
    }
  });
  function forbidden(kind) {
    log.forbidden.push(kind);
    throw new Error('Unexpected browser API: ' + kind);
  }
  class LocalURL extends URL {
    static createObjectURL() { forbidden('object URL'); }
  }
  const button = element('button', '.music-toggle'), label = element('.music-label');
  const start = element('a', 'a[href]', '.title-menu .scroll-down', '.scroll-down');
  const media = element('button', '.media-player-launch'), status = element('#music-status');
  const paragraph = element('p'), link = element('a', 'a[href]'), input = element('input');
  link.origin = 'https://external.invalid';
  const internal = Object.assign(element('a', 'a[href]'), { origin: 'http://localhost', pathname: '/page/2/' });
  const scene = element('button', '.scene-switch');
  const other = element('button');
  label.parentElement = button;
  button.hidden = true;
  button.setAttribute('aria-pressed', 'false');
  button.querySelector = selector => selector === '.music-label' ? label : null;
  const document = Object.assign(element(), {
    currentScript: { src: 'http://localhost/js/reading-audio.js?v=123' },
    readyState: ready, hidden, visibilityState: hidden ? 'hidden' : 'visible',
    getElementById: id => id === 'music-status' ? status : null,
    querySelector: selector => ({ '.music-toggle': button, '.music-label': label, '#music-status': status,
      '.title-menu .scroll-down': start, '.media-player-launch': media })[selector] || null,
    createElement: tag => forbidden('createElement(' + tag + ')')
  });
  class AudioContext {
    constructor() {
      log.contexts++;
      if (blocked && log.contexts === 1) throw Object.assign(new Error('Blocked'), { name: 'NotAllowedError' });
      Object.assign(this, element());
      log.context = this;
      this.state = state;
      this.destination = {};
    }
    get currentTime() { return log.time; }
    async resume() { log.resumes++; this.state = 'running'; }
    async close() { this.state = 'closed'; }
    async suspend() { this.state = 'suspended'; }
    async decodeAudioData(bytes) {
      log.decodes.push([...new Uint8Array(bytes)]);
      return { duration: 120 };
    }
    createGain() {
      return { connect: node => node, disconnect() {}, gain: {
        cancelScheduledValues() {},
        setValueAtTime(value, time) { log.gains.push({ value, time }); return this; },
        linearRampToValueAtTime(value, time) { log.ramps.push({ value, time }); return this; }
      } };
    }
    createBufferSource() {
      const context = this;
      return {
        connect: node => node, disconnect() {},
        start(when, offset = 0) {
          assert.equal(context.state, 'running');
          assert.ok(this.buffer && this.loop);
          assert.equal(when, 0);
          log.starts.push({ node: this, offset });
        },
        stop() { this.stopped = true; }
      };
    }
  }
  const window = Object.assign(element(), {
    document, URL: LocalURL, AudioContext, AbortController,
    Audio: function() { forbidden('Audio'); },
    open: () => forbidden('window.open'),
    atob: value => Buffer.from(value, 'base64').toString('latin1'),
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    },
    async fetch(url) {
      log.requests.push(String(url));
      if (wait) await wait;
      if (fail) throw new Error('Simulated failure');
      return { ok: true, status: 200, json: async () => ({ base64: Buffer.from(fakeBytes).toString('base64') }) };
    }
  });
  window.window = window;
  player.runInNewContext(window);
  // Deferred callbacks must retain the script's own URL and release query.
  document.currentScript = null;
  function click(target = button, isTrusted = true) {
    let stopped = false;
    const event = { target, isTrusted, button: 0, preventDefault() {}, stopPropagation() { stopped = true; } };
    for (const node of [target, target.parentElement, document, window]) {
      if (!stopped) node?.emit('click', event);
    }
  }
  function visibility(hidden) {
    document.hidden = hidden;
    document.visibilityState = hidden ? 'hidden' : 'visible';
    document.emit('visibilitychange');
  }
  return { button, label, start, media, paragraph, link, internal, scene, input, other, status, log,
    window, document, click, visibility, storage };
}

test('running context plays one JSON buffer at low volume with a six-second fade', async t => {
  const { log, button, label, status, click, paragraph } = setup(t);
  await settled();
  assert.equal(log.contexts, 1);
  assert.deepEqual(log.requests, [resource]);
  assert.deepEqual(log.decodes, [fakeBytes]);
  assert.equal(log.starts[0].offset, 0);
  assert.equal(log.gains[0].value, 0);
  assert.ok(Math.abs(log.ramps[0].value - 0.08) < 0.001);
  assert.ok(Math.abs(log.ramps[0].time - log.gains[0].time - 6) < 0.1);
  assert.equal(button.hidden, false);
  assert.equal(button.getAttribute('aria-pressed'), 'true');
  assert.match(button.getAttribute('aria-label'), /暂停/);
  assert.match(button.title, /暂停/);
  assert.equal(label.textContent, '暂停');
  assert.ok(status.textContent);
  click(paragraph);
  await settled();
  assert.equal(log.starts.length, 1);
});

test('while the document is loading, autoplay waits for window.load', async t => {
  const { log, document, window } = setup(t, { ready: 'loading' });
  document.emit('DOMContentLoaded');
  await settled();
  assert.equal(log.contexts, 0);
  assert.equal(log.requests.length, 0);
  document.readyState = 'complete';
  window.emit('load');
  await settled();
  assert.deepEqual(log.requests, [resource]);
  assert.equal(log.starts.length, 1);
});

test('a delayed running state can start autoplay but never override a pause', async t => {
  const { log, click } = setup(t, { state: 'suspended' });
  log.context.state = 'running';
  log.context.emit('statechange');
  await settled();
  assert.equal(log.starts.length, 1);
  click();
  log.context.emit('statechange');
  await settled();
  assert.equal(log.starts.length, 1);
  assert.ok(log.starts[0].node.stopped);
});

test('a new background tab waits for first visibility and respects mute and load order', async t => {
  const page = setup(t, { hidden: true });
  await settled();
  assert.equal(page.log.contexts, 0);
  page.visibility(false);
  await settled();
  assert.equal(page.log.starts.length, 1);
  page.visibility(true);
  page.visibility(false);
  await settled();
  assert.equal(page.log.starts.length, 1);
  assert.equal(page.log.starts[0].node.stopped, true);

  const mutedTab = setup(t, { hidden: true, storage: new Map([[muted, '1']]) });
  mutedTab.visibility(false);
  mutedTab.click(mutedTab.internal);
  assert.equal(mutedTab.log.contexts, 0);

  const loading = setup(t, { hidden: true, ready: 'loading' });
  loading.visibility(false);
  assert.equal(loading.log.contexts, 0);
  loading.document.readyState = 'complete';
  loading.window.emit('load');
  await settled();
  assert.equal(loading.log.starts.length, 1);
});

test('if creating an audio context needs activation, wait for a reading gesture', async t => {
  const page = setup(t, { blocked: true });
  await settled();
  assert.equal(page.log.requests.length, 0);
  page.click(page.paragraph);
  await settled();
  assert.equal(page.log.starts.length, 1);
});

test('trusted reading keys can unlock sound, typing and shortcuts cannot', async t => {
  const { log, document, paragraph, input, button, click } = setup(t, { state: 'suspended' });
  const key = (target, details = {}) => document.emit('keydown', { target, isTrusted: true, key: 'PageDown', ...details });
  key(input);
  key(button, { key: ' ' });
  for (const details of [{ isTrusted: false }, { key: 'Tab' }, { key: 'Escape' }, { ctrlKey: true },
    { repeat: true }, { isComposing: true }, { defaultPrevented: true }]) key(paragraph, details);
  assert.equal(log.resumes, 0);
  key(paragraph);
  click(paragraph);
  await settled();
  assert.equal(log.resumes, 1);
  assert.deepEqual(log.requests, [resource]);
  assert.equal(log.starts.length, 1);
  click();
  key(paragraph);
  await settled();
  assert.equal(log.starts.length, 1);
});

test('new tabs, modified clicks, downloads and image links do not enable sound', async t => {
  const { log, document, internal, click } = setup(t, { state: 'suspended' });
  for (const details of [{ button: 1 }, { ctrlKey: true }, { shiftKey: true }, { defaultPrevented: true }]) {
    document.emit('click', { target: internal, isTrusted: true, button: 0, ...details });
  }
  internal.target = '_blank';
  click(internal);
  internal.target = '';
  internal.setAttribute('download', '');
  click(internal);
  internal.removeAttribute('download');
  internal.pathname = '/images/cover.webp';
  click(internal);
  await settled();
  assert.equal(log.resumes, 0);
  assert.equal(log.requests.length, 0);
});

for (const trigger of ['paragraph', 'start', 'button', 'internal', 'scene']) {
  test('suspended audio needs a trusted ' + trigger + ' click and starts only once', async t => {
    const page = setup(t, { state: 'suspended' });
    const { log, click, link, input, other, button, paragraph, start } = page;
    await settled();
    assert.equal(log.contexts, 1);
    for (const target of [button, paragraph, start]) click(target, false);
    for (const target of [link, input, other]) click(target);
    await settled();
    assert.equal(log.resumes, 0);
    assert.equal(log.requests.length, 0);
    assert.equal(log.starts.length, 0);
    click(page[trigger]);
    await settled();
    assert.equal(log.resumes, 1);
    assert.equal(button.getAttribute('aria-pressed'), 'true');
    click(paragraph);
    click(start);
    await settled();
    assert.equal(log.starts.length, 1);
    assert.deepEqual(log.requests, [resource]);
  });
}

test('explicit pause persists across pages until a trusted button click clears mute', async t => {
  const first = setup(t);
  await settled();
  first.click();
  await settled();
  assert.equal(first.log.starts[0].node.stopped, true);
  assert.equal(first.storage.get(muted), '1');
  assert.equal(first.log.starts.length, 1, 'Bubbling must not restart the source');

  const next = setup(t, { storage: first.storage });
  next.click(next.start);
  next.click(next.paragraph);
  next.click(next.button, false);
  await settled();
  assert.equal(next.log.requests.length, 0);
  assert.equal(next.log.starts.length, 0);
  next.click();
  await settled();
  assert.equal(next.storage.has(muted), false);
  assert.equal(next.log.starts.length, 1);
  assert.equal(next.log.starts[0].offset, 0);
});

for (const reason of ['button', 'visibilitychange', 'pagehide', 'media']) {
  test(reason + ' stops immediately and only a new button click resumes in this page', async t => {
    const page = setup(t);
    const { click, log, button, window, visibility, storage } = page;
    await settled();
    log.time = 12.5;
    if (reason === 'button') click();
    if (reason === 'visibilitychange') visibility(true);
    if (reason === 'pagehide') window.emit('pagehide');
    if (reason === 'media') click(page.media);
    assert.equal(log.starts[0].node.stopped, true);
    assert.equal(button.getAttribute('aria-pressed'), 'false');
    assert.equal(storage.get(muted), reason === 'button' ? '1' : undefined);
    log.time = 24;
    visibility(false);
    window.emit('pageshow', { persisted: true });
    click(page.start);
    click(page.paragraph);
    click(button, false);
    await settled();
    assert.equal(log.starts.length, 1);
    click();
    await settled();
    assert.equal(log.starts.length, 2);
    assert.equal(log.starts[1].offset, 12.5);
    assert.equal(log.requests.length, 1);
    assert.equal(log.decodes.length, 1);
  });
}

test('cancelling a pending request prevents playback after it completes', async t => {
  let finish;
  const wait = new Promise(resolve => { finish = resolve; });
  const { log, click, button, paragraph } = setup(t, { wait });
  await settled();
  assert.equal(log.requests.length, 1);
  click();
  finish();
  await settled();
  click(paragraph);
  await settled();
  assert.equal(log.starts.length, 0);
  assert.equal(button.getAttribute('aria-pressed'), 'false');
});

test('failure cannot trigger background retries on load, visibility or reading clicks', async t => {
  const { log, button, status, click, start, paragraph, visibility, window } = setup(t, { fail: true });
  await settled();
  assert.equal(button.getAttribute('aria-pressed'), 'false');
  assert.match(status.textContent, /失败|重试|无法/);
  visibility(true);
  visibility(false);
  window.emit('pageshow', { persisted: true });
  click(start);
  click(paragraph);
  await settled();
  assert.deepEqual(log.requests, [resource]);
  assert.equal(log.starts.length, 0);
});
