  {##################}
  {### POST BLOCK ###}
  {##################}
  <article itemscope itemtype="http://schema.org/Article" class="post-block{% if is_post() %} reading-surface{% endif %}" lang="{{ post.lang or config.language }}">
    <link itemprop="mainEntityOfPage" href="{{ post.permalink }}">

    <span hidden itemprop="author" itemscope itemtype="http://schema.org/Person">
      <meta itemprop="image" content="{{ url_for(theme.avatar.url or theme.images + '/avatar.gif') }}">
      <meta itemprop="name" content="{{ post.author or author }}">
      <meta itemprop="description" content="{{ description }}">
    </span>

    <span hidden itemprop="publisher" itemscope itemtype="http://schema.org/Organization">
      <meta itemprop="name" content="{{ title }}">
    </span>

    {%- set hero_image = article_cover(post) %}
    <header class="post-banner{% if portrait_cover(hero_image) %} with-portrait{% endif %}">
      <h1 class="post-banner-title" itemprop="headline">{{ partial('_partials/post/headline.swig', {post: post}) }}</h1>
      {{ partial('_partials/post/dateline.swig', {post: post}) }}
      {{- next_inject('postMeta') }}
      {%- if theme.hero_image.enable and hero_image %}
        {%- set size = cover_size(hero_image) %}
        {%- set candidates = cover_srcset(hero_image) %}
        {% if size %}<a class="cover-link" data-zoom{% if post.tags and post.tags.findOne({name: 'Z.A.T.O'}) %} data-snow="print"{% endif %} href="{{ cover_url(hero_image) | escape }}" aria-label="放大查看文章封面">{% endif %}
        <img class="article-cover" itemprop="image" src="{% if portrait_cover(hero_image) %}{{ thumbnail_url(hero_image) | escape }}{% else %}{{ cover_url(hero_image) | escape }}{% endif %}"
             {% if candidates %}srcset="{{ candidates | escape }}"
             sizes="{% if portrait_cover(hero_image) %}(max-width: 768px) clamp(120px, 18svh, 172px), 220px{% else %}(max-width: 768px) 90vw, 732px{% endif %}"{% endif %}
             {% if size %}width="{{ size.width }}" height="{{ size.height }}"{% endif %}
             {% if size and size.width >= size.height and size.height > 394 %}style="width: calc(394px * {{ size.width }} / {{ size.height }})"{% endif %}
             alt="" fetchpriority="high">
        {% if size %}</a>{% endif %}
      {%- endif %}
    </header>

    <div class="post-body{%- if post.direction and post.direction.toLowerCase() === 'rtl' %} rtl{%- endif %}" itemprop="articleBody">

      {# Gallery support #}
      {%- if post.photos and post.photos.length %}
        <div class="post-gallery" itemscope itemtype="http://schema.org/ImageGallery">
          {%- for photo in post.photos %}
            <img src="{{ url_for(photo) }}" itemprop="contentUrl" loading="lazy" alt="">
          {%- endfor %}
        </div>
      {%- endif %}

      {{ post.content }}
    </div>

    {#####################}
    {### END POST BODY ###}
    {#####################}

    {%- if theme.related_posts.enable and (theme.related_posts.display_in_home or is_post()) %}
      {{ partial('_partials/post/post-related.swig') }}
    {%- endif %}

    {%- if is_post() %}
      {{- next_inject('postBodyEnd') }}

      {%- if post.reward_settings.enable %}
        {{ partial('_partials/post/post-reward.swig') }}
      {%- endif %}

      {%- if theme.creative_commons.license and theme.creative_commons.post %}
        {{ partial('_partials/post/post-copyright.swig') }}
      {%- endif %}

      {%- if theme.follow_me %}
        {{ partial('_partials/post/post-followme.swig', {}, {cache: theme.cache.enable}) }}
      {%- endif %}

      <footer class="post-footer">
        {%- if post.tags and post.tags.length %}
          <div class="post-tags">
            {%- for tag in post.tags.toArray() %}
              <a href="{{ url_for(tag.path) }}" rel="tag">#{{ tag.name | escape }}</a>
            {%- endfor %}
          </div>
        {%- endif %}

        {{ partial('_partials/post/post-footer.swig', {}, {cache: theme.cache.enable}) }}

        {{ post_nav(post) }}
      </footer>
    {%- endif %}
  </article>
  {######################}
  {### END POST BLOCK ###}
  {######################}
