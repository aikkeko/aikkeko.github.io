{% extends '_layout.swig' %}
{% import '_macro/post-collapse.swig' as post_template with context %}
{% block title %}{{ page.category }}{% if page.current > 1 %} · 第 {{ page.current }} 页{% endif %} | {{ title }}{% endblock %}
{% block class %}category{% endblock %}
{% block content %}
  <header class="archive-hero page-identity-hero" data-snow="strip">
    <h1>{{ page.category }}{% if page.current > 1 %}<small>第 {{ page.current }} 页</small>{% endif %}</h1>
    <div class="index-tools">
      {% if page.total > 1 %}<span>{{ site.categories.findOne({name: page.category}).length }} 篇文章</span>
      {% elif page.posts.length > 1 %}<span>{{ page.posts.length }} 篇文章</span>{% endif %}
      <a href="{{ url_for('/categories/') }}">全部分类</a>
    </div>
  </header>
  {% include '_partials/post/collection.swig' %}
{% endblock %}
