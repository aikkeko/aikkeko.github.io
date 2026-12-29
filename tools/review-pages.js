'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { launchBrowser, delay } = require('./lib/browser-test');
const publicServer = require('./lib/public-server');
const root = path.resolve(__dirname, '..');
const site = path.join(root, 'public');
const narrow = process.argv.includes('--narrow');
const dir = path.join(root, 'artifacts/visual-regression/review', narrow ? 'narrow' : process.argv.includes('--first') ? 'first' : 'final');
const pages = fs.readdirSync(site, {recursive: true}).filter(name => name.endsWith('.html'))
  .map(name => name.replaceAll('\\', '/')).sort((a,b) => a === 'index.html' ? -1 : b === 'index.html' ? 1 : a.localeCompare(b, 'zh-CN'));

function inspect() {
  const $ = selector => document.querySelector(selector);
  const all = selector => [...document.querySelectorAll(selector)];
  const visible = el => el.offsetHeight && el.offsetWidth && getComputedStyle(el).visibility !== 'hidden';
  const offline = !$('.header');
  const title = $('h1');
  const reading = $('.reading-surface .post-body');
  const style = reading && getComputedStyle(reading);
  const menu = $('.header');
  const controls = all('.header a,.header button,.post-title-link,.tag-list-link,.category-list-link,.media-player-launch,.post-toc-wrap summary,.pagination a,.actions a,.actions button,.title-menu a,.title-menu button,.period-links a,.index-tools a,.resource-links a,.footer-row nav a,.archive-month,.collection-year a,.post-nav a,.post-tags a').filter(visible);
  const overflow = all('main *, .header *, .footer *').filter(el => {
    if (!visible(el) || el.closest('pre, .table-container, .post-toc, .media-visually-hidden')) return false;
    const box = el.getBoundingClientRect();
    return box.left < -1 || box.right > innerWidth + 1;
  });
  const entries = [performance.getEntriesByType('navigation')[0], ...performance.getEntriesByType('resource')]
    .filter(entry => entry && entry.name.startsWith(location.origin));
  const metadata = $('.dateline');
  const images = all('main img').filter(el => el.getBoundingClientRect().top < innerHeight);
  const local = images.filter(el => (el.currentSrc || el.src).startsWith(location.origin));
  const main = $('main');
  const type = offline ? '离线' : $('.post-detail') ? '文章' : $('.hero-section') ? '首页' :
    $('.single-result') ? '单篇索引' : $('.post-card') ? '文章列表' : $('.posts-collapse') ? '目录列表' : $('.media-archive') ? '声像' :
    $('.category-all') || $('.tag-cloud') ? '分类与标签' : $('.page-resources') ? '资源' : '关于';
  const sizes = controls.map(el => el.getBoundingClientRect().height);
  return {
    version: getComputedStyle(document.documentElement).getPropertyValue('--theme-version').replace(/["']/g, '').trim(),
    shortControls: controls.filter(el => el.getBoundingClientRect().height < 40).map(el => el.className || el.textContent.trim()).slice(0, 4),
    lead: $('.post-body p')?.getBoundingClientRect().top < innerHeight,
    taglineLines: metadata ? Math.round(metadata.offsetHeight / parseFloat(getComputedStyle(metadata).lineHeight)) : 0,
    coverFit: all('.article-cover').every(img => img.naturalWidth && Math.abs(img.clientWidth * img.naturalHeight / img.naturalWidth - img.clientHeight) < 2),
    frameFit: all('.post-card-image.portrait img').every(img => {
      const ratio = Number(img.getAttribute('height')) / Number(img.getAttribute('width'));
      return ratio > 1 && Math.abs(img.clientWidth * ratio - img.clientHeight) < 2 &&
        Math.abs(img.clientWidth - img.parentElement.clientWidth) < 2 &&
        Math.abs(img.clientHeight - img.parentElement.clientHeight) < 2;
    }),
    typeConsistent: all('.reading-surface .post-body :is(em,i)').every(el => getComputedStyle(el).fontStyle === 'normal') &&
      all('.reading-surface .post-body :is(h2,h3)').every(el => getComputedStyle(el).fontWeight === '400'),
    audioRequests: entries.filter(e => new URL(e.name).pathname.startsWith('/audio/')).length,
    hasRemoteCover: !!$('.media-fallback[data-cover^="https:"]'),
    title: document.title.trim(), type,
    h1: title?.innerText.trim(), titleVisible: !!title && visible(title) && title.getBoundingClientRect().top < innerHeight,
    horizontal: document.documentElement.scrollWidth > innerWidth + 1 || overflow.length > 0,
    overflow: overflow.slice(0, 2).map(el => el.className || el.tagName),
    nav: offline ? !!$('a[href="/"]') : !!menu && !!$('.brand') && all('.menu-item a').length >= 4 && all('.header .popup-trigger').some(visible),
    small: sizes.filter(n => n < 40).length,
    minTarget: sizes.length ? Math.round(Math.min(...sizes)) : null,
    metadata: !metadata || metadata.offsetHeight < 60,
    reading: !reading || (parseFloat(style.fontSize) >= 17 && parseFloat(style.lineHeight) >= parseFloat(style.fontSize) * 1.7 && reading.clientWidth <= 760),
    chapters: all('.post-body h2[id], .post-body h3[id], .post-body [data-reading-range]').length,
    toc: !!$('.post-toc a'), focus: offline || !!$('.skip-link'),
    contents: !!main && main.innerText.trim().length > 8,
    portrait: !!$('.with-portrait, .single-result .portrait'),
    pagination: !$('.pagination') || !!$('.pagination [aria-current="page"]'),
    resourceLinks: all('.resource-links a').length,
    section: !!$('.posts-collapse') && all('.posts-collapse article').length === 1,
    broken: local.filter(img => !img.naturalWidth).length,
    remote: images.length - local.length,
    links: all('main a[href]').length,
    fcp: Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime || 0),
    lcp: Math.round(window.latestPaint || 0),
    cls: Number((window.shiftScore || 0).toFixed(4)),
    bytes: entries.reduce((sum,entry) => sum + entry.encodedBodySize, 0),
    requests: entries.length
  };
}

async function capture(browser, base, width, page, index) {
  browser.errors.length = 0;
  const address = base + '/' + encodeURI(page.replace(/index\.html$/, ''));
  await browser.call('Page.navigate', {url: address});
  for (let attempt = 0; attempt < 150; attempt++) {
    if (await browser.evaluate('location.href === ' + JSON.stringify(address) + ' && document.readyState === "complete"')) break;
    if (attempt === 149) throw new Error('Navigation failed ' + page);
    await delay(40);
  }
  await browser.evaluate(`Promise.all([document.fonts.ready, ...[...document.images]
    .filter(img => img.getBoundingClientRect().top < innerHeight).map(img => img.decode().catch(() => null))])`);
  await delay(185);
  const data = await browser.evaluate('(' + inspect + ')()');
  const file = index + '-' + width + '.jpg';
  if (!narrow || data.horizontal || !data.titleVisible || !data.metadata || !data.reading || data.small || !data.coverFit || !data.frameFit) {
    const shot = await browser.call('Page.captureScreenshot', {format:'jpeg', quality:86, captureBeyondViewport:false});
    fs.writeFileSync(path.join(dir, file), Buffer.from(shot.data, 'base64'));
  }
  data.footer = await browser.evaluate(`(async () => {
    const footer = document.querySelector('.footer');
    if (!footer) return location.pathname === '/offline.html';
    window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'});
    await new Promise(requestAnimationFrame);
    const links = [...footer.querySelectorAll('nav a')];
    return links.length > 0 && links.every(link => {
      const r = link.getBoundingClientRect();
      return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight + 1 &&
        link.contains(document.elementFromPoint(r.left + r.width/2, r.top + r.height/2));
    });
  })()`);
  data.errors = [...browser.errors];
  return { ...data, file };
}

async function main() {
  fs.mkdirSync(dir, { recursive:true });
  const server = publicServer(site);
  const browser = await launchBrowser();
  try {
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
    const base = 'http://127.0.0.1:' + server.address().port;
    await browser.call('Network.enable');
    await browser.call('Network.setBlockedURLs', { urls:['https://*'] });
    await browser.call('Network.setCacheDisabled', {cacheDisabled:true});
    await browser.call('Page.addScriptToEvaluateOnNewDocument', {source:`
      new PerformanceObserver(list => { window.latestPaint = list.getEntries().at(-1).startTime; })
        .observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(list => {
        for(const e of list.getEntries()) if(!e.hadRecentInput) window.shiftScore = (window.shiftScore||0) + e.value;
      }).observe({type:'layout-shift',buffered:true});`});
    const results = pages.map((page, index) => ({page, index}));
    for (const width of (narrow ? [320, 769] : [390, 1440])) {
      await browser.viewport(width, width === 390 ? 844 : width === 320 ? 640 : 960);
      for (const item of results) {
        item[width] = await capture(browser, base, width, item.page, item.index);
        if (item.index % 10 === 0) console.log(width, item.index + 1, '/', pages.length);
      }
      fs.writeFileSync(path.join(dir, 'measurements.json'), JSON.stringify(results, null, 2));
    }
    console.log(dir);
  } finally { await browser.close(); server.close(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
