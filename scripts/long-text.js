/* global hexo */
'use strict';
const { chunkContent, readingMarkup } = require('../tools/lib/long-text');
const cheerio = require('cheerio');
hexo.extend.helper.register('reading_ranges', html => {
  if (!html?.includes('data-reading-range')) return [];
  const $ = cheerio.load(html, null, false);
  return $('ol > li[id][data-reading-range]').toArray().map(el => ({
    anchor: el.attribs.id, label: el.attribs['data-reading-range']
  }));
});
hexo.extend.filter.register('after_post_render', data => {
  if (data.layout === 'post' && /(?:^|[\\/])_posts[\\/]/.test(data.source || data.full_source || '')) {
    data.content = chunkContent(readingMarkup(data.content));
  }
  return data;
}, 20);
