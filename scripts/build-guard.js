'use strict';

const fs = require('fs');
const path = require('path');
const { randomUUID } = require('crypto');

// Every participant creates its own marker *before* looking for other owners.
// Concurrent starters can both stop, but cannot both enter the critical section.
// Unique names also make stale-marker cleanup safe against a concurrent restart.
function acquire(root, task, parent = null) {
  const dir = path.join(root, '.content-backups', 'hexo');
  fs.mkdirSync(dir, { recursive: true });
  const marker = path.join(dir, `${process.pid}-${task}-${randomUUID()}.lock`);
  fs.writeFileSync(marker, '', { flag: 'wx' });
  const release = () => fs.rmSync(marker, { force: true });
  try {
    for (const name of fs.readdirSync(dir)) {
      const other = path.join(dir, name);
      const owner = /^(\d+)-(\w+)-[\da-f-]+\.lock$/.exec(name);
      if (other === marker || !owner || (owner[1] === parent && owner[2] === 'build')) continue;
      try {
        process.kill(Number(owner[1]), 0);
      } catch (error) {
        if (error.code === 'ESRCH') {
          fs.rmSync(other, { force: true });
          continue;
        }
        // Permission errors do not prove the process has exited.
      }
      throw new Error(`Hexo ${owner[2]} (PID ${owner[1]}) is already using this project's db.json and public/. Stop it before starting ${task}.`);
    }
    return release;
  } catch (error) {
    release();
    throw error;
  }
}

// Use Hexo's resolved paths and plugin defaults rather than guessing a route
// from the Markdown filename. This private manifest never goes in public/.
function routes(context) {
  const { config } = context;
  const posts = context.locals.get('posts').toArray();
  const visible = new Set(posts.map(post => post.source));
  const hidden = context.model('Post').toArray().filter(post => !visible.has(post.source));
  return {
    root: config.root,
    index: context.route.format(path.posix.join(config.index_generator.path || '', 'index.html')),
    archive: config.archive?.enabled === false || !posts.length ? null :
      path.posix.join(config.archive_dir, 'index.html'),
    feed: config.feed?.enable ? [config.feed.path].flat() : [],
    sitemap: [config.sitemap.path].flat(),
    search: { path: config.search.path, field: config.search.field },
    posts: posts.map(post => ({ source: post.source, id: post.article_id, key: post.source_key,
      route: context.route.format(post.path), url: encodeURI(config.root + post.path) })),
    hidden: hidden.map(post => post.source)
  };
}

module.exports = { acquire, routes };

// Hexo catches top-level script load errors. Fail in after_init so a conflict
// actually prevents server, clean or generate from touching the shared files.
if (typeof hexo !== 'undefined') {
  hexo.extend.filter.register('after_init', () => {
    const command = hexo.extend.console.alias[hexo.env.cmd];
    if (!['server', 'clean', 'generate'].includes(command)) return;
    const parent = command !== 'server' && process.env.BLOG_BUILD_PID === String(process.ppid)
      ? String(process.ppid) : null;
    const release = acquire(hexo.base_dir, command, parent);
    process.once('exit', release);
    if (command === 'generate') {
      hexo.extend.filter.register('after_generate', () => {
        const file = path.join(hexo.base_dir, '.content-backups', 'hexo', 'routes.json');
        fs.writeFileSync(file, JSON.stringify(routes(hexo)));
      });
    }
  });
}
