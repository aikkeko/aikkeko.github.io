{%- if theme.footer.beian.enable %}
  <div class="beian">
    {{- next_url('https://beian.miit.gov.cn', theme.footer.beian.icp + ' ') }}
    {%- if theme.footer.beian.gongan_icon_url %}
      <img src="{{ url_for(theme.footer.beian.gongan_icon_url) }}" style="display: inline-block;">
    {%- endif %}
    {%- if theme.footer.beian.gongan_id and theme.footer.beian.gongan_num %}
      {{- next_url('http://www.beian.gov.cn/portal/registerSystemInfo?recordcode=' + theme.footer.beian.gongan_id, theme.footer.beian.gongan_num + ' ') }}
    {%- endif %}
  </div>
{%- endif %}

{%- if site.data.archive.homepage.footer_signoff %}
<p class="footer-signoff">{{ site.data.archive.homepage.footer_signoff | escape }}</p>
{%- endif %}
<div class="footer-row">
  {% set copyright_year = date(null, 'YYYY') %}
  <span class="copyright">&copy; {% if theme.footer.since and theme.footer.since != copyright_year %}{{ theme.footer.since }} – {% endif %}{{ copyright_year }} {{ theme.footer.copyright or author }}</span>
  <nav aria-label="页脚">
    <button type="button" class="snow-toggle" hidden aria-pressed="true" aria-label="向上飘雪">
      <svg width="16" height="16" aria-hidden="true" viewBox="0 0 16 16" stroke="currentColor" fill="none" stroke-linecap="round">
        <path d="M8 1v14M2 4.5l12 7m0-7-12 7M6 2l2 2 2-2M6 14l2-2 2 2M2 7l2.5-1.25L4 3m8 10-.5-2.75L14 9M2 9l2.5 1.25L4 13m8-10-.5 2.75L14 7"/>
        <path class="snow-off" d="M1 1l14 14" stroke-width="1.75"/>
      </svg>飘雪
    </button>
    <a href="{{ url_for('/resources/') }}">资源</a>
    {%- for name, value in theme.social %}
      <a href="{{ value.split('||')[0] | trim }}">{{ name }}</a>
    {%- endfor %}
    {% if config.feed.enable %}<a href="{{ url_for(config.feed.path) }}">RSS 订阅</a>{% endif %}
  </nav>
</div>
{%- if theme.footer.powered %}
  <div class="powered-by">
    {%- set next_site = 'https://theme-next.org' %}
    {%- if theme.scheme !== 'Gemini' %}
      {%- set next_site = 'https://' + theme.scheme | lower + '.theme-next.org' %}
    {%- endif %}
    {{ next_url('https://hexo.io', 'Hexo', {class: 'theme-link'}) }} · {{ next_url(next_site, 'NexT', {class: 'theme-link'}) }}
  </div>
{%- endif %}
