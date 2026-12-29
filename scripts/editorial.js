'use strict';
const { stripHTML, unescapeHTML } = require('hexo-util');

/* global hexo */
// Keep the full titles in metadata, URLs, feeds and search results.
hexo.extend.helper.register('article_title', title => {
  const [name, ...rest] = String(title || '').split('|');
  // Keep short model/place names together while preserving the literal hyphen
  // for copying and indexing. Each part is escaped separately in the template.
  const parts = name.trim().split(/(\b[A-Za-z]{1,8}-\d{1,3}\b|“[^”]{1,5}”|一切|成为)/g)
    .map((text, index) => ({ text, keep: index % 2 === 1 }));
  const note = rest.join('|').trim();
  const notes = note.split(/(第[零一二三四五六七八九十百〇0-9]{1,5}[卷部集](?:吐槽|简评|杂谈|书评)?|安达充|《[^》]{1,7}》)/g)
    .map((text, index) => ({ text, keep: index % 2 === 1 }));
  return { name: name.trim(), parts, note, notes };
});

hexo.extend.helper.register('article_cover', post =>
  post.header_image || post.content?.match(/<img[^>]+src=["']([^"']+)["']/i)?.[1] ||
  hexo.theme.config.hero_image?.default_image || '');

hexo.extend.helper.register('editorial_schema', function(page, article, image) {
  const site = hexo.config;
  const url = new URL(this.url_for(article ? page.path : '/'), site.url).href;
  const schema = {
    '@context': 'https://schema.org',
    '@type': article ? 'BlogPosting' : 'Blog',
    name: article ? page.title : site.title,
    url,
    inLanguage: site.language,
    image: new URL(image, site.url).href,
    author: { '@type': 'Person', name: page.author || site.author }
  };
  if (article) {
    schema.headline = page.title;
    schema.datePublished = page.date.toISOString();
    if (page.updated) schema.dateModified = page.updated.toISOString();
    schema.mainEntityOfPage = url;
    schema.isPartOf = { '@type': 'Blog', name: site.title, url: site.url };
  } else {
    schema.description = site.description;
  }
  return JSON.stringify(schema).replace(/</g, '\\u003c');
});

// Keep extracts short, preferring a complete sentence over a clipped line.
// The full source and feed excerpts remain unchanged.
hexo.extend.helper.register('card_excerpt', (value, single) => {
  const plain = unescapeHTML(stripHTML(String(value || '').replace(/<h([1-6])\b[^>]*>[\s\S]*?<\/h\1>/gi, ' ').replace(/<\/p>/gi, ' ')))
    .replace(/\s+/g, ' ').trim();
  const limit = single ? 56 : 38;
  const chars = Array.from(plain);
  if (chars.length <= limit) return plain;
  const lead = chars.slice(0, limit).join('');
  const sentence = [...lead.matchAll(/(?:[。！？][”」』]?|…+[”」』])/gu)].pop();
  function excerpt(text, end) {
    for (const [open, close] of ['“”', '「」', '『』', '《》']) {
      if (text.lastIndexOf(open) > text.lastIndexOf(close)) {
        if (open === '《') return text.slice(0, text.lastIndexOf(open)).trimEnd() + '…';
        return text + end + close;
      }
    }
    return text + end;
  }
  if (sentence && sentence.index >= 10) return excerpt(lead.slice(0, sentence.index + sentence[0].length), '');
  const pause = Math.max(lead.lastIndexOf('，'), lead.lastIndexOf('；'), lead.lastIndexOf('、'));
  return excerpt((pause >= 14 ? lead.slice(0, pause) : lead).trimEnd(), '…');
});

// Keep short words intact in balanced two- and three-line teasers. Do this
// only for the excerpt, not for long-form prose or search / feed content.
const wordBreaks = new Intl.Segmenter('zh-CN', { granularity: 'word' });
hexo.extend.helper.register('excerpt_parts', value => {
  const pieces = [];
  for (const { segment: text, isWordLike } of wordBreaks.segment(value)) {
    const last = pieces.at(-1);
    if (last && ((/^\d{1,4}$/.test(last.text) && /^[年月日卷章]$/.test(text)) ||
        (/[一-龥]$/.test(last.text) && /^[にをが]$/.test(text)))) {
      last.text += text;
      last.keep = true;
    } else {
      pieces.push({ text, keep: isWordLike && /^[一-龥]{2,5}$/.test(text) });
    }
  }
  return pieces;
});

// Only navigate to periods generated from published posts. Skip empty years/months.
hexo.extend.helper.register('archive_period', function(page) {
  if (!page.year) return { count: this.site.posts.length };
  const format = page.month ? 'YYYY/MM' : 'YYYY';
  const current = page.year + (page.month ? '/' + String(page.month).padStart(2, '0') : '');
  const counts = new Map();
  this.site.posts.forEach(post => {
    const key = post.date.format(format);
    counts.set(key, (counts.get(key) || 0) + 1);
  });
  const dates = [...counts.keys()].sort();
  const i = dates.indexOf(current);
  const period = key => {
    if (!key) return;
    const [year, month] = key.split('/');
    return { path: this.config.archive_dir + '/' + key + '/',
      label: year + ' 年' + (month ? ' ' + Number(month) + ' 月' : '') };
  };
  return { count: counts.get(current), older: period(dates[i-1]), newer: period(dates[i+1]) };
});
