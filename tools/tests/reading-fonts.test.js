'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const readingFonts = require('../../scripts/reading-fonts');

test('reading font preload only uses the shared and page-specific subsets for unchanged sources', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'reading-fonts-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  const page = { article_id: 'id', raw: '\uFEFF正文\r\n新行' };
  const hash = createHash('sha256').update('正文\n新行').digest('hex');
  const part = 'book-' + hash.slice(0, 16) + '.woff2';
  const manifest = { id: { hash, extra: '行𠀀' } };
  fs.writeFileSync(path.join(folder, '_reading.json'), JSON.stringify(manifest));
  const render = readingFonts(folder);
  const fallback = render(page);
  assert.match(fallback, /href="\/fonts\/book\.woff2"/);
  assert.doesNotMatch(fallback, /book-common|unicode-range/);
  for (const name of ['book-common.woff2', part]) fs.writeFileSync(path.join(folder, name), '');
  const html = render(page);
  assert.match(html, /href="\/fonts\/book-common\.woff2"/);
  assert.ok(html.includes('href="/fonts/' + part + '"'));
  assert.match(html, /<style id="page-font">[^<]*font-display:optional;unicode-range:U\+884c,U\+20000;/);
  assert.doesNotMatch(html, /\/fonts\/book\.woff2/);
  assert.equal(render({ ...page, article_id: 'different' }), fallback);
  assert.equal(render({ ...page, raw: '更新正文' }), fallback);
  assert.equal(render({ article_id: 'id' }), fallback);
});

test('checked-in font supplements exist and are smaller than the fallback', () => {
  const folder = path.join(__dirname, '../../source/fonts');
  const size = name => fs.statSync(path.join(folder, name + '.woff2')).size;
  const manifest = require('../../source/fonts/_reading.json');
  for (const { hash, extra } of Object.values(manifest)) {
    assert.match(hash, /^[a-f0-9]{64}$/);
    assert.ok(extra.length);
    assert.ok(size('book-common') + size('book-' + hash.slice(0, 16)) < size('book'));
  }
  for (const name of ['sign', 'deck']) {
    assert.ok(size(name + '-common') < size(name));
    assert.ok(size(name + '-extra') > 0);
  }
});
