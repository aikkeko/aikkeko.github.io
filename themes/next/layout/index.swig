{% extends '_layout.swig' %}
{% block title %}{{ title }}{% if page.current > 1 %} · 第 {{ page.current }} 页{% elif subtitle %} · {{ subtitle | escape }}{% endif %}{% endblock %}
{% block class %}index{% endblock %}

{% block content %}
{%- set first_page = not page.current or page.current == 1 %}
{%- if first_page %}
<div class="opening-veil" aria-hidden="true"></div>
<script>
  (() => {
    const veil = document.currentScript.previousElementSibling;
    if (location.hash || performance.getEntriesByType('navigation')[0]?.type === 'back_forward' ||
        !matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      veil.remove();
      return;
    }
    const controller = new AbortController();
    const dismiss = () => {
      controller.abort();
      veil.remove();
    };
    for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll', 'pagehide']) {
      window.addEventListener(event, dismiss, { passive: true, signal: controller.signal });
    }
    veil.addEventListener('animationend', dismiss);
    veil.addEventListener('animationcancel', dismiss);
    veil.classList.add('is-opening');
  })();
</script>
<section class="hero-section" aria-labelledby="cover-title" data-scene="menu" data-snow="hero">
  <img class="hero-art" src="{{ url_for('/images/zato/menu.webp') }}"
       srcset="{{ url_for('/images/zato/menu-960.webp') }} 960w, {{ url_for('/images/zato/menu.webp') }} 1280w"
       sizes="(max-width: 768px) max(100vw, 90svh), 100vw" width="1280" height="720" alt="" fetchpriority="high">
  <div class="hero-content">
    {%- set cover_title = site.data.archive.homepage.kicker or '艾声回响' %}
    <h1 class="site-title-main" id="cover-title">
      {%- if cover_title == '艾声回响' %}
        <span class="cover-wording">{{ cover_title }}</span>
        {% include '_partials/header/wordmark.swig' %}
      {%- else %}
        {{- cover_title | escape -}}
      {%- endif %}
    </h1>
    {%- if subtitle %}<p class="site-subtitle-main">{{ subtitle | escape }}</p>{%- endif %}
  </div>
  <nav class="title-menu" aria-label="阅读菜单">
    <a class="scroll-down" href="#posts-section"><span>开始阅读</span><small>START</small></a>
    <a href="{{ url_for('/archives/') }}"><span>文章存档</span><small>ARCHIVE</small></a>
    <a href="{{ url_for('/media/') }}"><span>声像室</span><small>MEDIA</small></a>
    <button type="button" class="scene-switch" disabled
      data-city="{{ url_for(theme.index_hero_image) | escape }}">
      <span>切换场景</span><small aria-hidden="true"><span class="scene-label">SCENE </span><span class="scene-index"></span></small>
    </button>
  </nav>
  <span class="scene-status" role="status" aria-live="polite"></span>
</section>
{%- endif %}

<section id="posts-section" class="posts-section">
  <header class="section-heading">
    {% if first_page %}<h2 tabindex="-1">近作</h2>{% else %}<h1>文章 · 第 {{ page.current }} 页</h1>{% endif %}
    <a href="{{ url_for('/archives/') }}">全部归档 <span aria-hidden="true">→</span></a>
  </header>
  {%- for post in page.posts.toArray() %}
    {{ partial('_partials/post/entry.swig', {post: post, slot: (page.current - 1) * config.index_generator.per_page + loop.index}) }}
  {%- endfor %}
  {{ partial('_partials/pagination.swig') }}
</section>
{% endblock %}
