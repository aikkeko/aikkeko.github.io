'use strict';
// Run manually with node tools/prepare-covers.js. Ordinary Hexo builds only read
// the checked-in files, so they don't need a browser or the original Word files.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const JSZip = require('jszip');
const yaml = require('js-yaml');
const { listPosts } = require('./lib/content-store');
const { launchBrowser } = require('./lib/browser-test');

const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'source/images/covers');
const manifest = path.join(directory, '_manifest.json');
const outputHash = bytes => crypto.createHash('sha256').update(bytes).digest('hex').slice(0, 32);

function reusable(hash) {
  if (!/^[a-f0-9]{32}$/.test(hash)) return;
  const file = path.join(directory, hash + '.webp');
  if (fs.existsSync(file) && outputHash(fs.readFileSync(file)) === hash) return hash;
}

// This function runs in an empty Chromium page. Only local bytes are passed in.
async function decodeImage(src, maxWidth) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (!maxWidth) return { width, height };
  function resize(limit) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.min(width, limit);
    canvas.height = Math.max(1, Math.round(height * canvas.width / width));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const data = canvas.toDataURL('image/webp', 0.84);
    if (!data.startsWith('data:image/webp;base64,')) throw new Error('WebP encoding unavailable');
    return data.split(',')[1];
  }
  if (maxWidth === 'cards' || maxWidth === 'body' || maxWidth === 'media') {
    // Keep the original aspect ratio. Allow for object-fit and the small hover zoom.
    const widths = maxWidth === 'media' ? [368, 528] : maxWidth === 'body' ? [416, 768] :
      height > width ? [176, 320] : [width / height > 1.8 ? 448 : 400, 768];
    return widths.filter(limit => limit < width * .85).map(resize);
  }
  return { width, height, webp: resize(maxWidth) };
}

