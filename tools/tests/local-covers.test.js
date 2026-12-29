'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const nunjucks = require('nunjucks');

function picture(width, height) {
  const bytes = Buffer.alloc(30);
  bytes.write('VP8X', 12);
  bytes.writeUIntLE(width - 1, 24, 3);
  bytes.writeUIntLE(height - 1, 27, 3);
  return bytes;
}

const original = 'a'.repeat(32), thumb = 'b'.repeat(32), card = 'c'.repeat(32);
const image = hash => '/images/covers/' + hash + '.webp';
function load(manifest, files) {
  const helpers = {};
  const hexo = { source_dir: 'source', extend: {
    helper: { register(name, handler) { helpers[name] = handler; } },
    filter: { register() {} }
  } };
  const fakeFs = {
    existsSync(file) { return file.endsWith('_manifest.json') || !!files[path.basename(file, '.webp')]; },
    readFileSync(file) { return file.endsWith('_manifest.json') ? JSON.stringify(manifest) : files[path.basename(file, '.webp')]; }
  };
  vm.runInNewContext(fs.readFileSync(require.resolve('../../scripts/local-covers'), 'utf8'), {
    hexo, require: name => name === 'fs' ? fakeFs : require(name)
  });
  return helpers;
}

test('responsive jackets use actual local widths, deduplicate and retain the original fallback', () => {
  const files = { [original]: picture(830, 1200), [thumb]: picture(640, 925), [card]: picture(176, 254) };
  const helpers = load({ covers: { book: original }, thumbnails: { book: thumb },
    variants: { [original]: [thumb, card, 'd'.repeat(32)] } }, files);
  assert.equal(helpers.cover_srcset('book'), image(card) + ' 176w, ' + image(thumb) + ' 640w, ' + image(original) + ' 830w');
  assert.equal(helpers.cover_url('book'), image(original));
  assert.equal(helpers.thumbnail_url('book'), image(thumb));
  assert.equal(helpers.portrait_cover('book'), true);
  delete files[card];
  assert.equal(helpers.cover_srcset('book'), image(thumb) + ' 640w, ' + image(original) + ' 830w');
});

test('older manifests and media-only thumbnails remain usable', () => {
  const helpers = load({ covers: { post: original }, thumbnails: { post: thumb, radio: card } },
    { [original]: picture(1000, 500), [thumb]: picture(640, 320), [card]: picture(720, 450) });
  assert.equal(helpers.cover_srcset('post'), image(thumb) + ' 640w, ' + image(original) + ' 1000w');
  assert.equal(helpers.thumbnail_size('radio').height, 450);
  assert.equal(helpers.thumbnail_size('radio').width, 720);
  assert.equal(helpers.cover_srcset('radio'), '');
  assert.equal(helpers.thumbnail_url('radio'), image(card));
});

test('missing files and newly edited cover URLs keep plain src and omit srcset', () => {
  const helpers = load({ covers: { old: original }, variants: { [original]: [card] } }, { [card]: picture(176, 200) });
  assert.equal(helpers.cover_srcset('old'), '');
  const url = 'https://example.org/new.jpg?a=1&b=2';
  const entry = fs.readFileSync(path.resolve(__dirname, '../../themes/next/layout/_partials/post/entry.swig'), 'utf8');
  const fragment = entry.slice(0, entry.indexOf('<div class="post-card-content">'));
  const html = nunjucks.renderString(fragment, { ...helpers, article_cover: () => url, url_for: () => '/' });
  assert.match(html, /src="https:\/\/example\.org\/new\.jpg\?a=1&amp;b=2"/);
  assert.doesNotMatch(html, /\bsrcset=|\bsizes=/);
});
