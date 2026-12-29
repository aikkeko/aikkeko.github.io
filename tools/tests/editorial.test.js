'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const helpers = {};
test('local illustrations offer the largest image without overriding links or inline icons', () => {
  const { readingMarkup } = require('../lib/long-text');
  const url = '/images/covers/' + 'a'.repeat(32) + '.webp';
  const image = '<img src="original.png" alt="雪" width="640" srcset="' + url + ' 1x">';
  const markup = '<p>' + image + '</p><p><a href="/existing/">' + image + '</a></p>' +
    '<p>文字' + image.replace('640', '24') + '</p><p>' + image.replace(url, 'https://example.org/x.png') + '</p>' +
    '<p><em>' + image.replace(url + ' 1x', url.replaceAll('aaaa', 'bbbb') + ' 416w, ' + url + ' 640w') + '</em>说明</p>';
  const $ = require('cheerio').load(readingMarkup(readingMarkup(markup)), null, false);
  assert.equal($('a[data-zoom]').length, 2);
  assert.equal($('em a[data-zoom]').attr('href'), url);
  assert.equal($('a[data-zoom]').attr('href'), url);
  assert.equal($('a[data-zoom] img').attr('src'), 'original.png');
  assert.equal($('a[data-zoom] img').attr('alt'), '雪');
  assert.equal($('a[href="/existing/"] img').length, 1);
  assert.equal($('img').length, 5);
});
const hexo = { extend: { helper: { register: (key, fn) => { helpers[key] = fn; } } } };
vm.runInNewContext(fs.readFileSync(require.resolve('../../scripts/editorial'), 'utf8'), { hexo, require });

test('chapter decoration preserves text, anchor targets and emphasis', () => {
  const { readingMarkup } = require('../lib/long-text');
  const html = '<h2 id="1"><a href="#1"></a><strong>1. 天空</strong></h2>' +
    '<p>这是<em>短语</em>。</p><p><em>' + '长引文'.repeat(35) + '</em></p><p>保留<strong>强调</strong></p>';
  const $ = require('cheerio').load(readingMarkup(html), null, false);
  assert.equal($('h2#1').text(), '1. 天空');
  assert.equal($('.chapter-label').text(), '1.');
  assert.equal($('a').attr('href'), '#1');
  assert.equal($('strong').text(), '强调');
  assert.equal($('.passage').length, 1);
  assert.equal($('em').length, 2);
  const title = '【序】 失败者们的启程: Angel Attack';
  const h = require('cheerio').load(readingMarkup('<h2 id="a">' + title + '</h2>'), null, false);
  assert.equal(h('#a').text(), title);
  assert.equal(h('.chapter-translation').text().trim(), 'Angel Attack');
});

test('titles preserve the text while protecting names and volume numbers', () => {
  const { parts, notes } = helpers.article_title('回到Vorkuta-5，|《Cross Game》、安达充与第十三卷');
  assert.equal(parts.find(s => s.keep).text, 'Vorkuta-5');
  assert.equal(notes.map(s => s.text).join(''), '《Cross Game》、安达充与第十三卷');
  assert.equal(notes.filter(s => s.keep).map(s => s.text).join('/'), '安达充/第十三卷');
  assert.ok(helpers.article_title('题名|《长书名》第十三卷吐槽').notes.some(s => s.keep && s.text === '第十三卷吐槽'));
});

test('keep original dialogue breaks, emphasis and spoiler warnings', () => {
  const { readingMarkup } = require('../lib/long-text');
  const html = '<blockquote><p>-第一句<br>-第二句</p><p>一行<br>——作者</p></blockquote>' +
    '<p><strong>注意：含有剧透</strong></p><p><strong>注意：含有剧透</strong>正文</p>';
  const $ = require('cheerio').load(readingMarkup(html), null, false);
  assert.equal($('.dialogue-line').text(), '-第一句-第二句');
  assert.equal($('br').length, 2);
  assert.equal($('strong.spoiler-note').length, 1);
  assert.equal($('strong').length, 2);
});

test('long numbered essays retain one list and link to the original items', () => {
  const { readingMarkup } = require('../lib/long-text');
  const items = Array.from({ length: 99 }, (_, i) => '<li>第' + (i + 1) + '条</li>').join('');
  const $ = require('cheerio').load(readingMarkup('<ol>' + items + '</ol>'), null, false);
  assert.equal($('ol').length, 1);
  assert.equal($('li').length, 99);
  assert.equal($('#entry-11').text(), '第11条');
  assert.equal($('#entry-91').attr('data-reading-range'), '91–99');
  assert.equal($('[data-reading-range]').length, 10);
  assert.doesNotMatch(readingMarkup('<ol reversed>' + items + '</ol>'), /data-reading-range/);
});

test('card excerpts preserve short texts and end quoted passages cleanly', () => {
  const sentence = '仿佛在2019年，这个世界に <A> & B';
  const parts = helpers.excerpt_parts(sentence);
  assert.equal(parts.map(p => p.text).join(''), sentence);
  assert.ok(parts.some(p => p.keep && p.text === '2019年'));
  assert.ok(parts.some(p => p.keep && p.text === '仿佛'));
  assert.equal(helpers.card_excerpt('<h2>第一节</h2><p>字母 A &amp; B。</p>'), '字母 A & B。');
  assert.equal(helpers.card_excerpt('“你知道你为什么而悲伤吗？' + '这是后文。'.repeat(12).replaceAll('。','')), '“你知道你为什么而悲伤吗？”');
  assert.equal(helpers.card_excerpt('这段文字长到能够单独作为摘要。' + '余'.repeat(80)), '这段文字长到能够单独作为摘要。');
  assert.equal(helpers.card_excerpt('🚃'.repeat(42)), '🚃'.repeat(38) + '…');
});

test('archive navigation skips empty months, deduplicates and counts entries', () => {
  const posts = ['2026/01', '2024/10', '2024/10', '2023/03'].map(value =>
    ({ date: { format: f => f === 'YYYY' ? value.slice(0, 4) : value } }));
  const period = helpers.archive_period.bind({ site: { posts }, config: { archive_dir: 'history' } });
  const current = period({ year: 2024, month: 10 });
  assert.equal(current.older.path, 'history/2023/03/');
  assert.equal(current.newer.path, 'history/2026/01/');
  assert.equal(current.count, 2);
  assert.equal(period({ year: 2023 }).older, undefined);
  assert.equal(period({ year: 2026 }).newer, undefined);
  assert.equal(period({}).count, 4);
});
