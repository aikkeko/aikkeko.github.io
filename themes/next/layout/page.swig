{% extends '_layout.swig' %}

{% block title %}
  {%- set page_title_suffix = ' | ' + title %}

  {%- if page.type === 'categories' and not page.title %}
    {{- __('title.category') + page_title_suffix }}
  {%- elif page.type === 'tags' and not page.title %}
    {{- __('title.tag') + page_title_suffix }}
  {%- elif page.type === 'schedule' and not page.title %}
    {{- __('title.schedule') + page_title_suffix }}
  {%- else %}
    {{- page.title + page_title_suffix }}
  {%- endif %}
{% endblock %}

{% block class %}page page-{{ page.type }} posts-expand{% endblock %}

{% block content %}

    {%- set archive_config = site.data.archive or {} %}
    {%- set media_archive = archive_config.media or {} %}
    {%- set media_page = media_archive.page or {} %}
    {%- set media_items = media_archive.items or [] %}
    {%- set media_featured_id = media_archive.featured %}
    {%- if not media_featured_id and media_items.length %}
      {%- set media_featured_id = media_items[0].id %}
    {%- endif %}
    {##################}
    {### PAGE BLOCK ###}
    {##################}
    <div class="post-block{% if page.type === 'about' %} reading-surface{% endif %}" lang="{{ page.lang or config.language }}">
      <header class="page-identity-hero">
        {%- if page.type === 'media' %}
          {% if media_page.kicker %}<span class="page-kicker">{{ (media_page.kicker) | escape }}</span>{% endif %}
          <h1>{{ (page.hero_title or media_page.title or page.title) | escape }}</h1>
          <p>{{ (page.description or media_page.description) | escape }}</p>
        {%- else %}
          <h1>{{ (page.hero_title or page.title) | escape }}</h1>
          {% if page.description %}<p>{{ (page.description) | escape }}</p>{% endif %}
        {%- endif %}
      </header>
      <div class="post-body{%- if page.direction and page.direction.toLowerCase() === 'rtl' %} rtl{%- endif %}">
        {% if page.content and (page.type === 'tags' or page.type === 'categories' or page.type === 'media') %}
          <div class="page-introduction">{{ page.content }}</div>
        {% endif %}
        {%- if page.type === 'tags' %}
          <div class="tag-cloud tag-index-panel">
            <div class="tag-cloud-title">
              共收录 {{ site.tags.length }} 个标签
            </div>
            <div class="tag-cloud-tags">
              {{ list_tags({style: 'list', orderby: 'length', order: -1}) }}
            </div>
          </div>
        {% elif page.type === 'about' %}
          <div class="about-content-panel">
            <div class="about-prose">
              {{ page.content }}
            </div>
          </div>
        {% elif page.type === 'categories' %}
          <div class="category-all-page category-index-panel">
            <div class="category-all-title">
              共收录 {{ site.categories.length }} 个分类
            </div>
            <div class="category-all">
              {{ list_categories() }}
            </div>
          </div>
        {% elif page.type === 'resources' %}
          <div class="resource-panel">
            {% if page.content %}{{ page.content }}{% endif %}
            <nav class="resource-links" aria-label="站内资源">
              <a href="{{ url_for('/categories/') }}">按分类找文章<span>{{ site.categories.length }} 个分类</span></a>
              <a href="{{ url_for('/archives/') }}">按时间浏览<span>{{ site.posts.length }} 篇文章</span></a>
              <a href="{{ url_for('/media/') }}">收听与观看<span>{{ media_items.length }} 期节目</span></a>
              {% if config.feed.enable %}<a href="{{ url_for(config.feed.path) }}">订阅更新<span>RSS / Atom ↗</span></a>{% endif %}
              <a href="{{ url_for(config.sitemap.path) }}">网站地图<span>XML ↗</span></a>
            </nav>
          </div>
        {% elif page.type === 'media' %}
          <section class="media-archive" data-media-archive>
            {% if media_items.length %}
              <div class="media-toolbar" aria-label="筛选声像档案">
                <label class="media-search">

                  <span class="media-visually-hidden">搜索声像档案</span>
                  <input type="search" autocomplete="off" placeholder="搜索标题、平台或标签" data-media-search>
                </label>
                <span class="media-result-counter" role="status" aria-live="polite" hidden>找到 <strong data-media-result-count>0</strong> 项</span>
              </div>

              <div class="media-grid">
                {% for item in media_items %}
                  <article class="media-card{% if item.id === media_featured_id %} is-featured{% endif %}{% if item.embed %} has-player{% endif %}" data-media-card>
                    <div class="media-card-cover{% if item.embed %} has-embed{% elif not item.cover %} is-placeholder{% endif %}">
                      {% if item.embed %}
                        <div class="media-card-player" data-media-player data-media-embed="{{ item.embed | escape }}">
                          <button class="media-player-launch" type="button" data-media-play aria-label="播放：{{ item.title | escape }}">
                            {% if item.cover %}
                              <img class="media-cover-image is-loading" src="{{ item.cover | escape }}" alt="" loading="{% if item.id === media_featured_id %}eager{% else %}lazy{% endif %}"{% if item.id === media_featured_id %} fetchpriority="high"{% endif %} referrerpolicy="no-referrer">
                            {% endif %}
                            <span class="media-fallback" aria-hidden="true">{{ (item.episode or item.platform) | escape }} &nbsp; · &nbsp; {{ (item.duration) | escape }}</span>
                            <span class="media-player-play" aria-hidden="true"></span>
                          </button>
                          <div class="media-player-frame" data-media-frame hidden></div>
                        </div>
                      {% elif item.cover %}
                        <img src="{{ item.cover | escape }}" alt="" loading="lazy" referrerpolicy="no-referrer">
                      {% endif %}
                      {% if not item.embed %}<span class="media-card-kind">已归档</span>{% endif %}
                    </div>
                    <div class="media-card-content">
                      <h2 class="media-card-title">{{ item.title | escape }}</h2>
                      {% if item.description %}<p class="media-card-description">{{ item.description | escape }}</p>{% endif %}
                      <div class="media-card-meta">
                        {% if item.platform %}<span>{{ item.platform | escape }}</span>{% endif %}
                        {% if item.date %}<time datetime="{{ item.date }}">{{ moment(item.date).format('YYYY.MM.DD') }}</time>{% endif %}
                        {% if item.duration %}<span>{{ item.duration | escape }}</span>{% endif %}
                      </div>
                      {% if item.tags and item.tags.length %}
                        <div class="media-card-tags" aria-label="标签">
                          {% for tag in item.tags %}<span># {{ (tag) | escape }}</span>{% endfor %}
                        </div>
                      {% endif %}
                      {% if item.url %}
                        <a class="media-card-action" href="{{ item.url | escape }}" data-media-open>打开原页面 ↗</a>
                      {% else %}
                        <span class="media-card-action is-disabled">链接待补</span>
                      {% endif %}
                    </div>
                  </article>
                {% endfor %}
              </div>

              <div class="media-no-results" data-media-no-results hidden>
                <span>没有匹配的声像</span>
                <p>当前筛选条件下没有找到记录。</p>
                <button type="button" data-media-reset>清除筛选</button>
              </div>
            {% else %}
              <div class="media-empty-state">

                <span>尚未收录声像</span>
                <p>可在 <code>source/_data/archive.yml</code> 中添加第一条记录。</p>
              </div>
            {% endif %}
          </section>
          <script src="{{ url_for('/js/media-archive.js') }}?v={{ theme.asset_version }}" defer></script>
        {% elif page.type === 'schedule' %}
          <div class="event-list">
          </div>
          {% include '_scripts/pages/schedule.swig' %}
        {% else %}
          {{ page.content }}
        {%- endif %}
      </div>
      {#####################}
      {### END PAGE BODY ###}
      {#####################}
    </div>
    {% include '_partials/page/breadcrumb.swig' %}
    {######################}
    {### END PAGE BLOCK ###}
    {######################}

{% endblock %}
