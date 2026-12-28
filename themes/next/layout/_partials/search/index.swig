{%- if theme.algolia_search.enable or theme.local_search.enable %}
  <dialog class="search-pop-overlay" aria-label="搜索文章">
    <div class="popup search-popup">
      {%- if theme.algolia_search.enable %}
        {% include 'algolia-search.swig' %}
      {% elif theme.local_search.enable %}
        {% include 'localsearch.swig' %}
      {%- endif %}
    </div>
  </dialog>
{%- endif %}
