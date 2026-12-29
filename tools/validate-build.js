'use strict';
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');
const yaml = require('js-yaml');
const vm = require('vm');

function outputFile(dir, relative) {
  const file = path.resolve(dir, relative.replace(/^\/+/, ''));
  if (!file.startsWith(path.resolve(dir) + path.sep)) throw new Error(`Unexpected build path: ${relative}`);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile() || !fs.statSync(file).size) {
    throw new Error(`Build missing or empty: ${relative}`);
  }
  return file;
}

function readSearch(file) {
  const text = fs.readFileSync(file, 'utf8');
  if (!file.endsWith('.xml')) return JSON.parse(text);
  const $ = cheerio.load(text, { xml: true });
  return $('entry').toArray().map(el => ({ url: $(el).find('url').text(), title: $(el).find('title').text() }));
}

function validate(root = path.resolve(__dirname, '..'), publicRoot = path.join(root, 'public')) {
  const metadata = path.join(root, '.content-backups', 'hexo', 'routes.json');
  if (!fs.existsSync(metadata)) throw new Error('Missing Hexo route manifest. Run npm run build first.');
  const routes = JSON.parse(fs.readFileSync(metadata, 'utf8'));
  const required = [routes.index, 'about/index.html', 'media/index.html', 'tags/index.html', 'categories/index.html',
    'resources/index.html', 'css/main.css', 'sw.js', 'offline.html', 'manifest.json', ...routes.sitemap, ...routes.feed];
  if (routes.archive) required.push(routes.archive);
  for (const file of required) outputFile(publicRoot, file);
  for (const name of fs.readdirSync(path.join(publicRoot, 'js')).filter(name => name.endsWith('.js'))) {
    new vm.Script(fs.readFileSync(path.join(publicRoot, 'js', name), 'utf8'), { filename: name });
  }
  if (fs.existsSync(path.join(publicRoot, 'js/reading-audio.js'))) {
    const file = outputFile(publicRoot, 'audio/reading.json');
    const { base64 } = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (!base64 || Buffer.from(base64, 'base64').toString('base64') !== base64) {
      throw new Error('Invalid reading music package');
    }
    if (fs.existsSync(path.join(publicRoot, 'audio/ambi9.mp3'))) {
      throw new Error('Remove the old direct music URL before publishing');
    }
  }
  const worker = fs.readFileSync(path.join(publicRoot, 'sw.js'), 'utf8');
  new vm.Script(worker, { filename: 'sw.js' });
  const offline = cheerio.load(fs.readFileSync(path.join(publicRoot, 'offline.html'), 'utf8'));
  offline('script:not([src])').each((index, script) => {
    new vm.Script(offline(script).html(), { filename: `offline.html script ${index + 1}` });
  });
  const registry = yaml.load(fs.readFileSync(path.join(root, 'source/_data/archive.yml'), 'utf8'));
  const search = readSearch(outputFile(publicRoot, routes.search.path));
  const indexed = new Map(search.map(item => [item.url, item.title]));
  const visible = new Map(routes.posts.map(post => [post.source, post]));
  const used = new Set();
  for (const [key, article] of Object.entries(registry.articles)) {
    const source = '_posts/' + article.post_file;
    if (routes.hidden.includes(source)) continue;
    const entry = visible.get(source);
    if (!entry || entry.id !== article.id || entry.key !== key) throw new Error(`Article identity mismatch: ${source}`);
    const { route } = entry;
    if (used.has(route)) throw new Error(`Duplicate article URL: ${route}`);
    used.add(route);
    if (routes.search.field !== 'page' && indexed.get(entry.url) !== article.title) {
      throw new Error(`Search URL or title mismatch: ${route}`);
    }
    const post = cheerio.load(fs.readFileSync(outputFile(publicRoot, route), 'utf8'));
    if (!post('.post-body').length) throw new Error(`Missing article body: ${route}`);
    const anchors = post('.post-body h2[id], .post-body h3[id]').map((_, el) => post(el).attr('id')).get();
    if (new Set(anchors).size !== anchors.length) throw new Error(`Duplicate heading anchors: ${route}`);
    if (post('.post-body img:not([loading])').length) throw new Error(`Article images missing loading hint: ${route}`);
    if (post('.post-body').text().trim().length > 3000 && !post('.long-text-chunk').length) throw new Error(`Long article not segmented: ${route}`);
  }
  const media = cheerio.load(fs.readFileSync(path.join(publicRoot, 'media/index.html'), 'utf8'));
  const mediaCount = registry.media?.items?.length || 0;
  if (media('[data-media-card]').length !== mediaCount) throw new Error('Generated media count does not match registry');
  const { version, cache } = JSON.parse(fs.readFileSync(path.join(root, 'site-version.json'), 'utf8'));
  const css = fs.readFileSync(path.join(publicRoot, 'css/main.css'), 'utf8');
  if (!css.includes(version)) throw new Error('Generated CSS version is stale');
  if (!worker.includes(`'blog-v${cache}'`)) throw new Error('Generated Service Worker version is stale');
  const info = JSON.parse(fs.readFileSync(outputFile(publicRoot, 'build-info.json'), 'utf8'));
  if (info.version !== version || info.cache !== cache) throw new Error('Build metadata is stale');
  console.log(`Build validation passed: ${used.size} articles, ${mediaCount} media records.`);
}
module.exports = { validate };
if (require.main === module) validate();
