<div class="dateline">
  {%- if is_post() %}<span>{{ (post.author or config.author) | escape }}</span>{%- endif %}
  {%- if not is_post() and is_archive() and not page.month %}
    <a href="{{ url_for(config.archive_dir + date(post.date, '/YYYY/MM/')) }}" aria-label="查看当月文章">{{ date(post.date, 'YYYY.MM.DD') }}</a>
  {%- else %}
  <time datetime="{{ moment(post.date).format() }}" itemprop="datePublished">{{ date(post.date, 'YYYY.MM.DD') }}</time>
  {%- endif %}
  {%- for cat in post.categories.toArray() %}
    <span class="post-category">{% if page.category == cat.name %}{{ cat.name | escape }}{% else %}<a href="{{ url_for(cat.path) }}">{{ cat.name | escape }}</a>{% endif %}</span>
  {%- endfor %}
  {%- if is_post() %}
    <span class="reading-estimate">{{ wordcount(post.content) }} 字 <span>{{ min2read(post.content) }} 分钟阅读</span></span>
  {%- else %}
    <span>{{ min2read(post.content) }} 分钟阅读</span>
  {%- endif %}
  {%- if slot %}<span class="file-number" aria-hidden="true">FILE {% if slot < 10 %}0{% endif %}{{ slot }}</span>{%- endif %}
  {%- if is_post() and theme.busuanzi_count.enable and theme.busuanzi_count.post_views %}
    <span id="busuanzi_container_page_pv" style="display:none"><span id="busuanzi_value_page_pv"></span> 次浏览</span>
  {%- endif %}
</div>
