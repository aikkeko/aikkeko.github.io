'use strict';
const fs = require('fs');
const publicServer = require('./lib/public-server');
const path = require('path');
const { launchBrowser, delay } = require('./lib/browser-test');
const ROOT = path.resolve(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const label = process.argv.includes('--baseline') ? 'baseline' : 'current';
const OUT = path.join(ROOT, 'artifacts/visual-regression', label + (process.env.TEST_HEIGHT ? '-height-' + Number(process.env.TEST_HEIGHT) : ''));
const widths = process.env.TEST_WIDTHS ? process.env.TEST_WIDTHS.split(',').map(Number) : [320, 375, 390, 430, 768, 992, 1440];
const manifest = path.join(ROOT, '.content-backups/hexo/routes.json');
const routes = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : null;
const articles = routes?.posts.map(item => item.route) || fs.readdirSync(PUBLIC).filter(name => /^\d{4}-\d{2}-\d{2}-.+\.html$/i.test(name));
const bySize = articles.map(route => ({ route, size: fs.statSync(path.join(PUBLIC, route)).size })).sort((a, b) => b.size - a.size);
// The longest post may be a single uninterrupted essay. Exercise chapter links
// on a long article with multiple headings whenever possible.
const generatedPost = bySize.find(({ route }) => (fs.readFileSync(path.join(PUBLIC, route), 'utf8').match(/<h[23]\b[^>]*\bid=/gi) || []).length > 1) || bySize[0];
const pages = [['home', '/'], ['about', '/about/'], ['tags', '/tags/'], ['categories', '/categories/'],
  ['resources', '/resources/'], ['media', '/media/']];
if (!routes || routes.archive) pages.push(['archives', '/' + (routes?.archive || 'archives/index.html').replace(/index\.html$/, '')]);
if (fs.existsSync(path.join(PUBLIC, 'page/2/index.html'))) pages.push(['page2', '/page/2/']);
if (generatedPost) pages.push(['post', '/' + generatedPost.route]);
const server = publicServer(PUBLIC);

async function escape(browser) {
  for (const type of ['keyDown', 'keyUp']) await browser.call('Input.dispatchKeyEvent', {
    type, key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27
  });
  await delay(100);
}

async function checkHome(browser, result, mobile) {
  const hero = await browser.evaluate(`(() => {
    const art = document.querySelector('.hero-art');
    const title = document.querySelector('.site-title-main');
    const jump = document.querySelector('.scroll-down[href="#posts-section"]');
    const excerpts = [...document.querySelectorAll('.post-card-excerpt')];
    const clipped = excerpts.length && excerpts.every(el => {
      const style = getComputedStyle(el);
      return el.getBoundingClientRect().height <= 2 * parseFloat(style.lineHeight) + 2;
    });
    jump?.click();
    return { art: Boolean(art?.naturalWidth && art.offsetWidth), title: Boolean(title?.offsetHeight), clipped };
  })()`);
  if (!hero.art || !hero.title || !hero.clipped) result.failures.push('Missing cover/title or excerpt exceeds two lines');
  await delay(250);
  const jumped = await browser.evaluate(`location.hash === '#posts-section' && scrollY > 0 &&
    document.querySelector('#posts-section').getBoundingClientRect().top < innerHeight`);
  if (!jumped) result.failures.push('Cover link did not reach the article list');
  const silent = await browser.evaluate(`!document.querySelector('audio[src], .music-toggle[aria-pressed="true"]') &&
    !performance.getEntriesByType('resource').some(e => e.name.includes('/audio/'))`);
  if (!silent) result.failures.push('Reading unexpectedly requested audio');
  await browser.screenshot(path.join(OUT, `${result.width}-home-posts.png`));

  result.headerScroll = await browser.evaluate(`(async () => {
    const header = document.querySelector('.header');
    const inner = header.querySelector('.header-inner');
    const link = inner.querySelector('.brand');
    const start = inner.getBoundingClientRect();
    const limit = Math.min(2200, document.documentElement.scrollHeight - innerHeight);
    const offsets = [0, 1, 16, 17, 40, limit];
    for (let y = limit; y > 0; y -= 100) offsets.push(y);
    offsets.push(40, 17, 16, 15, 1, 0);
    const frames = [];
    for (const y of offsets) {
      scrollTo({ top: y, behavior: 'instant' });
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const rect = inner.getBoundingClientRect(), style = getComputedStyle(header);
      const box = link.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      frames.push({ scroll: scrollY, top: header.getBoundingClientRect().top, left: rect.left, height: rect.height,
        visible: style.opacity === '1' && style.visibility === 'visible' && link.contains(hit) });
    }
    return { position: getComputedStyle(header).position, frames, stable: frames.some(frame => frame.scroll > 0) &&
      frames.every(frame => Math.abs(frame.top) < 1 && Math.abs(frame.left - start.left) < 1 &&
        Math.abs(frame.height - start.height) < 1 && frame.visible) };
  })()`);
  if (!result.headerScroll.stable || result.headerScroll.position !== 'sticky') result.failures.push('Sticky header moved or became obscured');

  if (mobile) {
    await browser.evaluate('document.querySelector(".site-nav-toggle button").click()');
    await delay(250);
    const open = await browser.evaluate(`document.querySelector('.site-nav-toggle button').ariaExpanded === 'true' &&
      document.querySelector('.site-nav .menu-item a').getBoundingClientRect().height > 0`);
    await escape(browser);
    const closed = await browser.evaluate(`document.querySelector('.site-nav-toggle button').ariaExpanded === 'false' &&
      !document.querySelector('.site-nav').classList.contains('site-nav-on')`);
    if (!open || !closed) result.failures.push('Mobile navigation did not open or close');
  }

  const search = await browser.evaluate(`(() => {
    const trigger = [...document.querySelectorAll('.header .popup-trigger')].find(el => el.offsetWidth && el.offsetHeight);
    trigger?.click();
    const dialog = document.querySelector('dialog.search-pop-overlay');
    const input = dialog?.querySelector('.search-input');
    if (!dialog?.open || !dialog.classList.contains('search-active') || !input || !dialog.querySelector('.popup-btn-close')) return false;
    const post = document.querySelector('.post-card-title a');
    return { term: post.firstChild.textContent.trim().slice(0, 4), path: post.pathname };
  })()`);
  if (!search) { result.failures.push('Search dialog did not open'); return; }
  await delay(100);
  if (!await browser.evaluate('document.activeElement.matches(".search-input")')) result.failures.push('Search input not focused');
  await browser.call('Input.insertText', { text: search.term });
  let found = false;
  for (let i = 0; i < 30 && !found; i++) {
    await delay(100);
    found = await browser.evaluate(`[...document.querySelectorAll('dialog[open] a[href]')].some(a =>
      a.offsetWidth && decodeURI(a.pathname) === decodeURI(${JSON.stringify(search.path)}))`);
  }
  if (!found) result.failures.push('Search did not return the first article');
  await escape(browser);
  if (await browser.evaluate('!!document.querySelector("dialog[open], .search-active")')) result.failures.push('Escape did not close search');
}

async function checkChapters(browser, result) {
  const state = await browser.evaluate(`(() => {
    const toc = document.querySelector('details.post-toc-wrap');
    const links = toc?.querySelectorAll('.post-toc a[href^="#"]');
    if (!links?.length) return null;
    const open = toc.open;
    if (!open) toc.querySelector('summary').click();
    const link = links[1] || links[0];
    const visible = Boolean(link.offsetHeight);
    link.click();
    return { open, visible, hash: link.hash, after: toc.open };
  })()`);
  if (!state) {
    if (await browser.evaluate('document.querySelectorAll(".post-body h2[id], .post-body h3[id]").length > 1')) result.failures.push('Missing chapter navigation');
    return;
  }
  await delay(250);
  const active = await browser.evaluate(`location.hash === ${JSON.stringify(state.hash)} &&
    document.querySelector('.post-toc [aria-current="location"]')?.hash === location.hash`);
  if (await browser.evaluate('!!document.querySelector(".reading-resume-prompt")')) result.failures.push('Resume prompt covered the chapter');
  const desktop = result.width >= 992;
  if (!state.visible || state.open !== desktop || state.after !== desktop || !active) result.failures.push('Chapter navigation, collapse or highlight failed');
}

async function checkMedia(browser, result) {
  const searchResults = await browser.evaluate(`(async () => {
    const input = document.querySelector('[data-media-search]');
    const counter = document.querySelector('.media-result-counter');
    if (!input || !counter || !counter.hidden) return false;
    input.value = 'no-match-archive-test-9381'; input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 220));
    const empty = !counter.hidden && document.querySelector('[data-media-result-count]').textContent === '0' && !document.querySelector('[data-media-no-results]').hidden;
    input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 220));
    return empty && counter.hidden && [...document.querySelectorAll('[data-media-card]')].every(card => !card.hidden);
  })()`);
  if (!searchResults) result.failures.push('Filtered count/reset mismatch');
  const coverFits = await browser.evaluate(`(() => {
    const cards = [...document.querySelectorAll('.media-card-cover')];
    return cards.length > 0 && cards.every(card => {
      const plate = card.querySelector('.media-fallback');
      const image = card.querySelector('.media-cover-image') || plate;
      if (!image || !plate?.querySelector('.media-mark-title')?.textContent.trim()) return false;
      const cover = card.getBoundingClientRect(), rect = image.getBoundingClientRect();
      return rect.height > 0 && rect.top >= cover.top - 1 && rect.bottom <= cover.bottom + 1 &&
        rect.left >= cover.left - 1 && rect.right <= cover.right + 1;
    });
  })()`);
  if (!coverFits) result.failures.push('Media thumbnail exceeds its frame');
  const toggleTest = await browser.evaluate(`(() => {
    const button = document.querySelector('.media-description-toggle:not([hidden])');
    if (!button) return true;
    button.click();
    const opened = button.getAttribute('aria-expanded') === 'true';
    button.click();
    return opened && button.getAttribute('aria-expanded') === 'false';
  })()`);
  if (!toggleTest) result.failures.push('Description toggle failed');
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const browser = await launchBrowser();
  const results = [];
  try {
    // Do not let remote images, players or statistics make CI nondeterministic.
    await browser.call('Network.enable');
    await browser.call('Network.setBlockedURLs', { urls: ['https://*'] });
    for (const width of widths) {
      await browser.viewport(width, Number(process.env.TEST_HEIGHT) || (width < 769 ? 844 : 1000));
      for (const [name, route] of pages) {
        if (process.env.TEST_PAGES && !process.env.TEST_PAGES.split(',').includes(name)) continue;
        const result = { page: name, width, failures: [] };
        try {
          await browser.navigate(base + encodeURI(route));
          if (process.env.TEST_SETTLE_MS) await delay(Number(process.env.TEST_SETTLE_MS));
          Object.assign(result, await browser.evaluate(`(() => {
            const selectors = ['.site-title-main', '.hero-art', '.site-brand-container', '.post-card', '.media-card', '.post-body', '.archive-hero', '.post-toc-wrap'];
            const boxes = selectors.flatMap(selector => [...document.querySelectorAll(selector)].slice(0, 3).map(el => {
              const r = el.getBoundingClientRect(), s = getComputedStyle(el);
              return { selector, left: r.left, right: r.right, width: r.width, height: r.height,
                font: s.fontFamily, fontSize: s.fontSize, lineHeight: s.lineHeight, color: s.color, background: s.backgroundColor };
            })).filter(box => box.width > 0);
            const fonts = [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family.replaceAll('"', ''));
            return { viewport: innerWidth, document: document.documentElement.scrollWidth, boxes, fonts };
          })()`));
          if (name === 'home' || name === 'post') {
            const required = ['Aike Sign', name === 'post' ? 'Aike Book' : 'Aike Deck'];
            const redundant = name === 'post' ? 'Aike Deck' : 'Aike Book';
            if (result.fonts.includes(redundant)) result.failures.push('Unexpected extra font: ' + redundant);
            for (const font of required) if (!result.fonts.includes(font)) result.failures.push('Missing local font: ' + font);
          }
          if (result.viewport !== width) result.failures.push('Viewport emulation mismatch');
          if (result.document > width + 1) result.failures.push('Document horizontal overflow');
          const portrait = await browser.evaluate(`(async () => {
            const photo = document.querySelector('img.author-portrait');
            if (!photo) return 'absent';
            await photo.decode();
            const rect = photo.getBoundingClientRect();
            return photo.closest('.page-about .page-identity-hero') &&
              document.querySelector('.author-name')?.textContent.trim() && rect.width >= 48 &&
              rect.width === rect.height && getComputedStyle(photo).objectFit === 'cover' ? 'about' : 'invalid';
          })()`);
          if (portrait !== (name === 'about' ? 'about' : 'absent')) result.failures.push('Missing, distorted or misplaced author portrait');
          result.readingContract = await browser.evaluate(`(() => {
            const read = selector => { const el = document.querySelector(selector); if (!el) return null;
              const style = getComputedStyle(el), rect = el.getBoundingClientRect();
              return { size: parseFloat(style.fontSize), leading: parseFloat(style.lineHeight), height: rect.height, width: rect.width }; };
            return { brand: read('.brand'), prose: read('.reading-surface .post-body p'),
              header: read('.header'), music: read('.music-toggle'), menu: read('.site-nav-toggle button'), search: read('.site-nav-right .toggle') };
          })()`);
          const contract = result.readingContract, mobile = width < 769;
          if (!contract.brand || !contract.header || !contract.brand.width) result.failures.push('Header or site name is missing');
          if (contract.prose && (contract.prose.size < (mobile ? 17 : 18) || contract.prose.leading < 1.6 * contract.prose.size)) result.failures.push('Body text is too small or tightly spaced');
          if (mobile && contract.header?.height > 74) result.failures.push('Mobile header is oversized');
          if (mobile) for (const key of ['menu', 'search', 'music']) {
            if (!contract[key] || contract[key].width < 44 || contract[key].height < 44) result.failures.push('Small navigation touch target: ' + key);
          }
          for (const box of result.boxes) if (box.left < -1 || box.right > width + 1) result.failures.push(`Overflow: ${box.selector}`);
          await browser.screenshot(path.join(OUT, `${width}-${name}.png`));
          if (name === 'home') await checkHome(browser, result, mobile);
          if (name === 'home' || name === 'page2') {
            const fits = await browser.evaluate(`(() => {
              const pager = document.querySelector('.pagination');
              if (!pager) return true;
              const items = [...pager.querySelectorAll('a, [aria-current]')];
              return items.every(item => item.offsetWidth >= 44 && item.offsetHeight >= 44 &&
                item.getBoundingClientRect().right <= pager.getBoundingClientRect().right + 1) &&
                (items.length > 6 || new Set(items.map(item => item.offsetTop)).size === 1);
            })()`);
            if (!fits) result.failures.push('Pagination is clipped or wrapped');
          }
          if (name === 'post') await checkChapters(browser, result);
          if (name === 'media') await checkMedia(browser, result);
        } catch (error) {
          result.failures.push(error.message);
        }
        result.errors = [...browser.errors];
        if (result.errors.length) result.failures.push('Browser JavaScript error');
        results.push(result);
        console.log(`${width} ${name}: ${result.failures.join('; ') || 'PASS'}`);
      }
    }
  } finally {
    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify(results, null, 2));
    await browser.close(); server.close();
  }
  if (!results.length) throw new Error('No matching pages. Check TEST_PAGES and TEST_WIDTHS.');
  if (results.some(result => result.failures.length)) process.exitCode = 1;
})().catch(error => { console.error(error); server.close(); process.exitCode = 1; });
