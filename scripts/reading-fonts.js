/* global hexo */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function readingFonts(folder) {
  const manifest = path.join(folder, '_reading.json');
  const subsets = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  return function renderFonts(page) {
    // Stable IDs select the subset. A changed or new article can immediately
    // use the full site font without waiting for the optional Python tool.
    const entry = subsets[page.article_id || (page.type === 'about' ? 'about' : '')];
    const files = ['book'];
    let range = '';
    if (entry?.extra && typeof page.raw === 'string') {
      const raw = page.raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
      const hash = createHash('sha256').update(raw).digest('hex');
      const part = 'book-' + hash.slice(0, 16);
      if (hash === entry.hash && fs.existsSync(path.join(folder, part + '.woff2')) &&
          fs.existsSync(path.join(folder, 'book-common.woff2'))) {
        files[0] = 'book-common';
        files.push(part);
        range = 'unicode-range:' + Array.from(entry.extra, c => 'U+' + c.codePointAt(0).toString(16)).join(',') + ';';
      }
    }
    const urls = files.map(name => '/fonts/' + name + '.woff2');
    const links = urls.map(url => `<link rel="preload" href="${url}" as="font" type="font/woff2" crossorigin>`);
    // Main CSS owns the persistent shared face. An unpartitioned page
    // overrides it here so the browser only requests the complete file.
    const face = `@font-face{font-family:"Aike Book";src:url("${urls.at(-1)}") format("woff2");font-display:optional;${range}}`;
    return links.join('') + '<style id="page-font">' + face + '</style>';
  };
}

module.exports = readingFonts;
if (typeof hexo !== 'undefined') {
  hexo.extend.helper.register('reading_fonts', readingFonts(path.join(hexo.source_dir, 'fonts')));
}
