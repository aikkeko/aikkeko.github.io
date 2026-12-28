'use strict';

const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { isDeepStrictEqual } = require('util');
const yaml = require('js-yaml');
const store = require('../tools/lib/content-store');

const projectRoot = path.resolve(process.env.CONTENT_MANAGER_ROOT || path.join(__dirname, '..'));
const publicRoot = path.join(__dirname, 'public');
const archivePath = process.env.CONTENT_MANAGER_ARCHIVE
  ? path.resolve(process.env.CONTENT_MANAGER_ARCHIVE)
  : path.join(projectRoot, 'source', '_data', 'archive.yml');
const postsRoot = process.env.CONTENT_MANAGER_POSTS
  ? path.resolve(process.env.CONTENT_MANAGER_POSTS)
  : path.join(projectRoot, 'source', '_posts');
const host = '127.0.0.1';
const port = Number(process.env.CONTENT_MANAGER_PORT || 4173);
const yamlOptions = {
  schema: yaml.JSON_SCHEMA,
  noRefs: true,
  noCompatMode: true,
  lineWidth: 140,
  quotingType: '"'
};

const archiveHeader = `# Archive content configuration
#
# This is the only file you normally need to edit.
# It controls articles, the homepage feature, and the signal archive.
#
# The article key must equal the DOCX/MD filename without its extension.
# Existing values are never overwritten by \`npm run pipeline:metadata\`.
# Saving this file while \`npm run pipeline\` is active regenerates all posts.
#
# Set homepage.featured_article to an article key, or leave it empty to use the newest post.
# Leave description empty to show the beginning of the article automatically.
# Add a description only when you want to override that automatic excerpt.
# Add radio/video records under media.items; media.featured accepts an item id.
# R2 credentials remain in the private root .env file and are never written here.
# Optional article fields: date, header_image, frontmatter

`;

function readRegistry() {
  return yaml.load(fs.readFileSync(archivePath, 'utf8'), { schema: yaml.JSON_SCHEMA }) || {};
}

function cleanText(value, max, label) {
  if (value == null) return '';
  if (typeof value !== 'string') throw new Error(`${label}应为文本`);
  const result = value.replace(/\r\n/g, '\n').trim();
  if (result.length > max) throw new Error(`${label}超过 ${max} 个字符，未保存`);
  return result;
}

function cleanTags(value, label) {
  if (value == null) return [];
  if (!Array.isArray(value)) throw new Error(`${label}应为列表`);
  const tags = [...new Set(value.map(item => cleanText(item, 80, label)).filter(Boolean))];
  if (tags.length > 24) throw new Error(`${label}超过 24 项，未保存`);
  return tags;
}

// Edit only fields exposed by the form. Retain source-specific metadata and
// untouched values verbatim, including legacy values outside today's limits.
const fieldLabels = {
  title: '标题', author: '作者', description: '简介', categories: '分类', tags: '标签',
  featured_article: '精选文章', kicker: '引题', footer_signoff: '页脚落款', featured: '精选节目',
  episode: '期数', platform: '平台', date: '日期', duration: '时长', url: '原页面网址',
  embed: '播放器地址', cover: '封面地址'
};
function editFields(previous, input, label, limits) {
  const result = { ...previous };
  for (const [key, limit] of Object.entries(limits)) {
    if (previous && (!Object.hasOwn(input, key) || isDeepStrictEqual(input[key], previous[key]))) continue;
    const name = `${label}的${fieldLabels[key]}`;
    result[key] = limit === 'list' ? cleanTags(input[key], name) : cleanText(input[key], limit, name);
  }
  return result;
}

