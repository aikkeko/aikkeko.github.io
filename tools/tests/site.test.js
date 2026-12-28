'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { acquire, routes } = require('../../scripts/build-guard');
const { validate } = require('../validate-build');
const { sourceState, assertSource, deploymentTarget, prepareStage, verifyPages } = require('../site');

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aike-site-'));
  t.after(() => {
    if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('aike-site-')) {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });
  const write = (name, content = 'ok') => {
    const file = path.join(root, name);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, typeof content === 'string' ? content : JSON.stringify(content));
  };
  return { root, write };
}

test('preview and build are mutually exclusive and a killed process cannot leave a permanent lock', t => {
  const { root } = fixture(t);
  const stopPreview = acquire(root, 'server');
  assert.throws(() => acquire(root, 'build'), /server.*already using/);
  stopPreview();
  const guard = require.resolve('../../scripts/build-guard');
  execFileSync(process.execPath, ['-e', 'require(process.argv[1]).acquire(process.argv[2], "server")', guard, root]);
  const finish = acquire(root, 'build');
  assert.throws(() => acquire(root, 'server'), /build.*already using/);
  const finishChild = acquire(root, 'generate', String(process.pid));
  finishChild();
  finish();
  assert.deepEqual(fs.readdirSync(path.join(root, '.content-backups/hexo')), []);
});

test('fresh checkout detects new untracked posts and edits to already-dirty files', t => {
  const { root, write } = fixture(t);
  const git = (...args) => execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  git('init', '-q');
  git('-c', 'user.email=fixture@example.org', '-c', 'user.name=Fixture', 'commit', '--allow-empty', '-m', 'fixture');
  assert.equal(sourceState(root).sourceDirty, false);
  write('source/_posts/新作.md', '初稿');
  const state = sourceState(root);
  assert.equal(state.sourceDirty, true);
  write('source/_posts/新作.md', '另一稿');
  assert.throws(() => assertSource(root, state), /Source changed/);
});

test('deployment staging retains CNAME, verifies payload and keeps private data out', t => {
  const { root, write } = fixture(t);
  const stage = path.join(root, 'stage'), output = path.join(root, 'public');
  write('stage/.git/HEAD', 'unchanged');
  write('stage/CNAME', 'blog.example.org');
  write('stage/stale.html');
  write('public/index.html', 'home');
  write('public/css/main.css', 'body{}');
  const result = prepareStage(output, stage);
  assert.equal(result.files, 2);
  assert.equal(fs.readFileSync(path.join(stage, 'CNAME'), 'utf8'), 'blog.example.org');
  assert.equal(fs.readFileSync(path.join(stage, '.git/HEAD'), 'utf8'), 'unchanged');
  assert.ok(fs.existsSync(path.join(stage, '.nojekyll')));
  assert.ok(!fs.existsSync(path.join(stage, 'stale.html')));
  write('public/CNAME', 'new.example.org');
  prepareStage(output, stage);
  assert.equal(fs.readFileSync(path.join(stage, 'CNAME'), 'utf8'), 'new.example.org');
  write('public/.content-backups/private');
  assert.throws(() => prepareStage(output, stage), /Private or linked/);
  assert.ok(!fs.existsSync(path.join(stage, '.content-backups')));
});

test('Pages verification ignores unrelated deployments, retries transport errors and reports a failed run', async () => {
  const repository = 'https://github.com/example/example.github.io.git';
  assert.throws(() => deploymentTarget({ deploy: { repository, branch: 'master' } }), /static branch/);
  const record = { ...deploymentTarget({ deploy: { repository, branch: 'main' } }), sha: 'abc' };
  const pages = { name: 'pages build and deployment', head_sha: 'abc', head_branch: 'main',
    status: 'completed', conclusion: 'success', html_url: 'https://github.com/example/example.github.io/actions/runs/1' };
  const response = (...runs) => Response.json({ workflow_runs: runs });
  const replies = [
    () => { throw new Error('offline'); },
    () => response({ ...pages, name: 'Deploy tests' }, { ...pages, head_sha: 'other' }, { ...pages, head_branch: 'master' }),
    () => response(pages)
  ];
  const pause = async () => {};
  assert.equal(await verifyPages(record, async () => replies.shift()(), pause), pages.html_url);
  assert.equal(replies.length, 0);
  await assert.rejects(verifyPages(record, async () => response({ ...pages, conclusion: 'failure' }), pause), /Pages failure/);
});

test('validation follows Hexo route, feed and search settings and detects missing same-title posts', t => {
  const { root, write } = fixture(t);
  const release = { version: '2026.09.23-01', cache: 168 };
  const posts = ['甲', '乙', '丙'].map((name, index) => ({
    source: '_posts/' + name + '.md', article_id: 'id' + index, source_key: 'key' + index, path: 'notes/' + name + '/'
  }));
  const registry = { articles: {}, media: { items: [] } };
  for (const post of posts) {
    registry.articles[post.source_key] = { id: post.article_id, title: '同名', post_file: path.basename(post.source) };
  }
  const config = {
    root: '/project/', index_generator: {}, archive_dir: 'chronology', feed: { enable: false },
    search: { path: 'db/index.json', field: 'post' }, sitemap: { path: 'custom-map.xml' }
  };
  const context = {
    config,
    model: () => ({ toArray: () => posts }),
    locals: { get: () => ({ toArray: () => posts.slice(0, 2) }) },
    route: { format: route => route.endsWith('/') ? route + 'index.html' : route }
  };
  const manifest = routes(context);
  write('.content-backups/hexo/routes.json', manifest);
  write('site-version.json', release);
  write('source/_data/archive.yml', registry);
  write('public/build-info.json', release);
  write('public/css/main.css', release.version);
  write('public/sw.js', "const CACHE_VERSION = 'blog-v168';");
  write('public/js/app.js', 'void 0');
  for (const file of ['index.html', 'about/index.html', 'categories/index.html', 'tags/index.html', 'resources/index.html',
    'media/index.html', 'chronology/index.html', 'custom-map.xml', 'manifest.json', 'offline.html']) write('public/' + file);
  for (const name of ['甲', '乙']) write('public/notes/' + name + '/index.html', '<div class="post-body">原文</div>');
  const search = ['甲', '乙'].map(name => ({ title: '同名', url: encodeURI('/project/notes/' + name + '/') }));
  write('public/db/index.json', search);
  validate(root);
  write('public/db/index.json', search.slice(0, 1));
  assert.throws(() => validate(root), /Search URL or title mismatch/);
  write('public/db/index.json', search);
  write('public/sw.js', "const CACHE_VERSION = 'blog-v123';");
  assert.throws(() => validate(root), /Service Worker version is stale/);
});
