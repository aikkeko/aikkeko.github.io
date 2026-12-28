'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { checkPages } = require('../check-pages');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-pages-'));
  t.after(() => {
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('blog-pages-')) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  const write = (file, data) => {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), typeof data === 'string' ? data : JSON.stringify(data));
  };
  const site = 'https://example.org/blog/';
  const page = route => '<title>文学</title><link rel="canonical" href="' + site + route + '">';
  const post = 'notes/甲/index.html';
  const url = 'notes/%E7%94%B2/';
  write('_config.yml', 'url: ' + site);
  write('.content-backups/hexo/routes.json', {
    root: '/blog/', index: 'index.html', sitemap: ['data/map.xml'], posts: [{ route: post }]
  });
  const output = (file, data) => write('public/' + file, data);
  output('index.html', page('') + '<a href="' + url + '#章节">文</a><link rel="manifest" href="app.json">');
  output(post, page(url) + '<h1>甲</h1><h1 id="章节">乙</h1><a href="https://other.net/"></a>');
  output('offline.html', 'offline');
  output('data/map.xml', '<urlset><url><loc>' + site + url + '</loc></url></urlset>');
  output('app.json', { icons: [{ src: './images/covers/a.webp' }] });
  output('images/covers/a.webp', 'image');
  return { output, page, post, url, run: () => checkPages(root) };
}

test('custom paths, encoded section links, multiple article headings and no feed', t => {
  const { output, page, post, url, run } = fixture(t);
  run();
  output(post, page(url) + '<a href="../../#missing">bad</a>');
  assert.throws(run, /missing anchor/);
  output(post, page('') + '<h1 id="章节">乙</h1>');
  assert.throws(run, /incorrect canonical/);
});

test('checks srcset candidates, scripts, CSS assets, manifest icons and private files', t => {
  const { output, run } = fixture(t);
  output('offline.html', '<img srcset="images/covers/a.webp 1x,images/covers/b.webp 2x"><script src="app.js?v=2"></script>');
  output('main.css', 'body{background:url("texture.png")}');
  output('app.json', { icons: [{ src: 'icon.png' }] });
  output('images/covers/_manifest.json', {});
  assert.throws(run, error => ['b.webp', 'app.js', 'texture.png', 'icon.png', '_manifest.json']
    .every(part => error.message.includes(part)));
});

test('published posts must be reachable from the homepage and listed in the sitemap', t => {
  const { output, page, run } = fixture(t);
  output('index.html', page(''));
  assert.throws(run, /missing from navigation/);
  output('data/map.xml', '<urlset/>');
  assert.throws(run, /missing article/);
});
