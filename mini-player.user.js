// ==UserScript==
// @name         Mini Player
// @description  Swipe down on a YouTube video to shrink it and keep watching while you browse.
// @version      1.3.1
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/mini-player.user.js
// @match        https://m.youtube.com/*
// @run-at       document-end
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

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

  function mutePreview(v) {
    if (!watch || v?.localName !== 'video') return;
    if (!feedMute.has(v)) {
      for (const old of feedMute.keys()) if (!old.isConnected) feedMute.delete(old);
      feedMute.set(v, v.muted);
    }
    if (!v.muted) v.muted = true;
  }
  for (const name of ['play', 'playing', 'volumechange']) {
    document.addEventListener(name, (event) => mutePreview(event.target), true);
  }

  function setWatchAddress(url) {
    if (location.href === url) return;
    try {
      window.history.replaceState(url === watch.home ? watch.state : null, '', url);
    } catch (_) {
      if (url === watch.home) location.replace(url);
    }
  }

  function dismissWatch(restore = true) {
    if (!watch) return;
    const current = watch;
    // Removing a focused frame can scroll its parent. Keep the position the
    // user reached while browsing with the player in the corner.
    const y = page.getAttribute('data-mini-watch') === 'full' ? current.homeY : window.scrollY;
    clearTimeout(current.timeout);
    current.resize?.disconnect();
    watchDoc()?.dispatchEvent(new Event('yt-suite-user-pause'));
    video()?.pause();
    if (restore && location.pathname === '/watch') setWatchAddress(current.home);
    watch = null;
    current.shell.remove();
    page.removeAttribute('data-mini-watch');
    setMode(null);
    releaseFeedMute();
    if (location.href === current.home) window.scrollTo(0, y);
  }

  function bindWatch(current) {
    if (watch !== current) return;
    const doc = watchDoc();
    if (!doc || !watchUrl()) {
      // A blocked or redirected watch frame must not leave a blank overlay.
      const next = doc?.location.href;
      const local = doc?.location.origin === location.origin;
      dismissWatch();
      if (!doc || next === 'about:blank') location.assign(current.href);
      else if (local && next !== current.home) location.assign(next);
      return;
    }
    clearTimeout(current.timeout);
    // A successful load event can still be a blank/error page. Let late
    // players initialize, then fall back to the normal watch route if needed.
    if (!player()) {
      current.timeout = setTimeout(() => {
        if (watch !== current || watchDoc() !== doc || player() || !watchUrl()) return;
        const target = watchUrl();
        dismissWatch();
        location.assign(target);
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
      const url = watchUrl();
      if (url && mode() !== 'on') setWatchAddress(url);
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

  function openFromHome(href) {
    if (watch) dismissWatch();
    // A previous direct link can still have a hidden fallback feed.
    if (feed) {
      quietFeed();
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
      shell, frame, href, home: location.href, state: window.history.state, homeY: window.scrollY,
    };
    document.dispatchEvent(new Event('yt-suite-user-pause'));
    document.querySelectorAll('video').forEach(mutePreview);
    page.setAttribute('data-mini-watch', 'full');
    frame.addEventListener('load', () => bindWatch(current));
    current.timeout = setTimeout(() => {
      if (current !== watch) return;
      dismissWatch();
      location.assign(href);
    }, 15000);
    // Keep the selected URL available for sharing and the Back button.
    try { window.history.pushState(null, '', href); } catch (_) {}
    frame.src = href;
    shell.appendChild(frame);
    page.appendChild(shell);
  }

  window.addEventListener('popstate', () => { if (watch) dismissWatch(false); }, true);
  window.addEventListener('resize', sizeWatch);
  window.addEventListener('click', (event) => {
    if (location.pathname !== '/' || mode() === 'closed' || event.defaultPrevented || event.button > 0 ||
        event.ctrlKey || event.metaKey || event.altKey || event.shiftKey ||
        event.target?.closest?.('button, input, [contenteditable="true"]')) return;
    const target = event.target;
    const control = target?.closest?.('[role="button"]');
    let link = target?.closest?.('a[href]');
    if (control && (!link || link !== control && link.contains(control))) return;
    // Some mobile cards put the thumbnail link beside the title/preview.
    if (!link) {
      const card = target?.closest?.('ytm-video-with-context-renderer, ytm-rich-item-renderer, yt-lockup-view-model');
      if (!card || !target.closest('video, .media-item-thumbnail-container, .media-item-headline, h3')) return;
      link = card.querySelector('a[href*="/watch?"]');
    }
    if (!link || (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
    const url = new URL(link.href, location.href);
    if (url.origin === 'https://www.youtube.com' && location.hostname === 'm.youtube.com') url.hostname = location.hostname;
    if (url.origin !== location.origin || url.pathname !== '/watch' || !url.searchParams.get('v')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    openFromHome(url.href);
  }, true);

  function shrink() {
    if (watch) {
      const doc = watchDoc();
      doc.documentElement.setAttribute('data-watch-small', '');
      page.setAttribute('data-mini-watch', 'small');
      setMode('on');
      setWatchAddress(watch.home);
      window.scrollTo(0, watch.homeY);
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
      feed.src = location.origin + '/';
      const app = document.querySelector('ytm-app') || document.body;
      const color = getComputedStyle(app).backgroundColor;
      feed.style.background = /rgba\(0, 0, 0, 0\)|transparent/.test(color) ? 'Canvas' : color;
      page.appendChild(feed);
    }
    setMode('on');
    scheduleFeed();
    const box = player().getBoundingClientRect();
    cover.style.width = box.width + 'px';
    cover.style.height = box.height + 'px';
  }

  function expand() {
    if (watch) {
      watch.resize?.disconnect();
      watch.homeY = window.scrollY;
      setMode(null);
      page.setAttribute('data-mini-watch', 'full');
      watchDoc()?.documentElement.removeAttribute('data-watch-small');
      watch.shell.style.width = watch.shell.style.height = '';
      setWatchAddress(watchUrl() || watch.href);
      return;
    }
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
    setMode('closed');
    watchDoc()?.dispatchEvent(new Event('yt-suite-user-pause'));
    const v = video();
    if (v) v.pause();
    releaseFeedMute();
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

  // Own only the temporary mute that keeps a minimized video audible.
  // Once the mini player is closed, the visible feed is normal browsing again.
  const feedMute = new Map();
  function releaseFeedMute(keep = []) {
    for (const [v, prior] of feedMute) {
      if (keep.includes(v)) continue;
      if (v.muted !== prior) v.muted = prior;
      feedMute.delete(v);
    }
  }

  function quietFeed() {
    const doc = feedPage();
    if (doc) doc.querySelectorAll('video').forEach((v) => v.pause());
    releaseFeedMute();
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
      location.assign(link);
      return;
    }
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
    // Suppress previews only while the mini player is actually visible.
    // Do not keep resetting the feed's native volume button after closing it.
    const previews = mode() === 'on' ? Array.from(doc.querySelectorAll('video')) : [];
    releaseFeedMute(previews);
    for (const v of previews) {
      if (!feedMute.has(v)) feedMute.set(v, v.muted);
      if (!v.muted) v.muted = true;
    }
    // In case the feed opened a video by itself
    const link = videoLink(feed.contentWindow.location.href);
    if (link) {
      quietFeed();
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
