'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

test('offline directory lists newest existing page cache without creating old caches', async () => {
  const html = fs.readFileSync(path.join(__dirname, '../../source/offline.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  for (const names of [['blog-v99-pages', 'blog-v166-pages', 'blog-v166-images'], []]) {
    const opened = [];
    const origin = 'https://aikkeko.github.io';
    const article = origin + '/2026-09-10-test.html';
    const list = { items: [], replaceChildren(...items) { this.items = items; } };
    const hint = {};
    const document = {
      getElementById: id => id === 'offlineHint' ? hint : list,
      createElement(tag) {
        if (tag !== 'template') return { appendChild(child) { this.child = child; } };
        return {
          set innerHTML(source) {
            const $ = require('cheerio').load(source);
            this.content = { querySelector(selector) {
              const target = $(selector);
              if (!target.length) return null;
              return { childNodes: target.contents().toArray().map(node => ({ textContent: $(node).text() })) };
            } };
          }
        };
      }
    };
    await vm.runInNewContext(script, {
      window: { caches: true }, location: { origin }, URL, document,
      caches: { keys: async () => names, open: async name => {
        opened.push(name);
        return {
          keys: async () => [{ url: article }, { url: origin + '/archives/' }, {url: 'https://example.org/'}],
          match: async req => new Response(req.url === article
            ? '<h1 class="post-banner-title">随笔<span>引言 &amp; 结语</span></h1>' : '<h1>归档</h1>')
        };
      } }
    });
    assert.deepEqual(opened, names.length ? ['blog-v166-pages'] : []);
    assert.equal(list.items.length, names.length ? 1 : 0);
    assert.equal(hint.textContent, names.length ? '当前页面暂时打不开。你还可以离线阅读下方的 1 篇文章。' : undefined);
    if (names.length) {
      assert.equal(list.items[0].child.href, article);
      assert.equal(list.items[0].child.textContent, '随笔 | 引言 & 结语');
    } else assert.match(html, /暂无已缓存文章/);
  }
});

test('featured post uses stable identity when titles collide and restores prior sticky', () => {
  const source = fs.readFileSync(path.join(__dirname, '../../scripts/homepage-featured.js'), 'utf8');
  const posts = [{ title: '同名', article_id: 'first' }, { title: '同名', article_id: 'selected', sticky: 3 }];
  let callback, config = 'homepage:\n  featured_article: chosen\narticles:\n  chosen:\n    title: 同名\n    id: selected\n';
  vm.runInNewContext(source, {
    require: name => name === 'fs' ? { existsSync: () => true, readFileSync: () => config } : require(name),
    hexo: { base_dir: '.', extend: { filter: { register: (_, fn) => { callback = fn; } } },
      locals: { get: () => ({ toArray: () => posts }) }, log: { info() {}, warn() {} } }
  });
  callback(); assert.equal(posts[0].sticky, undefined); assert.equal(posts[1].sticky, 1000000);
  config = 'homepage: {}'; callback(); assert.equal(posts[1].sticky, 3);
});
