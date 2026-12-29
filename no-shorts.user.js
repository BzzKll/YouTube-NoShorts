// ==UserScript==
// @name         No Shorts
// @description  Hides YouTube Shorts and opens any Shorts link in the normal player. Also removes the app banner.
// @version      1.1.5
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-shorts.user.js
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  // Also run in Mini Player's same-origin watch frame. Ignore other frames.
  if (window.self !== window.top && !(location.hostname === 'm.youtube.com' &&
      window.parent === window.top && window.frameElement?.id === 'mini-watch' &&
      window.frameElement.hasAttribute('data-yt-suite-watch'))) return;

  // ---- 1. Hide Shorts with CSS -------------------------------------------
  // Each selector becomes its own rule, so one bad selector can't break the rest.
  const SHORT_LINK = 'a[href*="/shorts/"]';

  const HIDE = [
    // Phone site (m.youtube.com)
    'ytm-pivot-bar-item-renderer:has(.pivot-shorts)',
    'ytm-reel-shelf-renderer',
    'ytm-shorts-lockup-view-model',
    'ytm-shorts-lockup-view-model-v2',
    `ytm-rich-section-renderer:has(${SHORT_LINK})`,
    `ytm-rich-item-renderer:has(${SHORT_LINK})`,
    `ytm-video-with-context-renderer:has(${SHORT_LINK})`,
    `ytm-compact-video-renderer:has(${SHORT_LINK})`,

    // Computer site (www.youtube.com)
    'ytd-guide-entry-renderer:has(a[title="Shorts"])',
    'ytd-mini-guide-entry-renderer:has(a[title="Shorts"])',
    'ytd-reel-shelf-renderer',
    'ytd-rich-shelf-renderer[is-shorts]',
    `ytd-rich-section-renderer:has(${SHORT_LINK})`,
    `ytd-rich-item-renderer:has(${SHORT_LINK})`,
    `ytd-video-renderer:has(a#thumbnail[href*="/shorts/"])`,
    `ytd-grid-video-renderer:has(${SHORT_LINK})`,
    `ytd-compact-video-renderer:has(${SHORT_LINK})`,

    // Both
    `grid-shelf-view-model:has(${SHORT_LINK})`,
    `yt-lockup-view-model:has(a[href^="/shorts/"])`,
    '[data-no-shorts-hidden]',
  ];

  function addStyle() {
    if (document.getElementById('no-shorts-style')) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    const style = document.createElement('style');
    style.id = 'no-shorts-style';
    style.textContent = HIDE.map((s) => `${s} { display: none !important; }`).join('\n');
    root.appendChild(style);
  }

  // ---- 2. Hide tabs and filter buttons that just say "Shorts" ------------
  const LABELLED = [
    'ytm-pivot-bar-item-renderer',
    'ytm-chip-cloud-chip-renderer',
    'yt-chip-cloud-chip-renderer',
    'chip-view-model',
    'yt-tab-shape',
    '[role="tab"]',
  ].join(',');

  function checkLabel(el) {
    // YouTube reuses elements, so un-hide one if its label changes.
    el.toggleAttribute('data-no-shorts-hidden', el.textContent.trim().toLowerCase() === 'shorts');
  }

  // ---- 3. Send Shorts links to the normal player -------------------------
  function normalUrl(href) {
    let url;
    try {
      url = new URL(href, location.href);
    } catch (e) {
      return null;
    }
    if (!/(^|\.)youtube\.com$/.test(url.hostname)) return null;
    if (!/^\/shorts(\/|$)/.test(url.pathname)) return null;
    const id = url.pathname.split('/')[2];
    if (!id) return url.origin + '/';
    // Retain the playback offset without forwarding tracking or a second video ID.
    const offset = url.searchParams.get('t') || url.searchParams.get('start') ||
      new URLSearchParams(url.hash.slice(1)).get('t');
    const watch = new URL('/watch', url.origin);
    watch.searchParams.set('v', id);
    if (offset) watch.searchParams.set('t', offset);
    return watch.href;
  }

  function redirectIfShort() {
    const target = normalUrl(location.href);
    if (target) location.replace(target);
  }

  document.addEventListener(
    'click',
    (event) => {
      // Let the browser handle modified clicks and other browsing contexts.
      // A Shorts page opened in a new tab will redirect there on load.
      if (event.defaultPrevented || event.button > 0 || event.metaKey ||
          event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.('a[href*="/shorts"]');
      if (!link || link.hasAttribute('download')) return;
      const context = link.getAttribute('target');
      if (context && context.toLowerCase() !== '_self') return;
      const target = normalUrl(link.href);
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      location.assign(target);
    },
    true
  );

  // ---- 4. Remove the tag that makes Safari show the "get the app" banner ---
  // Safari draws that banner itself, so this has to happen as early as possible.
  const BANNER = 'meta[name="apple-itunes-app"]';
  let lastUrl;
  function navigate() {
    lastUrl = location.href;
    redirectIfShort();
  }

  function tick() {
    document.querySelectorAll(BANNER).forEach((el) => el.remove());
    addStyle();
    navigate();
    document.querySelectorAll(LABELLED).forEach(checkLabel);
  }

  tick();
  document.addEventListener('DOMContentLoaded', tick);
  document.addEventListener('yt-navigate-finish', tick);
  window.addEventListener('popstate', tick);
  window.addEventListener('pageshow', navigate);
  window.navigation?.addEventListener('currententrychange', navigate);

  // Also catch in-page navigation on older Safari. Limit work to changed
  // tabs and new subtrees instead of scanning the whole page on a timer.
  const candidates = LABELLED + ',' + BANNER;
  function checkElement(el) {
    if (el.matches(BANNER)) el.remove();
    else checkLabel(el);
  }
  new MutationObserver((records) => {
    if (lastUrl !== location.href) navigate();
    addStyle();
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      // A reused chip can sit inside a tab. Both can carry our hidden flag.
      for (let tab = target?.closest(LABELLED); tab; tab = tab.parentElement?.closest(LABELLED)) {
        checkLabel(tab);
      }
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (node.matches(candidates)) checkElement(node);
        node.querySelectorAll(candidates).forEach(checkElement);
      }
    }
  }).observe(document, { childList: true, characterData: true, subtree: true });
})();
