/* global CONFIG, NexT */
// Keep the header, audio graph and search dialog alive across blog pages.
(() => {
  'use strict';
  if (!window.fetch || !window.AbortController || !history.pushState) return;
  const script = document.currentScript.getAttribute('src');
  // Preloads are for a cold document only. Re-inserting them during a swap
  // can fetch the same bytes again even when the font is already active.
  const metadata = 'link[rel="canonical"], style#page-font, meta[property], ' +
    'meta[name="description"], meta[name^="twitter:"], script[type="application/ld+json"], #page-configurations';
  const positions = new Map();
  let page = location.pathname;
  let current = 0;
  let sequence = 0;
  let pending;
  let readingScroll;

  history.scrollRestoration = 'manual';
  history.replaceState({ ...history.state, readingEntry: current }, '');

  function remember() {
    positions.set(current, window.scrollY);
  }

  // Only the opening menu gets a transition. Direct links, history and
  // chapter jumps must still land at their saved position immediately.
  function startReading(url, section) {
    if (url.href !== location.href) {
      current = ++sequence;
      history.pushState({ readingEntry: current }, '', url);
    }
    const heading = section.querySelector('.section-heading h2');
    const from = window.scrollY;
    const inset = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    const distance = section.getBoundingClientRect().top - inset;
    if (Math.abs(distance) < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      section.scrollIntoView({ behavior: 'instant' });
      heading?.focus({ preventScroll: true });
      return;
    }

    // Native smooth scrolling can continue after a wheel gesture. Release
    // control on the very first input, without suppressing its default action.
    const motion = readingScroll = new AbortController();
    const stop = () => motion.abort();
    let frame;
    motion.signal.addEventListener('abort', () => {
      cancelAnimationFrame(frame);
      readingScroll = null;
    }, { once: true });
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown']) {
      window.addEventListener(event, stop, { passive: true, signal: motion.signal });
    }
    // Hiding the mobile browser toolbar can change height mid-scroll.
    const width = innerWidth;
    window.addEventListener('resize', () => {
      if (innerWidth !== width) stop();
    }, { signal: motion.signal });
    const start = performance.now();
    const duration = Math.min(700, 420 + Math.abs(distance) * .32);
    function step(now) {
      const t = Math.max(0, Math.min(1, (now - start) / duration));
      const progress = (1 - Math.cos(Math.PI * t)) / 2;
      window.scrollTo({ top: from + distance * progress, behavior: 'instant' });
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        stop();
        heading?.focus({ preventScroll: true });
      }
    }
    frame = requestAnimationFrame(step);
  }

  function scrollToPage(url, saved) {
    if (saved == null && url.hash) {
      try {
        const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
        if (target) return target.scrollIntoView({ behavior: 'instant' });
      } catch { /* Invalid fragments fall back to the top. */ }
    }
    window.scrollTo({ top: saved ?? 0, behavior: 'instant' });
  }

  function swap(next, main, config, url, saved) {
    const oldMain = document.getElementById('main');
    document.querySelector('.search-pop-overlay[open]')?.close();
    document.title = next.title;
    document.body.className = next.body.className;
    document.head.querySelectorAll(metadata).forEach(node => node.remove());
    document.head.append(...next.head.querySelectorAll(metadata));
    CONFIG.page = config;
    document.querySelector('.container > .book-mark-link')?.remove();
    const mark = next.querySelector('.container > .book-mark-link');
    if (mark) oldMain.before(mark);
    // Never execute scripts from a fetched page. Page features have explicit
    // initializers and the opening animation belongs to a fresh visit only.
    main.querySelectorAll('script, .opening-veil').forEach(node => node.remove());
    oldMain.replaceWith(main);
    page = url.pathname;
    NexT.boot.refresh();
    document.dispatchEvent(new Event('aike:navigate'));
    main.focus({ preventScroll: true });
    scrollToPage(url, saved);
    const counter = document.querySelector('.busuanzi-count script[src]');
    if (counter) {
      const refresh = document.createElement('script');
      refresh.async = true;
      refresh.src = counter.src;
      counter.replaceWith(refresh);
    }
  }

  async function navigate(url, previousEntry) {
    cancel();
    const controller = pending = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000);
    const main = document.getElementById('main');
    main.setAttribute('aria-busy', 'true');
    try {
      const response = await fetch(url, {
        signal: controller.signal, mode: 'same-origin',
        headers: { 'X-Aike-Navigation': '1', Accept: 'text/html' }
      });
      if (!response.ok || !response.headers.get('Content-Type')?.includes('text/html')) throw Error('No HTML');
      const html = await response.text();
      if (controller !== pending) return;
      const next = new DOMParser().parseFromString(html, 'text/html');
      const content = next.querySelector('main#main');
      const config = JSON.parse(next.getElementById('page-configurations')?.textContent || 'null');
      // Fall back to a normal visit if a deployment changed the shared shell.
      if (!content || !config || ![...next.scripts].some(el => el.getAttribute('src') === script)) {
        throw Error('Incompatible blog page');
      }
      document.dispatchEvent(new Event('aike:before-navigate'));
      if (previousEntry == null) {
        remember();
        current = ++sequence;
        history.pushState({ readingEntry: current }, '', url);
      } else {
        current = previousEntry;
      }
      swap(next, content, config, url, positions.get(current));
    } catch {
      if (controller !== pending) return;
      if (previousEntry != null || url.href === location.href) location.reload();
      else location.assign(url.href);
    } finally {
      clearTimeout(timeout);
      if (controller === pending) pending = null;
      main.removeAttribute('aria-busy');
    }
  }

  function cancel() {
    readingScroll?.abort();
    pending?.abort();
    pending = null;
  }

  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.shiftKey || event.altKey) return;
    const link = event.target.closest('a[href]');
    if (!link || link.hasAttribute('download') || link.relList.contains('external') ||
        (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, location.href);
    if (url.origin !== location.origin || !url.pathname.startsWith(CONFIG.root) ||
        !/(?:\/|\.html)$/i.test(url.pathname) || url.pathname.endsWith('/offline.html')) return;
    if (url.pathname === page && url.search === location.search) {
      cancel();
      remember();
      if (url.hash === '#posts-section' && link.matches('.title-menu .scroll-down')) {
        const section = document.getElementById('posts-section');
        if (section) {
          event.preventDefault();
          startReading(url, section);
          return;
        }
      }
      if (url.hash || link.getAttribute('href').startsWith('#')) return;
      if (url.href === location.href) {
        event.preventDefault();
        document.querySelector('.site-nav-toggle [aria-expanded="true"]')?.click();
        document.querySelector('.search-pop-overlay[open]')?.close();
        scrollToPage(url);
        return;
      }
    }
    event.preventDefault();
    navigate(url);
  });

  window.addEventListener('popstate', event => {
    cancel();
    remember();
    // Native chapter and skip links create history entries without our state.
    const entry = event.state?.readingEntry ?? ++sequence;
    if (event.state?.readingEntry == null) history.replaceState({ ...event.state, readingEntry: entry }, '');
    const url = new URL(location.href);
    if (url.pathname !== page) return navigate(url, entry);
    current = entry;
    scrollToPage(url, positions.get(entry));
  });
  window.addEventListener('pagehide', cancel);
})();
