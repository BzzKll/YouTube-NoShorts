// ==UserScript==
// @name         Mini Player
// @description  Swipe down on a YouTube video to shrink it and keep watching while you browse.
// @version      1.2.1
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

  // How it works: YouTube stops the video if you leave its page, so we never
  // really leave. We shrink the player into the corner and lay a second copy
  // of YouTube (the "feed") over the rest of the screen for you to browse.

  const PLAYER = '#player-container-id';
  const page = document.documentElement;
  const player = () => document.querySelector(PLAYER);
  const video = () => document.querySelector(PLAYER + ' video');
  const watching = () => location.pathname === '/watch';
  const mode = () => page.getAttribute('data-mini'); // null, drag, on, closed
  const setMode = (value) => (value ? page.setAttribute('data-mini', value) : page.removeAttribute('data-mini'));

  const style = document.createElement('style');
  style.textContent = `
    #mini-feed { position: fixed; inset: 0; width: 100%; height: 100%; border: 0; z-index: 99990; display: none; }
    html[data-mini="on"] #mini-feed, html[data-mini="closed"] #mini-feed { display: block; }

    html[data-mini="drag"] ${PLAYER} { transform: translateY(var(--mini-drag, 0px)) !important; z-index: 99991 !important; }
    html[data-mini="on"] ${PLAYER} {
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
        document.dispatchEvent(new Event('yt-suite-user-pause'));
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

  function shrink() {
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
    setMode('closed');
    document.dispatchEvent(new Event('yt-suite-user-pause'));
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
    return document.fullscreenElement || document.webkitFullscreenElement || (v && v.webkitDisplayingFullscreen);
  }

  document.addEventListener('touchstart', (event) => {
    start = null;
    dragging = false;
    if (event.touches.length !== 1 || fullscreen()) return;
    const onCover = cover.contains(event.target);
    const onPlayer = !mode() && watching() && player() && player().contains(event.target);
    if (!onCover && !onPlayer) return;
    start = { x: event.touches[0].clientX, y: event.touches[0].clientY, onCover };
    if (onPlayer && video()) start.speed = video().playbackRate;
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', (event) => {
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
    if (!start.onCover) page.style.setProperty('--mini-drag', Math.max(0, dy) + 'px');
  }, { capture: true, passive: false });

  function finish(event) {
    if (cancelling || !start || !dragging) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const { moved, onCover, speed } = start;
    start = null;
    dragging = false;
    if (!onCover) {
      restoreSpeed(speed);
      setTimeout(() => restoreSpeed(speed), 300);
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
  document.addEventListener('touchend', finish, { capture: true, passive: false });
  document.addEventListener('touchcancel', finish, { capture: true, passive: false });
})();

