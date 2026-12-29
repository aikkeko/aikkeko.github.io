'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const nunjucks = require('nunjucks');
const cheerio = require('cheerio');

const page = fs.readFileSync(path.resolve(__dirname, '../../themes/next/layout/page.swig'), 'utf8');
const panel = page.match(/<section class="media-archive"[^]*?<\/section>/)[0];
const renderer = new nunjucks.Environment(null, { autoescape: false });
const items = [
  { id: 'first', title: '【电台】Ep.01 新节目 <今晚>', tags: ['测试'], cover: 'original', embed: '/player/' },
  { id: 'second', title: '「电台」访谈', cover: 'https://example.org/cover.jpg?a=1&b=2' },
  { id: 'third', title: '不带栏目的标题 & 其他', platform: '本地' },
  { id: 'last', title: '「独立题名」', platform: '本地' }
];

test('media titles retain punctuation and distinguish series prefixes from complete titles', () => {
  const $ = cheerio.load(renderer.renderString(panel, {
    media_items: items, thumbnail_url: url => url, thumbnail_size: () => undefined, cover_srcset: () => ''
  }));
  assert.deepEqual($('.media-card-title').toArray().map(el => $(el).text()), items.map(item => item.title));
  assert.deepEqual($('.media-series').toArray().map(el => $(el).text().trim()), ['【电台】Ep.01', '「电台」']);
  assert.equal($('.media-card-title').children(':not(.media-series)').length, 0);
});

test('media artwork reserves the local aspect ratio and keeps updated or absent covers usable', () => {
  const $ = cheerio.load(renderer.renderString(panel, {
    media_items: items,
    thumbnail_url: url => url === 'original' ? '/images/covers/example.webp' : url,
    cover_srcset: url => url === 'original' ? '/images/covers/example.webp 704w' : '',
    thumbnail_size: url => url === 'original' ? { width: 704, height: 440 } : undefined
  }));
  const covers = $('.media-card-cover');
  assert.equal(covers.first().attr('style'), 'aspect-ratio: 704 / 440');
  assert.equal(covers.first().find('[data-cover]').attr('data-cover'), '/images/covers/example.webp');
  assert.equal(covers.first().find('[data-cover]').attr('data-candidates'), '/images/covers/example.webp 704w');
  assert.equal(covers.eq(1).find('[data-cover]').attr('data-candidates'), undefined);
  assert.equal(covers.eq(1).find('[data-cover]').attr('data-cover'), items[1].cover);
  assert.equal(covers.eq(1).attr('style'), undefined);
  assert.equal(covers.eq(2).find('[data-cover]').length, 0);
  assert.equal(covers.eq(2).find('.media-mark-title').text(), '本地');
  assert.equal($('iframe').length, 0);
});
