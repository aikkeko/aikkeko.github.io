  {% if page.posts.length == 1 and page.total == 1 %}
    <div class="single-result">{{ partial('_partials/post/entry.swig', {post: page.posts.first(), single: true}) }}</div>
  {% else %}
    <div class="posts-collapse">{{ post_template.render(page.posts) }}</div>
  {% endif %}
  {{ partial('_partials/pagination.swig') }}
