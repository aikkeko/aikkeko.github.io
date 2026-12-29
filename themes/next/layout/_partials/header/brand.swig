<div class="site-brand-container">
  <a href="{{ config.root }}" class="brand" rel="start" aria-label="{{ title | escape }}">
    {%- if theme.custom_logo %}
      <img class="custom-logo-image" width="38" height="38" src="{{ url_for(theme.custom_logo) }}" alt=""
           {% if theme.favicon.medium and theme.custom_logo == theme.favicon.apple_touch_icon %}srcset="{{ url_for(theme.favicon.medium) }} 32w, {{ url_for(theme.custom_logo) }} 180w" sizes="(max-width: 768px) 32px, 38px"{% endif %}>
    {%- endif %}
    <span class="site-title">{{ title | escape }}</span>
  </a>
  <button type="button" class="music-toggle" hidden aria-pressed="false" aria-label="播放背景音乐" aria-describedby="music-status">
    <span class="music-bars" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span>
    <span class="music-label">音乐</span>
  </button>
  <span id="music-status" role="status"></span>
  {%- if theme.local_search.enable or theme.algolia_search.enable %}
    <div class="site-nav-right">
      <button type="button" class="toggle popup-trigger" aria-haspopup="dialog" aria-label="{{ __('menu.search') }}">
        {% include 'magnifier.swig' %}
      </button>
    </div>
  {%- endif %}
  <div class="site-nav-toggle">
    <button type="button" class="toggle" aria-controls="navigation" aria-expanded="false" aria-label="{{ __('accessibility.nav_toggle') }}">
      <span class="toggle-line"></span><span class="toggle-line"></span>
    </button>
  </div>
</div>