function imageKey(url) {
  if (!/^https:\/\/[\w-]+\.r2\.dev\/[^?#]+$/i.test(url)) return;
  const name = url.split('/').pop();
  const match = /^([a-f0-9]{32})\.(?:png|jpe?g)$/i.exec(name)
    || /^image_\d+_([a-f0-9]{8})_\d+\.(?:png|jpe?g)$/i.exec(name);
  return match?.[1].toLowerCase();
}

async function prepare() {
  const previous = fs.existsSync(manifest) ? JSON.parse(fs.readFileSync(manifest, 'utf8')) : {};
  const covers = {};
  const images = {};
  const sources = {};
  const thumbnails = {};
  const variants = {};
  const files = new Map();
  const coverUrls = new Set();
  const bodyUrls = new Set();
  let browser;
  try {
    for (const { front, body } of listPosts(path.join(root, 'source/_posts'))) {
      if (front.published === false) continue;
      const { source_key: key, header_image: cover } = front;
      const urls = new Set(body.match(/https:\/\/[^\s"'<>()]+?\.(?:png|jpe?g)\b/gi));
      // Retain verified, still-referenced mappings even in a partial checkout.
      if (cover) {
        coverUrls.add(cover);
        const hash = reusable(previous.covers?.[cover]);
        if (hash) covers[cover] = hash;
      }
      for (const url of urls) {
        bodyUrls.add(url);
        const size = previous.images?.[url];
        if (size) images[url] = size;
        const hash = reusable(previous.sources?.[url]) || covers[url];
        if (hash) sources[url] = hash;
      }
      if ((!cover || covers[cover]) && [...urls].every(url => images[url] && sources[url])) continue;
      if (typeof key !== 'string' || !key || path.basename(key) !== key) continue;
      const file = path.join(root, 'example', key + '.docx');
      if (!fs.existsSync(file)) continue;
      const zip = await JSZip.loadAsync(fs.readFileSync(file));
      const media = new Map();
      for (const entry of zip.file(/^word\/media\/[^/]+\.(?:png|jpe?g)$/i)) {
        const bytes = await entry.async('nodebuffer');
        const digest = crypto.createHash('md5').update(bytes).digest('hex');
        media.set(digest, { bytes, type: /\.png$/i.test(entry.name) ? 'png' : 'jpeg' });
      }
      // Legacy uploads carry an eight-digit prefix. Never guess between
      // collisions or look up an image from another article's document.
      for (const url of new Set([cover, ...urls])) {
        if ((url !== cover || covers[url]) && (!urls.has(url) || (images[url] && sources[url]))) continue;
        const prefix = imageKey(url);
        if (!prefix) continue;
        const matches = [...media.keys()].filter(hash => hash.startsWith(prefix));
        if (matches.length !== 1) continue;
        const { type, bytes } = media.get(matches[0]);
        const src = 'data:image/' + type + ';base64,' + bytes.toString('base64');
        const maxWidth = url === cover ? 1120 : sources[url] ? 0 : 1440;
        browser ??= await launchBrowser();
        const result = await browser.evaluate('(' + decodeImage + ')(' + JSON.stringify(src) + ',' + maxWidth + ')');
        if (urls.has(url)) images[url] = [result.width, result.height];
        if (result.webp) {
          const webp = Buffer.from(result.webp, 'base64');
          const hash = outputHash(webp);
          files.set(hash + '.webp', webp);
          if (url === cover) covers[url] = hash;
          if (urls.has(url)) sources[url] = hash;
        }
      }
    }
    // Cards stay small even when a reader lands on a page of large posters.
    for (const [url, hash] of Object.entries(covers)) {
      const name = hash + '.webp';
      const original = files.get(name) || fs.readFileSync(path.join(directory, name));
      if (original.length <= 70000) continue;
      const previousThumb = reusable(previous.thumbnails?.[url]);
      if (previousThumb && hash === previous.covers?.[url]) {
        thumbnails[url] = previousThumb;
        continue;
      }
      // A small, detailed original can exceed the byte threshold even when
      // it already fits the 640px fallback. Don't re-encode at the same size.
      if (original.toString('ascii', 12, 16) === 'VP8X' && original.readUIntLE(24, 3) + 1 <= 640) continue;
      browser ??= await launchBrowser();
      const src = 'data:image/webp;base64,' + original.toString('base64');
      const result = await browser.evaluate('(' + decodeImage + ')(' + JSON.stringify(src) + ',640)');
      const thumb = Buffer.from(result.webp, 'base64');
      if (thumb.length >= original.length * .8) continue;
      const thumbHash = outputHash(thumb);
      thumbnails[url] = thumbHash;
      files.set(thumbHash + '.webp', thumb);
    }
    // Retain programme artwork only for exact URLs still in the archive.
    const archive = path.join(root, 'source/_data/archive.yml');
    const media = fs.existsSync(archive) ? yaml.load(fs.readFileSync(archive, 'utf8'))?.media?.items : null;
    const programmeHashes = new Set();
    for (const { cover } of media || []) {
      if (!cover || covers[cover]) continue;
      const hash = reusable(previous.thumbnails?.[cover]);
      if (hash) {
        thumbnails[cover] = hash;
        programmeHashes.add(hash);
      }
    }
    // Key each set by the verified full image, so changing the source never
    // reuses a stale variant even if the editor keeps the same cover URL.
    const cardHashes = new Set(Object.values(covers));
    for (const hash of new Set([...cardHashes, ...Object.values(sources), ...programmeHashes])) {
      const cached = previous.variants?.[hash];
      if (Array.isArray(cached) && cached.every(reusable)) {
        variants[hash] = cached;
        continue;
      }
      const original = files.get(hash + '.webp') || fs.readFileSync(path.join(directory, hash + '.webp'));
      const src = 'data:image/webp;base64,' + original.toString('base64');
      browser ??= await launchBrowser();
      const mode = cardHashes.has(hash) ? 'cards' : programmeHashes.has(hash) ? 'media' : 'body';
      const outputs = await browser.evaluate('(' + decodeImage + ')(' + JSON.stringify(src) + ',"' + mode + '")');
      variants[hash] = [];
      for (const data of outputs) {
        const bytes = Buffer.from(data, 'base64');
        if (bytes.length >= original.length * .9) continue;
        const key = outputHash(bytes);
        files.set(key + '.webp', bytes);
        variants[hash].push(key);
      }
    }
  } finally {
    await browser?.close();
  }
  const hashes = new Set([...Object.values(covers), ...Object.values(sources), ...Object.values(thumbnails), ...Object.values(variants).flat()]);
  if (!Object.keys(covers).length && !Object.keys(sources).length) throw new Error('没有匹配的 Word 图片，保留现有资源');
  files.set('_manifest.json', Buffer.from(JSON.stringify({ covers, images, sources, thumbnails, variants }, null, 2) + '\n'));
  fs.mkdirSync(directory, { recursive: true });
  let updated = 0;
  for (const [name, bytes] of files) {
    const file = path.join(directory, name);
    if (fs.existsSync(file) && fs.readFileSync(file).equals(bytes)) continue;
    const temp = file + '.' + process.pid + '.tmp';
    fs.writeFileSync(temp, bytes);
    fs.renameSync(temp, file);
    updated++;
  }
  const total = [...hashes].reduce((sum, hash) => sum + fs.statSync(path.join(directory, hash + '.webp')).size, 0);
  console.log('封面 %d/%d，正文图片 %d/%d，合计 %d 张 WebP，%d 字节，更新 %d 个文件',
    Object.keys(covers).length, coverUrls.size, Object.keys(sources).length, bodyUrls.size, hashes.size, total, updated);
}

prepare().catch(error => { console.error(error); process.exitCode = 1; });
