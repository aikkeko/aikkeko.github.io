'use strict';
// Run against the generated site with node tools/check-effects.js.
const assert = require('node:assert/strict');
const path = require('node:path');
const publicServer = require('./lib/public-server');
const { launchBrowser } = require('./lib/browser-test');

const server = publicServer(path.resolve(__dirname, '../public'),
  "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'");

// Freeze only the veil. Its progress must not depend on how long local
// navigation, font loading or starting the test browser takes.
function onNewDocument() {
  const veil = () => document.querySelector('.opening-veil');
  window.veilVisible = () => {
    const el = veil();
    return Boolean(el?.offsetWidth && el.offsetHeight && getComputedStyle(el).visibility === 'visible' &&
      Number(getComputedStyle(el).opacity) > 0);
  };
  window.frame = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))));
  window.checkMenuPattern = () => {
    const stage = document.querySelector('.hero-section');
    const menu = stage.querySelector('.title-menu');
    const art = stage.querySelector('.hero-art');
    if (getComputedStyle(art).objectFit !== 'cover') throw Error('Scene can stretch: ' + stage.dataset.scene);
    const pattern = getComputedStyle(menu, '::before');
    const mobile = matchMedia('(max-width: 768px)').matches;
    if (mobile) {
      if (pattern.content !== 'none' || getComputedStyle(menu).flexDirection !== 'row') {
        throw Error('Unexpected desktop pattern in mobile menu');
      }
    } else {
      const [scale, vertical = 'auto'] = pattern.backgroundSize.split(' ');
      const w = parseFloat(pattern.width), h = parseFloat(pattern.height);
      if (!pattern.backgroundImage.includes('/images/zato/menu') || pattern.pointerEvents !== 'none' ||
          !scale.endsWith('%') || Math.abs(parseFloat(scale) - 1280 / 278 * 100) > .01 ||
          vertical !== 'auto' || !(w > 0 && h > 0) || Math.abs(h - menu.clientHeight) > 1 ||
          Math.abs(w - Math.min(menu.clientWidth, h * 278 / 720)) > 1) {
        throw Error('Distorted menu pattern on ' + stage.dataset.scene + ' at ' + innerWidth);
      }
    }
    if (stage.dataset.scene === 'menu') {
      // The 1280x720 master also contains the old vertical divider at x=279.
      // Project the edge through object-fit:cover to check that it stays hidden.
      const box = art.getBoundingClientRect();
      const ratio = parseFloat(getComputedStyle(art).objectPosition) / 100;
      const renderedWidth = Math.max(box.width, box.height * 1280 / 720);
      const edge = box.left + ratio * (box.width - renderedWidth) + renderedWidth * 280 / 1280;
      const boundary = mobile ? stage.getBoundingClientRect().left : menu.getBoundingClientRect().right;
      if (!(edge <= boundary)) throw Error('Second divider visible at ' + innerWidth);
    }
    return JSON.stringify([menu.getBoundingClientRect(), pattern.width, pattern.height, pattern.backgroundSize]);
  };
  document.addEventListener('animationstart', event => {
    if (event.target !== veil()) return;
    const animation = event.target.getAnimations().find(a => a.effect.getKeyframes().some(key => key.opacity != null));
    if (!animation) return;
    window.veilAnimation = animation;
    animation.pause();
    // Rewinding into the delay would itself dispatch animationend backwards.
    animation.currentTime = animation.effect.getTiming().delay + 0.01;
  }, true);
}

