/* global NexT, CONFIG */

HTMLElement.prototype.wrap = function(wrapper) {
  this.parentNode.insertBefore(wrapper, this);
  this.parentNode.removeChild(this);
  wrapper.appendChild(this);
};

NexT.utils = {

  /**
   * Wrap images with fancybox.
   */
  wrapImageWithFancyBox: function() {
    document.querySelectorAll('.post-body :not(a) > img, .post-body > img').forEach(element => {
      var $image = $(element);
      var imageLink = $image.attr('data-src') || $image.attr('src');
      var $imageWrapLink = $image.wrap(`<a class="fancybox fancybox.image" href="${imageLink}" itemscope itemtype="http://schema.org/ImageObject" itemprop="url"></a>`).parent('a');
      if ($image.is('.post-gallery img')) {
        $imageWrapLink.attr('data-fancybox', 'gallery').attr('rel', 'gallery');
      } else if ($image.is('.group-picture img')) {
        $imageWrapLink.attr('data-fancybox', 'group').attr('rel', 'group');
      } else {
        $imageWrapLink.attr('data-fancybox', 'default').attr('rel', 'default');
      }

      var imageTitle = $image.attr('title') || $image.attr('alt');
      if (imageTitle) {
        $imageWrapLink.append(`<p class="image-caption">${imageTitle}</p>`);
        // Make sure img title tag will show correctly in fancybox
        $imageWrapLink.attr('title', imageTitle).attr('data-caption', imageTitle);
      }
    });

    $.fancybox.defaults.hash = false;
    $('.fancybox').fancybox({
      loop   : true,
      helpers: {
        overlay: {
          locked: false
        }
      }
    });
  },

  registerExtURL: function() {
    document.querySelectorAll('span.exturl').forEach(element => {
      let link = document.createElement('a');
      // https://stackoverflow.com/questions/30106476/using-javascripts-atob-to-decode-base64-doesnt-properly-decode-utf-8-strings
      link.href = decodeURIComponent(atob(element.dataset.url).split('').map(c => {
        return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
      }).join(''));
      link.rel = 'noopener external nofollow noreferrer';
      link.target = '_blank';
      link.className = element.className;
      link.title = element.title;
      link.innerHTML = element.innerHTML;
      element.parentNode.replaceChild(link, element);
    });
  },

  /**
   * One-click copy code support.
   */
  registerCopyCode: function() {
    document.querySelectorAll('figure.highlight').forEach(element => {
      const box = document.createElement('div');
      element.wrap(box);
      box.classList.add('highlight-container');
      box.insertAdjacentHTML('beforeend', '<div class="copy-btn"><i class="fa fa-clipboard fa-fw"></i></div>');
      var button = element.parentNode.querySelector('.copy-btn');
      button.addEventListener('click', event => {
        var target = event.currentTarget;
        var code = [...target.parentNode.querySelectorAll('.code .line')].map(line => line.innerText).join('\n');
        var ta = document.createElement('textarea');
        ta.style.top = window.scrollY + 'px'; // Prevent page scrolling
        ta.style.position = 'absolute';
        ta.style.opacity = '0';
        ta.readOnly = true;
        ta.value = code;
        document.body.append(ta);
        const selection = document.getSelection();
        const selected = selection.rangeCount > 0 ? selection.getRangeAt(0) : false;
        ta.select();
        ta.setSelectionRange(0, code.length);
        ta.readOnly = false;
        var result = document.execCommand('copy');
        if (CONFIG.copycode.show_result) {
          target.querySelector('i').className = result ? 'fa fa-check fa-fw' : 'fa fa-times fa-fw';
        }
        ta.blur(); // For iOS
        target.blur();
        if (selected) {
          selection.removeAllRanges();
          selection.addRange(selected);
        }
        document.body.removeChild(ta);
      });
      button.addEventListener('mouseleave', event => {
        setTimeout(() => {
          event.target.querySelector('i').className = 'fa fa-clipboard fa-fw';
        }, 300);
      });
    });
  },

  wrapTableWithBox: function() {
    document.querySelectorAll('table').forEach(element => {
      const box = document.createElement('div');
      box.className = 'table-container';
      element.wrap(box);
    });
  },

  registerVideoIframe: function() {
    document.querySelectorAll('iframe').forEach(element => {
      const supported = [
        'www.youtube.com',
        'player.vimeo.com',
        'player.youku.com',
        'player.bilibili.com',
        'www.tudou.com'
      ].some(host => element.src.includes(host));
      if (supported && !element.parentNode.matches('.video-container')) {
        const box = document.createElement('div');
        box.className = 'video-container';
        element.wrap(box);
        const width = Number(element.width);
        const height = Number(element.height);
        if (width > 0 && height > 0) {
          element.parentNode.style.aspectRatio = width + ' / ' + height;
        }
      }
    });
  },

  registerScrollPercent: function() {
    const backToTop = document.querySelector('.back-to-top');
    const bar = document.querySelector('.reading-progress-bar');
    if (!backToTop && !bar) return;
    const label = CONFIG.back2top.scrollpercent && backToTop && backToTop.querySelector('span');
    let pending = false;
    let visible;
    const update = () => {
      pending = false;
      const scroller = document.scrollingElement || document.documentElement;
      const range = scroller.scrollHeight - scroller.clientHeight;
      const fraction = range > 0 ? Math.max(0, Math.min(window.scrollY / range, 1)) : 0;
      const show = window.scrollY > 50;
      if (bar) bar.style.transform = `scaleX(${fraction})`;
      if (backToTop && visible !== show) {
        visible = show;
        backToTop.classList.toggle('back-to-top-on', show);
        backToTop.tabIndex = show ? 0 : -1;
      }
      if (label) {
        const percent = Math.round(fraction * 100) + '%';
        if (label.textContent !== percent) label.textContent = percent;
      }
    };
    const schedule = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(update);
    };
    // Scale the bar without relaying out the page on every scroll event.
    if (bar) {
      bar.style.transformOrigin = 'left';
      bar.style.transform = 'scaleX(0)';
      bar.style.width = '100%';
    }
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(document.body);
    schedule();

    if (!backToTop) return;
    backToTop.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault();
      backToTop.click();
    });
    backToTop.addEventListener('click', () => {
      window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  },

  /**
   * Tabs tag listener (without twitter bootstrap).
   */
  registerTabsTag: function() {
    // Binding `nav-tabs` & `tab-content` by real time permalink changing.
    document.querySelectorAll('.tabs ul.nav-tabs .tab').forEach(element => {
      element.addEventListener('click', event => {
        event.preventDefault();
        var target = event.currentTarget;
        // Prevent selected tab to select again.
        if (!target.classList.contains('active')) {
          // Add & Remove active class on `nav-tabs` & `tab-content`.
          [...target.parentNode.children].forEach(element => {
            element.classList.remove('active');
          });
          target.classList.add('active');
          var tActive = document.getElementById(target.querySelector('a').getAttribute('href').replace('#', ''));
          [...tActive.parentNode.children].forEach(element => {
            element.classList.remove('active');
          });
          tActive.classList.add('active');
          // Trigger event
          tActive.dispatchEvent(new Event('tabs:click', {
            bubbles: true
          }));
        }
      });
    });

    window.dispatchEvent(new Event('tabs:register'));
  },

  registerCanIUseTag: function() {
    // Get responsive height passed from iframe.
    const frames = [...document.querySelectorAll('iframe[data-feature]')];
    if (!frames.length) return;
    window.addEventListener('message', ({ data, source }) => {
      if (typeof data !== 'string' || !data.includes('ciu_embed')) return;
      const [, feature, height] = data.split(':');
      const frame = frames.find(item => item.contentWindow === source && item.dataset.feature === feature);
      const pixels = parseInt(height, 10);
      if (frame && pixels > 0) frame.style.height = (pixels + 5) + 'px';
    }, false);
  },

  registerActiveMenuItem: function() {
    document.querySelectorAll('.menu-item').forEach(element => {
      var target = element.querySelector('a[href]');
      if (!target) return;
      var isSamePath = target.pathname === location.pathname || target.pathname === location.pathname.replace('index.html', '');
      var isSubPath = !CONFIG.root.startsWith(target.pathname) && location.pathname.startsWith(target.pathname);
      const active = target.hostname === location.hostname && (isSamePath || isSubPath);
      element.classList.toggle('menu-item-active', active);
      if (active) target.setAttribute('aria-current', isSamePath ? 'page' : 'location');
      else target.removeAttribute('aria-current');
    });
  },

  registerLangSelect: function() {
    let selects = document.querySelectorAll('.lang-select');
    selects.forEach(sel => {
      sel.value = CONFIG.page.lang;
      sel.addEventListener('change', () => {
        let target = sel.options[sel.selectedIndex];
        document.querySelectorAll('.lang-select-label span').forEach(span => span.innerText = target.text);
        let url = target.dataset.href;
        window.pjax ? window.pjax.loadUrl(url) : window.location.href = url;
      });
    });
  },

  registerSidebarTOC: function() {
    this.tocController?.abort();
    const wrap = document.querySelector('.post-toc-wrap');
    if (!wrap) return;
    const controller = this.tocController = new AbortController();
    const { signal } = controller;
    let observer, resizeObserver, active;
    document.addEventListener('aike:before-navigate', () => controller.abort(), { signal });
    signal.addEventListener('abort', () => {
      observer?.disconnect();
      resizeObserver?.disconnect();
      active?.removeAttribute('aria-current');
      wrap.querySelectorAll('li.active').forEach(item => item.classList.remove('active', 'active-current'));
    }, { once: true });
    const desktop = window.matchMedia('(min-width: 992px)');
    if (wrap.matches('details')) {
      wrap.open = desktop.matches;
      desktop.addEventListener('change', event => { wrap.open = event.matches; }, { signal });
      // Collapse before native fragment navigation computes the target scroll
      // offset. This preserves the URL, history and scroll-margin-top.
      wrap.addEventListener('click', event => {
        if (!desktop.matches && !event.defaultPrevented && !event.ctrlKey && !event.metaKey &&
            !event.shiftKey && !event.altKey && event.target.closest('a[href^="#"]')) wrap.open = false;
      }, { signal });
    }

    if (!('IntersectionObserver' in window)) return;
    const links = new Map();
    for (const link of wrap.querySelectorAll('.post-toc a[href^="#"]')) {
      try {
        const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
        if (heading) links.set(heading, link);
      } catch (_) { /* Invalid fragments leave other chapters usable. */ }
    }
    const headings = [...links.keys()];
    if (!headings.length) return;
    let margin;
    const observe = () => {
      if (signal.aborted) return;
      // Observe all headings above the reading line. The set of passed
      // headings handles both large jumps and reverse scrolling.
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const offset = parseFloat(getComputedStyle(headings[0]).scrollMarginTop) || 0;
      const line = Math.round(padding + offset) + 2;
      const top = Math.ceil(document.documentElement.scrollHeight / 10000) * 10000;
      const nextMargin = `${top}px 0px ${line - window.innerHeight}px 0px`;
      if (margin === nextMargin) return;
      margin = nextMargin;
      observer?.disconnect();
      const passed = new Set();
      observer = new IntersectionObserver((entries, current) => {
        if (signal.aborted || current !== observer) return;
        entries.forEach(entry => entry.isIntersecting ? passed.add(entry.target) : passed.delete(entry.target));
        let index = headings.length - 1;
        while (index > 0 && !passed.has(headings[index])) index--;
        const link = links.get(headings[index]);
        if (link === active) return;
        active?.removeAttribute('aria-current');
        active = link;
        wrap.querySelectorAll('li.active').forEach(item => item.classList.remove('active', 'active-current'));
        link.setAttribute('aria-current', 'location');
        let item = link.closest('li');
        item?.classList.add('active-current');
        while (item && wrap.contains(item)) {
          item.classList.add('active');
          item = item.parentElement.closest('li');
        }
        if (desktop.matches && wrap.scrollHeight > wrap.clientHeight) {
          const rect = link.getBoundingClientRect(), box = wrap.getBoundingClientRect();
          if (rect.top < box.top || rect.bottom > box.bottom) {
            wrap.scrollTop += rect.top - box.top - (wrap.clientHeight - rect.height) / 2;
          }
        }
      }, { rootMargin: margin });
      headings.forEach(heading => observer.observe(heading));
    };
    observe();
    window.addEventListener('resize', observe, { signal });
    if ('ResizeObserver' in window) {
      resizeObserver = new ResizeObserver(observe);
      resizeObserver.observe(document.body);
    }
  },

  hasMobileUA: function() {
    let ua = navigator.userAgent;
    let pa = /iPad|iPhone|Android|Opera Mini|BlackBerry|webOS|UCWEB|Blazer|PSP|IEMobile|Symbian/g;
    return pa.test(ua);
  },

  isTablet: function() {
    return window.screen.width < 992 && window.screen.width > 767 && this.hasMobileUA();
  },

  isMobile: function() {
    return window.screen.width < 767 && this.hasMobileUA();
  },

  isDesktop: function() {
    return !this.isTablet() && !this.isMobile();
  },

  supportsPDFs: function() {
    let ua = navigator.userAgent;
    let isFirefoxWithPDFJS = ua.includes('irefox') && parseInt(ua.split('rv:')[1].split('.')[0], 10) > 18;
    let supportsPdfMimeType = typeof navigator.mimeTypes['application/pdf'] !== 'undefined';
    let isIOS = /iphone|ipad|ipod/i.test(ua.toLowerCase());
    return isFirefoxWithPDFJS || (supportsPdfMimeType && !isIOS);
  },

  getScript: function(url, callback, condition) {
    if (condition) {
      callback();
    } else {
      var script = document.createElement('script');
      script.onload = script.onreadystatechange = function(_, isAbort) {
        if (isAbort || !script.readyState || /loaded|complete/.test(script.readyState)) {
          script.onload = script.onreadystatechange = null;
          script = undefined;
          if (!isAbort && callback) setTimeout(callback, 0);
        }
      };
      script.src = url;
      document.head.appendChild(script);
    }
  },

  loadComments: function(element, callback) {
    if (!CONFIG.comments.lazyload || !element) {
      callback();
      return;
    }
    let intersectionObserver = new IntersectionObserver((entries, observer) => {
      let entry = entries[0];
      if (entry.isIntersecting) {
        callback();
        observer.disconnect();
      }
    });
    intersectionObserver.observe(element);
    return intersectionObserver;
  }
};
