{%- set echo_social_image = page.header_image or page.cover or (page.photos[0] if page.photos and page.photos.length else null) %}
{%- set echo_social_image = cover_url(echo_social_image) or theme.index_hero_image %}
{{ open_graph({
  image: echo_social_image,
  twitter_card: 'summary_large_image' if echo_social_image else 'summary'
}) }}

{{ canonical() }}
{% if is_post() or (is_home() and page.current == 1) %}
  <script type="application/ld+json">{{ editorial_schema(page, is_post(), echo_social_image) }}</script>
{% endif %}

{# The build already segments articles. Only load the fallback progress keeper
   when the main bookmark handler is disabled. #}
{%- if not theme.bookmark.enable and is_post() and page.content and page.content.length > 3000 %}
  <script src="{{ url_for('/js/long-text-loader.js') }}?v={{ theme.asset_version }}" defer></script>
{%- endif %}

{# Exports some front-matter variables to Front-End #}
<script id="page-configurations" type="application/json">
  {
    "sidebar": {{ page.sidebar | json }},
    "isHome": {{ is_home() }},
    "isPost": {{ is_post() }},
    "lang": {{ page.lang | json }}
  }
</script>
<script>CONFIG.page = JSON.parse(document.getElementById('page-configurations').textContent);</script>
