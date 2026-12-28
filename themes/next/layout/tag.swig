{% extends '_layout.swig' %}
{% import '_macro/post-collapse.swig' as post_template with context %}
{% block title %}#{{ page.tag }}{% if page.current > 1 %} · 第 {{ page.current }} 页{% endif %} | {{ title }}{% endblock %}
{% block class %}tag{% endblock %}
{% block content %}
  <header class="archive-hero page-identity-hero">
    <h1>#{{ page.tag }}{% if page.current > 1 %}<small>第 {{ page.current }} 页</small>{% endif %}</h1>
    <a href="{{ url_for('/tags/') }}">全部标签</a>
  </header>
  {% if page.posts.length == 1 %}
    <div class="single-result">{{ partial('_partials/post/entry.swig', {post: page.posts.first(), single: true}) }}</div>
  {% else %}
    <div class="posts-collapse">{{ post_template.render(page.posts) }}</div>
  {% endif %}
  {% include '_partials/pagination.swig' %}
{% endblock %}
