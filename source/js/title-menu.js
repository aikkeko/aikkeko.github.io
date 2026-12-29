(() => {
  'use strict';
  const scenes = [
    { key: 'menu', name: '主画面' },
    { key: 'street', name: '雪夜', landscape: '/images/zato/avenue.webp' },
    { key: 'city', name: '旧城' },
    { key: 'lamps', name: '雪灯', landscape: '/images/zato/lamps.webp' },
    { key: 'sunset', name: '落日', landscape: '/images/zato/sunset.webp' },
    { key: 'drift', name: '冰海', landscape: '/images/zato/drift.webp' }
  ];
  const number = n => String(n).padStart(2, '0');
  let selected = scenes[0];
  try {
    const key = localStorage.getItem('aike-cover');
    selected = scenes.find(scene => scene.key === key) || selected;
  } catch {}

  // Keep the chosen still behind the glass while navigation replaces <main>.
  function setBackdrop(scene) {
    const root = document.documentElement;
    if (scene.landscape) {
      root.dataset.backdrop = scene.key;
      root.style.setProperty('--city', 'url("' + scene.landscape + '")');
    } else {
      delete root.dataset.backdrop;
      root.style.removeProperty('--city');
    }
  }

  function initTitleMenu() {
    const stage = document.querySelector('.hero-section');
    const menu = stage?.querySelector('.title-menu');
    const button = menu?.querySelector('.scene-switch');
    const status = stage?.querySelector('.scene-status');
    if (!stage) return setBackdrop(selected);
    if (!button || !status || menu.dataset.ready === 'true') return;
    const counter = button.querySelector('.scene-index');
    const menuArt = stage.querySelector('.hero-art');
    const controller = new AbortController();
    const { signal } = controller;
    let cursor = 0;
    let pending;
    menu.dataset.ready = 'true';
    button.disabled = false;

    function describeScene() {
      const current = scenes.findIndex(scene => scene.key === stage.dataset.scene);
      if (counter) counter.textContent = number(current + 1) + '/' + number(scenes.length);
      button.setAttribute('aria-label', '切换场景，当前' + scenes[current].name + '，下一幕' + scenes[(cursor + 1) % scenes.length].name);
    }

    async function selectScene(index) {
      if (pending) return;
      // Advance even if one still is unavailable, e.g. during offline reading.
      cursor = index;
      const scene = scenes[index];
      if (stage.dataset.scene === scene.key) return describeScene();
      button.setAttribute('aria-busy', 'true');
      const art = scene.key === 'menu' ? menuArt : new Image();
      pending = art;
      art.alt = '';
      art.className = 'hero-art';
      if (art !== menuArt) art.src = scene.landscape || button.dataset[scene.key];
      try {
        await art.decode();
        if (signal.aborted) return;
        stage.querySelector('.hero-art').replaceWith(art);
        stage.dataset.scene = scene.key;
        stage.toggleAttribute('data-landscape', Boolean(scene.landscape));
        setBackdrop(scene);
        status.textContent = scene.name;
        selected = scene;
        try { localStorage.setItem('aike-cover', scene.key); } catch {}
      } catch {
        if (!signal.aborted) status.textContent = scene.name + '暂时无法加载，可继续切换场景';
      } finally {
        pending = null;
        if (!signal.aborted) {
          button.removeAttribute('aria-busy');
          describeScene();
        }
      }
    }

    document.addEventListener('aike:before-navigate', () => {
      controller.abort();
      pending?.removeAttribute('src');
      button.removeAttribute('aria-busy');
      delete menu.dataset.ready;
    }, { once: true });
    button.addEventListener('click', () => selectScene((cursor + 1) % scenes.length), { signal });
    menu.addEventListener('keydown', event => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[event.key];
      if (!step) return;
      event.preventDefault();
      const items = [...menu.querySelectorAll('a,button')].filter(item => !item.hidden && !item.disabled);
      if (items.length) items[(items.indexOf(document.activeElement) + step + items.length) % items.length].focus();
    }, { signal });
    describeScene();
    if (selected !== scenes[0]) selectScene(scenes.indexOf(selected));
  }

  document.addEventListener('aike:navigate', initTitleMenu);
  initTitleMenu();
})();
