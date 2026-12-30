(() => {
  'use strict';
  const button = document.querySelector('.music-toggle');
  const status = document.getElementById('music-status');
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!button || !status || !Context) return;
  const label = button.querySelector('.music-label');
  // The site serves a JSON data package. Never expose a media URL to a
  // browser media element, download handler or external player.
  const script = new URL(document.currentScript.src);
  const track = new URL('../audio/reading.json', script);
  track.search = script.search;
  const muteKey = 'aike-music-muted';
  let context, buffer, source, request;
  let position = 0, startedAt = 0;
  // A new tab may start hidden. Only its first visible visit may autoplay.
  // Once playback is stopped, returning to this tab must stay silent.
  let automatic = true;
  try { if (localStorage.getItem(muteKey) === '1') automatic = false; } catch {}

  function unpack(base64) {
    if (typeof base64 !== 'string' || !base64) throw new Error('Empty music package');
    if (Uint8Array.fromBase64) return Uint8Array.fromBase64(base64).buffer;
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return bytes.buffer;
  }

  function render(state, message) {
    const playing = state === 'playing';
    const action = playing ? '暂停背景音乐' : state === 'loading' ? '取消播放背景音乐' : '播放背景音乐';
    button.setAttribute('aria-label', action);
    button.setAttribute('aria-pressed', String(playing));
    button.title = state === 'error' ? message : action;
    if (label) label.textContent = playing ? '暂停' : state === 'loading' ? '取消' : '音乐';
    status.textContent = message;
  }

  function pause() {
    automatic = false;
    if (!request && !source) return;
    request?.abort();
    request = null;
    if (source) {
      position = (position + context.currentTime - startedAt) % buffer.duration;
      source.stop();
      source.disconnect();
      source = null;
    }
    render('paused', '背景音乐已暂停');
  }

  async function play(gesture) {
    if (document.hidden || source || request) return;
    automatic = false;
    const task = new AbortController();
    request = task;
    try {
      context ??= new Context();
      // If autoplay is blocked, wait for a user gesture without fetching data.
      if (!gesture && context.state !== 'running') {
        request = null;
        automatic = true;
        // Some browsers finish starting the audio device asynchronously.
        context.addEventListener('statechange', () => {
          if (automatic && context.state === 'running') play(false);
        }, { once: true });
        return;
      }
      render('loading', '正在加载背景音乐');
      if (context.state !== 'running') await context.resume();
      if (task.signal.aborted) return;
      if (!buffer) {
        const response = await fetch(track, {
          mode: 'same-origin', redirect: 'error', cache: 'force-cache', signal: task.signal
        });
        if (!response.ok) throw new Error('Music unavailable');
        const data = await response.json();
        if (task.signal.aborted) return;
        const decoded = await context.decodeAudioData(unpack(data.base64));
        if (task.signal.aborted) return;
        buffer = decoded;
      }
      if (context.state !== 'running' || document.hidden) return pause();
      const gain = context.createGain();
      const next = context.createBufferSource();
      next.buffer = buffer;
      next.loop = true;
      next.connect(gain);
      gain.connect(context.destination);
      startedAt = context.currentTime;
      gain.gain.setValueAtTime(0, startedAt);
      gain.gain.linearRampToValueAtTime(0.08, startedAt + 6);
      next.start(0, position);
      source = next;
      request = null;
      render('playing', '背景音乐播放中');
    } catch (error) {
      if (task.signal.aborted) return;
      request = null;
      // Some engines reject construction instead of creating a suspended
      // context. Let a trusted reading gesture try again, with no timer.
      if (!gesture && !context && error.name === 'NotAllowedError') {
        automatic = true;
        return;
      }
      render('error', '音乐加载失败，点击重试');
    }
  }

  button.addEventListener('click', event => {
    if (!event.isTrusted || document.hidden) return;
    const stopping = Boolean(source || request);
    try {
      if (stopping) localStorage.setItem(muteKey, '1');
      else localStorage.removeItem(muteKey);
    } catch {}
    if (stopping) pause();
    else play(true);
  });
  function onReadingGesture(event) {
    if (!automatic || !event.isTrusted || event.defaultPrevented ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const target = event.target;
    if (!target.closest || target.closest('input, select, textarea, [contenteditable], [role="textbox"], dialog')) return;
    if (event.type === 'keydown') {
      if (event.repeat || event.isComposing ||
          ![' ', 'PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key) ||
          target.closest('button, a, summary, [role="button"]')) return;
    } else {
      if (event.button !== 0) return;
      const link = target.closest('a[href]');
      if (link && !link.matches('.title-menu .scroll-down')) {
        if (link.origin !== script.origin || (link.target && link.target !== '_self') ||
            link.hasAttribute('download') || !/(?:\/|\.html)$/i.test(link.pathname)) return;
      } else if (target.closest('button, summary, [role="button"]') && !target.closest('.scene-switch')) return;
    }
    play(true);
  }
  document.addEventListener('click', event => {
    if (event.target.closest?.('.media-player-launch')) return pause();
    onReadingGesture(event);
  }, true);
  document.addEventListener('keydown', onReadingGesture, true);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause();
    else if (automatic && document.readyState === 'complete') play(false);
  });
  window.addEventListener('pagehide', pause);
  window.addEventListener('storage', event => {
    if (event.key === muteKey && event.newValue === '1') pause();
  });
  button.hidden = false;
  const onLoad = () => { if (automatic) play(false); };
  if (document.readyState === 'complete') onLoad();
  else window.addEventListener('load', onLoad, { once: true });
})();
