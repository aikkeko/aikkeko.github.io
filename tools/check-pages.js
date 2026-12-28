'use strict';
const fs = require('node:fs');
const path = require('node:path');
const cheerio = require('cheerio');
const yaml = require('js-yaml');

function checkPages(root = path.resolve(__dirname, '..')) {
  const dir = path.join(root, 'public');
  const read = file => fs.readFileSync(path.join(dir, file), 'utf8');
  const config = yaml.load(fs.readFileSync(path.join(root, '_config.yml'), 'utf8'));
  const routes = JSON.parse(fs.readFileSync(path.join(root, '.content-backups/hexo/routes.json'), 'utf8'));
  const site = new URL(routes.root, config.url);
  const files = new Set(), pages = new Map(), canonicals = new Set(), links = [], errors = new Set();
  const report = (file, issue) => errors.add(file + ' → ' + issue);
  function scan(prefix) {
    for (const item of fs.readdirSync(path.join(dir, prefix), { withFileTypes: true })) {
      const file = prefix + item.name;
      if (item.isDirectory()) scan(file + '/');
      else if (!item.isFile() || item.name.toLowerCase() === '_manifest.json') report(file, 'private or linked file');
      else files.add(file);
    }
  }
  scan('');

  // Use the exact spelling emitted by Hexo, including case on Windows.
  function resolve(file, value) {
    try {
      const url = new URL(value, new URL(file.split('/').map(encodeURIComponent).join('/'), site));
      if (url.origin !== site.origin || !url.pathname.startsWith(site.pathname)) return;
      const name = decodeURIComponent(url.pathname.slice(site.pathname.length));
      const target = [name, name + '.html', path.posix.join(name, 'index.html')].find(key => files.has(key));
      if (!target) report(file, 'missing ' + value);
      return { target, fragment: decodeURIComponent(url.hash.slice(1)) };
    } catch {
      report(file, 'invalid URL ' + value);
    }
  }
  const manifests = new Set();
  for (const file of files) {
    if (file.endsWith('.css')) {
      for (const match of read(file).replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
        if (!match[2].startsWith('#')) resolve(file, match[2]);
      }
    }
    if (!file.endsWith('.html')) continue;
    const $ = cheerio.load(read(file));
    pages.set(file, new Set($('[id], a[name]').map((_, el) => el.attribs.id || el.attribs.name).get()));
    if (file !== 'offline.html') {
      const canonical = $('head link[rel~="canonical"]');
      if ($('head title').length !== 1 || !$('head title').text().trim()) report(file, 'missing or duplicate title');
      const url = canonical.attr('href');
      const page = url && resolve(file, url);
      if (canonical.length !== 1 || !/^https?:\/\//.test(url) || page?.target !== file || page.fragment ||
          canonicals.has(page.target)) report(file, 'missing, duplicate or incorrect canonical');
      if (page?.target) canonicals.add(page.target);
    }
    $('[href], [src], [poster], [srcset], [imagesrcset]').each((_, el) => {
      for (const attr of ['href', 'src', 'poster']) {
        const value = el.attribs[attr];
        if (!value) continue;
        const ref = resolve(file, value);
        if (!ref?.target) continue;
        if (el.name === 'link' && el.attribs.rel === 'manifest') manifests.add(ref.target);
        if (el.name === 'a') links.push({ file, value, ...ref });
      }
      for (const srcset of [el.attribs.srcset, el.attribs.imagesrcset]) {
        if (!srcset) continue;
        // Commas inside a data URL belong to the URL, not a new candidate.
        for (const match of srcset.matchAll(/(?:^|,)\s*(data:\S+|[^,\s]+)(?:\s+[^,]*)?/gi)) resolve(file, match[1]);
      }
    });
    $('meta[property="og:image"], meta[name="twitter:image"]').each((_, el) => {
      if (el.attribs.content) resolve(file, el.attribs.content);
    });
  }
  for (const { file, target, value, fragment } of links) {
    if (fragment && pages.has(target) && !fragment.startsWith(':~:text=') && !pages.get(target).has(fragment)) {
      report(file, 'missing anchor ' + value);
    }
  }
  for (const file of manifests) {
    const manifest = JSON.parse(read(file));
    if (manifest.start_url) resolve(file, manifest.start_url);
    for (const resource of [...manifest.icons || [], ...manifest.screenshots || []]) resolve(file, resource.src);
  }
  const navigation = new Map();
  const articles = new Set(routes.posts.map(post => post.route));
  for (const { file, target } of links) {
    if (articles.has(file)) continue;
    if (!navigation.has(file)) navigation.set(file, []);
    navigation.get(file).push(target);
  }
  const linked = new Set([routes.index]);
  for (const file of linked) {
    for (const target of navigation.get(file) || []) linked.add(target);
  }
  for (const { route } of routes.posts) {
    if (!linked.has(route)) report(route, 'published article missing from navigation');
  }
  for (const file of routes.sitemap) {
    const xml = file.endsWith('.xml') && cheerio.load(read(file), { xml: true });
    const entries = xml ? xml('url > loc').map((_, el) => xml(el).text().trim()).get() : read(file).trim().split(/\s+/);
    const listed = new Set(entries.map(value => resolve(file, value)?.target));
    for (const { route } of routes.posts) if (!listed.has(route)) report(file, 'missing article ' + route);
  }
  if (errors.size) throw new Error([...errors].join('\n'));
  console.log(`Checked ${pages.size} HTML pages, ${links.length} internal links and ${routes.posts.length} published articles.`);
}
module.exports = { checkPages };
if (require.main === module) {
  try { checkPages(); } catch (error) { console.error(error.message); process.exitCode = 1; }
}
