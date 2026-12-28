'use strict';
// Run against an existing public/ directory. No Hexo process or live site needed.
const fs = require('node:fs');
const path = require('node:path');
const publicServer = require('./lib/public-server');
const cheerio = require('cheerio');
const { launchBrowser, delay } = require('./lib/browser-test');

const root = path.resolve(__dirname, '..');
const site = path.join(root, 'public');
const output = path.join(root, 'artifacts/visual-regression/review/performance.json');
const settings = {
  runs: 3, width: 390, height: 844, deviceScaleFactor: 1, cpuSlowdown: 4,
  latencyMs: 80, downloadMbps: 10, uploadMbps: 2,
  browser: 'Headless Chromium, GPU disabled, fresh profile and HTTP cache disabled per navigation',
  server: 'Loopback HTTP, uncompressed static files, external resources blocked, service worker bypassed',
  window: 'Before scrolling, at least 2500 ms from navigation and 750 ms after load',
  firstScreenBytes: 'Navigation and same-origin Resource Timing transferSize through the initial window, including prefetched lazy images and estimated headers',
  cls: 'Largest layout shift session before scroll, excluding recent input',
  scroll: '4 seconds of requestAnimationFrame-driven scrolling, 5000 CSS px down and back. Callback rate is a lab proxy, not physical display FPS.'
};

function longestChapterPost() {
  const manifest = path.join(root, '.content-backups/hexo/routes.json');
  const files = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')).posts.map(post => post.route)
    : fs.readdirSync(site).filter(name => name.endsWith('.html'));
  const articles = files.map(file => {
    const $ = cheerio.load(fs.readFileSync(path.join(site, file), 'utf8'));
    return { route: '/' + file, chapters: $('.post-toc a[href^="#"]').length,
      characters: $('.post-body').text().replace(/\s/g, '').length };
  });
  const longest = articles.filter(post => post.chapters > 1).sort((a, b) => b.characters - a.characters)[0];
  if (!longest) throw new Error('No built article with multiple chapters');
  return longest;
}

const server = publicServer(site, "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'");

// Install before HTML parsing so even the earliest paint or shift is recorded.
function collectVitals() {
  const vitals = window.sampleVitals = { cls: 0 };
  document.addEventListener('animationend', event => {
    if (event.target.matches('.opening-veil')) vitals.revealMs = Math.round(performance.now());
  }, true);
  let start = 0, last = 0, sum = 0;
  new PerformanceObserver(list => {
    for (const item of list.getEntries()) {
      vitals.lcpMs = item.startTime;
      vitals.lcpElement = item.element?.className || item.element?.tagName;
    }
  }).observe({ type: 'largest-contentful-paint', buffered: true });
  new PerformanceObserver(list => {
    for (const item of list.getEntries()) {
      if (item.hadRecentInput) continue;
      if (item.startTime - last >= 1000 || item.startTime - start >= 5000) {
        sum = 0;
        start = item.startTime;
      }
      last = item.startTime;
      sum += item.value;
      vitals.cls = Math.max(vitals.cls, sum);
    }
  }).observe({ type: 'layout-shift', buffered: true });
}

function initialScreen() {
  const [nav] = performance.getEntriesByType('navigation');
  if (!nav.loadEventEnd || performance.now() < Math.max(2500, nav.loadEventEnd + 750)) return null;
  const entries = [nav, ...performance.getEntriesByType('resource')].filter(e => e.name.startsWith(location.origin + '/'));
  const resources = entries.map(entry => ({ path: decodeURI(new URL(entry.name).pathname), bytes: entry.transferSize }));
  return { ...window.sampleVitals, fcpMs: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    firstScreenBytes: resources.reduce((total, item) => total + item.bytes, 0), resources,
    loadMs: Math.round(nav.loadEventEnd), measuredAtMs: Math.round(performance.now()), width: innerWidth, height: innerHeight };
}

