/* global hexo */

'use strict';

/**
 * Inject a Giscus discussion terminal into article pages.
 * Configuration lives in source/_data/comments.yml so site-owned settings
 * remain outside the NexT theme and survive theme upgrades.
 */

const template = `
{%- set echo_is_home = page.path == 'index.html' %}
{%- set echo_is_post = page.layout == 'post' %}
{%- set echo_is_about = page.type == 'about' %}
{%- set echo_is_media = page.type == 'media' %}
{%- set echo_surface = (surface_home and echo_is_home) or (surface_posts and echo_is_post) or (surface_about and echo_is_about) or (surface_media and echo_is_media) %}
{%- if echo_surface %}
  <section class="comments giscus-comments" aria-labelledby="echo-comments-title">
    <h2 id="echo-comments-title">{% if echo_is_about %}给我留言{% else %}讨论{% endif %}</h2>
    {%- if giscus_ready %}
      <div class="giscus-comments-body">
        <div class="giscus-comments-loading" aria-hidden="true">
          <span></span>
          <small>正在连接讨论区</small>
        </div>
        <div class="giscus"
             data-giscus-repo="{{ repo }}"
             data-giscus-repo-id="{{ repo_id }}"
             data-giscus-category="{{ category }}"
             data-giscus-category-id="{{ category_id }}"
             data-giscus-mapping="{{ mapping }}"
             data-giscus-strict="{{ strict }}"
             data-giscus-reactions="{{ reactions }}"
             data-giscus-input-position="{{ input_position }}"
             data-giscus-theme="{{ theme }}"
             data-giscus-language="{{ language }}"
             data-giscus-loading="{{ loading }}"></div>
        <a class="giscus-github-link" href="{{ discussions_url }}" target="_blank" rel="noopener noreferrer">
          在 GitHub 中打开讨论 <i class="fa fa-arrow-right" aria-hidden="true"></i>
        </a>
      </div>
    {%- elif show_unconfigured %}
      <div class="giscus-pending" role="status">
        <span class="giscus-pending-mark" aria-hidden="true"><i class="far fa-comment-dots"></i></span>
        <div>
          <strong>回声频道尚未开放</strong>
          <p>正在等待连接 GitHub 讨论区。</p>
        </div>
      </div>
    {%- endif %}
  </section>
{%- endif %}
`;

function flag(value, fallback) {
  const resolved = typeof value === 'boolean' ? value : fallback;
  return resolved ? '1' : '0';
}

hexo.extend.filter.register('theme_inject', injects => {
  const data = hexo.locals.get('data') || {};
  const config = data.comments || {};
  const text = value => String(value || '').trim();

  const repo = text(config.repo);
  const repoId = text(config.repo_id);
  const category = text(config.category);
  const categoryId = text(config.category_id);
  const surfaces = config.surfaces || {};
  const enabled = config.enabled !== false;
  const ready = enabled && repo && repoId && category && categoryId;

  if (!enabled) return;

  // Only pages that can actually render a discussion terminal should pay the
  // connection setup cost. Home, tags and archives stay completely quiet.
  const hasCommentSurface =
    surfaces.posts !== false ||
    surfaces.about !== false ||
    surfaces.media !== false ||
    surfaces.home === true;

  if (ready && config.lazy === false && hasCommentSurface) {
    injects.head.raw('giscus-preconnect', `
      {%- set echo_preconnect_post = page.layout == 'post' and ${surfaces.posts !== false} %}
      {%- set echo_preconnect_home = page.path == 'index.html' and ${surfaces.home === true} %}
      {%- set echo_preconnect_about = page.type == 'about' and ${surfaces.about !== false} %}
      {%- set echo_preconnect_media = page.type == 'media' and ${surfaces.media !== false} %}
      {%- if page.comments !== false and (echo_preconnect_post or echo_preconnect_home or echo_preconnect_about or echo_preconnect_media) %}
        <link rel="preconnect" href="https://giscus.app" crossorigin>
        <link rel="dns-prefetch" href="//giscus.app">
      {%- endif %}
    `);
  }

  injects.comment.raw('giscus', template, {
    configKey       : 'giscus',
    class           : 'giscus',
    button          : 'GitHub',
    surface_posts   : surfaces.posts !== false,
    surface_home    : surfaces.home === true,
    surface_about   : surfaces.about !== false,
    surface_media   : surfaces.media !== false,
    giscus_ready    : Boolean(ready),
    show_unconfigured: config.show_unconfigured !== false,
    repo,
    repo_id         : repoId,
    category,
    category_id     : categoryId,
    mapping         : text(config.mapping) || 'pathname',
    strict          : flag(config.strict, true),
    reactions       : flag(config.reactions, true),
    input_position  : text(config.input_position) || 'top',
    theme           : text(config.theme) || 'transparent_dark',
    language        : text(config.language) || 'zh-CN',
    loading         : config.lazy === false ? 'eager' : 'lazy',
    discussions_url : repo ? `https://github.com/${repo}/discussions` : '#'
  }, {cache: false});
});

// NexT only renders its comment injection when page.comments is truthy.
// Explicitly enable that slot for the configured non-post surfaces.
hexo.extend.filter.register('template_locals', locals => {
  const data = hexo.locals.get('data') || {};
  const config = data.comments || {};
  const surfaces = config.surfaces || {};
  const page = locals.page;

  if (!page || config.enabled === false || page.comments === false) return locals;

  const path = String(page.path || '').replace(/\\/g, '/');
  const enabled =
    (surfaces.home === true && path === 'index.html') ||
    (surfaces.posts !== false && page.layout === 'post') ||
    (surfaces.about !== false && page.type === 'about') ||
    (surfaces.media !== false && page.type === 'media');

  if (enabled) page.comments = true;
  return locals;
});
