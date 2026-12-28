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
<section class="hero-section" aria-labelledby="cover-title">
  <picture>
    {%- if theme.index_hero_image == '/images/Z.A.T.O_02_ca04.jpg' %}
      <source media="(max-width: 560px)" type="image/webp" srcset="{{ url_for('/images/city-820.webp') }}">
      <source media="(max-width: 1440px)" type="image/webp" srcset="{{ url_for('/images/city-1440.webp') }}">
    {%- endif %}
    <img class="hero-art" src="{{ url_for(theme.index_hero_image) }}" alt="" fetchpriority="high">
  </picture>
  <div class="hero-content">
    <svg class="tuner" width="156" height="22" viewBox="0 0 156 22" aria-hidden="true">
      <defs><pattern id="scale" patternUnits="userSpaceOnUse" width="30" height="22">
        <path d="M1 3v13M7 9v7M13 9v7M19 9v7M25 9v7" fill="none" stroke="currentColor"/>
      </pattern></defs>
      <path fill="url(#scale)" d="M0 0h153v22H0z"/>
      <path stroke="#ed8653" stroke-width="3" d="M103 0v22"/>
    </svg>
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
    <a class="scroll-down" href="#posts-section">
      <svg width="15" height="32" viewBox="0 0 15 32" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.25"><path d="M7.5 1v29M1 23l6.5 7 6.5-7"/></svg>
      往下读
    </a>
  </div>
</section>
{%- endif %}

<section id="posts-section" class="posts-section">
  <header class="section-heading">
    {% if first_page %}<h2>近作</h2>{% else %}<h1>文章 · 第 {{ page.current }} 页</h1>{% endif %}
    <a href="{{ url_for('/archives/') }}">全部归档 <span aria-hidden="true">↗</span></a>
  </header>
  {%- for post in page.posts.toArray() %}
    {{ partial('_partials/post/entry.swig', {post: post}) }}
  {%- endfor %}
  {% include '_partials/pagination.swig' %}
</section>
{% endblock %}
