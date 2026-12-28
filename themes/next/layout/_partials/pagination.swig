{%- if page.prev or page.next %}
  <nav class="pagination" aria-label="分页">
    {{
      paginator({
        prev_text: '上一页',
        next_text: '下一页',
        mid_size : 1,
        escape   : false
      }) | replace('class="page-number current"', 'class="page-number current" aria-current="page"')
    }}
  </nav>
{%- endif %}
