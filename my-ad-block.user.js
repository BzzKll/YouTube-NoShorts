// ==UserScript==
// @name         My Ad Block
// @description  Removes YouTube video ads and hides ad boxes on the sites you allow. Also hides YouTube Playables and community posts.
// @version      2.2.1
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/my-ad-block.user.js
// @match        *://*/*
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

  // ======================= THE PARTS YOU'LL UPDATE =======================
  // These are CSS selectors: patterns that describe pieces of a web page.
  // When an ad gets through, find what's unique about it and add it here.

  // Ad boxes on ordinary websites
  const AD_BOXES = [
    'ins.adsbygoogle',                 // Google AdSense
    'div[id^="google_ads_iframe"]',    // ^= means "starts with"
    'div[id^="div-gpt-ad"]',           // Google Ad Manager
    'iframe[src*="doubleclick.net"]',  // *= means "contains"
    'iframe[src*="googlesyndication.com"]',
    'iframe[src*="amazon-adsystem.com"]',
    'div[id^="taboola-"]',             // "Around the web" clickbait
    '.OUTBRAIN',
  ];

  // Ad boxes in YouTube's lists. "ytm" is the phone site, "ytd" the computer site.
  const YOUTUBE_AD_BOXES = [
    'ad-slot-renderer',
    'ytm-companion-slot',
    'ytm-promoted-video-renderer',
    'ytm-promoted-sparkles-web-renderer',
    'ytm-promoted-sparkles-text-search-renderer',
    'ytm-rich-item-renderer:has(ad-slot-renderer)',
    'ytd-ad-slot-renderer',
    'ytd-in-feed-ad-layout-renderer',
    'ytd-promoted-video-renderer',
    'ytd-promoted-sparkles-web-renderer',
    'ytd-companion-slot-renderer',
    'ytd-rich-item-renderer:has(ytd-ad-slot-renderer)',
    '#masthead-ad',
    '#player-ads',
    'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]',
  ];

  // YouTube Playables: the row of games on the home page
  const PLAYABLES = [
    'mini-game-card-view-model',
    'ytm-rich-section-renderer:has(mini-game-card-view-model)',
    'ytm-rich-section-renderer:has(a[href*="/playables"])',
    'ytd-rich-section-renderer:has(mini-game-card-view-model)',
    'ytd-rich-section-renderer:has(a[href*="/playables"])',
    '[data-my-hidden-row]',
  ];

  // Community posts: the text and picture posts mixed in with your videos.
  // They still show if you open a channel's own Posts tab on purpose.
  const POST = ':is(' + [
    'ytm-backstage-post-thread-renderer',
    'ytm-backstage-post-renderer',
    'ytm-post-renderer',
    'ytm-shared-post-renderer',
    'yt-post-header',
    'ytd-backstage-post-thread-renderer',
    'ytd-backstage-post-renderer',
    'ytd-post-renderer',
    'ytd-shared-post-renderer',
  ].join(', ') + ')';
  const POSTS = [
    POST,
    `ytm-rich-item-renderer:has(${POST})`,
    `ytm-rich-section-renderer:has(${POST})`,
    `ytd-rich-item-renderer:has(${POST})`,
    `ytd-rich-section-renderer:has(${POST})`,
  ].map((s) => `html:not([data-my-posts-page]) ${s}`);

  // Backup: hide any home page row whose title starts with one of these
  const HIDE_ROWS_TITLED = ['YouTube Playables'];

  // YouTube adds this class to its player while an ad is playing
  const PLAYER = '#player-container-id .html5-video-player, #movie_player.html5-video-player';
  const SKIP = '.ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, button.ytp-ad-skip-button-slot';

  // The labels YouTube uses for ads in the info it sends with each video
  const AD_INFO = ['adPlacements', 'adSlots', 'playerAds', 'adBreakHeartbeatParams'];
  // =======================================================================

  const onYouTube = /(^|\.)youtube\.com$/.test(location.hostname);

  // ---- Part 1: remove video ads before the player hears about them -------
  // YouTube sends a bundle of info with every video, including a list of ads
  // to play. We step in as that bundle is opened and take the ad list out.
  //
  // Safari keeps this script in its own sandbox, separate from YouTube's code.
  // This one function has to run on YouTube's side, so it gets handed over below.
  function takeOutAds(labels) {
    function clean(data) {
      if (!data || typeof data !== 'object') return data;
      for (const item of Array.isArray(data) ? data : [data]) {
        // Some navigation responses wrap the player payload one level deeper.
        for (const info of [item, item?.playerResponse, item?.response?.playerResponse,
                            item?.playerResponse?.playerResponse]) {
          if (!info || typeof info !== 'object') continue;
          for (const label of labels) {
            if (label in info) delete info[label];
          }
        }
      }
      return data;
    }

    // Videos you tap on: YouTube opens the bundle with one of these two tools
    const originalParse = JSON.parse;
    JSON.parse = function (...args) {
      return clean(originalParse.apply(this, args));
    };
    const originalJson = Response.prototype.json;
    Response.prototype.json = function (...args) {
      return originalJson.apply(this, args).then(clean);
    };

    // The first video on a freshly loaded page: the bundle is stored here
    let first = clean(window.ytInitialPlayerResponse);
    try {
      Object.defineProperty(window, 'ytInitialPlayerResponse', {
        configurable: true,
        get: () => first,
        set: (value) => { first = clean(value); },
      });
    } catch (e) {
      // The page already locked it. Part 3 is the backup.
    }
  }

  function runOnYouTubesSide(fn, input) {
    // Very early on there's no page to add code to yet, so wait for one
    if (!document.documentElement) {
      new MutationObserver((_, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        runOnYouTubesSide(fn, input);
      }).observe(document, { childList: true });
      return;
    }
    try {
      let code = `(${fn})(${JSON.stringify(input)});`;
      // YouTube only accepts code that has been stamped by a "policy"
      if (window.trustedTypes && window.trustedTypes.createPolicy) {
        code = window.trustedTypes
          .createPolicy('my-ad-block', { createScript: (text) => text })
          .createScript(code);
      }
      const tag = document.createElement('script');
      tag.textContent = code;
      (document.head || document.documentElement).appendChild(tag);
      tag.remove();
    } catch (e) {
      console.warn('My Ad Block: could not remove ads early, using the backup', e);
    }
  }

  if (onYouTube) runOnYouTubesSide(takeOutAds, AD_INFO);

  // ---- Part 2: hide ad boxes ---------------------------------------------
  // One rule per selector, so a typo in one can't break the others.
  function hideBoxes() {
    if (document.getElementById('my-ad-block-style')) return;
    const root = document.head || document.documentElement;
    if (!root) return;
    const list = onYouTube ? [...YOUTUBE_AD_BOXES, ...PLAYABLES, ...POSTS] : AD_BOXES;
    const style = document.createElement('style');
    style.id = 'my-ad-block-style';
    style.textContent = list.map((s) => `${s} { display: none !important; }`).join('\n');
    root.appendChild(style);
  }

  hideBoxes();
  document.addEventListener('DOMContentLoaded', hideBoxes);
  if (!onYouTube) return;

  // ---- Part 3: backup, in case an ad still gets through -------------------
  // A video can contain both the ad and the program. Its duration is never
  // reliable evidence of the ad boundary. Only YouTube's own Skip can advance it.
  const marker = 'data-yt-suite-ad-muted';
  let player = null, mutedVideo = null, priorMute = false;
  let retry = null, lastButton = null, lastClick = 0;

  function releaseMute() {
    if (!mutedVideo) return;
    const v = mutedVideo;
    mutedVideo = null;
    try {
      if (v.muted !== priorMute) v.muted = priorMute;
    } finally {
      v.removeAttribute(marker);
    }
  }

  const isWatchPage = () => location.pathname === '/watch' || /^\/(live|embed)\//.test(location.pathname);
  function canSkip(button) {
    if (button.disabled || button.closest('[hidden], [inert], [aria-disabled="true"], [aria-hidden="true"]')) return false;
    if (!button.getClientRects().length) return false;
    const style = getComputedStyle(button);
    return style.visibility === 'visible' && style.pointerEvents !== 'none' && style.opacity !== '0';
  }

  function adVideo() {
    // A separate ad can be overlaid on a paused regular video. Ignore
    // inactive ad elements left over from a previous break.
    const separate = Array.from(player.querySelectorAll('.video-ads video, .ytp-ad-player-overlay video'))
      .find((item) => !item.paused && !item.ended);
    return separate || player.querySelector('video.html5-main-video') || player.querySelector('video');
  }

  function checkAd() {
    const showing = player && player.isConnected && isWatchPage() && player.classList.contains('ad-showing');
    const v = showing ? adVideo() : null;
    if (v !== mutedVideo) {
      releaseMute();
      lastButton = null;
    }
    if (!showing) {
      if (retry !== null) clearTimeout(retry);
      retry = lastButton = null;
      return;
    }
    // Retry only during a break, including when the Skip countdown expires
    // without a DOM change. Limit repeat taps if YouTube ignores a click.
    if (retry === null) retry = setTimeout(() => {
      retry = null;
      findPlayer();
    }, 300);
    if (v && !mutedVideo) {
      priorMute = v.muted;
      mutedVideo = v;
      v.setAttribute(marker, '');
    }
    if (v && !v.muted) v.muted = true;
    const button = Array.from(player.querySelectorAll(SKIP)).find(canSkip);
    if (!button || (button === lastButton && Date.now() - lastClick < 1500)) return;
    lastButton = button;
    lastClick = Date.now();
    button.click();
  }

  const playerChanges = new MutationObserver(() => {
    // Class changes on the player signal ad start/end. The timer also handles
    // replacements during a break, without observing every player animation.
    checkAd();
  });
  function findPlayer() {
    const next = isWatchPage() ? document.querySelector(PLAYER) : null;
    if (player !== next) {
      playerChanges.disconnect();
      player = next;
      if (player) playerChanges.observe(player, { attributes: true, attributeFilter: ['class'] });
    }
    checkAd();
  }

  for (const name of ['loadstart', 'loadedmetadata', 'playing', 'emptied']) {
    document.addEventListener(name, (event) => {
      if (event.target?.localName === 'video' && (player || isWatchPage())) findPlayer();
    }, true);
  }

  // ---- Part 4: check only new or changed home page rows ------------------
  const ROW = 'ytm-rich-section-renderer, ytd-rich-section-renderer';
  function checkRow(row) {
    const text = row.textContent.trim();
    row.toggleAttribute('data-my-hidden-row', HIDE_ROWS_TITLED.some((title) => text.startsWith(title)));
  }

  let path;
  function navigate() {
    path = location.pathname;
    const postsPage = /\/(posts|community)\/?$|^\/post\//.test(path);
    document.documentElement?.toggleAttribute('data-my-posts-page', postsPage);
    findPlayer();
  }

  const dirtyRows = new Set();
  let pending = false;
  new MutationObserver((records) => {
    const needPlayer = isWatchPage() && !player?.isConnected;
    let refresh = path !== location.pathname || (player && !player.isConnected);
    for (const record of records) {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      const row = target?.closest(ROW);
      if (row) dirtyRows.add(row);
      for (const node of record.addedNodes) {
        if (node.nodeType !== 1) continue;
        if (needPlayer && (node.matches(PLAYER) || node.querySelector(PLAYER))) refresh = true;
        if (retry !== null && node.localName === 'video') refresh = true;
        if (node.matches(ROW)) dirtyRows.add(node);
        node.querySelectorAll(ROW).forEach((item) => dirtyRows.add(item));
      }
    }
    if (refresh) navigate();
    if (!pending && dirtyRows.size) {
      pending = true;
      setTimeout(() => {
        pending = false;
        for (const row of dirtyRows) if (row.isConnected) checkRow(row);
        dirtyRows.clear();
      }, 100);
    }
  }).observe(document, { childList: true, characterData: true, subtree: true });

  document.addEventListener('yt-navigate-finish', navigate);
  window.addEventListener('popstate', navigate);
  window.addEventListener('pageshow', navigate);
  window.navigation?.addEventListener('currententrychange', navigate);
  document.addEventListener('DOMContentLoaded', navigate);
  navigate();
  document.querySelectorAll(ROW).forEach(checkRow);
})();
