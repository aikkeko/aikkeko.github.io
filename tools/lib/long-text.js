'use strict';
const cheerio = require('cheerio');
// Add visual cues after Hexo assigns heading IDs. Do not renumber chapters,
// rewrite the text of a quotation or classify inline emphasis as a quote.
function readingMarkup(html) {
  const $ = cheerio.load(html, null, false);
  // Only add a viewer link for a local illustration. Keep authored
  // links, inline icons, alternative text and the original URL intact.
  $('img[srcset]').each((i, node) => {
    const image = $(node);
    if (image.parents('a, button, picture').length || image.is('[usemap]')) return;
    const local = image.attr('srcset').match(/(?:^|, )(\/images\/covers\/[a-f0-9]{32}\.webp) (?:1x|\d+w)$/);
    if (!local || !(Number(image.attr('width')) >= 300)) return;
    const label = image.attr('alt')?.trim() || '插图 ' + (i + 1);
    image.wrap($('<a data-zoom></a>').attr('href', local[1]).attr('aria-label', '放大查看' + label));
  });
  // A long numbered essay already has its own structure. Keep one native
  // list, including its numbering, and add range anchors to existing items.
  const list = $('ol').first();
  const items = list.children('li');
  if (!$('h2,h3').length && $('ol').length === 1 && items.length >= 30 &&
      !list.is('[reversed],[type]') && !items.is('[value],[id]') && !$('[id^="entry-"]').length) {
    const start = Number(list.attr('start') ?? 1);
    if (Number.isSafeInteger(start) && start > 0) {
      for (let i = 0; i < items.length; i += 10) {
        const first = start + i, last = Math.min(first + 9, start + items.length - 1);
        items.eq(i).attr('id', 'entry-' + first).attr('data-reading-range', first === last ? String(first) : first + '–' + last);
      }
    }
  }
  // Keep hard breaks and punctuation when aligning an exchange of dialogue.
  $('blockquote p:has(br)').each((_, p) => {
    const lines = $(p).contents().toArray().filter(n => n.name !== 'br');
    if (lines.length < 2 || !lines.every(n => n.type === 'text')) return;
    const dialogue = lines.every(n => /^\s*-\S/.test(n.data));
    for (const line of lines) {
      if (dialogue) $(line).wrap('<span class="dialogue-line"></span>');
      else if (/^\s*[A-Za-z][\x20-\x7E‘’“”]+\s*$/.test(line.data)) $(line).wrap('<span lang="en"></span>');
      else if (line.data.length >= 14 && line.data.length <= 42) $(line).wrap('<span class="quote-line"></span>');
    }
  });
  $('p > strong:only-child').each((_, node) => {
    const warning = $(node);
    if (/^注意[：:].*剧透/.test(warning.text()) && warning.parent().text().trim() === warning.text()) {
      warning.addClass('spoiler-note');
    }
  });
  $('p:has(em)').each((_, p) => {
    const paragraph = $(p);
    if (paragraph.parents('blockquote').length || paragraph.text().trim().length <= 70) return;
    if (paragraph.find('em').text().trim() === paragraph.text().trim()) paragraph.addClass('passage');
  });
  $('h2,h3').each((_, heading) => {
    const title = $(heading);
    const strong = title.children('strong').first();
    if (strong.length && strong.text() === title.text()) strong.replaceWith(strong.contents());
    const start = title.contents().toArray().find(node => node.type === 'text' && node.data.trim());
    if (!start || !title.text().startsWith(start.data)) return;
    const prefix = start.data.match(/^(?:\d{1,3}[.．](?!\d)|[一二三四五六七八九十百]+、|【[一二三四五六七八九十序尾声]+】|Chapter[. ]\d+\b)/i);
    if (!prefix) return;
    const number = $('<span class="chapter-label"></span>').text(prefix[0]);
    if (start.prev?.name === 'a' && !$(start.prev).text()) $(start.prev).after(number);
    else title.prepend(number);
    start.data = start.data.slice(prefix[0].length);
    const subtitle = start.data.match(/^(.+[：:])(\s*[A-Za-z].*)$/);
    if (prefix[0].startsWith('【') && subtitle && !start.next) {
      start.data = subtitle[1];
      title.append($('<span class="chapter-translation" lang="en"></span>').text(subtitle[2]));
    }
  });
  return $.html();
}
function chunkContent(html) {
  const $ = cheerio.load(html, null, false);
  if ($('.long-text-chunk').length || $.root().text().trim().length < 3000) return html;
  const groups = [];
  let group = [], size = 0;
  for (const child of $.root().contents().toArray()) {
    if (group.length && ((child.name === 'h2' && size > 0) || size >= 2200)) {
      groups.push(group); group = []; size = 0;
    }
    group.push(child); size += $(child).text().length;
  }
  if (group.length) groups.push(group);
  // Keep full markup and heading IDs available to search and anchor links.
  return groups.map((nodes, index) => `<section class="long-text-chunk" data-chunk-index="${index}" aria-label="阅读分段 ${index + 1}">${nodes.map(node => $.html(node)).join('')}</section>`).join('');
}
module.exports = { chunkContent, readingMarkup };
