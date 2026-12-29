(() => {
  'use strict';
  function initComments() {
    const host = document.querySelector('.giscus-comments-body');
    const mount = host && host.querySelector('.giscus');
    if (!host || !mount || host.querySelector('script')) return;
    const controller = new AbortController();
    const { signal } = controller;
    document.addEventListener('aike:before-navigate', () => controller.abort(), { once: true });

    const loadGiscus = () => {
      if (signal.aborted || mount.dataset.giscusLoaded === 'true') return;
      mount.dataset.giscusLoaded = 'true';

      const script = document.createElement('script');
      script.src = 'https://giscus.app/client.js';
      script.async = true;
      script.crossOrigin = 'anonymous';
      script.dataset.repo = mount.dataset.giscusRepo;
      script.dataset.repoId = mount.dataset.giscusRepoId;
      script.dataset.category = mount.dataset.giscusCategory;
      script.dataset.categoryId = mount.dataset.giscusCategoryId;
      script.dataset.mapping = mount.dataset.giscusMapping;
      script.dataset.strict = mount.dataset.giscusStrict;
      script.dataset.reactionsEnabled = mount.dataset.giscusReactions;
      script.dataset.emitMetadata = '0';
      script.dataset.inputPosition = mount.dataset.giscusInputPosition;
      script.dataset.theme = mount.dataset.giscusTheme;
      script.dataset.lang = mount.dataset.giscusLanguage;
      script.dataset.loading = mount.dataset.giscusLoading;

      const loading = host.querySelector('.giscus-comments-loading');
      let notice;
      const observer = new MutationObserver(() => {
        const frame = mount.querySelector('.giscus-frame');
        if (!frame) return;
        observer.disconnect();
        frame.addEventListener('load', () => {
          clearTimeout(timeout);
          if (notice) notice.remove();
          host.classList.add('is-giscus-ready');
        }, { once: true });
      });
      observer.observe(mount, { childList: true });

      // A blocked client script never creates an iframe. Keep the
      // direct Discussions link usable even when the request stalls.
      const unavailable = () => {
        clearTimeout(timeout);
        if (notice || host.classList.contains('is-giscus-ready')) return;
        loading.remove();
        notice = document.createElement('p');
        notice.setAttribute('role', 'status');
        notice.textContent = '评论加载较慢，可在 GitHub 中查看。';
        host.insertBefore(notice, mount);
      };
      const timeout = setTimeout(unavailable, 12000);
      signal.addEventListener('abort', () => {
        clearTimeout(timeout);
        observer.disconnect();
      }, { once: true });
      script.addEventListener('error', () => {
        observer.disconnect();
        unavailable();
      }, { once: true, signal });

      mount.appendChild(script);
    };

    if (mount.dataset.giscusLoading === 'eager') {
      loadGiscus();
    } else if ('IntersectionObserver' in window) {
      const observer = new IntersectionObserver(entries => {
        if (!entries.some(entry => entry.isIntersecting)) return;
        observer.disconnect();
        loadGiscus();
      }, { rootMargin: '600px 0px' });
      observer.observe(host);
      signal.addEventListener('abort', () => observer.disconnect(), { once: true });
    } else {
      loadGiscus();
    }
  }

  document.addEventListener('aike:navigate', initComments);
  initComments();
})();
