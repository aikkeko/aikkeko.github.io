{% extends '_layout.swig' %}
{% import '_macro/post-collapse.swig' as post_template with context %}
{% block title %}归档{% if page.year %} · {{ page.year }}{% if page.month %} 年 {{ page.month }} 月{% endif %}{% endif %}{% if page.current > 1 %} · 第 {{ page.current }} 页{% endif %} | {{ title }}{% endblock %}
{% block class %}archive{% endblock %}
{% block content %}
  {% set period = archive_period(page) %}
  <header class="archive-hero page-identity-hero" data-snow="strip">
    <h1>{% if page.year %}{{ page.year }} 年{% if page.month %} {{ page.month }} 月{% endif %}{% else %}归档{% endif %}{% if page.current > 1 %}<small>第 {{ page.current }} 页</small>{% endif %}</h1>
    <div class="index-tools">
      <span>{{ period.count }} 篇文章</span>
      {% if page.year %}<a href="{{ url_for(config.archive_dir + '/') }}">全部归档</a>{% endif %}
    </div>
  </header>
  {% include '_partials/post/collection.swig' %}
  {% if page.year %}
    <nav class="period-links" aria-label="按时间浏览">
      {% if period.older %}<a href="{{ url_for(period.older.path) }}">← {{ period.older.label }}</a>{% endif %}
      {% if page.month %}<a class="period-year" href="{{ url_for(config.archive_dir + '/' + page.year + '/') }}">全年文章</a>{% endif %}
      {% if period.newer %}<a class="period-next" href="{{ url_for(period.newer.path) }}">{{ period.newer.label }} →</a>{% endif %}
    </nav>
  {% endif %}
{% endblock %}
