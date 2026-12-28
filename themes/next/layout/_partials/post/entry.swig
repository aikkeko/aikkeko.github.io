{%- set hero_image = article_cover(post) %}
<article class="post-card" itemscope itemtype="https://schema.org/Article">
  {%- if hero_image %}
    <a class="post-card-image{% if portrait_cover(hero_image) %} portrait{% endif %}" href="{{ url_for(post.path) }}" tabindex="-1" aria-hidden="true">
      <img class="post-card-cover" src="{{ thumbnail_url(hero_image) | escape }}" alt="" itemprop="image" loading="{% if single %}eager{% else %}lazy{% endif %}" decoding="async">
    </a>
  {%- endif %}
  <div class="post-card-content">
    {% include 'dateline.swig' %}
    <h2 class="post-card-title" itemprop="headline">
      <a href="{{ url_for(post.path) }}" itemprop="url" aria-label="{{ post.title | escape }}">{% include 'headline.swig' %}</a>
    </h2>
    {%- set card_description = post.description or post.excerpt or post.content %}
    <p class="post-card-excerpt" itemprop="description">{{ card_description | replace(r/<[^>]+>/g, '') | replace(r/^\s+|\s+$/g, '') | truncate(220, '…') }}</p>
  </div>
</article>
