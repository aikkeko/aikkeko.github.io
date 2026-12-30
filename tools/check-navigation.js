'use strict';
// Run against public/ after a build. No real audio or external embeds.
const assert = require('node:assert/strict');
const path = require('node:path');
const publicServer = require('./lib/public-server');
const { launchBrowser, delay } = require('./lib/browser-test');

function installProbe(origin) {
  if (window !== top || location.origin !== origin) return;
  const counts = { contexts: 0, fetches: 0, starts: 0, stops: 0 };
  class FakeContext extends EventTarget {
    constructor() {
      super();
      counts.contexts++;
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
    }
    async decodeAudioData(bytes) {
      if (bytes.byteLength !== 1) throw new Error('Unexpected audio fixture');
      return { duration: 60 };
    }
    createGain() {
      return { gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} };
    }
    createBufferSource() {
      return {
        connect() {}, disconnect() {},
        start() { counts.starts++; },
        stop() { counts.stops++; }
      };
    }
  }
  const request = window.fetch.bind(window);
  async function fakeFetch(input, options) {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.pathname.includes('/audio/')) {
      counts.fetches++;
      return Response.json({ base64: 'AA==' });
    }
    if (/\.mp3$/i.test(url.pathname)) throw new Error('Unexpected media request');
    return request(input, options);
  }
  Object.defineProperties(window, {
    AudioContext: { value: FakeContext },
    webkitAudioContext: { value: FakeContext },
    fetch: { value: fakeFetch }
  });
  if (window.AudioContext !== FakeContext || window.webkitAudioContext !== FakeContext ||
      window.fetch !== fakeFetch) throw new Error('Audio isolation failed');
  window.navigationProbe = { counts, token: crypto.randomUUID() };
  localStorage.removeItem('aike-music-muted');
}

