// ==UserScript==
// @name         No Shorts
// @description  Hides YouTube Shorts and opens any Shorts link in the normal player. Also removes the app banner.
// @version      1.1.1
// @updateURL    https://raw.githubusercontent.com/BzzKll/Safari-Userscripts/main/no-shorts.user.js
// @match        https://www.youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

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

  function hideLabelled() {
    document.querySelectorAll(LABELLED).forEach((el) => {
      const isShorts = el.textContent.trim().toLowerCase() === 'shorts';
      // YouTube reuses elements, so un-hide one if its label changes.
      if (isShorts) el.setAttribute('data-no-shorts-hidden', '');
      else el.removeAttribute('data-no-shorts-hidden');
    });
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
    return id ? `${url.origin}/watch?v=${encodeURIComponent(id)}` : `${url.origin}/`;
  }

  function redirectIfShort() {
    const target = normalUrl(location.href);
    if (target) location.replace(target);
  }

  document.addEventListener(
    'click',
    (event) => {
      const link = event.target.closest && event.target.closest('a[href*="/shorts"]');
      const target = link && normalUrl(link.href);
      if (!target) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      location.assign(target);
    },
    true
  );

  // ---- 4. Remove the tag that makes Safari show the "get the app" banner ---
  // Safari draws that banner itself, so this has to happen as early as possible.
  function removeAppBanner() {
    document.querySelectorAll('meta[name="apple-itunes-app"]').forEach((el) => el.remove());
  }

  // ---- Run now, then keep up as YouTube loads more -----------------------
  function tick() {
    removeAppBanner();
    addStyle();
    redirectIfShort();
    hideLabelled();
  }

  tick();
  document.addEventListener('DOMContentLoaded', tick);
  window.addEventListener('popstate', tick);

  let queued = false;
  new MutationObserver(() => {
    removeAppBanner();
    if (queued) return;
    queued = true;
    setTimeout(() => {
      queued = false;
      tick();
    }, 200);
  }).observe(document, { childList: true, subtree: true });

  // Backup check, since YouTube changes pages without a full reload.
  setInterval(redirectIfShort, 500);
})();
