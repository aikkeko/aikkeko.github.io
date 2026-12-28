{% extends '_layout.swig' %}
{% import '_macro/post-collapse.swig' as post_template with context %}
{% block title %}归档{% if page.year %} · {{ page.year }}{% if page.month %} 年 {{ page.month }} 月{% endif %}{% endif %}{% if page.current > 1 %} · 第 {{ page.current }} 页{% endif %} | {{ title }}{% endblock %}
{% block class %}archive{% endblock %}
{% block content %}
  <header class="archive-hero page-identity-hero">
    <h1>{% if page.year %}{{ page.year }} 年{% if page.month %} {{ page.month }} 月{% endif %}{% else %}归档{% endif %}{% if page.current > 1 %}<small>第 {{ page.current }} 页</small>{% endif %}</h1>
    {% if page.year %}<a href="{{ url_for('/archives/') }}">全部归档</a>{% else %}<span>{{ site.posts.length }} 篇文章</span>{% endif %}
  </header>
  {% if page.posts.length == 1 %}
    <div class="single-result">{{ partial('_partials/post/entry.swig', {post: page.posts.first(), single: true}) }}</div>
  {% else %}
    <div class="posts-collapse">{{ post_template.render(page.posts) }}</div>
  {% endif %}
  {% include '_partials/pagination.swig' %}
{% endblock %}
