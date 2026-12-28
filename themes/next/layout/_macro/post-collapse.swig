{% macro render(posts) %}
{%- set current_year = '1970' %}
{%- for post in posts.toArray() %}

  {%- set year = date(post.date, 'YYYY') %}

  {%- if not page.year and year !== current_year %}
    {%- set current_year = year %}
    <h2 class="collection-year"><a href="{{ url_for(config.archive_dir + '/' + current_year + '/') }}">{{ current_year }}</a></h2>
  {%- endif %}

  <article itemscope itemtype="http://schema.org/Article">
    <header class="post-header">

      <div class="post-meta">
        {% if not page.month %}<a class="archive-month" aria-label="查看 {{ date(post.date, 'YYYY 年 M 月') }}的文章" href="{{ url_for(config.archive_dir + date(post.date, '/YYYY/MM/')) }}">{% endif %}
        <time itemprop="dateCreated"
              datetime="{{ moment(post.date).format() }}"
              content="{{ date(post.date, config.date_format) }}">
          {{ date(post.date, 'MM-DD') }}
        </time>
        {% if not page.month %}</a>{% endif %}
      </div>

      <div class="post-title">
        {%- if post.link %}{# Link posts #}
          {%- set postTitleIcon = '<i class="fa fa-external-link-alt"></i>' %}
          {%- set postText = post.title or post.link %}
          {{ next_url(post.link, postText + postTitleIcon, {class: 'post-title-link post-title-link-external', itemprop: 'url'}) }}
        {% else %}
          <a class="post-title-link" href="{{ url_for(post.path) }}" itemprop="url">
            <span itemprop="name">{{ partial('_partials/post/headline.swig', {post: post}) }}</span>
          </a>
        {%- endif %}
      </div>

    </header>
  </article>

{%- endfor %}
{% endmacro %}