async function checkOpening(browser) {
  const { evaluate } = browser;
  const result = await evaluate(`(() => {
    const motion = window.veilAnimation;
    if (!motion) return null;
    const el = motion.effect.target, rect = el.getBoundingClientRect();
    const { delay, duration, endTime } = motion.effect.getComputedTiming();
    const full = veilVisible() && rect.left <= 0 && rect.top <= 0 &&
      rect.right >= document.documentElement.clientWidth && rect.bottom >= document.documentElement.clientHeight;
    const sample = time => { motion.currentTime = time; return Number(getComputedStyle(el).opacity); };
    const opacity = [sample(delay), sample(delay + duration / 2), sample(endTime - 0.01)];
    motion.finish();
    return { full, endTime, opacity };
  })()`);
  assert.ok(result?.full, 'First home page must start with a full-screen veil');
  assert.ok(result.endTime <= 1600, 'Opening exceeds 1.6 seconds');
  const [start, middle, end] = result.opacity;
  assert.ok(start === 1 && middle > 0 && middle < 1 && end < 0.001, 'Expected a fade from opaque to transparent');
  await evaluate('frame()');
  assert.equal(await evaluate('veilVisible()'), false, 'Opening did not clear');
  console.log('PASS opening', result);
}

async function checkSkip(browser, action) {
  const { call, evaluate } = browser;
  assert.ok(await evaluate('Boolean(window.veilAnimation && veilVisible())'), 'Skip test needs a visible paused veil');
  if (action === 'Escape') {
    for (const type of ['keyDown', 'keyUp']) {
      await call('Input.dispatchKeyEvent', { type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
    }
  } else {
    await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 450, y: 400, deltaX: 0, deltaY: 180 });
  }
  const skipped = await evaluate(`(async () => {
    for (let i = 0; i < 15; i++) {
      await frame();
      if (!veilVisible() && ${action === 'Escape' ? 'true' : 'scrollY > 0'}) return true;
    }
    return false;
  })()`);
  assert.ok(skipped, action + ' did not skip the opening');
  console.log('PASS skip', action);
}

async function checkReading(browser, mode) {
  const { evaluate, call } = browser;
  const result = await evaluate(`(async () => {
    const section = document.querySelector('#posts-section');
    const link = document.querySelector('.title-menu .scroll-down');
    const delta = () => section.getBoundingClientRect().top - document.querySelector('.header').getBoundingClientRect().bottom;
    const distance = delta();
    const lengths = [history.length];
    link.click();
    lengths.push(history.length);
    const first = delta();
    const frames = new Set();
    const start = performance.now();
    while (performance.now() - start < 1600 && Math.abs(delta()) > 1) {
      await new Promise(requestAnimationFrame);
      if (delta() > 1 && delta() < distance - 1) frames.add(scrollY);
    }
    await frame();
    return { distance, first, end: delta(), lengths, hash: location.hash, steps: frames.size,
      focused: section.querySelector('h2') === document.activeElement };
  })()`);
  assert.equal(result.hash, '#posts-section');
  assert.ok(result.distance > 200 && result.focused && Math.abs(result.end) < 1, JSON.stringify(result));
  if (mode === 'reduce') {
    assert.ok(Math.abs(result.first) < 1 && !result.steps, 'Reduced motion should skip the transition');
  } else {
    assert.ok(result.first === result.distance && result.steps > 2, 'Start must scroll progressively: ' + JSON.stringify(result));
    assert.equal(result.lengths[1], result.lengths[0] + 1);
    const again = await evaluate(`(async () => {
      scrollTo({ top: 0, behavior: 'instant' });
      const deadline = performance.now() + 1200;
      document.querySelector('.scroll-down').click();
      while (scrollY < 50 && performance.now() < deadline) await frame();
      return { y: scrollY, length: history.length };
    })()`);
    assert.equal(again.length, result.lengths[1], 'Repeat clicks must not add history entries');
    assert.ok(again.y >= 50 && again.y < result.distance - 1, 'Second click skipped the transition');
    if (mode === 'touch') {
      await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 160 }] });
      await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    } else {
      await call('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 520, y: 220, deltaX: 0, deltaY: -60 });
    }
    await evaluate('new Promise(resolve => setTimeout(resolve, 750))');
    assert.ok(await evaluate('scrollY') < result.distance - 1, 'User input must interrupt the scroll');
    await evaluate('history.back()');
    for (let i = 0; i < 50 && await evaluate('!!location.hash'); i++) await evaluate('frame()');
    assert.ok(await evaluate('!location.hash && scrollY === 0'), 'Back should restore the opening view');
  }
  console.log('PASS start reading', mode, result.steps, 'intermediate positions');
}

