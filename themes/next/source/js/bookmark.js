/* global CONFIG, NexT */

NexT.utils.registerBookmark = function() {
  'use strict';

  this.bookmarkController?.abort();
  if (!CONFIG.page?.isPost) return;
  const controller = this.bookmarkController = new AbortController();
  const { signal } = controller;
  // On back/forward the URL can already refer to the next page at cleanup.
  const storageKey = 'bookmark' + location.pathname;
  const anchorKey = storageKey + ':anchor';
  const bookmarkLink = document.querySelector('.book-mark-link');
  const postBody = document.querySelector('.post-body');
  // Ordered block boundaries survive text reflow and different viewport widths.
  // No headings or paragraph text are copied to storage.
  const blocks = postBody && Array.from(postBody.querySelectorAll(
    ':scope > :not(.long-text-chunk), :scope > .long-text-chunk > *'
  )).flatMap(block => block.tagName === 'OL' && block.firstElementChild?.hasAttribute('data-reading-range')
    ? Array.from(block.children).filter(child => child.tagName === 'LI') : [block]);
  const readingLine = 96;
  const atEnd = top => top >= document.documentElement.scrollHeight - window.innerHeight - 2;
  let manualTop;

  const locateBlock = () => {
    if (!blocks || !blocks.length) return null;
    const bounds = postBody.getBoundingClientRect();
    if (readingLine < bounds.top || readingLine > bounds.bottom) return null;
    let low = 0, high = blocks.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (blocks[middle].getBoundingClientRect().top <= readingLine) low = middle + 1;
      else high = middle;
    }
    const index = Math.max(0, low - 1);
    const rect = blocks[index].getBoundingClientRect();
    if (!rect.height) return null;
    // Preserve paragraph margins exactly. For positions within a paragraph
    // retain the relative line instead, even if wrapping changes its height.
    const offset = readingLine - rect.top;
    const fraction = Math.min(1, Math.max(0, offset / rect.height));
    return { index, count: blocks.length, fraction, gap: offset - fraction * rect.height };
  };

  const savePosition = (manual = false) => {
    const top = Math.round(window.scrollY);
    // Opening and closing a post without reading must not erase an old bookmark.
    if (!manual && top < 240) return;
    try {
      // Don't offer to resume in the footer. Keep an explicit bookmark
      // if the reader hasn't moved since placing it.
      if (!manual && top === manualTop) return;
      if (!manual && (atEnd(top) || postBody?.getBoundingClientRect().bottom <= readingLine)) {
        localStorage.removeItem(storageKey);
        localStorage.removeItem(anchorKey);
        return;
      }
      const anchor = locateBlock();
      manualTop = manual ? top : undefined;
      localStorage.setItem(storageKey, String(top));
      if (anchor) localStorage.setItem(anchorKey, JSON.stringify({ ...anchor, top }));
      else localStorage.removeItem(anchorKey);
    } catch (_) { /* Storage can be disabled in private browsing. */ }
  };

  const getSavedPosition = () => {
    let top = 0;
    try {
      top = Number(localStorage.getItem(storageKey)) || 0;
      const anchor = JSON.parse(localStorage.getItem(anchorKey));
      if (top >= 240 && anchor && anchor.top === top && blocks && blocks.length === anchor.count &&
          Number.isInteger(anchor.index) && blocks[anchor.index] && Number.isFinite(anchor.fraction)) {
        const rect = blocks[anchor.index].getBoundingClientRect();
        const gap = Number.isFinite(anchor.gap) ? anchor.gap : 0;
        if (rect.height) return rect.top + window.scrollY + anchor.fraction * rect.height + gap - readingLine;
      }
    } catch (_) { /* A legacy pixel bookmark still works without anchor data. */ }
    return Number.isFinite(top) ? top : 0;
  };

  let prompt;
  const showResumePrompt = () => {
    if (location.hash || window.scrollY > 0 || document.querySelector('.reading-resume-prompt')) return;

    const savedPosition = getSavedPosition();
    const maxScroll = Math.max(document.documentElement.scrollHeight - window.innerHeight, 0);
    if (savedPosition < 240 || maxScroll < 480) return;

    const targetPosition = Math.min(savedPosition, maxScroll);
    const progress = Math.max(1, Math.min(99, Math.round(targetPosition / maxScroll * 100)));
    prompt = document.createElement('aside');
    prompt.className = 'reading-resume-prompt';
    prompt.setAttribute('aria-label', '续读提示');
    prompt.innerHTML = `
      <button class="reading-resume-action" type="button">
        <span class="reading-resume-kicker">上次读到 ${progress}%</span>
        <strong>继续上次阅读</strong>
      </button>
      <button class="reading-resume-dismiss" type="button" aria-label="关闭续读提示">×</button>
    `;

    prompt.querySelector('.reading-resume-action').addEventListener('click', () => {
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({
        // Images may have finished loading since the prompt appeared.
        top: getSavedPosition() || targetPosition,
        behavior: reduceMotion ? 'auto' : 'smooth'
      });
      prompt.remove();
    }, { signal });
    prompt.querySelector('.reading-resume-dismiss').addEventListener('click', () => prompt.remove(), { signal });
    document.body.appendChild(prompt);
    window.addEventListener('scroll', () => prompt.remove(), { once: true, passive: true, signal });
  };

  const autoSave = CONFIG.bookmark.save === 'auto';
  if (autoSave) {
    const saveOnExit = () => savePosition();
    window.addEventListener('pagehide', saveOnExit, { signal });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') saveOnExit();
    }, { signal });
    window.addEventListener('pjax:send', saveOnExit, { signal });
  }

  if (bookmarkLink) {
    let atTop = window.scrollY === 0;
    bookmarkLink.classList.toggle('book-mark-link-fixed', atTop);
    window.addEventListener('scroll', () => {
      if (atTop === (window.scrollY === 0)) return;
      atTop = window.scrollY === 0;
      bookmarkLink.classList.toggle('book-mark-link-fixed', atTop);
    }, { passive: true, signal });

    bookmarkLink.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      bookmarkLink.click();
    }, { signal });
    bookmarkLink.addEventListener('click', () => {
      savePosition(true);
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      bookmarkLink.animate?.([
        { transform: 'translateY(0)' },
        { transform: 'translateY(-12px)' },
        { transform: 'translateY(0)' }
      ], { duration: 400 });
    }, { signal });
  }

  const timer = window.setTimeout(showResumePrompt, 260);
  signal.addEventListener('abort', () => {
    window.clearTimeout(timer);
    prompt?.remove();
  }, { once: true });
  document.addEventListener('aike:before-navigate', () => {
    if (autoSave) savePosition();
    controller.abort();
  }, { signal });
};
