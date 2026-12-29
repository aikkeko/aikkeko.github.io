/* global hexo */
'use strict';
const fs = require('fs');
const path = require('path');
const cheerio = require('cheerio');

const directory = path.join(hexo.source_dir, 'images/covers');
const manifest = path.join(directory, '_manifest.json');
const { covers = {}, images = {}, sources = {}, thumbnails = {}, variants = {} } = fs.existsSync(manifest)
  ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};

function localUrl(hash) {
  if (!/^[a-f0-9]{32}$/.test(hash) || !fs.existsSync(path.join(directory, hash + '.webp'))) return;
  return '/images/covers/' + hash + '.webp';
}

hexo.extend.helper.register('cover_url', original => localUrl(covers[original]) || original);
hexo.extend.helper.register('thumbnail_url', original =>
  localUrl(thumbnails[original]) || localUrl(covers[original]) || original);

// Read intrinsic widths instead of trusting nominal sizes in a file name.
const sizes = new Map();
for (const hash of new Set([...Object.values(covers), ...Object.values(sources), ...Object.values(thumbnails), ...Object.values(variants).flat()])) {
  if (!localUrl(hash)) continue;
  const bytes = fs.readFileSync(path.join(directory, hash + '.webp'));
  if (bytes.length >= 30 && bytes.toString('ascii', 12, 16) === 'VP8X') {
    sizes.set(hash, { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 });
  }
}
function portraitCover(url) {
  const size = sizes.get(covers[url]);
  return !!size && size.height > size.width;
}
hexo.extend.helper.register('thumbnail_size', url => sizes.get(thumbnails[url]) || sizes.get(covers[url]));
hexo.extend.helper.register('portrait_cover', portraitCover);
hexo.extend.helper.register('cover_size', url => {
  const full = sizes.get(covers[url]);
  const thumb = sizes.get(thumbnails[url]);
  if (portraitCover(url)) return thumb || full;
  if (!thumb || !full || thumb.width >= full.width) return full;
  return { ...full, thumbWidth: thumb.width };
});

// Only list available local files. Older manifests still provide the original
// thumbnail/full pair, and a new external cover falls back to its plain src.
function srcsetFor(full, thumb) {
  if (!sizes.has(full)) return '';
  const candidates = new Map();
  for (const hash of [...(variants[full] || []), thumb, full]) {
    const size = sizes.get(hash);
    const src = size && localUrl(hash);
    if (src) candidates.set(size.width, src);
  }
  if (candidates.size < 2) return '';
  return [...candidates].sort(([a], [b]) => a - b)
    .map(([width, src]) => src + ' ' + width + 'w').join(', ');
}
hexo.extend.helper.register('cover_srcset', url => srcsetFor(covers[url] || thumbnails[url], thumbnails[url]));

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
    if (local && srcset == null) {
      const candidates = srcsetFor(sources[src]);
      attrs += ' srcset="' + (candidates || local + ' 1x') + '"';
      if (candidates && node.attribs.sizes == null) attrs += ' sizes="(max-width: 768px) 90vw, 732px"';
    }
    if (!attrs || offset == null) continue;
    data.content = data.content.slice(0, offset + 4) + attrs + data.content.slice(offset + 4);
  }
  return data;
}, 19);
