// Leave ordinary links usable without JavaScript, including Ctrl/Cmd-click.
(() => {
  'use strict';
  if (!window.HTMLDialogElement?.prototype.showModal) return;
  let active;
  document.addEventListener('click', event => {
    if (active || event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest('.reading-surface a[data-zoom]');
    if (!link) return;
    const links = [...link.closest('.reading-surface').querySelectorAll('a[data-zoom]')];
    let index = links.indexOf(link);
    const dialog = document.createElement('dialog');
    dialog.className = 'illustrations';
    dialog.setAttribute('aria-label', '查看大图');
    dialog.innerHTML = '<div class="illustration-bar">' +
      '<span role="status"></span><button type="button" data-step="-1" aria-label="上一张">←</button>' +
      '<button type="button" data-step="1" aria-label="下一张">→</button>' +
      '<button type="button" aria-pressed="false">放大</button>' +
      '<button type="button" aria-label="关闭大图" autofocus>✕</button></div>' +
      '<div class="illustration-frame" tabindex="0"><img alt=""></div>';
    const frame = dialog.querySelector('.illustration-frame');
    const image = frame.querySelector('img');
    const status = dialog.querySelector('[role="status"]');
    const [prev, next, zoom, close] = dialog.querySelectorAll('button');
    prev.hidden = next.hidden = links.length < 2;
    function magnify(on, point) {
      const rect = image.getBoundingClientRect();
      const x = point ? (point.clientX - rect.left) / rect.width : .5;
      const y = point ? (point.clientY - rect.top) / rect.height : .5;
      if (on) frame.style.setProperty('--zoom-width', Math.round(rect.width * 1.8) + 'px');
      zoom.setAttribute('aria-pressed', String(on));
      zoom.textContent = on ? '缩小' : '放大';
      frame.classList.toggle('is-zoomed', on);
      if (on) {
        frame.focus({ preventScroll: true });
        frame.scrollLeft = x * image.offsetWidth - frame.clientWidth / 2;
        frame.scrollTop = y * image.offsetHeight - frame.clientHeight / 2;
      }
    }
    function show(step) {
      index = (index + step + links.length) % links.length;
      const current = links[index];
      magnify(false);
      image.alt = current.querySelector('img')?.alt || (current.classList.contains('cover-link') ? '文章封面' : '文章插图');
      image.src = current.href;
      status.textContent = (index + 1) + ' / ' + links.length;
    }
    image.onerror = () => {
      const small = links[index].querySelector('img')?.currentSrc;
      if (small && small !== image.src) image.src = small;
      else status.textContent = '图片加载失败';
    };
    dialog.addEventListener('keydown', e => {
      if (e.altKey || e.ctrlKey || e.metaKey || frame.classList.contains('is-zoomed')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        show(e.key === 'ArrowLeft' ? -1 : 1);
      }
    });
    prev.onclick = () => show(-1);
    next.onclick = () => show(1);
    zoom.onclick = () => magnify(!frame.classList.contains('is-zoomed'));
    close.onclick = () => dialog.close();
    frame.onclick = e => {
      if (e.target === frame) dialog.close();
      else magnify(!frame.classList.contains('is-zoomed'), e);
    };
    dialog.onclose = () => {
      dialog.remove();
      active = null;
    };
    document.body.appendChild(dialog);
    dialog.showModal();
    event.preventDefault();
    active = dialog;
    show(0);
  });
  document.addEventListener('aike:before-navigate', () => active?.close());
  window.addEventListener('pagehide', () => active?.close());
  document.documentElement.classList.add('viewer-ready');
})();