async function check(browser, base) {
  const { call, evaluate } = browser;
  // browser-test.js also keeps /audio/ and MP3 blocked at the network layer.
  await call('Network.setBlockedURLs', { urls: ['https://*'] });
  await call('Page.addScriptToEvaluateOnNewDocument', {
    source: '(' + installProbe + ')(' + JSON.stringify(base) + ')'
  });
  await call('Page.bringToFront');
  await browser.viewport(1440, 900);
  await browser.navigate(base + '/');
  const token = await evaluate('window.navigationProbe?.token');
  assert.ok(token, 'Fake audio context was not installed');
  let paused = false;

  async function verify(url, marker) {
    const ready = `location.href === ${JSON.stringify(url)} &&
      document.querySelector(${JSON.stringify(marker)}) !== null &&
      !window.navigationProbe.previous?.isConnected &&
      document.querySelector('.music-toggle')?.getAttribute('aria-pressed') === '${!paused}'`;
    for (let i = 0; i < 100 && !await evaluate(ready); i++) await delay(50);
    await evaluate('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))');
    const state = await evaluate(`({
      ready: ${ready}, url: location.href, title: document.title,
      token: window.navigationProbe?.token, counts: window.navigationProbe?.counts,
      muted: localStorage.getItem('aike-music-muted')
    })`);
    assert.deepEqual(browser.errors, []);
    assert.equal(state.token, token, 'Navigation replaced the original window at ' + url);
    assert.ok(state.ready, 'Expected ' + marker + ' at ' + url + ', got ' + JSON.stringify(state));
    assert.deepEqual(state.counts, { contexts: 1, fetches: 1, starts: 1, stops: Number(paused) }, url);
    assert.equal(state.muted, paused ? '1' : null);
  }

  // Trusted input is required by the player. Hit a real text rect for multiline links.
  async function click(selector) {
    const point = await evaluate(`(async () => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('Missing control: ' + ${JSON.stringify(selector)});
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const point = [...el.getClientRects()].map(rect => ({
        x: rect.left + rect.width / 2, y: rect.top + rect.height / 2
      })).find(({ x, y }) => el.contains(document.elementFromPoint(x, y)));
      if (!point) throw new Error('Obscured control: ' + el.outerHTML);
      if (el.href && el.origin !== location.origin) throw new Error('External link: ' + el.href);
      if (el.href) window.navigationProbe.previous = document.querySelector('main h1');
      return { ...point, href: el.href, rel: el.rel };
    })()`);
    const { x, y } = point;
    for (const type of ['mousePressed', 'mouseReleased']) {
      await call('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: 1 });
    }
    return point;
  }

  async function follow(selector, marker, expected) {
    const link = await click(selector);
    if (expected) assert.equal(link.href, expected);
    await verify(link.href, marker);
    return link;
  }
  async function verifyViewer() {
    const assertImageRatio = async () => {
      assert.ok(await evaluate(`(async () => {
        const img = document.querySelector('.illustration-frame img');
        await img.decode();
        const { width, height } = img.getBoundingClientRect();
        return height > 0 && Math.abs(width * img.naturalHeight / img.naturalWidth - height) < 1;
      })()`), 'Image stretched while switching or zooming');
    };
    const ready = "document.documentElement.classList.contains('viewer-ready')";
    for (let i = 0; i < 80 && !await evaluate(ready); i++) await delay(50);
    assert.ok(await evaluate(ready));
    assert.equal(await evaluate("document.querySelectorAll('style#page-font').length"), 1);
    const start = await evaluate(`(() => {
      const link = document.querySelector('.cover-link[data-zoom]');
      link.focus({ preventScroll: true });
      link.scrollIntoView({block: 'center', behavior: 'instant'});
      const state = { y: scrollY, href: location.href, width: document.querySelector('.content-wrap').clientWidth };
      link.click();
      return state;
    })()`);
    assert.ok(await evaluate("!!document.querySelector('dialog.illustrations[open]')"));
    assert.equal(await evaluate("document.querySelector('.content-wrap').clientWidth"), start.width);
    await assertImageRatio();
    await click('.illustration-bar [aria-pressed]');
    await assertImageRatio();
    assert.ok(await evaluate(`(() => {
      const frame = document.querySelector('.illustration-frame.is-zoomed');
      return frame && frame.scrollWidth > frame.clientWidth;
    })()`));
    if (await evaluate("document.querySelectorAll('a[data-zoom]').length > 1")) {
      await click('.illustration-bar [data-step="1"]');
      await assertImageRatio();
      assert.ok(await evaluate(`!document.querySelector('.illustration-frame.is-zoomed') &&
        document.querySelector('.illustration-frame img').src === document.querySelectorAll('a[data-zoom]')[1].href`));
    }
    for (const type of ['keyDown', 'keyUp']) {
      await call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
    for (let i = 0; i < 40 && await evaluate("!!document.querySelector('dialog.illustrations')"); i++) await delay(25);
    assert.ok(await evaluate("!document.querySelector('dialog.illustrations') && document.activeElement.matches('.cover-link')"));
    assert.deepEqual(await evaluate("({y:scrollY, href:location.href, width:document.querySelector('.content-wrap').clientWidth})"), start);
  }
  async function verifyEmbeds() {
    // Local fixture only. The host marker lets the theme recognize a supported player.
    const ratios = await evaluate(`(() => {
      const root = document.querySelector('.post-body');
      const frames = [[210, 90], [144, 108], [0, 0]].map(([w, h]) => {
        const frame = document.createElement('iframe');
        frame.src = 'about:blank#player.vimeo.com';
        frame.width = w;
        frame.height = h;
        root.appendChild(frame);
        return frame;
      });
      NexT.utils.registerVideoIframe();
      return frames.map(frame => {
        const {width, height} = frame.getBoundingClientRect();
        frame.closest('.video-container').remove();
        return Math.round(width / height * 100);
      });
    })()`);
    assert.deepEqual(ratios, [233, 133, 178]);
  }
  const home = '.hero-section #cover-title';
  const second = '#posts-section .section-heading h1';
  const article = '.post-detail .post-banner-title';
  const first = base + '/';
  await verify(first, home);
  await follow('.pagination a.next', second, base + '/page/2/');
  await follow('.pagination a.prev', home, first);
  const post = await follow('.post-card-title a', article);
  await verifyViewer();
  await verifyEmbeds();
  const sibling = await follow('.post-nav a[rel]', article);
  assert.notEqual(post.href, sibling.href);
  const opposite = sibling.rel === 'prev' ? 'next' : 'prev';
  await follow('.post-nav a[rel="' + opposite + '"]', article, post.href);
  for (const [action, url] of [['back', sibling.href], ['forward', post.href]]) {
    await evaluate(`window.navigationProbe.previous = document.querySelector('.post-banner-title'); history.${action}()`);
    await verify(url, article);
  }
  await follow('#navigation a[href="/archives/"]', '.archive .archive-hero', base + '/archives/');
  await follow('.archive-month', '.period-year');
  await follow('.period-year', '.archive .period-links');
  const media = '[data-media-archive][data-ready="true"]';
  await follow('#navigation a[href="/media/"]', media, base + '/media/');
  assert.equal(await evaluate("document.querySelectorAll('style#page-font').length"), 0);
  await browser.viewport(390, 844);
  await follow('header .brand', home, first);
  await follow('.pagination a.next', second, base + '/page/2/');
  await follow('.post-card-title a', article);
  await verifyViewer();
  await click('.site-nav-toggle button');
  await follow('#navigation a[href="/media/"]', media, base + '/media/');
  await click('.music-toggle');
  paused = true;
  await verify(base + '/media/', media);
  await follow('header .brand', home, first);
  await follow('.pagination a.next', second, base + '/page/2/');
  console.log('PASS desktop/mobile navigation, history and pause with a single simulated audio start.');
}

async function main() {
  const server = publicServer(path.resolve(__dirname, '../public'),
    "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'none'; frame-src 'none'");
  const browser = await launchBrowser();
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    await check(browser, 'http://127.0.0.1:' + server.address().port);
  } finally {
    server.close();
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
