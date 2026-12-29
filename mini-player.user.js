// ==UserScript==
// @name         Mini Player
// @description  Swipe down on a YouTube video to shrink it and keep watching while you browse.
// @version      1.4.1
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/mini-player.user.js
// @match        https://m.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function startMiniPlayer() {
  'use strict';
  if (!document.documentElement) {
    const ready = new MutationObserver(() => {
      if (!document.documentElement) return;
      ready.disconnect();
      startMiniPlayer();
    });
    ready.observe(document, { childList: true });
    return;
  }

  // ======================= THINGS YOU CAN CHANGE =========================
  const SIZE = 0.5;            // mini player size: 0.5 is half the screen width
  const SWIPE_DISTANCE = 80;   // how far to swipe before it shrinks
  const GAP_BOTTOM = 60;       // space under it, for YouTube's bottom bar
  // =======================================================================

  // Keep the real Home document alive while a watch page plays above it.
  // Videos opened directly have no original Home, so keep the feed fallback.
  const PLAYER = '#player-container-id';
  const page = document.documentElement;
  let watch = null;
  const watchDoc = () => watch ? watch.frame.contentDocument : document;
  const player = () => watchDoc()?.querySelector(PLAYER);
  const video = () => watchDoc()?.querySelector(PLAYER + ' video');
  const watching = () => watch ? watchDoc()?.location.pathname === '/watch' : location.pathname === '/watch';
  const mode = () => page.getAttribute('data-mini'); // null, drag, on, closed
  const setMode = (value) => (value ? page.setAttribute('data-mini', value) : page.removeAttribute('data-mini'));

  const style = document.createElement('style');
  style.textContent = `
    #mini-feed { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 99990; display: none; }
    html[data-mini="on"] #mini-feed, html[data-mini="closed"] #mini-feed { display: block; }

    #mini-watch-shell { position: fixed; inset: 0; z-index: 99991; overflow: hidden; background: Canvas; }
    #mini-watch { position: absolute; inset: 0; width: 100vw; height: 100%; border: 0; }
    html[data-mini-watch="full"] { overflow: hidden !important; }
    html[data-mini-watch="small"] #mini-watch-shell {
      top: auto; left: auto; right: 8px; bottom: calc(${GAP_BOTTOM}px + env(safe-area-inset-bottom, 0px));
      pointer-events: none; box-shadow: 0 0 24px rgba(0,0,0,.6);
    }
    html[data-mini-watch="small"] #mini-watch {
      height: 100vh; height: 100dvh; transform: scale(${SIZE}); transform-origin: top left;
    }
    html[data-mini="drag"]:not([data-mini-watch]) ${PLAYER} { transform: translateY(var(--mini-drag, 0px)) !important; z-index: 99991 !important; }
    html[data-mini="on"]:not([data-mini-watch]) ${PLAYER} {
      position: fixed !important; top: auto !important; left: auto !important;
      width: 100vw !important;
      right: 8px !important; bottom: calc(${GAP_BOTTOM}px + env(safe-area-inset-bottom, 0px)) !important;
      transform: scale(${SIZE}) !important; transform-origin: bottom right !important;
      z-index: 99991 !important; box-shadow: 0 0 24px rgba(0, 0, 0, .6);
    }
    html[data-mini="closed"] ${PLAYER} { visibility: hidden !important; }

    #mini-cover {
      position: fixed; right: 8px; bottom: calc(${GAP_BOTTOM}px + env(safe-area-inset-bottom, 0px));
      z-index: 99992; display: none; justify-content: space-between; align-items: flex-start; touch-action: none;
    }
    html[data-mini="on"] #mini-cover { display: flex; }
    #mini-cover button {
      width: 40px; height: 40px; margin: 2px; border: 0; border-radius: 20px; padding: 0;
      background: rgba(0, 0, 0, .6); color: #fff; font: 18px/40px -apple-system, sans-serif;
    }
  `;
  page.appendChild(style);

  // ---- The see-through cover on the mini player, with its two buttons ----
  const cover = document.createElement('div');
  cover.id = 'mini-cover';
  const playButton = document.createElement('button');
  const closeButton = document.createElement('button');
  playButton.setAttribute('aria-label', 'Play or pause');
  closeButton.setAttribute('aria-label', 'Close mini player');
  closeButton.textContent = '✕';
  cover.append(playButton, closeButton);
  page.appendChild(cover);

  playButton.addEventListener('click', (event) => {
    event.stopPropagation();
    const v = video();
    if (v) {
      if (v.paused) v.play().catch(() => {});
      else {
        watchDoc()?.dispatchEvent(new Event('yt-suite-user-pause'));
        v.pause();
      }
    }
  });
  closeButton.addEventListener('click', (event) => {
    event.stopPropagation();
    close();
  });
  cover.addEventListener('click', expand);

  // ---- Shrink, expand, close ---------------------------------------------
  let feed = null;
  let scrollSpot = 0;
  let feedTimer = null;
  function scheduleFeed() {
    if (feedTimer !== null) clearTimeout(feedTimer);
    feedTimer = null;
    // When closed, the iframe is still the visible page. Check for navigation
    // less often and leave its previews alone. No timer on the normal homepage.
    if (feed && (mode() === 'on' || mode() === 'closed')) {
      feedTimer = setTimeout(updateFeed, mode() === 'on' ? 250 : 1000);
    }
  }

  // ---- Watch a Home selection without replacing the feed ----------------
  function watchUrl() {
    try {
      const url = new URL(watch.frame.contentWindow.location.href);
      if (url.origin === location.origin && url.pathname === '/watch') return url.href;
    } catch (_) {}
    return null;
  }

  function sizeWatch() {
    if (!watch || mode() !== 'on') return;
    const rect = player()?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    for (const element of [watch.shell, cover]) {
      element.style.width = rect.width * SIZE + 'px';
      element.style.height = rect.height * SIZE + 'px';
    }
  }

  function updateIcon() {
    playButton.textContent = video()?.paused === false ? '❚❚' : '▶';
  }

  // Stop feed playback rather than borrowing its mute state. Keep the
  // original thumbnail visible even if YouTube leaves its preview mounted.
  const previewStyle = `
    video[data-mini-preview-stopped] { visibility: hidden !important; }
    [data-mini-preview-surface] {
      background: var(--mini-preview-thumbnail, transparent) center / cover no-repeat !important;
    }
    [data-mini-preview-surface] * { visibility: hidden !important; }
  `;
  const stoppedPreviews = new Map();
  const previewDocs = new WeakSet();

  function stopPreview(v, doc) {
    if (v?.localName !== 'video' || (v.paused && !v.currentTime && !stoppedPreviews.has(v))) return;
    const playing = !v.paused;
    if (playing) v.pause();
    if ((playing || !stoppedPreviews.has(v)) && v.currentTime > 0 && v.readyState > 0) {
      try { v.currentTime = 0; } catch (_) {} // A live or unseekable preview.
    }
    if (stoppedPreviews.has(v)) return;
    // Only hide the preview player, not the surrounding card or its links.
    const card = v.closest(CARD);
    const image = card?.querySelector('img[src*="/vi/"], img[src*="/vi_webp/"], .media-item-thumbnail-container img, yt-thumbnail-view-model img');
    const thumb = v.poster || image?.currentSrc || image?.src;
    const surface = v.closest('.html5-video-player, ytm-inline-playback-player, ytm-video-preview') ||
      (thumb && v.parentElement?.childElementCount === 1 ? v.parentElement : null);
    if (surface) {
      const nativeImage = surface.querySelector('.ytp-cued-thumbnail-overlay-image');
      const background = nativeImage && nativeImage.ownerDocument.defaultView.getComputedStyle(nativeImage).backgroundImage;
      if (thumb || (background && background !== 'none')) {
        surface.style.setProperty('--mini-preview-thumbnail', thumb ? 'url(' + JSON.stringify(thumb) + ')' : background);
      }
      surface.setAttribute('data-mini-preview-surface', '');
    }
    v.setAttribute('data-mini-preview-stopped', '');
    stoppedPreviews.set(v, { doc, surface });
  }

  function releasePreview(v, surface) {
    v.removeAttribute('data-mini-preview-stopped');
    if (surface && ![...stoppedPreviews].some(([other, entry]) => other !== v && entry.surface === surface)) {
      surface.removeAttribute('data-mini-preview-surface');
      surface.style.removeProperty('--mini-preview-thumbnail');
    }
    stoppedPreviews.delete(v);
  }

  function releasePreviews(doc) {
    for (const [v, entry] of stoppedPreviews) {
      if (!v.isConnected || entry.doc === doc) releasePreview(v, entry.surface);
    }
  }

  function stopPreviews(doc) {
    if (!doc) return;
    for (const [v, entry] of stoppedPreviews) {
      if (!v.isConnected) releasePreview(v, entry.surface);
    }
    doc.querySelectorAll('video').forEach(v => stopPreview(v, doc));
  }

  function bindPreviews(doc, active, browsing) {
    if (previewDocs.has(doc)) return;
    previewDocs.add(doc);
    const css = doc.createElement('style');
    css.textContent = previewStyle;
    (doc.head || doc.documentElement).appendChild(css);
    for (const name of ['play', 'playing']) {
      doc.addEventListener(name, event => {
        const v = event.target;
        if (active()) stopPreview(v, doc);
        else if (stoppedPreviews.has(v)) {
          if (browsing()) stopPreview(v, doc);
          else releasePreview(v, stoppedPreviews.get(v).surface);
        }
      }, true);
    }
    // A queued autoplay from the old preview must not restart after X.
    // Let native previews work again on the next real browsing gesture.
    for (const name of ['touchstart', 'pointermove', 'wheel', 'keydown']) {
      doc.addEventListener(name, event => {
        if (event.isTrusted !== false && !active()) releasePreviews(doc);
      }, { capture: true, passive: true });
    }
  }
  bindPreviews(document, () => Boolean(watch), () => location.pathname === '/' || location.pathname === '/feed/home');

  // Some mobile layouts scroll a container inside the document. Keep its
  // position as well as the window offset, including after a second expand.
  function rememberPosition(target) {
    const offsets = [];
    for (let el = target; el && el !== document.documentElement; el = el.parentElement) {
      if (el.scrollTop > 0 && el.scrollHeight > el.clientHeight) offsets.push([el, el.scrollTop]);
    }
    return { y: window.scrollY, offsets };
  }

  function restorePosition(current) {
    if (location.href !== current.home) return;
    const { y, offsets } = current.position;
    for (const [el, top] of offsets) if (el.isConnected && el.scrollTop !== top) el.scrollTop = top;
    if (window.scrollY !== y) window.scrollTo(0, y);
  }

  function dismissWatch(restore = true) {
    if (!watch) return;
    const current = watch;
    // Removing a focused frame can scroll its parent. Keep the position the
    // user reached while browsing with the player in the corner.
    if (page.getAttribute('data-mini-watch') === 'small') {
      current.position = rememberPosition(current.source);
    }
    clearTimeout(current.timeout);
    current.resize?.disconnect();
    watchDoc()?.dispatchEvent(new Event('yt-suite-user-pause'));
    video()?.pause();
    stopPreviews(document);
    watch = null;
    current.shell.remove();
    page.removeAttribute('data-mini-watch');
    setMode(null);
    if (restore) restorePosition(current);
  }

  function bindWatch(current) {
    if (watch !== current) return;
    const doc = watchDoc();
    if (!doc || !watchUrl()) {
      // A blocked or redirected watch frame must not leave a blank overlay.
      const next = doc?.location.href;
      const local = doc?.location.origin === location.origin;
      if (!doc || !local || next === 'about:blank') return fallbackWatch(current.href);
      dismissWatch();
      if (next !== current.home) location.assign(next);
      return;
    }
    clearTimeout(current.timeout);
    // A successful load event can still be a blank/error page. Let late
    // players initialize, then fall back to the normal watch route if needed.
    if (!player()) {
      current.timeout = setTimeout(() => {
        if (watch !== current || watchDoc() !== doc || player() || !watchUrl()) return;
        const target = watchUrl();
        fallbackWatch(target);
      }, 12000);
    }
    const css = doc.createElement('style');
    css.textContent = `
      html[data-watch-small] ${PLAYER} {
        position: fixed !important; inset: 0 auto auto 0 !important;
        width: 100vw !important; transform: none !important; z-index: 2147483647 !important;
      }
      html[data-watch-drag] ${PLAYER} { transform: translateY(var(--mini-drag, 0px)) !important; }
    `;
    doc.documentElement.appendChild(css);
    bindSwipe(doc);
    const sync = () => {
      if (current !== watch || doc !== watchDoc()) return;
      if (doc.location.pathname === '/') { dismissWatch(); return; }
      if (mode() === 'on') {
        doc.documentElement.setAttribute('data-watch-small', '');
        sizeWatch();
        updateIcon();
      }
    };
    for (const name of ['loadedmetadata', 'yt-navigate-finish', 'play', 'pause']) {
      doc.addEventListener(name, sync, true);
    }
    sync();
  }

  function openFromHome(href, source) {
    if (watch) dismissWatch();
    // A previous direct link can still have a hidden fallback feed.
    if (feed) {
      quietFeed();
      releasePreviews(feedPage());
      feed.remove();
      feed = feedReady = null;
      setMode(null);
      scheduleFeed();
    }
    const shell = document.createElement('div');
    const frame = document.createElement('iframe');
    shell.id = 'mini-watch-shell';
    frame.id = 'mini-watch';
    frame.title = 'YouTube video';
    frame.setAttribute('data-yt-suite-watch', '');
    frame.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture');
    frame.setAttribute('allowfullscreen', '');
    const current = watch = {
      shell, frame, href, source, home: location.href, position: rememberPosition(source),
    };
    document.dispatchEvent(new Event('yt-suite-user-pause'));
    stopPreviews(document);
    page.setAttribute('data-mini-watch', 'full');
    frame.addEventListener('load', () => bindWatch(current));
    current.timeout = setTimeout(() => {
      if (current !== watch) return;
      fallbackWatch(href);
    }, 15000);
    // Keep Home's pathname stable. A watch URL on the parent can trigger
    // a second route change when the user minimizes the child.
    try { window.history.pushState(window.history.state, '', location.href); } catch (_) {}
    frame.src = href;
    shell.appendChild(frame);
    page.appendChild(shell);
  }

  window.addEventListener('popstate', () => { if (watch) dismissWatch(false); }, true);
  window.addEventListener('resize', sizeWatch);
  const CARD = 'ytm-video-with-context-renderer, ytm-rich-item-renderer, yt-lockup-view-model, ytm-compact-video-renderer, ytm-video-renderer, ytm-media-item';
  const CONTROLS = 'button, input, textarea, select, [contenteditable="true"], [aria-haspopup], [role="menuitem"], ytm-menu-renderer, ytm-toggle-button-renderer, .ytp-chrome-controls, .icon-button, .badge-shape-wiz';
  function onHome() {
    return (location.pathname === '/' || location.pathname === '/feed/home') &&
      mode() !== 'closed' && (!watch || mode() === 'on');
  }

  function watchLink(href) {
    try {
      const url = new URL(href, location.href);
      if (url.origin === 'https://www.youtube.com' && location.hostname === 'm.youtube.com') url.hostname = location.hostname;
      if (url.origin === location.origin && url.pathname === '/watch' && url.searchParams.get('v')) return url.href;
    } catch (_) {}
    return null;
  }

  // Mobile previews, titles and thumbnails can be siblings of the link.
  // Accept a card tap only if there is one unambiguous video destination.
  function destination(event) {
    const target = event.composedPath?.()[0] || event.target;
    if (!target?.closest || target.closest(CONTROLS)) return null;
    const link = target.closest('a[href]');
    if (link) {
      if ((link.target && link.target !== '_self') || link.hasAttribute('download')) return null;
      const href = watchLink(link.href);
      const control = target.closest('[role="button"]');
      if (control && control !== link && link.contains(control) && control.hasAttribute('aria-label')) return null;
      return href && { href, source: link };
    }
    const card = target.closest(CARD);
    if (!card) return null;
    const control = target.closest('[role="button"]');
    if (control && control !== card && control.matches('[aria-pressed], [aria-label], [aria-expanded]') &&
        !control.querySelector('a[href*="/watch?"], img, video')) return null;
    let href;
    for (const a of card.querySelectorAll('a[href*="/watch?"]')) {
      const candidate = watchLink(a.href);
      if (!candidate) continue;
      if (href && new URL(href).searchParams.get('v') !== new URL(candidate).searchParams.get('v')) return null;
      href = candidate;
    }
    return href && { href, source: card };
  }

  function select(event, choice) {
    event.preventDefault();
    event.stopImmediatePropagation();
    openFromHome(choice.href, choice.source);
  }

  // Catch taps before YouTube's touchend navigation. Do not steal a scroll,
  // long press, multi-touch gesture, menu, or a thumbnail's audio button.
  let tap = null;
  window.addEventListener('touchstart', (event) => {
    tap = null;
    if (!onHome() || event.touches.length !== 1) return;
    const choice = destination(event);
    if (!choice) return;
    const t = event.touches[0];
    tap = { choice, x: t.clientX, y: t.clientY, id: t.identifier, time: Date.now() };
  }, { capture: true, passive: true });
  function moved(t) {
    return !t || t.identifier !== tap.id || Math.hypot(t.clientX - tap.x, t.clientY - tap.y) > 10;
  }
  window.addEventListener('touchmove', (event) => {
    if (tap && (event.touches.length !== 1 || moved(event.touches[0]))) tap = null;
  }, { capture: true, passive: true });
  window.addEventListener('touchcancel', () => { tap = null; }, true);
  window.addEventListener('touchend', (event) => {
    const valid = tap && onHome() && !event.defaultPrevented && !event.touches.length &&
      Date.now() - tap.time < 500 && !moved(event.changedTouches?.[0]);
    const choice = tap?.choice;
    tap = null;
    if (valid && choice.source.isConnected) select(event, choice);
  }, { capture: true, passive: false });
  window.addEventListener('click', (event) => {
    if (!onHome() || event.defaultPrevented || event.button > 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const choice = destination(event);
    if (choice) select(event, choice);
  }, true);

  // If a frame is blocked, a top-level watch page is the only playable
  // route. Pass a bounded list of visible recommendation cards to that
  // page once. Never save page HTML, cookies, tracking URLs or player data.
  const cacheKey = 'yt-suite:mini-home:v1';
  function videoId(href) {
    const url = watchLink(href);
    return url && new URL(url).searchParams.get('v');
  }

  function readHome() {
    try {
      const text = window.sessionStorage.getItem(cacheKey);
      if (!text) return null;
      window.sessionStorage.removeItem(cacheKey);
      if (location.pathname !== '/watch' || text.length > 120000) return null;
      const data = JSON.parse(text);
      if (data.forVideo !== videoId(location.href) || !(data.until > Date.now()) ||
          !Array.isArray(data.cards) || !data.cards.length || data.cards.length > 160 ||
          !data.cards.every(c => /^[\w-]{1,64}$/.test(c.id) && typeof c.title === 'string')) return null;
      return data;
    } catch (_) { return null; }
  }
  let savedHome = readHome();

  function saveHome(data, href) {
    try {
      if (!data?.cards.length) return;
      window.sessionStorage.setItem(cacheKey, JSON.stringify({
        ...data, forVideo: videoId(href), until: Date.now() + 90000,
      }));
    } catch (_) {}
  }

  function captureHome(doc = document) {
    const cards = [], seen = new Set();
    let anchor = 0, top = 0, distance = Infinity;
    for (const link of doc.querySelectorAll('a[href*="/watch?"]')) {
      const id = videoId(link.href);
      if (!id || !/^[\w-]{1,64}$/.test(id) || seen.has(id)) continue;
      const card = link.closest(CARD) || link;
      const rect = card.getBoundingClientRect();
      if (!rect.height || !rect.width) continue;
      const title = (card.querySelector('h3, .media-item-headline, .yt-lockup-metadata-view-model__title')?.textContent ||
        link.getAttribute('aria-label') || link.textContent || card.textContent).trim().slice(0, 220);
      if (!title) continue;
      if (Math.abs(rect.top) < distance) {
        distance = Math.abs(rect.top);
        anchor = cards.length;
        top = Math.round(rect.top);
      }
      seen.add(id);
      cards.push({ id, title });
    }
    if (!cards.length) return null;
    const first = Math.max(0, Math.min(anchor - 60, cards.length - 160));
    return { cards: cards.slice(first, first + 160), anchor: anchor - first, top };
  }

  // Also cover a navigation started by YouTube itself (no link click).
  // An in-page transition keeps the copy in memory. A new document consumes
  // the single-use session entry only for the corresponding video.
  function rememberHome(href) {
    const data = captureHome();
    if (!data) return;
    savedHome = data;
    saveHome(data, href);
  }
  window.navigation?.addEventListener('navigate', (event) => {
    if (!onHome() || event.navigationType === 'traverse') return;
    const href = watchLink(event.destination.url);
    if (href) rememberHome(href);
  });
  window.navigation?.addEventListener('currententrychange', () => {
    if (watch || feed) return;
    if (location.pathname === '/watch') {
      savedHome = readHome() || savedHome;
    } else if (onHome()) {
      savedHome = null;
    }
  });

  // A frame can promote its own navigation to the whole tab before load.
  window.addEventListener('pagehide', () => {
    if (watch && page.getAttribute('data-mini-watch') === 'full') {
      saveHome(captureHome(), watch.href);
    }
  });

  function fallbackWatch(href) {
    dismissWatch();
    rememberHome(href);
    location.assign(href);
  }

  function showSavedHome(data) {
    const doc = feedPage();
    if (!doc?.body || !data) return false;
    const css = doc.createElement('style');
    css.textContent = `
      :root { color-scheme: light dark; font: 16px -apple-system, sans-serif; }
      body { margin: 0; background: Canvas; color: CanvasText; padding-bottom: 60vh; }
      a { display:block; color:inherit; text-decoration:none; padding-bottom:20px; }
      img { display:block; width:100%; aspect-ratio:16/9; object-fit:cover; }
      span { display:block; padding:10px 14px; font-weight:500; }
      button { width:100%; padding:14px; font:inherit; }
    `;
    doc.head.appendChild(css);
    let anchor;
    data.cards.forEach(({id, title}, index) => {
      const link = doc.createElement('a');
      link.href = location.origin + '/watch?v=' + encodeURIComponent(id);
      const image = doc.createElement('img');
      image.loading = 'lazy';
      image.alt = '';
      image.src = 'https://i.ytimg.com/vi/' + encodeURIComponent(id) + '/hqdefault.jpg';
      const caption = doc.createElement('span');
      caption.textContent = title;
      link.append(image, caption);
      doc.body.appendChild(link);
      if (index === data.anchor) anchor = link;
    });
    const more = doc.createElement('button');
    more.textContent = 'Load live Home feed';
    more.addEventListener('click', () => {
      savedHome = null;
      feed.contentWindow.location.replace(location.origin + '/');
    });
    doc.body.appendChild(more);
    catchTaps(doc);
    if (anchor && data.anchor === 0 && data.top > 0) doc.body.style.paddingTop = Math.min(data.top, 300) + 'px';
    if (anchor) feed.contentWindow.scrollTo(0, Math.max(0, anchor.offsetTop - (Number(data.top) || 0)));
    return true;
  }

  function shrink() {
    if (watch) {
      stopPreviews(document);
      const doc = watchDoc();
      doc.documentElement.setAttribute('data-watch-small', '');
      page.setAttribute('data-mini-watch', 'small');
      setMode('on');
      restorePosition(watch);
      if (window.ResizeObserver && player()) {
        watch.resize = new window.ResizeObserver(sizeWatch);
        watch.resize.observe(player());
      }
      sizeWatch();
      updateIcon();
      return;
    }
    scrollSpot = window.scrollY;
    if (!feed) {
      feed = document.createElement('iframe');
      feed.id = 'mini-feed';
      if (!savedHome) feed.src = location.origin + '/';
      const app = document.querySelector('ytm-app') || document.body;
      const color = getComputedStyle(app).backgroundColor;
      feed.style.background = /rgba\(0, 0, 0, 0\)|transparent/.test(color) ? 'Canvas' : color;
      page.appendChild(feed);
      setMode('on');
      if (savedHome && !showSavedHome(savedHome)) {
        savedHome = null;
        feed.src = location.origin + '/';
      }
    } else {
      setMode('on');
      if (savedHome) {
        const anchor = feedPage()?.querySelectorAll('a')[savedHome.anchor];
        if (anchor) feed.contentWindow.scrollTo(0, Math.max(0, anchor.offsetTop - savedHome.top));
      }
    }
    scheduleFeed();
    const box = player().getBoundingClientRect();
    cover.style.width = box.width + 'px';
    cover.style.height = box.height + 'px';
  }

  function saveFeedPosition() {
    if (!savedHome || !feed) return;
    const list = feedPage()?.querySelectorAll('a');
    if (!list?.length) return;
    let distance = Infinity;
    list.forEach((link, index) => {
      const top = link.getBoundingClientRect().top;
      if (Math.abs(top) < distance) {
        distance = Math.abs(top);
        savedHome.anchor = index;
        savedHome.top = top;
      }
    });
  }

  function expand() {
    if (watch) {
      watch.resize?.disconnect();
      watch.position = rememberPosition(watch.source);
      setMode(null);
      page.setAttribute('data-mini-watch', 'full');
      watchDoc()?.documentElement.removeAttribute('data-watch-small');
      watch.shell.style.width = watch.shell.style.height = '';
      return;
    }
    saveFeedPosition();
    setMode(null);
    scheduleFeed();
    window.scrollTo(0, scrollSpot);
    quietFeed();
  }

  // Safari reloads the top-level URL, even when the feed covers the tab.
  // Replace the watch entry without rebuilding the feed or losing scroll.
  let closedUrl = null;
  function feedAddress() {
    try {
      const url = new URL(feed.contentWindow.location.href);
      if (url.origin === location.origin &&
          /^\/(?:$|feed(?:\/|$)|results\/?$|playlist\/?$|@|channel\/|c\/|user\/)/.test(url.pathname)) {
        return url.href;
      }
    } catch (_) {
      // The frame may still be loading or may have left YouTube.
    }
    return location.origin + '/';
  }

  function syncClosedUrl() {
    const href = feedAddress();
    if (closedUrl === href) return;
    closedUrl = href;
    try {
      // The old history state belongs to the video, including its playlist.
      window.history.replaceState(null, '', href);
    } catch (_) {
      location.replace(href);
    }
  }

  function close() {
    if (watch) { dismissWatch(); return; }
    quietFeed();
    setMode('closed');
    watchDoc()?.dispatchEvent(new Event('yt-suite-user-pause'));
    const v = video();
    if (v) v.pause();
    closedUrl = null;
    syncClosedUrl();
    scheduleFeed();
  }

  // ---- The feed ----------------------------------------------------------
  const feedPage = () => {
    try {
      return feed && feed.contentDocument;
    } catch (e) {
      return null;
    }
  };

  function quietFeed() {
    stopPreviews(feedPage());
  }

  // Turns a link into a normal video link, or null if it isn't a video
  function videoLink(href) {
    const url = new URL(href, location.origin);
    if (!/(^|\.)youtube\.com$/.test(url.hostname)) return null;
    if (url.pathname === '/watch') return url.pathname + url.search;
    if (!document.getElementById('no-shorts-style')) return null;
    const short = url.pathname.match(/^\/shorts\/([^/]+)/);
    return short ? '/watch?v=' + short[1] : null;
  }

  function openVideo(link) {
    if (mode() === 'closed') {
      // The hidden watch page still has its old player. Start the selected
      // video from the feed, even if the user chose the same video again.
      quietFeed();
      saveFeedPosition();
      saveHome(savedHome || (feedPage() && captureHome(feedPage())), link);
      location.assign(link);
      return;
    }
    saveFeedPosition();
    saveHome(savedHome || (feedPage() && captureHome(feedPage())), link);
    const same = new URLSearchParams(link.split('?')[1]).get('v') === new URLSearchParams(location.search).get('v');
    expand();
    if (same) {
      const v = video();
      if (v) v.play().catch(() => {});
      return;
    }
    window.scrollTo(0, 0);
    // Tap a link on the main page, so YouTube switches videos its usual way
    const a = document.createElement('a');
    a.href = link;
    (document.querySelector('ytm-app') || document.body).appendChild(a);
    a.click();
    a.remove();
  }

  let feedReady = null; // which copy of the feed page already has this set up
  function catchTaps(doc) {
    if (feedReady === doc) return;
    feedReady = doc;
    bindPreviews(doc, () => feedPage() === doc && mode() !== 'closed',
      () => feedPage() === doc && mode() === 'closed');
    doc.addEventListener('click', (event) => {
      const a = event.target.closest && event.target.closest('a[href]');
      const link = a && videoLink(a.href);
      if (!link) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      openVideo(link);
    }, true);
  }

  function lookAfterFeed() {
    const doc = feedPage();
    if (!doc || !doc.head) return;
    catchTaps(doc);
    // Your other scripts only run on the main page, so share their hiding rules
    for (const id of ['no-shorts-style', 'my-ad-block-style']) {
      const rules = document.getElementById(id);
      if (rules && !doc.getElementById(id)) doc.head.appendChild(doc.importNode(rules, true));
    }
    if (document.getElementById('no-shorts-style')) {
      doc.querySelectorAll('ytm-pivot-bar-item-renderer').forEach((tab) => {
        if (tab.textContent.trim() === 'Shorts') tab.setAttribute('data-no-shorts-hidden', '');
      });
    }
    if (mode() === 'on') stopPreviews(doc);
    if (savedHome) return;
    // In case the feed opened a video by itself
    const link = videoLink(feed.contentWindow.location.href);
    if (link) {
      quietFeed();
      releasePreviews(feedPage());
      feed.remove();
      feed = null;
      openVideo(link);
    }
  }

  function updateFeed() {
    feedTimer = null;
    if (mode() !== 'on' && mode() !== 'closed') return;
    const closed = mode() === 'closed';
    if (closed ? location.href !== closedUrl : !watching() || !player()) {
      setMode(null); // you used the back button, so tidy up
      quietFeed();
      if (savedHome) {
        releasePreviews(feedPage());
        feed.remove();
        savedHome = feed = feedReady = null;
      }
      return;
    }
    if (closed) {
      syncClosedUrl();
    } else {
      const v = video();
      const icon = v && !v.paused ? '❚❚' : '▶';
      if (playButton.textContent !== icon) playButton.textContent = icon;
    }
    try {
      lookAfterFeed();
    } finally {
      scheduleFeed();
    }
  }

  // ---- The swipe ---------------------------------------------------------
  let start = null;
  let dragging = false;
  let cancelling = false;

  // YouTube plays at 2x while you hold a finger on the video. Once we take over
  // the swipe it never sees you let go, so tell it the hold was cancelled.
  function cancelHold(target, touch) {
    const options = { bubbles: true, cancelable: true };
    let signal;
    try {
      const finger = new Touch({ identifier: touch.identifier, target, clientX: touch.clientX, clientY: touch.clientY });
      signal = new TouchEvent('touchcancel', { ...options, changedTouches: [finger] });
    } catch (e) {
      try {
        signal = new TouchEvent('touchcancel', options);
      } catch (e2) {
        signal = new Event('touchcancel', options);
      }
    }
    cancelling = true;
    target.dispatchEvent(signal);
    cancelling = false;
  }

  // Backup: put the speed back to what it was before the swipe
  function restoreSpeed(speed) {
    const v = video();
    if (v && speed && v.playbackRate !== speed) v.playbackRate = speed;
  }

  function fullscreen() {
    const v = video();
    const doc = watchDoc();
    return doc?.fullscreenElement || doc?.webkitFullscreenElement || (v && v.webkitDisplayingFullscreen);
  }

  function finish(event) {
    if (cancelling || !start || !dragging) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { moved, onCover, speed } = start;
    start = null;
    dragging = false;
    if (!onCover) {
      if (watch) watchDoc()?.documentElement.removeAttribute('data-watch-drag');
      restoreSpeed(speed);
      const activeVideo = video();
      setTimeout(() => { if (video() === activeVideo) restoreSpeed(speed); }, 300);
    }
    if (onCover) {
      if (moved > 30) close();       // swipe the mini player down to close it
      else if (moved < -30) expand(); // swipe it up to bring it back
    } else if (event.type === 'touchend' && moved > SWIPE_DISTANCE) {
      shrink();
    } else {
      setMode(null);
    }
  }
  function bindSwipe(doc) {
    doc.addEventListener('touchstart', (event) => {
      start = null;
      dragging = false;
      if (event.touches.length !== 1 || fullscreen()) return;
      const onCover = cover.contains(event.target);
      const onPlayer = !mode() && watching() && player() && player().contains(event.target);
      if (!onCover && !onPlayer) return;
      start = { x: event.touches[0].clientX, y: event.touches[0].clientY, onCover };
      if (onPlayer && video()) start.speed = video().playbackRate;
    }, { capture: true, passive: true });

    doc.addEventListener('touchmove', (event) => {
      if (!start) return;
      const dx = event.touches[0].clientX - start.x;
      const dy = event.touches[0].clientY - start.y;
      if (!dragging) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        // Only up and down swipes count, so scrubbing through the video still works
        if (Math.abs(dy) < Math.abs(dx) * 1.5 || (dy < 0 && !start.onCover)) {
          start = null;
          return;
        }
        dragging = true;
        if (!start.onCover) {
          cancelHold(event.target, event.touches[0]);
          setMode('drag');
        }
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      start.moved = dy;
      if (!start.onCover) {
        const root = watchDoc().documentElement;
        if (watch) root.setAttribute('data-watch-drag', '');
        root.style.setProperty('--mini-drag', Math.max(0, dy) + 'px');
      }
    }, { capture: true, passive: false });

    doc.addEventListener('touchend', finish, { capture: true, passive: false });
    doc.addEventListener('touchcancel', finish, { capture: true, passive: false });
  }
  bindSwipe(document);
})();
