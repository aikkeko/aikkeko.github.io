// A single transparent film over the illustration. No work over reading text.
(() => {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const toggle = document.querySelector('.snow-toggle');
  const preference = 'aike-snow';
  let enabled = true;
  try { enabled = localStorage.getItem(preference) !== 'off'; } catch {}

  // Depth controls size and ascent. A slow shared crosswind carries the
  // separate eddies so the flakes never scroll as a single tiled texture.
  function snowfall(canvas, ctx, scene) {
    const strip = scene === 'strip';
    const quiet = scene === 'menu' || scene === 'print';
    const flakes = [];
    let width, height, frame, last, time = 0;
    function size() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(devicePixelRatio, 1.5, Math.sqrt(1800000 / (width * height)));
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      // The narrow landscape headers fade at both sides. Keep a visible
      // group in the middle even on a small phone.
      const density = strip ? 1450 : quiet ? 6100 : 4100;
      const minimum = strip ? 28 : scene === 'print' ? 26 : quiet ? 46 : 64;
      const count = Math.min(210, Math.max(minimum, Math.round(width * height / density)));
      if (flakes.length > count) flakes.length = count;
      while (flakes.length < count) {
        const depth = Math.random() ** 1.6;
        flakes.push({
          u: Math.random(), v: Math.random(), phase: Math.random() * 6.28,
          speed: (12 + depth * 31 + Math.random() * 6) * (strip ? .65 : 1),
          radius: (.77 + depth * 1.65) * (strip ? .94 : 1),
          light: (.58 + depth * .41) * (quiet ? .91 : 1)
        });
      }
    }
    function draw(now) {
      frame = requestAnimationFrame(draw);
      if (last !== undefined && now - last < 1000 / 30 - 1) return;
      const dt = last === undefined ? 0 : Math.min((now - last) / 1000, .08);
      last = now;
      if (!width || !height) return;
      time += dt;
      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = scene === 'lamps' || scene === 'print' ? '#fffce0' : '#eff8ff';
      const wind = 5 * Math.sin(time * .48) + 2 * Math.sin(time * 1.16);
      for (const flake of flakes) {
        const angle = flake.phase + time * (.6 + flake.radius * .29);
        flake.v -= dt * flake.speed * (1 + .12 * Math.sin(angle)) / height;
        if (flake.v < 0) {
          flake.v++;
          flake.u = Math.random();
        }
        flake.u += dt * (wind + (3 + flake.radius * 5) * Math.cos(angle)) / width;
        flake.u -= Math.floor(flake.u);
        const x = flake.u * width, y = flake.v * height;
        const fade = Math.min(1, flake.v * 10, (1 - flake.v) * 10, x / 16, (width - x) / 16);
        const light = flake.light * fade * (.87 + .13 * Math.sin(angle * 1.7));
        const r = flake.radius;
        if (r > 1.54) {
          ctx.globalAlpha = light * .14;
          ctx.beginPath();
          ctx.arc(x, y, r * 1.7, 0, 2 * Math.PI);
          ctx.fill();
        }
        ctx.globalAlpha = light;
        ctx.fillRect(x - r, y - r * .62, r * 2, r * 1.24);
        if (r > 1.15) ctx.fillRect(x - r * .48, y - r, r * .96, r * 2);
      }
    }
    const resize = new ResizeObserver(size);
    resize.observe(canvas);
    size();
    frame = requestAnimationFrame(draw);
    return () => {
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }

  function init() {
    const host = document.querySelector('main [data-snow]');
    if (!host || !window.IntersectionObserver || !window.ResizeObserver) return;
    const canvas = document.createElement('canvas');
    canvas.className = 'rising-snow';
    canvas.setAttribute('aria-hidden', 'true');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const controller = new AbortController();
    const { signal } = controller;
    let visible = false, leaving = false, stop;
    function update() {
      if (signal.aborted) return;
      const scene = host.dataset.scene || host.dataset.snow;
      const available = !reduced.matches && !['city', 'sunset'].includes(scene);
      if (toggle) {
        toggle.hidden = !available;
        toggle.setAttribute('aria-pressed', String(enabled));
        toggle.title = enabled ? '关闭飘雪' : '开启飘雪';
      }
      const active = available && enabled && visible && !leaving && !document.hidden &&
        !document.querySelector('dialog[open]');
      if (stop && active && canvas.dataset.scene === scene) return;
      stop?.();
      stop = null;
      canvas.remove();
      if (!active) return;
      canvas.dataset.scene = scene;
      if (scene === 'strip') host.prepend(canvas);
      else host.append(canvas);
      stop = snowfall(canvas, ctx, scene);
    }
    // An edge touching the sticky header counts as intersecting even when
    // no pixels are visible. Stop drawing at the "start reading" anchor too.
    const threshold = .001;
    const view = new IntersectionObserver(entries => {
      visible = entries[entries.length - 1].intersectionRatio >= threshold;
      update();
    }, { rootMargin: '-64px 0px 0px 0px', threshold });
    view.observe(host);
    const changes = new MutationObserver(update);
    changes.observe(host, { attributes: true, attributeFilter: ['data-scene'] });
    toggle?.addEventListener('click', () => {
      enabled = !enabled;
      try { localStorage.setItem(preference, enabled ? 'on' : 'off'); } catch {}
      update();
    }, { signal });
    reduced.addEventListener('change', update, { signal });
    document.addEventListener('visibilitychange', update, { signal });
    // A temporary image dialog removes itself on close, before the queued
    // toggle event can reach document. Catch close while it is still attached.
    const dialogChanged = event => {
      if (event.target.matches?.('dialog')) update();
    };
    document.addEventListener('toggle', dialogChanged, { signal, capture: true });
    document.addEventListener('close', dialogChanged, { signal, capture: true });
    window.addEventListener('pagehide', () => { leaving = true; update(); }, { signal });
    window.addEventListener('pageshow', () => { leaving = false; update(); }, { signal });
    document.addEventListener('aike:before-navigate', () => {
      controller.abort();
      view.disconnect();
      changes.disconnect();
      stop?.();
      canvas.remove();
      if (toggle) toggle.hidden = true;
    }, { once: true });
    update();
  }
  document.addEventListener('aike:navigate', init);
  init();
})();
