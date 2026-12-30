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
      <header class="page-identity-hero" data-snow="strip">
        {%- if page.type === 'media' %}
          {% if media_page.kicker %}<span class="page-kicker">{{ (media_page.kicker) | escape }}</span>{% endif %}
          <h1>{{ (page.hero_title or media_page.title or page.title) | escape }}</h1>
          <p>{{ (page.description or media_page.description) | escape }}</p>
        {%- elif page.type === 'about' %}
          {%- if theme.avatar.url %}
            <img class="author-portrait" src="{{ url_for(theme.avatar.thumbnail or theme.avatar.url) | escape }}" width="72" height="72" alt="" loading="lazy" decoding="async">
          {%- endif %}
          <div>
            <h1>{{ (page.hero_title or page.title) | escape }} <span class="author-name">{{ config.author | escape }}</span></h1>
            {% if page.description %}<p>{{ page.description | escape }}</p>{% endif %}
          </div>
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
              {{ list_tags({style: 'list', orderby: 'name', order: 1}) }}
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
              <a href="{{ url_for('/tags/') }}">按标签找作品<span>{{ site.tags.length }} 个标签</span></a>
              <a href="{{ url_for('/archives/') }}">按时间浏览<span>{{ site.posts.length }} 篇文章</span></a>
              <a href="{{ url_for('/media/') }}">收听与观看<span>{{ media_items.length }} 期节目</span></a>
              {% if config.feed.enable %}<a href="{{ url_for(config.feed.path) }}">订阅文章<span>Atom 订阅源 ↗</span></a>{% endif %}
              <a href="{{ url_for(config.sitemap.path) }}">网站地图<span>XML ↗</span></a>
            </nav>
          </div>
        {% elif page.type === 'media' %}
          <section class="media-archive" data-media-archive>
            {% if media_items.length %}
              <div class="media-toolbar" role="search" aria-label="筛选声像档案">
                <label class="media-search">
                  <span class="media-visually-hidden">搜索声像档案</span>
                  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8">
                    <circle cx="10" cy="10" r="7"/><path d="M15 15l6 6"/>
                  </svg>
                  <input type="search" autocomplete="off" enterkeyhint="search" placeholder="搜标题、平台或标签" data-media-search>
                </label>
                <span class="media-result-counter" role="status" aria-atomic="true" hidden>找到 <strong data-media-result-count>0</strong> 期</span>
                <span class="media-total">共 {{ media_items.length }} 期</span>
              </div>

              {# Local title excerpts and line drawings for the archive, independent of the remote artwork. #}
              {% set media_marks = {
                'duping-diantai-ep05': ['新时代的破船', 'M6 53 41 58 84 46 66 68H25ZM23 55 42 20 59 53M42 20 41 58 55 44M7 74H47M52 74H88M31 80H70M56 21A12 12 0 1 1 68 37'],
                'chuncai-radio-yuri-strongest': ['最强百合', 'M27 84Q65 52 57 32M66 84Q32 67 34 47M57 32Q39 28 42 12L55 21 64 7 67 23 82 20Q75 38 57 32ZM34 47Q15 47 9 30L26 36 27 20 37 33 47 26Q48 42 34 47ZM48 65Q62 46 84 48 70 65 48 65ZM41 64Q24 53 13 56 25 68 41 64Z'],
                'chuncai-radio-geyougede': ['纸房子', 'M7 47 34 13 64 47H7ZM34 13 67 20 88 50 64 47M15 47V78H57V47M57 78 82 70V49M15 78 39 47 57 78M34 13 39 47M64 47 67 20M68 54V66L76 64V54Z'],
                'duping-diantai-ep04': ['毕业季', 'M6 35 48 17 90 35 48 54ZM21 42V61Q47 80 75 61V42M48 35 81 43V64M81 64 77 75H85ZM31 59Q45 67 59 63'],
                'chuncai-radio-ikoku-nikki': ['异国日记', 'M48 27Q31 14 11 18V68Q34 65 48 78 62 65 85 68V18Q65 14 48 27V78M6 24V74Q27 71 44 81H52Q69 71 90 74V24M60 20V46L65 40 70 43V17M19 32Q29 31 40 36M19 42Q29 41 40 46'],
                'chuncai-radio-kaguya': ['辉夜姬', 'M64 13A24 24 0 1 0 82 44 22 22 0 0 1 64 13ZM8 72 39 37 76 72ZM28 50 35 55 41 49 52 50M61 58 70 49 91 72H74M4 78H55M64 78H86M23 84H71M18 16V30M11 23H25'],
                'chuncai-radio-ave-mujica': ['Ave Mujica', 'M8 12H88V82H8ZM43 12Q36 41 12 52 27 62 29 82M53 12Q60 41 84 52 69 62 67 82M26 12Q27 26 8 46M70 12Q69 26 88 46M48 26 53 43 70 48 53 53 48 70 43 53 26 48 43 43Z'],
                'duping-diantai-ep01': ['孤独摇滚', 'M53 45Q50 34 40 35 31 35 30 44 30 49 19 50C-1 53 18 93 39 83 49 79 43 69 53 66Q68 59 56 49M43 49 74 18 79 23 48 54ZM74 18 83 8 92 17 79 23M30 53A8 8 0 1 1 30 69 8 8 0 1 1 30 53M15 62 29 76M15 18H35M15 25H25'],
                'duping-diantai-ep02': ['二次元的梦', 'M5 48Q48 3 91 48 48 93 5 48ZM48 29A19 19 0 1 1 48 67 19 19 0 1 1 48 29ZM48 34 51 45 62 48 51 51 48 62 45 51 34 48 45 45ZM48 9V20M22 16 28 25M74 16 68 25M48 76V87M22 80 28 71M74 80 68 71']
              } %}
              <div class="media-grid">
                {% for item in media_items %}
                  {% set mark = media_marks[item.id] %}
                  {% set size = thumbnail_size(item.cover) %}
                  <article class="media-card{% if item.id === media_featured_id %} is-featured{% endif %}{% if item.embed %} has-player{% endif %}" data-media-card>
                    <div class="media-card-cover{% if item.embed %} has-embed{% elif not item.cover %} is-placeholder{% endif %}"{% if size and size.width >= size.height %} style="aspect-ratio: {{ size.width }} / {{ size.height }}"{% endif %}>
                      {% if item.embed %}
                        <div class="media-card-player" data-media-player data-media-embed="{{ item.embed | escape }}">
                          <button class="media-player-launch" type="button" data-media-play aria-label="播放：{{ item.title | escape }}">
                      {% endif %}
                            {%- set candidates = item.cover and cover_srcset(item.cover) %}
                            <span class="media-fallback" aria-hidden="true"{% if item.cover %} data-cover="{{ thumbnail_url(item.cover) | escape }}"{% endif %}{% if candidates %} data-candidates="{{ candidates | escape }}"{% endif %}>
                              <span class="media-mark-index">{{ (item.episode or (item.date and moment(item.date).format('YYYY.MM')) or item.platform) | escape }}</span>
                              {% if mark and mark[0] in item.title %}
                                <span class="media-mark-title">{{ mark[0] }}</span>
                                <svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round">
                                  <path d="{{ mark[1] }}"/>
                                </svg>
                              {% else %}
                                <span class="media-mark-title">{{ (item.tags[0] or item.platform) | escape }}</span>
                              {% endif %}
                              {% if item.duration %}<span class="media-mark-time">{{ item.duration | escape }}</span>{% endif %}
                            </span>
                      {% if item.embed %}
                            <span class="media-player-play" aria-hidden="true"></span>
                          </button>
                          <div class="media-player-frame" data-media-frame hidden></div>
                        </div>
                      {% else %}
                        <span class="media-card-kind">已归档</span>
                      {% endif %}
                    </div>
                    <div class="media-card-content">
                      {# Keep a radio series and its episode number together, including original punctuation. #}
                      {% set series = item.title.match('^(?:【[^】]{1,18}】|「[^」]{1,18}」)(?:[Ee][Pp][.][0-9]+)? *') %}
                      {% set subject = item.title.slice(series[0].length) if series and series[0].length < item.title.length else item.title %}
                      {# Break short phrases at punctuation or spaces. Long CJK runs need normal wrapping. #}
                      <h2 class="media-card-title{% if not subject.match('[^ ，！？?《》]{14}') %} short-phrases{% endif %}">
                        {%- if subject != item.title -%}<span class="media-series">{{ series[0] | escape }}</span>{%- endif -%}
                        {{- subject | escape -}}
                      </h2>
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
                      <div class="media-actions">
                        {% if item.url %}
                          <a class="media-card-action" href="{{ item.url | escape }}" data-media-open>打开原页面 ↗</a>
                        {% else %}
                          <span class="media-card-action is-disabled">链接待补</span>
                        {% endif %}
                      </div>
                    </div>
                  </article>
                {% endfor %}
              </div>

              <div class="media-no-results" data-media-no-results hidden>
                <h2>没有找到相关节目</h2>
                <p>试试更短的关键词，或按平台、标签搜索。</p>
                <button type="button" data-media-reset>清除筛选</button>
              </div>
            {% else %}
              <div class="media-empty-state">

                <span>尚未收录声像</span>
                <p>可在 <code>source/_data/archive.yml</code> 中添加第一条记录。</p>
              </div>
            {% endif %}
          </section>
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
