'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { isDeepStrictEqual } = require('util');
const yaml = require('js-yaml');
const marked = require('marked');
const store = require('../tools/lib/content-store');
const WordConverter = require('../content-pipeline/lib/word-converter');

const FORMAT = 'aike-echo-content/v1';
const siteFields = ['title', 'subtitle', 'description', 'author', 'keywords'];
function text(value, max = 20000) {
  if (typeof value !== 'string' || value.length > max) throw new Error('文本格式错误或超出长度限制');
  return value;
}
function address(value) {
  value = text(value || '', 2000).trim();
  if (value && !/^https?:\/\//i.test(value) && !/^\/(?!\/)/.test(value)) throw new Error('图片地址须为 http(s) 或本站绝对路径');
  return value;
}
function encodePost(front, body, existing) {
  const eol = existing?.raw.startsWith('---\r\n') ? '\r\n' : '\n';
  // HTML textarea values use LF even when the original file uses CRLF.
  if (existing && existing.body !== body) body = body.replace(/\r?\n/g, eol);
  return `---\n${yaml.dump(front, store.yamlOptions)}---\n`.replace(/\n/g, eol) + body;
}
function readYaml(file) { return yaml.load(fs.readFileSync(file, 'utf8'), { schema: yaml.JSON_SCHEMA }) || {}; }
function yamlWithHeader(file, value) {
  const original = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  return (original.match(/^(?:#[^\n]*\n|\s*\n)*/)?.[0] || '') + yaml.dump(value, store.yamlOptions);
}
// Edit only the selected top-level scalars, keeping the rest of Hexo's configuration intact.
function updateScalars(raw, patch) {
  const lines = raw.split(/\r?\n/);
  for (const [key, value] of Object.entries(patch)) {
    const start = lines.findIndex(line => line.startsWith(`${key}:`));
    const replacement = `${key}: ${JSON.stringify(value)}`;
    if (start < 0) { lines.push(replacement); continue; }
    let end = start + 1;
    while (end < lines.length && /^[ \t]+\S/.test(lines[end])) end++;
    lines.splice(start, end - start, replacement);
  }
  const result = lines.join(raw.includes('\r\n') ? '\r\n' : '\n');
  const parsed = yaml.load(result, { schema: yaml.JSON_SCHEMA });
  for (const [key, value] of Object.entries(patch)) if (parsed[key] !== value) throw new Error(`无法更新站点字段 ${key}`);
  return result;
}

function createWorkspace({ root, archivePath, postsRoot, sanitizeRegistry, uploadImages }) {
  const sourceRoot = path.join(root, 'source');
  const configPath = path.join(root, '_config.yml');
  const commentsPath = path.join(sourceRoot, '_data/comments.yml');
  const backupRoot = path.join(root, '.content-backups');
  function pages() {
    return fs.readdirSync(sourceRoot, { withFileTypes: true }).filter(entry => entry.isDirectory() && !entry.name.startsWith('_'))
      .map(entry => ({ key: entry.name, file: path.join(sourceRoot, entry.name, 'index.md') }))
      .filter(entry => fs.existsSync(entry.file)).map(entry => {
        const raw = fs.readFileSync(entry.file, 'utf8');
        return { ...entry, raw, ...store.parsePost(raw) };
      });
  }
  function revision() {
    const hash = crypto.createHash('sha256').update(store.revision(archivePath, postsRoot));
    for (const page of pages()) hash.update(page.key).update(page.raw);
    for (const file of [configPath, commentsPath]) hash.update(store.readSnapshot(file) || '');
    return hash.digest('hex');
  }
  function snapshot() {
    const before = revision();
    const registry = readYaml(archivePath);
    const posts = store.listPosts(postsRoot);
    const config = fs.existsSync(configPath) ? readYaml(configPath) : {};
    const comments = fs.existsSync(commentsPath) ? readYaml(commentsPath) : {};
    const result = {
      format: FORMAT, revision: before, registry,
      articles: Object.entries(registry.articles || {}).map(([key, entry]) => {
        const post = store.resolvePost(key, entry, posts);
        return { key, body: post.body, date: String(post.front.date || ''),
          comments: post.front.comments !== false, header_image: post.front.header_image || '', file: post.name };
      }),
      pages: pages().map(page => ({ key: page.key, title: page.front.title || page.key, type: page.front.type || '',
        hero_title: page.front.hero_title || '', description: page.front.description || '',
        comments: page.front.comments !== false, body: page.body })),
      site: Object.fromEntries(siteFields.map(key => [key, String(config[key] || '')])),
      comments: { enabled: !!comments.enabled, surfaces: comments.surfaces || {}, repo: comments.repo || '' },
      version: fs.existsSync(path.join(root, 'site-version.json')) ? readYaml(path.join(root, 'site-version.json')).version : ''
    };
    if (revision() !== before) throw new Error('读取期间项目发生变化，请重新载入');
    return result;
  }
  function save(payload) {
    let backup;
    backup = store.commitWrites(() => {
      if (payload.revision !== revision()) {
        const error = new Error('项目已被其他窗口或程序修改，未覆盖。请先导出当前草稿，再重新载入并合并。');
        error.status = 409; throw error;
      }
      if (payload.format !== FORMAT || !Array.isArray(payload.articles) || !Array.isArray(payload.pages)) throw new Error('内容包格式不正确');
      const current = readYaml(archivePath);
      const registry = sanitizeRegistry(payload.registry);
      const retained = new Set(registry.media.items.map(item => item.id));
      const removed = new Set(Array.isArray(payload.deletedMedia) ? payload.deletedMedia : []);
      for (const item of current.media.items) {
        if (!retained.has(item.id) && !removed.has(item.id)) throw new Error(`缺少节目「${item.title}」，如需删除请在声像档案中确认`);
      }
      const posts = store.listPosts(postsRoot);
      const writes = [];
      const used = new Set();
      const usedIds = new Set();
      const articleBodies = new Map();
      for (const article of payload.articles) {
        if (!article || articleBodies.has(article.key)) throw new Error('文章重复');
        articleBodies.set(article.key, article);
      }
      if (articleBodies.size !== Object.keys(registry.articles).length) throw new Error('文章正文与目录不匹配');
      for (const [key, entry] of Object.entries(registry.articles)) {
        if (!/^\d{8}_[^\\/:*?"<>|\x00-\x1f]+$/.test(key) || key.length > 180) throw new Error('文章标识格式无效');
        if (!entry.title?.trim()) throw new Error('文章标题不能为空');
        const article = articleBodies.get(key);
        if (!article) throw new Error(`缺少文章正文：${entry.title}`);
        if (current.articles?.[key] && (typeof article.header_image !== 'string' || typeof article.comments !== 'boolean')) throw new Error(`「${entry.title}」的封面或评论设置不完整`);
        const body = text(article.body, 4 * 1024 * 1024);
        const existing = current.articles?.[key] ? store.resolvePost(key, current.articles[key], posts) : null;
        const filename = existing?.name || store.expectedFilename(key);
        const file = path.join(postsRoot, filename);
        const fileKey = file.toLowerCase();
        if (used.has(fileKey) || (!existing && fs.existsSync(file))) throw new Error('文章文件已存在，请使用新的文章标识');
        used.add(fileKey);
        if (existing && ((existing.front.article_id && current.articles[key].id && existing.front.article_id !== current.articles[key].id) ||
            (existing.front.source_key && existing.front.source_key !== key))) throw new Error(`文章关联有冲突，请核对「${entry.title}」的固定 ID 和来源`);
        entry.id = existing?.front.article_id || current.articles?.[key]?.id || store.stableId(key);
        if (usedIds.has(entry.id)) throw new Error('文章固定 ID 重复');
        usedIds.add(entry.id);
        if (existing) {
          const previous = current.articles[key];
          const sameMetadata = ['title', 'author', 'description', 'categories', 'tags']
            .every(field => isDeepStrictEqual(entry[field], previous[field]));
          if (sameMetadata && existing.body === body && (existing.front.header_image || '') === (article.header_image || '') &&
              (existing.front.comments !== false) === (article.comments !== false)) {
            registry.articles[key] = { ...previous };
            continue;
          }
        }
        entry.post_file = filename;
        entry.header_image = address(article.header_image);
        // Browser-authored body is authoritative; old source documents must never regenerate it.
        entry.body_source = 'editor';
        const date = existing?.front.date || text(article.date || new Date().toISOString(), 100);
        if (!Number.isFinite(Date.parse(String(date)))) throw new Error('发布日期无效');
        const front = { ...existing?.front, article_id: entry.id, source_key: key, title: entry.title,
          author: entry.author || registry.defaults.author || 'AikeKo', categories: entry.categories || [], tags: entry.tags || [], date };
        for (const field of ['description', 'header_image']) {
          if (entry[field]) front[field] = entry[field]; else delete front[field];
        }
        if (article.comments === false || existing?.front.comments !== undefined) front.comments = article.comments !== false;
        const content = encodePost(front, body, existing);
        if (content !== existing?.raw) writes.push({ file, content });
      }
      const currentPages = pages();
      if (payload.pages.length !== currentPages.length || new Set(payload.pages.map(p => p.key)).size !== currentPages.length) throw new Error('页面列表不完整');
      for (const page of payload.pages) {
        const existing = currentPages.find(item => item.key === page.key);
        if (!existing) throw new Error('页面路径无效');
        if (typeof page.comments !== 'boolean' || typeof page.hero_title !== 'string' || typeof page.description !== 'string') throw new Error(`页面「${page.key}」的信息不完整`);
        if (page.body === existing.body && page.title === (existing.front.title || page.key) &&
            (page.hero_title || '') === (existing.front.hero_title || '') && (page.description || '') === (existing.front.description || '') &&
            (page.comments !== false) === (existing.front.comments !== false)) continue;
        const front = { ...existing.front, title: text(page.title, 400).trim(), comments: page.comments !== false };
        if (!front.title) throw new Error('页面标题不能为空');
        for (const key of ['hero_title', 'description']) {
          if (page[key]) front[key] = text(page[key], 4000); else delete front[key];
        }
        const content = encodePost(front, text(page.body, 4 * 1024 * 1024), existing);
        if (content !== existing.raw) writes.push({ file: existing.file, content });
      }
      if (fs.existsSync(configPath)) {
        const raw = fs.readFileSync(configPath, 'utf8');
        const config = yaml.load(raw, { schema: yaml.JSON_SCHEMA });
        const patch = {};
        for (const key of siteFields) {
          const value = text(payload.site?.[key], 4000);
          if (value !== String(config[key] || '')) patch[key] = value;
        }
        if (patch.title !== undefined && !patch.title.trim()) throw new Error('站点标题不能为空');
        if (Object.keys(patch).length) {
          writes.push({ file: configPath, content: updateScalars(raw, patch) });
        }
      }
      if (fs.existsSync(commentsPath)) {
        const comments = readYaml(commentsPath);
        if (typeof payload.comments?.enabled !== 'boolean' || !payload.comments.surfaces) throw new Error('评论配置不完整，未保存');
        comments.enabled = payload.comments.enabled;
        for (const key of ['posts', 'home', 'about', 'media']) {
          const value = payload.comments.surfaces[key];
          if (value === undefined && comments.surfaces?.[key] === undefined) continue;
          if (typeof value !== 'boolean') throw new Error(`评论设置 ${key} 无效，未保存`);
          comments.surfaces = { ...comments.surfaces, [key]: value };
        }
        if (!isDeepStrictEqual(comments, readYaml(commentsPath))) writes.push({ file: commentsPath, content: yamlWithHeader(commentsPath, comments) });
      }
      if (!isDeepStrictEqual(current, registry)) writes.push({ file: archivePath, content: yamlWithHeader(archivePath, registry) });
      return writes;
    }, backupRoot);
    return { ...snapshot(), backup: backup && path.relative(root, backup), savedAt: new Date().toISOString() };
  }
  async function upload(files) {
    if (!Array.isArray(files) || !files.length || files.length > 100) throw new Error('请选择 1–100 张图片');
    const images = files.map(file => {
      const name = path.basename(text(file.name, 500));
      if (!/\.(png|jpe?g|gif|webp|bmp)$/i.test(name)) throw new Error('仅支持 PNG、JPEG、GIF、WebP、BMP 图片');
      const buffer = Buffer.from(text(file.data, 28 * 1024 * 1024), 'base64');
      if (!buffer.length || buffer.length > 20 * 1024 * 1024) throw new Error('图片为空或超过 20 MB');
      return { name, buffer };
    });
    const results = uploadImages ? await uploadImages(images) : await new (require('../content-pipeline/lib/r2-uploader'))().uploadBatch(images);
    if (results.length !== images.length || results.some(item => !item.url || item.error)) throw new Error('图片上传未全部成功，请检查 R2 配置或网络后重试');
    return results;
  }
  async function importDocument(payload) {
    const filename = path.basename(text(payload.name, 500));
    const buffer = Buffer.from(text(payload.data, 28 * 1024 * 1024), 'base64');
    if (!buffer.length || buffer.length > 20 * 1024 * 1024) throw new Error('文档为空或超过 20 MB');
    const ext = path.extname(filename).toLowerCase();
    let front = {}, body;
    if (ext === '.docx') {
      const converter = new WordConverter({ imageTransformer: images => upload(images.map(image => ({ name: image.name, data: image.buffer.toString('base64') }))) });
      const result = await converter.convert(buffer, filename);
      ({ front, body } = store.parsePost(result.markdown));
    } else if (['.md', '.markdown', '.txt'].includes(ext)) {
      try { body = new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
      catch { throw new Error('无法按 UTF-8 读取文档，请转换编码后再导入'); }
      if (body.includes('\0')) throw new Error('文档包含无效字符，请用 UTF-8 文本导入');
      if (ext !== '.txt' && /^---\r?\n/.test(body)) ({ front, body } = store.parsePost(body));
      // Do not read arbitrary filesystem paths embedded in uploaded Markdown.
      const tokens = [...body.matchAll(/!\[[^\]]*\]\(\s*<?([^\s)>]+)>?(?:\s+["'][^\n]*["'])?\s*\)|<img\b[^>]*\bsrc=["']([^"']+)["']/gi)];
      const references = [...body.matchAll(/^\s*\[[^\]]+\]:\s*<?([^\s>]+)>?/gm)];
      const local = [...tokens.map(match => match[1] || match[2]), ...references.map(match => match[1])]
        .filter(value => !/^(https?:\/\/|\/(?!\/)|#)/i.test(value));
      if (local.length) throw new Error(`发现相对图片或引用路径「${local[0]}」。请先在管理台上传图片，将 Markdown 中的地址替换为公开网址后再导入。`);
    } else throw new Error('支持导入 .docx、.md、.markdown、.txt');
    if (!front || typeof front !== 'object' || Array.isArray(front)) throw new Error('文档元数据格式无效');
    if (!body.trim()) throw new Error('文档没有正文，请检查内容后再导入');
    if (body.length > 4 * 1024 * 1024) throw new Error('单篇正文超过 4194304 个字符，请分篇导入');
    for (const key of ['categories', 'tags']) {
      const values = front[key];
      if (values != null && typeof values !== 'string' && !(Array.isArray(values) && values.every(value => typeof value === 'string'))) {
        throw new Error(`文档的 ${key} 应为文本或文本列表`);
      }
    }
    const title = String(front.title || filename.replace(/\.[^.]+$/, '').replace(/^\d{8}_/, ''));
    const date = String(front.date || new Date().toISOString());
    const key = newKey();
    return { entry: { title, author: String(front.author || readYaml(archivePath).defaults?.author || ''),
      description: String(front.description || ''), categories: Array.isArray(front.categories) ? front.categories : front.categories ? [String(front.categories)] : [],
      tags: Array.isArray(front.tags) ? front.tags : front.tags ? [String(front.tags)] : [] },
    article: { key, body, date, header_image: address(front.header_image), comments: front.comments !== false } };
  }
  return { snapshot, save, importDocument, upload };
}
function newKey() { return `${new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Shanghai' }).replace(/-/g, '')}_entry-${crypto.randomBytes(5).toString('hex')}`; }
function preview(body) {
  body = text(body, 4 * 1024 * 1024);
  const html = marked.parse(body);
  // Two independent boundaries: the client iframe is sandboxed, and this document disallows scripts/forms/frames.
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src https: http: data:; style-src 'unsafe-inline'; base-uri http://localhost:4002; form-action 'none'"><base href="http://localhost:4002/"><style>html{color-scheme:dark}body{background:#191b1c;color:#d7d5ce;font:18px/1.98 'PingFang SC','Microsoft YaHei','Noto Sans CJK SC',sans-serif;max-width:710px;margin:0 auto;padding:28px;overflow-wrap:anywhere}h1,h2,h3{font-family:inherit;color:#f1ede3;font-weight:400;line-height:1.45;margin:1.8em 0 .7em}img{max-width:100%;height:auto}a{color:#8cc4be}blockquote{margin:1em 0;border-left:3px solid #b4a078;padding:0 1em;color:#b9b6af}pre{overflow:auto;padding:16px;background:#11151c}table{border-collapse:collapse;display:block;overflow:auto}td,th{border:1px solid #555;padding:8px}p{margin:0 0 1.3em;text-align:justify}@media(max-width:768px){body{font-size:17px;padding:20px}}</style><body>${html}</body></html>`;
}
module.exports = { createWorkspace, preview, newKey, FORMAT, updateScalars };
