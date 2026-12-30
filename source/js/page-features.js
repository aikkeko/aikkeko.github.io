// A full page and an in-place visit use the same initializers. Scripts install
// their own navigation listeners once, even if the reader changes pages fast.
(() => {
  'use strict';
  const base = new URL(document.currentScript.src);
  const features = [
    ['[data-snow]', 'rising-snow.js'],
    ['[data-media-archive]', 'media-archive.js'],
    ['.giscus-comments-body', 'reading-comments.js'],
    ['.reading-surface [data-zoom]', 'illustrations.js']
  ];
  const requested = new Set();
  function load() {
    for (const [selector, file] of features) {
      if (requested.has(file) || !document.querySelector(selector)) continue;
      requested.add(file);
      const script = document.createElement('script');
      script.src = new URL(file + base.search, base).href;
      script.onerror = () => requested.delete(file);
      document.head.appendChild(script);
    }
  }
  document.addEventListener('aike:navigate', load);
  load();
})();
