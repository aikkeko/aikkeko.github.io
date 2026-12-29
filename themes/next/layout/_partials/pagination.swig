{%- if page.prev or page.next %}
  <nav class="pagination" aria-label="分页">
    {{
      paginator({
        prev_text: '<span aria-hidden="true">←</span><span class="page-direction">上一页</span>',
        next_text: '<span class="page-direction">下一页</span><span aria-hidden="true">→</span>',
        show_all : page.total <= 6,
        mid_size : 1,
        escape   : false
      }) | replace('class="page-number current"', 'class="page-number current" aria-current="page"')
    }}
  </nav>
{%- endif %}
