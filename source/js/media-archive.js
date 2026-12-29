(function () {
  'use strict';

  function initMediaArchive() {
    const archive = document.querySelector('[data-media-archive]');
    if (!archive || archive.dataset.ready === 'true') return;

    const controller = new AbortController();
    const { signal } = controller;
    archive.dataset.ready = 'true';

    const cards = Array.from(archive.querySelectorAll('[data-media-card]'));
    const search = archive.querySelector('[data-media-search]');
    const resultCount = archive.querySelector('[data-media-result-count]');
    const noResults = archive.querySelector('[data-media-no-results]');
    const reset = archive.querySelector('[data-media-reset]');
    const players = Array.from(archive.querySelectorAll('[data-media-player]'));
    const coverPlates = Array.from(archive.querySelectorAll('[data-cover]'));
    const descriptions = Array.from(archive.querySelectorAll('.media-card-description'));
    const params = new URLSearchParams(window.location.search);
    const playerTimers = new WeakMap();
    const descriptionToggles = new WeakMap();
    const normalize = value => value.normalize('NFKC').toLowerCase();
    const searchableText = new Map(cards.map(card => {
      const fields = card.querySelectorAll('.media-mark-index, .media-card-title, .media-card-description, .media-card-meta, .media-card-tags');
      return [card, normalize(Array.from(fields, field => field.textContent).join(' '))];
    }));

    if (search && params.get('q')) search.value = params.get('q');

    // Keep the local title plate visible until the real cover is ready.
    // A detached image is fetched only near the viewport, never by the HTML parser.
    const pending = new WeakSet();
    function loadCover(plate) {
      if (pending.has(plate) || plate.hidden) return;
      const image = new Image();
      image.className = 'media-cover-image';
      image.alt = '';
      image.referrerPolicy = 'no-referrer';
      image.fetchPriority = 'low';
      image.decoding = 'async';
      image.addEventListener('load', () => {
        plate.after(image);
        plate.hidden = true;
        pending.delete(plate);
      }, { once: true, signal });
      image.addEventListener('error', () => pending.delete(plate), { once: true, signal });
      pending.add(plate);
      if (plate.dataset.candidates) {
        image.sizes = plate.closest('.is-featured')
          ? '(max-width: 991px) calc(100vw - 72px), (max-width: 1160px) 50vw, 568px'
          : '(max-width: 768px) calc(100vw - 72px), (max-width: 1160px) 45vw, 504px';
        image.srcset = plate.dataset.candidates;
      }
      image.src = plate.dataset.cover;
    }

    function canLoad(plate) {
      return navigator.onLine !== false || new URL(plate.dataset.cover, document.baseURI).origin === location.origin;
    }

    const coverObserver = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
      if (signal.aborted) return;
      for (const { target, isIntersecting } of entries) {
        if (!isIntersecting) continue;
        coverObserver.unobserve(target);
        if (canLoad(target)) loadCover(target);
      }
    }, { rootMargin: '120px 0px' }) : null;

    function queueCovers() {
      for (const plate of coverPlates) {
        if (plate.hidden || !canLoad(plate)) continue;
        if (coverObserver) coverObserver.observe(plate);
        else loadCover(plate);
      }
    }

    window.addEventListener('online', () => {
      archive.querySelectorAll('.media-player-status.is-offline').forEach(notice => notice.remove());
      queueCovers();
    }, { signal });

    function applyFilters() {
      const query = search ? search.value.trim() : '';
      const terms = normalize(query).split(/\s+/).filter(Boolean);
      let visible = 0;

      cards.forEach(card => {
        const matchesQuery = terms.every(term => searchableText.get(card).includes(term));
        card.hidden = !matchesQuery;
        if (!matchesQuery) stopPlayer(card.querySelector('[data-media-player]'));
        if (matchesQuery) visible += 1;
      });

      if (resultCount) {
        resultCount.textContent = String(visible);
        resultCount.closest('.media-result-counter').hidden = !query;
      }
      if (noResults) noResults.hidden = visible !== 0;
      measureDescriptions();

      const nextParams = new URLSearchParams(window.location.search);
      nextParams.delete('type');
      query ? nextParams.set('q', query) : nextParams.delete('q');
      const nextQuery = nextParams.toString();
      window.history.replaceState(window.history.state, '', `${window.location.pathname}${nextQuery ? `?${nextQuery}` : ''}${window.location.hash}`);
    }

    let searchTimer;
    function scheduleSearch(event) {
      clearTimeout(searchTimer);
      if (event.isComposing) return;
      searchTimer = setTimeout(applyFilters, 140);
    }
    search?.addEventListener('input', scheduleSearch, { signal });
    search?.addEventListener('compositionend', scheduleSearch, { signal });

    if (reset) {
      reset.addEventListener('click', () => {
        clearTimeout(searchTimer);
        if (search) search.value = '';
        applyFilters();
        if (search) search.focus();
      }, { signal });
    }

    function stopPlayer(player) {
      if (!player) return;
      clearTimeout(playerTimers.get(player));
      player.querySelector('.media-player-status')?.remove();
      if (!player.classList.contains('is-active')) return;

      const launch = player.querySelector('[data-media-play]');
      const frame = player.querySelector('[data-media-frame]');
      if (frame) {
        frame.replaceChildren();
        frame.hidden = true;
      }
      if (launch) launch.hidden = false;
      player.classList.remove('is-active');
    }

    function startPlayer(player) {
      const source = player && player.dataset.mediaEmbed;
      const launch = player && player.querySelector('[data-media-play]');
      const frame = player && player.querySelector('[data-media-frame]');
      if (!source || !launch || !frame) return;
      stopPlayer(player);

      if (navigator.onLine === false) {
        const notice = document.createElement('span');
        notice.className = 'media-player-status is-offline';
        notice.setAttribute('role', 'status');
        notice.textContent = '当前离线，联网后可播放。';
        player.appendChild(notice);
        return;
      }

      players.forEach(candidate => {
        if (candidate !== player) stopPlayer(candidate);
      });

      const playerUrl = new URL(source, window.location.href);
      playerUrl.searchParams.set('autoplay', '1');

      const iframe = document.createElement('iframe');
      iframe.src = playerUrl.toString();
      iframe.title = launch.getAttribute('aria-label') || '嵌入式媒体播放器';
      iframe.loading = 'eager';
      iframe.referrerPolicy = 'strict-origin-when-cross-origin';
      iframe.allow = 'autoplay; fullscreen; picture-in-picture';
      iframe.allowFullscreen = true;
      iframe.setAttribute('scrolling', 'no');
      iframe.setAttribute('frameborder', '0');

      frame.replaceChildren(iframe);
      frame.hidden = false;
      launch.hidden = true;
      player.classList.add('is-active');
      const status = document.createElement('div');
      status.className = 'media-player-status';
      status.setAttribute('role', 'status');
      status.textContent = '播放器加载中…';
      player.appendChild(status);
      const showRecovery = () => {
        if (frame.firstChild !== iframe || signal.aborted) return;
        clearTimeout(playerTimers.get(player));
        status.replaceChildren(document.createTextNode('加载较慢？'));
        const retry = document.createElement('button');
        retry.type = 'button';
        retry.textContent = '重新加载';
        retry.addEventListener('click', () => startPlayer(player));
        status.appendChild(retry);
        const sourceButton = player.closest('[data-media-card]')?.querySelector('[data-media-open]');
        if (sourceButton) {
          const open = document.createElement('button');
          open.type = 'button'; open.textContent = '打开原页面';
          open.addEventListener('click', () => sourceButton.click());
          status.appendChild(open);
        }
      };
      iframe.addEventListener('load', () => {
        if (frame.firstChild !== iframe || signal.aborted) return;
        clearTimeout(playerTimers.get(player));
        // Cross-origin load cannot prove playback succeeded. Keep a quiet retry entry.
        status.textContent = '播放有问题？';
        const retry = document.createElement('button');
        retry.type = 'button'; retry.textContent = '重试';
        retry.addEventListener('click', () => startPlayer(player));
        status.appendChild(retry);
        status.classList.add('is-ready');
      }, { once: true });
      iframe.addEventListener('error', showRecovery, { once: true });
      playerTimers.set(player, setTimeout(showRecovery, 12000));
    }

    players.forEach(player => {
      const launch = player.querySelector('[data-media-play]');
      if (launch) launch.addEventListener('click', () => startPlayer(player), { signal });
    });

    function hasOverflow(description) {
      const style = window.getComputedStyle(description);
      const lineHeight = Number.parseFloat(style.lineHeight) || 28;
      const previewLines = Number.parseInt(style.getPropertyValue('--media-description-lines'), 10) || 5;
      return description.scrollHeight > lineHeight * previewLines + 2;
    }

    function prepareDescription(description, collapsible) {
      description.classList.toggle('is-collapsible', collapsible);
      let toggle = descriptionToggles.get(description);
      if (toggle) { toggle.hidden = !collapsible; return; }
      if (!collapsible) return;

      toggle = document.createElement('button');
      toggle.type = 'button';
      toggle.className = 'media-description-toggle';
      toggle.setAttribute('aria-expanded', 'false');
      description.id = description.id || `media-description-${descriptions.indexOf(description) + 1}`;
      toggle.setAttribute('aria-controls', description.id);
      toggle.textContent = '展开介绍';
      toggle.addEventListener('click', () => {
        const expanded = description.classList.toggle('is-expanded');
        toggle.setAttribute('aria-expanded', String(expanded));
        toggle.textContent = expanded ? '收起介绍' : '展开介绍';
      }, { signal });
      description.parentElement.querySelector('.media-actions').prepend(toggle);
      descriptionToggles.set(description, toggle);
    }

    let observer, descriptionFrame;
    function measureDescriptions() {
      if (signal.aborted || descriptionFrame) return;
      descriptionFrame = requestAnimationFrame(() => {
        descriptionFrame = null;
        // Read in one batch before inserting toggles, avoiding a layout per card.
        const visible = descriptions.filter(description => description.clientWidth);
        const overflow = visible.map(hasOverflow);
        visible.forEach((description, index) => prepareDescription(description, overflow[index]));
      });
    }

    document.addEventListener('aike:before-navigate', () => {
      controller.abort();
      clearTimeout(searchTimer);
      cancelAnimationFrame(descriptionFrame);
      coverObserver?.disconnect();
      observer?.disconnect();
      players.forEach(stopPlayer);
      descriptions.forEach(description => {
        descriptionToggles.get(description)?.remove();
        description.classList.remove('is-collapsible', 'is-expanded');
      });
      delete archive.dataset.ready;
    }, { once: true });

    applyFilters();
    queueCovers();
    if ('ResizeObserver' in window) {
      const widths = new WeakMap();
      observer = new ResizeObserver(entries => {
        if (signal.aborted) return;
        entries.forEach(({ target, contentRect }) => {
          if (widths.get(target) === contentRect.width) return;
          widths.set(target, contentRect.width);
          measureDescriptions();
        });
      });
      descriptions.forEach(description => observer.observe(description));
    } else {
      window.addEventListener('resize', measureDescriptions, { passive: true, signal });
    }
    document.fonts?.ready.then(measureDescriptions);
  }

  document.addEventListener('aike:navigate', initMediaArchive);
  document.readyState === 'loading'
    ? document.addEventListener('DOMContentLoaded', initMediaArchive, { once: true })
    : initMediaArchive();
})();
