{% macro render(display_toc) %}
  {%- if display_toc and page.toc.enable %}
    {%- set chapters = toc(page.content, { class: "nav", list_number: false, max_depth: page.toc.max_depth }) %}
    {%- if chapters.length > 1 %}
      <aside class="sidebar" aria-label="文章目录">
        <div class="sidebar-inner">
          <details class="post-toc-wrap">
            <summary>目录</summary>
            <nav class="post-toc" aria-label="章节">{{ chapters }}</nav>
          </details>
        </div>
      </aside>
    {%- endif %}
  {%- endif %}
{% endmacro %}