function scrollSample() {
  const distance = Math.min(5000, document.documentElement.scrollHeight - innerHeight);
  const times = [];
  return new Promise(resolve => {
    function frame(time) {
      times.push(time);
      const elapsed = time - times[0];
      scrollTo({ top: distance * Math.max(0, 1 - Math.abs(elapsed / 2000 - 1)), behavior: 'instant' });
      if (elapsed < 4000) return requestAnimationFrame(frame);
      const gaps = times.slice(1).map((t, index) => t - times[index]).sort((a, b) => a - b);
      resolve({ scrollFps: Math.round(gaps.length * 10000 / elapsed) / 10,
        frameP95Ms: Math.round(gaps[Math.ceil(gaps.length * 0.95) - 1] * 10) / 10,
        gapsOver50Ms: gaps.filter(gap => gap > 50).length, distance, intervals: gaps.length });
    }
    requestAnimationFrame(frame);
  });
}

async function measure(base, page) {
  const browser = await launchBrowser();
  const { call, evaluate } = browser;
  try {
    settings.engine = (await call('Browser.getVersion')).product;
    await browser.viewport(settings.width, settings.height);
    await call('Emulation.setEmulatedMedia', { features: [] });
    await call('Emulation.setCPUThrottlingRate', { rate: settings.cpuSlowdown });
    await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['https://*'] });
    await call('Network.setCacheDisabled', { cacheDisabled: true });
    await call('Network.setBypassServiceWorker', { bypass: true });
    await call('Network.emulateNetworkConditions', { offline: false, latency: settings.latencyMs,
      downloadThroughput: settings.downloadMbps * 1e6 / 8, uploadThroughput: settings.uploadMbps * 1e6 / 8,
      connectionType: 'cellular4g' });
    await call('Page.addScriptToEvaluateOnNewDocument', { source: '(' + collectVitals + ')()' });
    await browser.navigate(base + encodeURI(page.route));
    let sample;
    for (let i = 0; i < 80 && !sample; i++) {
      await delay(125);
      sample = await evaluate('(' + initialScreen + ')()');
    }
    if (!sample?.fcpMs || !sample.lcpMs || !sample.firstScreenBytes ||
        sample.width !== settings.width || sample.height !== settings.height) {
      throw new Error('Incomplete performance sample for ' + page.route + ': ' + JSON.stringify(sample));
    }
    if (page.chapters) Object.assign(sample, await evaluate('(' + scrollSample + ')()'));
    if (browser.errors.length) throw new Error(browser.errors.join('\n'));
    return sample;
  } finally { await browser.close(); }
}

async function main() {
  const pages = [{ name: 'home', route: '/', samples: [] }, { name: 'post', ...longestChapterPost(), samples: [] }];
  const buildInfo = path.join(site, 'build-info.json');
  const build = fs.existsSync(buildInfo) ? JSON.parse(fs.readFileSync(buildInfo, 'utf8')) : null;
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    for (let run = 1; run <= settings.runs; run++) {
      for (const page of pages) {
        const sample = await measure(base, page);
        page.samples.push(sample);
        console.log(page.name, run, 'FCP', sample.fcpMs, 'LCP', sample.lcpMs, 'CLS', sample.cls,
          'bytes', sample.firstScreenBytes, 'scroll fps', sample.scrollFps ?? '-');
      }
    }
    for (const page of pages) {
      page.median = {};
      for (const key of ['fcpMs', 'lcpMs', 'revealMs', 'cls', 'firstScreenBytes', 'scrollFps', 'frameP95Ms']) {
        const values = page.samples.map(run => run[key]).sort((a, b) => a - b);
        if (values.every(Number.isFinite)) page.median[key] = values[Math.floor(values.length / 2)];
      }
    }
    if (build && JSON.parse(fs.readFileSync(buildInfo, 'utf8')).builtAt !== build.builtAt) {
      throw new Error('Build changed during sampling. Rerun against a stable public/ directory.');
    }
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, JSON.stringify({ measuredAt: new Date().toISOString(), build, settings, pages }, null, 2) + '\n');
    console.log('Saved', output);
  } finally { server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
