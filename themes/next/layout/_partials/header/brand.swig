<div class="site-brand-container">
  <a href="{{ config.root }}" class="brand" rel="start" aria-label="{{ title | escape }}">
    {%- if theme.custom_logo %}
      <img class="custom-logo-image" width="38" height="38" src="{{ url_for(theme.custom_logo) }}" alt="">
    {%- endif %}
    <span class="site-title">{{ title | escape }}</span>
  </a>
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
