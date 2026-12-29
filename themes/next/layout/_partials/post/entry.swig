{%- set hero_image = article_cover(post) %}
{%- set portrait = portrait_cover(hero_image) %}
{%- set size = cover_size(hero_image) %}
<article class="post-card{% if portrait %} book-card{% endif %}" itemscope itemtype="https://schema.org/Article">
  {%- if hero_image %}
    <a class="post-card-image{% if portrait %} portrait{% endif %}" href="{{ url_for(post.path) }}" tabindex="-1" aria-hidden="true">
      {%- set candidates = cover_srcset(hero_image) %}
      <img class="post-card-cover" {% if portrait and size %}width="{{ size.width }}" height="{{ size.height }}"{% endif %}
           src="{{ thumbnail_url(hero_image) | escape }}"
           {% if candidates %}srcset="{{ candidates | escape }}"
           sizes="{% if portrait %}(max-width: 679px) min(26vw, 144px), 164px{% else %}(max-width: 679px) 90vw, (max-width: 991px) 45vw, 360px{% endif %}"{% endif %}
           alt="" itemprop="image" loading="{% if single %}eager{% else %}lazy{% endif %}" decoding="async">
    </a>
  {%- endif %}
  <div class="post-card-content">
    {% include 'dateline.swig' %}
    <h2 class="post-card-title" itemprop="headline">
      <a href="{{ url_for(post.path) }}" itemprop="url" aria-label="{{ post.title | escape }}">{% include 'headline.swig' %}</a>
    </h2>
    {%- set card_description = post.description or post.excerpt or post.content %}
    <p class="post-card-excerpt" itemprop="description">
      {%- for part in excerpt_parts(card_excerpt(card_description, single)) -%}
        {%- if part.keep -%}<span>{{ part.text | escape }}</span>
        {%- else -%}{{ part.text | escape }}{%- endif -%}
      {%- endfor -%}
    </p>
  </div>
</article>
