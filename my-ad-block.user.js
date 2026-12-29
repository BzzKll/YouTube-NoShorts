// ==UserScript==
// @name         My Ad Block
// @description  Removes YouTube video ads and hides ad boxes on the sites you allow. Also hides YouTube Playables and community posts.
// @version      2.1.4
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/my-ad-block.user.js
// @match        *://*/*
// @run-at       document-start
// @inject-into  content
// @grant        none
// @noframes
// ==/UserScript==

(function () {
  'use strict';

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
  const AD_PLAYING = '#player-container-id .html5-video-player.ad-showing, #movie_player.html5-video-player.ad-showing';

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
        for (const info of [item, item && item.playerResponse]) {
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
  // YouTube plays ads in the same <video> as your video. So while the player
  // is marked "ad-showing", mute it and jump to the end of the ad.
  const saved = new Map(); // one snapshot per element, including replacements
  const marker = 'data-yt-suite-ad-muted';
  function restoreAdVideo(video, settings) {
    try {
      // Restore only the temporary mute, keeping the user's original setting.
      video.muted = settings.muted;
    } finally {
      video.removeAttribute(marker);
      saved.delete(video);
    }
  }

  function skipAds() {
    // Feed previews use their own player and mute control. Never touch them.
    const watchPage = location.pathname === '/watch' || /^\/(live|embed)\//.test(location.pathname);
    const player = watchPage ? document.querySelector(AD_PLAYING) : null;
    const video = player && player.querySelector('video');
    // Restore old video elements as well as the normal ad-to-content handoff.
    for (const [old, settings] of saved) {
      if (old !== video) restoreAdVideo(old, settings);
    }
    if (!video) return;
    if (!saved.has(video)) {
      saved.set(video, { muted: video.muted });
      video.setAttribute(marker, '');
    }
    video.muted = true;

    // Wait for the ad to really start, so we never jump around in your video.
    const started = video.readyState >= 1 && video.currentTime > 0;
    if (started && Number.isFinite(video.duration) && video.currentTime < video.duration - 0.2) {
      video.currentTime = video.duration - 0.1;
    }
  }

  setInterval(skipAds, 200);

  // ---- Part 4: hide home page rows by their title ------------------------
  function hideRows() {
    // Leave posts alone on a channel's Posts tab, or when you open a single post
    const postsPage = /\/(posts|community)\/?$|^\/post\//.test(location.pathname);
    document.documentElement.toggleAttribute('data-my-posts-page', postsPage);

    document.querySelectorAll('ytm-rich-section-renderer, ytd-rich-section-renderer').forEach((row) => {
      const text = row.textContent.trim();
      const match = HIDE_ROWS_TITLED.some((title) => text.startsWith(title));
      // YouTube reuses rows, so un-hide one if its title changes.
      row.toggleAttribute('data-my-hidden-row', match);
    });
  }

  document.addEventListener('DOMContentLoaded', hideRows);
  setInterval(hideRows, 500);
})();

