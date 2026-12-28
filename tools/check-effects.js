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

async function checkHover(browser, mode) {
  const { call, evaluate } = browser;
  const move = (x, y) => call('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y, pointerType: 'mouse' });
  await move(1, 1);
  const point = await evaluate(`(async () => {
    const link = document.querySelector('.post-card-image:not(.portrait)') || document.querySelector('.post-card-image');
    const cover = link.querySelector('.post-card-cover'), card = link.closest('.post-card');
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
  assert.ok(after.lift === rest.lift && after.scale === rest.scale, 'Card did not settle after pointer exit');
  console.log('PASS', mode, { lift: over.lift, scale: over.scale, zoomMs: over.zoomMs, filter: over.filter });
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
    console.log('PASS direct anchor without opening');
    await open('/?motion=reduce', 'reduce');
    assert.equal(await browser.evaluate('veilVisible() || !!window.veilAnimation'), false, 'Opening must respect reduced motion');
    await checkHover(browser, 'reduce');
    await browser.viewport(390, 844);
    await open('/page/2/');
    await checkHover(browser, 'touch');
  } finally {
    server.close();
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
