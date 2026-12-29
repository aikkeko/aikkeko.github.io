<span class="headline-main">{%- set headline = article_title(post.title) -%}
{%- if headline.name -%}
  {%- for part in headline.parts -%}
    {%- if part.keep -%}<span class="headline-term">{{ part.text | escape }}</span>
    {%- else -%}{{ part.text | escape }}{%- endif -%}
  {%- endfor -%}
{%- else -%}{{ __('post.untitled') | escape }}{%- endif -%}</span>
{%- if headline.note %}<span class="headline-note">{%- for part in headline.notes -%}
  {%- if part.keep -%}<span class="headline-term">{{ part.text | escape }}</span>
  {%- else -%}{{ part.text | escape }}{%- endif -%}
{%- endfor -%}</span>{%- endif %}