function sanitizeRegistry(input) {
  const current = readRegistry();
  if (!input?.articles || !input.homepage || !input.defaults || !input.media?.page || !Array.isArray(input.media.items)) throw new Error('内容配置不完整，未保存');
  if (Object.keys(current.articles || {}).some(key => !input.articles[key])) throw new Error('不支持在此删除文章，请保留现有文章记录');
  const result = {
    ...current,
    defaults: editFields(current.defaults, input.defaults, '默认设置', { author: 100 }),
    homepage: editFields(current.homepage, input.homepage, '首页', { featured_article: 300, kicker: 500, footer_signoff: 500 }),
    articles: {},
    media: {
      ...editFields(current.media, input.media, '声像', { featured: 200 }),
      page: editFields(current.media?.page, input.media.page, '声像页', { title: 120, kicker: 120, description: 500 }),
      items: []
    }
  };

  for (const [key, article] of Object.entries(input.articles)) {
    if (!/^\d{8}_.+/.test(key) || !article || typeof article !== 'object' || Array.isArray(article)) throw new Error('无效的文章记录');
    const entry = editFields(current.articles?.[key], article, `文章「${key}」`, {
      title: 400, author: 100, description: 4000, categories: 'list', tags: 'list'
    });
    if (!current.articles?.[key] && !entry.author) entry.author = result.defaults.author || 'AikeKo';
    result.articles[key] = entry;
  }

  const ids = new Set();
  const previousItems = new Map((current.media?.items || []).map(item => [item.id, item]));
  for (const item of input.media.items) {
    if (!item || typeof item !== 'object') throw new Error('无效的声像记录');
    const id = cleanText(item.id, 200, '节目 ID');
    if (!id || ids.has(id)) throw new Error('节目 ID 为空或重复');
    const previous = previousItems.get(id);
    const record = editFields(previous, item, `节目「${id}」`, {
      title: 500, episode: 100, platform: 100, date: 100, duration: 100,
      url: 1000, embed: 1000, cover: 1000, description: 4000, tags: 'list'
    });
    if (!record.title?.trim()) throw new Error('节目标题不能为空');
    for (const field of ['url', 'embed', 'cover']) {
      const value = String(record[field] || '').trim();
      if (value && !/^https?:\/\//i.test(value) && !(field === 'cover' && /^\/(?!\/)/.test(value))) throw new Error(`节目 ${id} 的 ${field} 地址无效`);
    }
    ids.add(id);
    result.media.items.push(previous ? record : { id, type: 'video', ...record });
  }

  if (result.homepage.featured_article && !Object.hasOwn(result.articles, result.homepage.featured_article)) throw new Error('首页精选文章不存在');
  if (result.media.featured && !ids.has(result.media.featured)) throw new Error('精选节目不存在');
  return result;
}

function sendJson(response, status, data) {
  const body = JSON.stringify(data);
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  response.end(body);
}

function serveFile(response, pathname) {
  const relative = pathname === '/' ? 'index.html' : pathname.replace(/^\//, '');
  const file = path.resolve(publicRoot, relative);
  if (!file.startsWith(publicRoot + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    response.writeHead(404);
    response.end('Not found');
    return;
  }
  const type = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' }[path.extname(file)] || 'application/octet-stream';
  const content = fs.readFileSync(file);
  response.writeHead(200, {
    'Content-Type': `${type}; charset=utf-8`,
    'Content-Length': content.length,
    'Cache-Control': 'no-store'
  });
  response.end(content);
}

const workspace = require('./workspace').createWorkspace({ root: projectRoot, archivePath, postsRoot, sanitizeRegistry });

const server = http.createServer(async (request, response) => {
  if (![`${host}:${port}`, `localhost:${port}`].includes(request.headers.host)) {
    sendJson(response, 403, { error: 'Invalid host' }); return;
  }
  const url = new URL(request.url, `http://${host}:${port}`);
  if (url.pathname.startsWith('/api/')) {
    const origin = request.headers.origin;
    if (origin && ![`http://${host}:${port}`, `http://localhost:${port}`].includes(origin)) {
      sendJson(response, 403, { error: 'Invalid origin' }); return;
    }
  }
  try {
    if (request.method === 'GET' && url.pathname === '/api/health') {
      sendJson(response, 200, { application: 'aike-echo-manager', root: projectRoot }); return;
    }
    if (request.method === 'GET' && url.pathname === '/api/workspace') {
      sendJson(response, 200, workspace.snapshot()); return;
    }
    if (request.method === 'POST' && ['/api/workspace/save', '/api/import', '/api/preview', '/api/images'].includes(url.pathname)) {
      if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] || '')) {
        sendJson(response, 415, { error: 'Expected JSON' }); return;
      }
      const chunks = []; let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > 40 * 1024 * 1024) { sendJson(response, 413, { error: '内容包超过 40 MB，请分批导入' }); return; }
        chunks.push(chunk);
      }
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      const result = url.pathname === '/api/workspace/save' ? workspace.save(payload)
        : url.pathname === '/api/import' ? await workspace.importDocument(payload)
          : url.pathname === '/api/images' ? { images: await workspace.upload(payload.files) }
            : { html: require('./workspace').preview(payload.body) };
      sendJson(response, 200, result); return;
    }
  } catch (error) { sendJson(response, error.status || 400, { error: error.message }); return; }
  if (request.method === 'GET' && url.pathname === '/api/data') {
    try { sendJson(response, 200, { registry: readRegistry(), revision: store.revision(archivePath, postsRoot) }); }
    catch (error) { sendJson(response, 500, { error: error.message }); }
    return;
  }

  if (request.method === 'POST' && url.pathname === '/api/save') {
    const origin = request.headers.origin;
    if (origin && origin !== `http://${host}:${port}` && origin !== `http://localhost:${port}`) {
      sendJson(response, 403, { error: 'Invalid origin' });
      return;
    }
    let body = '';
    request.setEncoding('utf8');
    request.on('data', chunk => {
      body += chunk;
      if (body.length > 2 * 1024 * 1024) request.destroy();
    });
    request.on('end', () => {
      try {
        const payload = JSON.parse(body || '{}');
        let registry, synced;
        const backup = store.commitWrites(() => {
          if (payload.revision !== store.revision(archivePath, postsRoot)) {
            const error = new Error('文件已被其他窗口或程序修改。当前修改仍保留在表单中，请复制需要保留的内容后重新载入。');
            error.status = 409;
            throw error;
          }
          registry = sanitizeRegistry(payload.registry);
          const writes = store.planSync(registry, postsRoot);
          synced = writes.map(item => ({ file: path.relative(projectRoot, item.file), status: 'updated' }));
          writes.push({ file: archivePath, content: archiveHeader + yaml.dump(registry, yamlOptions) });
          return writes;
        }, path.join(path.dirname(archivePath), '..', '..', '.content-backups'));
        sendJson(response, 200, { ok: true, registry, revision: store.revision(archivePath, postsRoot), synced, backup, savedAt: new Date().toISOString() });
      } catch (error) {
        sendJson(response, error.status || 400, { error: error.message });
      }
    });
    return;
  }

  if (request.method === 'GET') {
    serveFile(response, url.pathname);
    return;
  }
  response.writeHead(405);
  response.end('Method not allowed');
});

server.listen(port, host, () => {
  const address = `http://${host}:${port}/`;
  console.log(`Aike · Echo content manager: ${address}`);
  console.log('Press Ctrl+C to stop. This server only accepts local connections.');
  if (!process.argv.includes('--no-open')) {
    const command = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', address]]
      : process.platform === 'darwin' ? ['open', [address]] : ['xdg-open', [address]];
    const child = spawn(command[0], command[1], { detached: true, stdio: 'ignore', windowsHide: true });
    child.unref();
  }
});
