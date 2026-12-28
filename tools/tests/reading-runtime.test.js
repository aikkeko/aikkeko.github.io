'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = name => fs.readFileSync(path.resolve(__dirname, '../..', name), 'utf8');
const bookmark = source('themes/next/source/js/bookmark.js');
const key = 'bookmark/essay/';

// Give the article real block boundaries without relying on a browser layout
// engine. Every reload may wrap the same paragraphs at a different width.
function openArticle(storage, { hash = '', height = 200, count = 25 } = {}) {
  const window = new EventTarget();
  const document = new EventTarget();
  const button = new EventTarget();
  const state = { window, document, button, prompted: false, offset: 0 };
  const blocks = Array.from({ length: count }, (_, i) => ({
    getBoundingClientRect: () => ({ top: i * (height + 24) + state.offset - window.scrollY, height })
  }));
  const article = {
    getBoundingClientRect: () => ({ top: -window.scrollY, bottom: 8000 - window.scrollY }),
    querySelectorAll: () => blocks
  };
  Object.assign(document, {
    body: { classList: { contains: () => false }, appendChild: () => { state.prompted = true; } },
    documentElement: { scrollHeight: 8000 },
    querySelector: selector => selector === '.post-body' ? article : null,
    createElement: () => ({
      setAttribute() {}, remove() {}, querySelector: selector =>
        selector === '.reading-resume-action' ? button : new EventTarget()
    })
  });
  Object.assign(window, {
    scrollY: 0, innerHeight: 600,
    scrollTo: ({ top }) => { window.scrollY = top; },
    matchMedia: () => ({ matches: true }),
    setTimeout: callback => callback()
  });
  vm.runInNewContext(bookmark, {
    window, document, history: {}, location: { pathname: '/essay/', hash },
    CONFIG: { page: { isPost: true }, bookmark: { save: 'auto' } },
    localStorage: { getItem: id => storage.get(id) ?? null,
      setItem: (id, value) => storage.set(id, value), removeItem: id => storage.delete(id) },
    requestAnimationFrame: callback => callback()
  });
  document.dispatchEvent(new Event('DOMContentLoaded'));
  return state;
}

test('a delayed load cannot jump to the top and resume follows the same paragraph after reflow', () => {
  const storage = new Map();
  const first = openArticle(storage);
  first.window.scrollY = 4 * 224 + 100 - 96; // Halfway through the fifth paragraph.
  first.window.dispatchEvent(new Event('load'));
  first.window.dispatchEvent(new Event('pageshow'));
  assert.equal(first.window.scrollY, 900);
  first.window.dispatchEvent(new Event('pagehide'));
  assert.equal(storage.get(key), '900');

  const second = openArticle(storage, { height: 400 });
  assert.ok(second.prompted);
  assert.equal(second.window.scrollY, 0);
  second.offset = 350; // An image above the paragraph loaded after the prompt.
  second.button.dispatchEvent(new Event('click'));
  assert.equal(second.window.scrollY, 4 * 424 + 200 + 350 - 96);

  const edited = openArticle(storage, { height: 400, count: 23 });
  edited.button.dispatchEvent(new Event('click'));
  assert.equal(edited.window.scrollY, 900);
});

test('legacy bookmarks survive a brief visit, a fragment link and invalid anchor data', () => {
  const storage = new Map([[key, '1800'], [key + ':anchor', 'invalid']]);
  const link = openArticle(storage, { hash: '#chapter' });
  assert.equal(link.prompted, false);
  link.window.dispatchEvent(new Event('pagehide'));
  assert.equal(storage.get(key), '1800');
  const next = openArticle(storage);
  assert.ok(next.prompted);
  next.button.dispatchEvent(new Event('click'));
  assert.equal(next.window.scrollY, 1800);
});

test('only configured eager comments can start a third-party connection in the head', () => {
  const config = { repo: 'owner/repo', repo_id: 'id', category: 'category', category_id: 'cid' };
  const filters = {};
  const hexo = { extend: { filter: { register: (name, callback) => { filters[name] = callback; } } },
    locals: { get: () => ({ comments: config }) } };
  vm.runInNewContext(source('scripts/giscus-comments.js'), { hexo });
  const inject = () => {
    const result = {};
    filters.theme_inject({
      head: { raw: (name, content) => { result.head = content; } },
      comment: { raw: (name, content, locals) => { result.comment = locals; } }
    });
    return result;
  };
  const lazy = inject();
  assert.equal(lazy.head, undefined);
  assert.equal(lazy.comment.loading, 'lazy');
  assert.equal(lazy.comment.surface_home, false);
  config.lazy = false;
  assert.match(inject().head, /preconnect/);
  config.repo_id = '';
  assert.equal(inject().head, undefined);
  config.enabled = false;
  config.show_unconfigured = true;
  assert.deepEqual(inject(), {});
});
