/* global hexo */
'use strict';
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const directory = path.join(hexo.source_dir, 'images/covers');
const manifest = path.join(directory, '_manifest.json');
const { covers = {}, images = {}, sources = {}, thumbnails = {} } = fs.existsSync(manifest)
  ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};

function localUrl(hash) {
  if (!/^[a-f0-9]{32}$/.test(hash) || !fs.existsSync(path.join(directory, hash + '.webp'))) return;
  return '/images/covers/' + hash + '.webp';
}

hexo.extend.helper.register('cover_url', original => localUrl(covers[original]) || original);
hexo.extend.helper.register('thumbnail_url', original =>
  localUrl(thumbnails[original]) || localUrl(covers[original]) || original);

// Preserve the full book jacket on portrait artwork.
const portrait = new Set();
for (const hash of new Set(Object.values(covers))) {
  if (!localUrl(hash)) continue;
  const bytes = fs.readFileSync(path.join(directory, hash + '.webp'));
  if (bytes.toString('ascii', 12, 16) === 'VP8X' && bytes.readUIntLE(27, 3) > bytes.readUIntLE(24, 3)) portrait.add(hash);
}
hexo.extend.helper.register('portrait_cover', url => portrait.has(covers[url]));

hexo.extend.filter.register('after_post_render', data => {
  if (data.layout !== 'post' || !/<img\b/i.test(data.content)) return data;
  // Keep the original src for links, feeds and readers without srcset support.
  // Insert attributes at the tag offsets to leave all other markup untouched.
  const $ = cheerio.load(data.content, { sourceCodeLocationInfo: true }, false);
  for (const node of $('img[src]').toArray().reverse()) {
    const { src, width, height, srcset } = node.attribs;
    const size = images[src];
    const local = localUrl(sources[src]);
    const offset = node.sourceCodeLocation?.startTag?.startOffset;
    let attrs = '';
    if (width == null && height == null && Array.isArray(size) && size.length === 2 && size.every(n => Number.isInteger(n) && n > 0)) {
      attrs += ' width="' + size[0] + '" height="' + size[1] + '"';
    }
    if (local && srcset == null) attrs += ' srcset="' + local + ' 1x"';
    if (!attrs || offset == null) continue;
    data.content = data.content.slice(0, offset + 4) + attrs + data.content.slice(offset + 4);
  }
  return data;
}, 19);
