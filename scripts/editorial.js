'use strict';

/* global hexo */
// Keep the full titles in metadata, URLs, feeds and search results.
hexo.extend.helper.register('article_title', title => {
  const [name, ...rest] = String(title || '').split('|');
  // Keep short model/place names together while preserving the literal hyphen
  // for copying and indexing. Each part is escaped separately in the template.
  const parts = name.trim().split(/(\b[A-Za-z]{1,8}-\d{1,3}\b)/g)
    .map((text, index) => ({ text, keep: index % 2 === 1 }));
  return { name: name.trim(), parts, note: rest.join('|').trim() };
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