async function checkHover(browser, mode) {
  const { call, evaluate } = browser;
  const move = (x, y) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, pointerType: 'mouse' });
  await move(1, 1);
  const point = await evaluate(`(async () => {
    const link = document.querySelector('.post-card-image:not(.portrait)') || document.querySelector('.post-card-image');
    const cover = link.querySelector('.post-card-cover'), card = link.closest('.post-card');
    const title = card.querySelector('.headline-main');
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    await cover.decode();
    await frame();
    window.cardState = async () => {
      await frame();
      const motions = link.getAnimations({ subtree: true }).filter(a => a.effect.getKeyframes().some(k => k.transform));
      const zoom = motions.find(a => a.effect.target === cover);
      await Promise.all(motions.map(a => a.finished));
      const box = link.getBoundingClientRect(), bounds = card.getBoundingClientRect();
      const matrix = el => new DOMMatrixReadOnly(getComputedStyle(el).transform === 'none' ? '' : getComputedStyle(el).transform);
      return { hovered: link.matches(':hover'), lift: matrix(link).m42, scale: matrix(cover).m11,
        titleLeft: title.getBoundingClientRect().left, height: bounds.height,
        cursor: getComputedStyle(title, '::before').opacity === '1' && getComputedStyle(title, '::before').display !== 'none',
        zoomMs: zoom?.effect.getTiming().duration || 0, filter: getComputedStyle(card).backdropFilter,
        inside: box.left >= bounds.left - 1 && box.right <= bounds.right + 1 &&
          box.top >= bounds.top - 1 && box.bottom <= bounds.bottom + 1 &&
          ['overflowX', 'overflowY'].every(key => ['hidden','clip'].includes(getComputedStyle(link)[key])) };
    };
    const rect = link.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
      fine: matchMedia('(pointer: fine)').matches, touch: matchMedia('(pointer: coarse)').matches, hover: matchMedia('(hover: hover)').matches };
  })()`);
  const rest = await evaluate('cardState()');
  if (mode === 'touch') {
    assert.ok(point.touch && !point.hover, 'Expected a coarse pointer without hover capability');
    await call('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: point.x, y: point.y }] });
  } else {
    await move(point.x, point.y);
  }
  const over = await evaluate('cardState()');
  assert.equal(over.titleLeft, rest.titleLeft, 'The menu cursor must not push the title sideways');
  assert.equal(over.height, rest.height, 'Hover must not move the next card');
  assert.equal(over.cursor, mode !== 'touch', 'Unexpected selection marker');
  if (mode === 'touch') {
    await call('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    // Touch browsers may synthesize a sticky :hover after a tap. Exercise
    // that path too, without activating the article link.
    await move(point.x, point.y);
    const synthetic = await evaluate('cardState()');
    assert.ok(synthetic.lift === rest.lift && synthetic.scale === rest.scale && !synthetic.zoomMs,
      'Touch viewport must suppress mouse emulation effects');
  } else assert.ok(over.hovered, 'Mouse did not reach the image');
  if (mode === 'desktop') {
    assert.ok(point.hover && point.fine, 'Desktop needs a mouse: ' + JSON.stringify(point));
    assert.match(rest.filter, /blur\(/, 'Missing glass backdrop');
    assert.ok(over.lift < rest.lift && over.scale > rest.scale && over.zoomMs > 0, 'Expected animated lift and zoom: ' + JSON.stringify({rest, over}));
  } else {
    assert.ok(over.lift === rest.lift && over.scale === rest.scale && !over.zoomMs, mode + ' must suppress hover motion');
  }
  assert.ok(rest.inside && over.inside, 'Image must stay clipped inside its card');
  await move(1, 1);
  const after = await evaluate('cardState()');
  assert.equal(after.cursor, false, 'Selection marker remained after pointer exit');
  assert.ok(after.lift === rest.lift && after.scale === rest.scale, 'Card did not settle after pointer exit');
  const category = await evaluate(`(async () => {
    const link = [...document.querySelectorAll('.post-card .post-category a')].at(-1);
    link.scrollIntoView({ block: 'center', behavior: 'instant' });
    await frame();
    const card = link.closest('.post-card');
    const title = card.querySelector('.post-card-title a');
    const date = card.querySelector('time').getBoundingClientRect();
    const rect = link.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    const x = rect.left + rect.width / 2;
    const gap = (date.right + rect.left) / 2;
    return { x, y, gap, categoryHit: document.elementFromPoint(x,y) === link,
      gapHit: document.elementFromPoint(gap,y)?.closest('a') === title,
      noSlash: getComputedStyle(link, '::before').content === 'none' };
  })()`);
  assert.ok(category.noSlash && category.categoryHit && category.gapHit, 'Category includes its separator: ' + JSON.stringify(category));
  if (mode !== 'touch') {
    for (const x of [category.gap, category.x]) {
      await move(x, category.y);
      await evaluate('frame()');
      assert.equal(await evaluate(`getComputedStyle(document.querySelector('.post-card:hover .headline-main'), '::before').opacity`),
        '1', 'Crossing the category should not clear the menu cursor');
    }
  }
  console.log('PASS', mode, { lift: over.lift, scale: over.scale, zoomMs: over.zoomMs, filter: over.filter });
}

async function checkScenes(browser) {
  const sequence = await browser.evaluate(String.raw`(async () => {
    const stage = document.querySelector('.hero-section');
    const next = stage.querySelector('.scene-switch');
    const scenes = [stage.dataset.scene];
    const initialPattern = checkMenuPattern();
    if (performance.getEntriesByType('resource').some(e => /\/(avenue|lamps|sunset|drift)\.webp$/.test(e.name)))
      throw Error('Optional scene fetched before selection');
    for (let i = 0; i < 6; i++) {
      next.click();
      for (let wait = 0; next.matches('[aria-busy]') && wait < 70; wait++) await frame();
      const key = stage.dataset.scene;
      await frame();
      if (checkMenuPattern() !== initialPattern) throw Error('Menu moved when switching to ' + key);
      const snow = stage.querySelectorAll('.rising-snow');
      const winter = ['menu', 'street', 'lamps', 'drift'].includes(key);
      if (snow.length !== Number(winter) || (winter && snow[0].dataset.scene !== key)) throw Error('Wrong snow for ' + key);
      const art = stage.querySelector('.hero-art');
      if (!art.naturalWidth || localStorage.getItem('aike-cover') !== key) throw Error('Missing scene ' + key);
      const landscape = !['menu','city'].includes(key);
      const background = getComputedStyle(document.querySelector('.container'), '::before').backgroundImage;
      if (landscape ? !background.includes(art.src) : !/\/zato\/yard(?:-960|-phone)?\.webp/.test(background)) throw Error('Wrong backdrop ' + key);
      const count = next.querySelector('.scene-index').textContent;
      if (count !== '0' + ((i + 1) % 6 + 1) + '/06') throw Error('Wrong scene number ' + count);
      scenes.push(key);
    }
    return scenes;
  })()`);
  assert.deepEqual(sequence, ['menu', 'street', 'city', 'lamps', 'sunset', 'drift', 'menu']);
  console.log('PASS scenes', sequence.join(' → '));
}

async function checkSnow(browser) {
  const result = await browser.evaluate(`(async () => {
    const canvas = document.querySelector('.hero-section .rising-snow');
    if (!canvas) throw Error('No homepage snow');
    const rect = canvas.getBoundingClientRect();
    const menu = document.querySelector('.title-menu').getBoundingClientRect();
    const clear = rect.left >= menu.right - 1 || rect.bottom <= menu.top + 1;
    const ctx = canvas.getContext('2d');
    // Sample actual flake centres in two frames. Ignore wraparound at the top.
    const original = ctx.fillRect;
    const samples = [];
    ctx.fillRect = function (x, y, w, h) {
      if (w > h) samples.push(y + h / 2);
      original.call(this, x, y, w, h);
    };
    const deadline = performance.now() + 2000;
    let first;
    while (performance.now() < deadline) {
      await new Promise(requestAnimationFrame);
      if (!samples.length) continue;
      if (first) break;
      first = samples.splice(0);
    }
    ctx.fillRect = original;
    const upward = first?.filter((y, i) => samples[i] < y).length;
    const control = document.querySelector('.snow-toggle');
    control.click();
    const off = !document.querySelector('.rising-snow') && localStorage.getItem('aike-snow') === 'off';
    control.click();
    await frame();
    return { clear, upward, count: first?.length, off,
      restored: document.querySelectorAll('.rising-snow').length === 1,
      decorative: canvas.getAttribute('aria-hidden') === 'true',
      transparent: getComputedStyle(document.querySelector('.rising-snow')).pointerEvents === 'none' };
  })()`);
  assert.ok(result.clear && result.off && result.restored && result.decorative && result.transparent, JSON.stringify(result));
  assert.ok(result.count > 10 && result.upward >= result.count * .85, 'Expected rising flakes: ' + JSON.stringify(result));
  console.log('PASS rising snow and toggle', result.upward, '/', result.count);
}

async function checkSnowNavigation(browser) {
  await browser.evaluate(`(async () => {
    const snow = () => document.querySelector('.rising-snow');
    const toggle = document.querySelector('.snow-toggle');
    const home = '.hero-section[data-snow="hero"]';
    const strip = '.page-identity-hero[data-snow="strip"]';
    const brand = () => JSON.stringify(document.querySelector('header .brand').getBoundingClientRect());
    const initialBrand = brand();
    const initialMenu = checkMenuPattern();
    async function until(ready, reason) {
      const deadline = performance.now() + 3500;
      do {
        await frame();
        if (ready()) return;
      } while (performance.now() < deadline);
      throw Error(reason + ' at ' + location.pathname);
    }
    function checkLayer(host, scene) {
      const canvas = snow();
      if (document.querySelectorAll('.rising-snow').length !== 1 ||
          canvas.parentElement !== host || canvas.dataset.scene !== scene ||
          !canvas.clientWidth || !canvas.clientHeight || toggle.hidden ||
          toggle.getAttribute('aria-pressed') !== 'true' ||
          canvas.getAttribute('aria-hidden') !== 'true' || getComputedStyle(canvas).pointerEvents !== 'none') {
        throw Error('Expected one decorative ' + scene + ' layer at ' + location.pathname);
      }
      for (const link of host.querySelectorAll('a[href], button')) {
        const rect = link.getBoundingClientRect();
        if (!link.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2))) {
          throw Error('Header control obscured at ' + location.pathname);
        }
      }
    }
    async function visit(selector, target = strip, scene = 'strip') {
      const link = document.querySelector(selector);
      if (!link) throw Error('Missing link ' + selector + ' at ' + location.pathname);
      const previous = document.querySelector('main');
      const oldLayer = snow();
      link.click();
      await until(() => !previous.isConnected && location.pathname === link.pathname &&
        document.querySelector(target) && (!scene || snow()), 'Failed to reach ' + link.pathname);
      if (oldLayer?.isConnected || !toggle.isConnected) throw Error('Stale snow state after ' + selector);
      if (brand() !== initialBrand) throw Error('Header shifted at ' + location.pathname);
      if (target === home && initialMenu !== checkMenuPattern()) throw Error('Menu shifted after returning home');
      if (scene) checkLayer(document.querySelector(target), scene);
      else if (snow() || !toggle.hidden || document.querySelector('main [data-snow]')) {
        throw Error('Snow should be absent on a plain list');
      }
    }
    await visit('.title-menu a[href="/archives/"]');
    await visit('#navigation a[href="/categories/"]');
    await visit('.category-list-link');
    await visit('#navigation a[href="/tags/"]');
    await visit('.tag-list-link');
    await visit('#navigation a[href="/media/"]');
    await visit('#navigation a[href="/about/"]');
    await visit('.footer-row a[href="/resources/"]');
    await visit('header .brand', home, 'menu');
    await visit('#posts-section .pagination a.next', '#posts-section .section-heading h1', null);
    await visit('#posts-section .pagination a.prev', home, 'menu');
    const modal = document.querySelector('.search-pop-overlay');
    document.querySelector('.popup-trigger').click();
    await until(() => modal.open && !snow(), 'Snow continued behind search');
    if (initialMenu !== checkMenuPattern() || initialBrand !== brand()) throw Error('Search shifted the cover');
    modal.querySelector('.popup-btn-close').click();
    await until(() => !modal.open && snow(), 'Snow did not return after closing search');
    if (initialMenu !== checkMenuPattern()) throw Error('Cover shifted after closing search');
    checkLayer(document.querySelector(home), 'menu');
    return true;
  })()`);
  assert.deepEqual(browser.errors, []);
  console.log('PASS snow across section headers, detail links, plain lists, home and modal close');
}

async function main() {
  const browser = await launchBrowser({ desktopDisplay: true });
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    await browser.call('Network.enable');
    await browser.call('Network.setBlockedURLs', { urls: ['https://*'] });
    await browser.call('Page.addScriptToEvaluateOnNewDocument', { source: '(' + onNewDocument + ')()' });
    const open = async (route = '/', motion = 'no-preference') => {
      await browser.call('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: motion }] });
      await browser.navigate(base + route);
      assert.deepEqual(browser.errors, []);
      assert.ok(await browser.evaluate('Boolean(document.querySelector(".post-card"))'), 'Missing cards at ' + route);
    };
    await browser.viewport(1440, 900);
    await open();
    await checkOpening(browser);
    await checkSnow(browser);
    await checkScenes(browser);
    for (const [width, height] of [[1785, 902], [2200, 740], [769, 1024], [768, 650], [1440, 900]]) {
      await browser.viewport(width, height);
      await browser.evaluate('frame().then(() => { checkMenuPattern(); return true; })');
    }
    console.log('PASS menu pattern at wide and tablet sizes');
    await checkSnowNavigation(browser);
    await checkReading(browser, 'desktop');
    await checkHover(browser, 'desktop');
    for (const action of ['Escape', 'wheel']) {
      await open('/?skip=' + action);
      await checkSkip(browser, action);
    }
    await open('/page/2/');
    assert.equal(await browser.evaluate('!!document.querySelector(".opening-veil") || !!window.veilAnimation'), false, 'Unexpected opening on page 2');
    console.log('PASS page 2 without opening');
    // Use a cross-document visit. Changing just the fragment on the same
    // document would retain the preceding test's saved animation handle.
    await open('/#posts-section');
    assert.equal(await browser.evaluate('veilVisible() || !!window.veilAnimation'), false, 'Anchor navigation must skip the opening');
    assert.equal(await browser.evaluate('!!document.querySelector(".rising-snow")'), false, 'Offscreen snow must stop');
    console.log('PASS direct anchor without opening');
    await open('/?motion=reduce', 'reduce');
    assert.equal(await browser.evaluate('veilVisible() || !!window.veilAnimation'), false, 'Opening must respect reduced motion');
    assert.equal(await browser.evaluate('!!document.querySelector(".rising-snow")'), false, 'Snow must respect reduced motion');
    await checkReading(browser, 'reduce');
    await checkHover(browser, 'reduce');
    await browser.viewport(390, 844);
    await open('/?motion=touch');
    await checkSnow(browser);
    await checkScenes(browser);
    await checkReading(browser, 'touch');
    await open('/page/2/');
    await checkHover(browser, 'touch');
  } finally {
    server.close();
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
