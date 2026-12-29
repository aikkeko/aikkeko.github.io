{% include 'vendors.swig' %}

{{- next_js('utils.js') }}
{%- if theme.motion.enable %}
  {{- next_js('motion.js') }}
{%- endif %}

{%- if theme.scheme !== 'Gemini' %}
{%- set scheme_script = 'schemes/' + theme.scheme | lower + '.swig' %}
{% include scheme_script %}
{%- endif %}

{{- next_js('next-boot.js') }}
{%- if theme.bookmark.enable %}
  {{- next_js('bookmark.js') }}
{%- endif %}
<script defer src="{{ url_for('/js/reading-audio.js') }}?v={{ theme.asset_version }}"></script>
<script defer src="{{ url_for('/js/title-menu.js') }}?v={{ theme.asset_version }}"></script>
<script defer src="{{ url_for('/js/page-features.js') }}?v={{ theme.asset_version }}"></script>
{%- if theme.pjax %}
  {% include 'pjax.swig' %}
{%- else %}
  <script defer src="{{ url_for('/js/reading-navigation.js') }}?v={{ theme.asset_version }}"></script>
{%- endif %}
{% include 'three.swig' %}
