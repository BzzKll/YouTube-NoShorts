// ==UserScript==
// @name         No Trackers
// @description  Stops YouTube's page from sending ad tracking and activity logs.
// @version      1.0.3
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-trackers.user.js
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

  // ======================= THE PART YOU'LL UPDATE ========================
  // Web addresses to block. If an address contains one of these, it never
  // gets sent.
  const BLOCK = [
    // Ad tracking
    'doubleclick.net/',
    'googlesyndication.com/',
    'google.com/pagead/',
    'youtube.com/pagead/',
    'youtube.com/pcs/activeview',      // was the ad visible on screen?
    'youtube.com/ytcs/',               // did you watch or touch the ad?
    'youtube.com/api/stats/ads',
    'youtube.com/ptracking',

    // Activity logs
    'youtube.com/youtubei/v1/log_event', // taps, scrolling, what you were shown
    'youtube.com/api/stats/atr',
    'youtube.com/api/stats/qoe',         // playback quality reports
  ];

  // These two run your watch history, "resume where you left off" and view
  // counts. To block them too, remove the // in front of each line.
  // BLOCK.push('youtube.com/api/stats/playback');
  // BLOCK.push('youtube.com/api/stats/watchtime');
  // =======================================================================

  // Pages have four ways to send a message out. This covers each one. Blocked
  // messages get a fake "got it, thanks" so YouTube doesn't keep retrying.
  // Like the ad blocker, this part has to run on YouTube's side.
  function blockTrackers(list) {
    function blocked(address) {
      try {
        const url = new URL(String((address && address.url) || address), location.href);
        const place = url.host + url.pathname;
        return list.some((entry) => place.includes(entry));
      } catch (e) {
        return false;
      }
    }

    // 1. fetch
    const originalFetch = window.fetch;
    window.fetch = function (address, ...rest) {
      if (blocked(address)) {
        return Promise.resolve(
          new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } })
        );
      }
      return originalFetch.call(this, address, ...rest);
    };

    // 2. XMLHttpRequest, an older version of fetch
    const xhr = XMLHttpRequest.prototype;
    const originalOpen = xhr.open;
    const originalSend = xhr.send;
    const toBlock = new WeakSet();
    xhr.open = function (method, address, ...rest) {
      if (blocked(address)) toBlock.add(this);
      else toBlock.delete(this);
      return originalOpen.call(this, method, address, ...rest);
    };
    xhr.send = function (...args) {
      if (!toBlock.has(this)) return originalSend.apply(this, args);
      const answer = this.responseType === 'json' ? {} : '{}';
      const fake = { readyState: 4, status: 200, statusText: 'OK', response: answer, responseText: '{}' };
      for (const [name, value] of Object.entries(fake)) {
        Object.defineProperty(this, name, { value, configurable: true });
      }
      setTimeout(() => {
        for (const name of ['readystatechange', 'load', 'loadend']) {
          this.dispatchEvent(new Event(name));
        }
      }, 0);
    };

    // 3. sendBeacon, made for sending reports as you leave a page
    const originalBeacon = navigator.sendBeacon;
    if (originalBeacon) {
      navigator.sendBeacon = function (address, ...rest) {
        return blocked(address) ? true : originalBeacon.call(navigator, address, ...rest);
      };
    }

    // 4. Invisible images, the classic "tracking pixel"
    const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...src,
      set(address) {
        src.set.call(this, blocked(address) ? BLANK : address);
      },
    });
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
          .createPolicy('no-trackers', { createScript: (text) => text })
          .createScript(code);
      }
      const tag = document.createElement('script');
      tag.textContent = code;
      (document.head || document.documentElement).appendChild(tag);
      tag.remove();
    } catch (e) {
      console.warn('No Trackers: could not start', e);
    }
  }

  runOnYouTubesSide(blockTrackers, BLOCK);
})();
