{% macro render(display_toc) %}
  {%- if display_toc and page.toc.enable %}
    {%- set chapters = toc(page.content, { class: "nav", list_number: false, max_depth: page.toc.max_depth }) %}
    {%- set ranges = reading_ranges(page.content) %}
    {%- if chapters.length > 1 or ranges.length %}
      <aside class="sidebar" aria-label="文章目录">
        <div class="sidebar-inner">
          <details class="post-toc-wrap">
            <summary>{% if ranges.length %}按编号跳读{% else %}目录{% endif %}</summary>
            <nav class="post-toc" aria-label="章节">
              {% if ranges.length %}
                <ul class="nav reading-ranges">
                  {% for range in ranges %}
                    <li><a href="#{{ range.anchor | escape }}">{{ range.label | escape }}</a></li>
                  {% endfor %}
                </ul>
              {% else %}{{ chapters }}{% endif %}
            </nav>
          </details>
        </div>
      </aside>
    {%- endif %}
  {%- endif %}
{% endmacro %}
