// ==UserScript==
// @name         Background Audio
// @description  Attempts to preserve YouTube playback and sound when Safari is backgrounded.
// @version      1.2.3
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/background-audio.user.js
// @match        https://m.youtube.com/*
// @match        https://www.youtube.com/*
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
  function backgroundAudio() {
    function visibilityController() {
      const key = '__ytUserscriptsVisibility_v2';
      if (window[key]) return window[key];
    
      // Capture native descriptors once. Never overwrite Document.prototype.
      const find = (name) => {
        for (let p = document; p; p = Object.getPrototypeOf(p)) {
          const d = Object.getOwnPropertyDescriptor(p, name);
          if (d && d.get) return d.get.bind(document);
        }
        return null;
      };
      const getters = {};
      for (const name of ['hidden', 'visibilityState', 'webkitHidden', 'webkitVisibilityState'])
        getters[name] = find(name);
      const hidden = () => getters.hidden ? getters.hidden() :
        getters.webkitHidden ? getters.webkitHidden() :
        getters.visibilityState ? getters.visibilityState() === 'hidden' : false;
      const policies = new Map();
      const observers = new Map();
      const masked = () => {
        if (!hidden()) return false;
        for (const policy of policies.values()) {
          try { if (policy()) return true; } catch (_) {}
        }
        return false;
      };
      const controller = { hidden, policies, observers };
      Object.defineProperty(window, key, { value: controller });
      for (const name of Object.keys(getters)) {
        if (!getters[name]) continue;
        const isHidden = /hidden$/i.test(name);
        try {
          Object.defineProperty(document, name, {
            configurable: true,
            get: () => masked() ? (isHidden ? false : 'visible') : getters[name](),
          });
        } catch (_) {}
      }
      for (const name of ['visibilitychange', 'webkitvisibilitychange']) {
        window.addEventListener(name, (event) => {
          // Internal listeners always receive the real state, in either install order.
          const state = hidden();
          for (const observer of observers.values()) {
            try { observer(state); } catch (_) {}
          }
          if (masked()) event.stopImmediatePropagation();
        }, true);
      }
      return controller;
    }
    const visibility = visibilityController();
    const realHidden = visibility.hidden;
    const main = () => document.querySelector('#player-container-id .html5-main-video, #player-container-id video, #movie_player .html5-main-video, #movie_player video');
    const closed = () => document.documentElement?.getAttribute('data-mini') === 'closed';
    const ad = (v) => !v || v.hasAttribute('data-yt-suite-ad-muted') || Boolean(v.closest('.ad-showing, .ad-interrupting'));
    let active = false, latest = null, hidden = realHidden();
    let desiredMute = null, desiredVolume = null;
    let lockAt = -Infinity, lockVideo = null, lockSource = '', tried = false, generation = 0;
    let transitionUntil = 0;
    const source = (v) => v?.currentSrc || v?.src || '';
    function snapshot(v) {
      if (!v || ad(v)) return;
      desiredMute = v.muted;
      desiredVolume = v.volume;
    }
    function stop() {
      active = false;
      transitionUntil = 0;
      lockVideo = null;
      generation++;
    }
    function eligible(v) { return v && v === main() && !closed() && !ad(v); }
    function restore(v) {
      if (!hidden || !active || !eligible(v) || Date.now() > transitionUntil) return;
      // Only restore during an actual media transition, never force unmute continuously.
      if (desiredMute !== null && v.muted !== desiredMute) v.muted = desiredMute;
      if (desiredVolume !== null && v.volume !== desiredVolume) {
        try { v.volume = desiredVolume; } catch (_) {} // iOS may ignore software volume.
      }
    }
    function tryResume(v, token) {
      if (generation !== token || tried || !hidden || !realHidden() || !active ||
          !eligible(v) || v !== lockVideo || source(v) !== lockSource ||
          Date.now() - lockAt > 1500 || v.ended || !v.paused) return;
      tried = true;
      try { Promise.resolve(v.play()).catch(() => {}); } catch (_) {}
    }
    function onVisibility(state) {
      if (state === hidden) return; // standard + legacy events can both fire.
      hidden = state;
      const v = main();
      if (state) {
        if (v && !closed() && !v.paused && !v.ended) {
          active = true;
          latest = v;
          if (!ad(v)) snapshot(v);
        }
        lockVideo = v;
        lockSource = source(v);
        lockAt = Date.now();
        tried = false;
        const token = ++generation;
        if (active && eligible(v)) setTimeout(() => tryResume(v, token), 250);
      } else {
        generation++;
        lockVideo = null;
        transitionUntil = 0;
        if (v && !closed()) {
          active = !v.paused && !v.ended;
          latest = v;
          snapshot(v);
        } else stop();
      }
    }
    visibility.observers.set('background-audio', onVisibility);
    visibility.policies.set('background-audio', () => active && !closed() && Boolean(main()));
    document.addEventListener('yt-suite-user-pause', stop);
    // Track intentional taps on the normal player too. Do not treat arbitrary taps as mute.
    let intentionalPauseUntil = 0;
    document.addEventListener('click', (e) => {
      const button = e.target?.closest?.('.ytp-play-button, .player-control-play-pause-icon, [aria-label="Pause"], [aria-label="Pause video"]');
      const v = main();
      if (button && v && !v.paused) intentionalPauseUntil = Date.now() + 1000;
    }, true);
    for (const name of ['play', 'playing', 'pause', 'ended', 'emptied', 'loadstart', 'loadedmetadata', 'canplay', 'volumechange']) {
      window.addEventListener(name, (event) => {
        const v = event.target;
        if (v !== main()) return;
        if (closed()) { stop(); return; }
        const now = Date.now();
        const changed = latest && latest !== v;
        if (changed && active && hidden) transitionUntil = now + 15000;
        latest = v;
        // Ads own their mute state. Don't learn it or undo it.
        if (ad(v)) return;
        if (name === 'play' || name === 'playing') {
          active = true;
          if (hidden) restore(v);
          else snapshot(v);
          return;
        }
        if (name === 'ended' || name === 'emptied' || name === 'loadstart') {
          // Preserve intent through the natural end / next media load.
          if (active && hidden) transitionUntil = now + 15000;
          return;
        }
        if (name === 'pause') {
          if (v.ended) {
            if (active && hidden) transitionUntil = now + 15000;
            return;
          }
          if (now <= intentionalPauseUntil) { stop(); return; }
          // Only accept a single automatic lock-screen pause in a short window.
          // Once a retry has run, any further pause is respected unless a load is underway.
          if (hidden && active && now - lockAt <= 1500 && !tried &&
              v === lockVideo && source(v) === lockSource) {
            // If the pause arrives after the first timer, schedule another check.
            const token = generation;
            setTimeout(() => tryResume(v, token), 50);
            return;
          }
          if (hidden && active && now <= transitionUntil) {
            // Do not auto-resume a pause in a transition; keep the audio snapshot
            // until the next actual play event, including late autoplay starts.
            if (v.readyState >= 2) active = false;
            return;
          }
          stop();
          return;
        }
        if (hidden) {
          if (name === 'loadedmetadata' || name === 'canplay' || name === 'volumechange') restore(v);
        } else if (name === 'volumechange' || name === 'loadedmetadata') {
          snapshot(v);
        }
      }, true);
    }
    const initial = () => {
      const v = main();
      if (!v || closed() || hidden) return;
      latest = v;
      active = !v.paused && !v.ended;
      snapshot(v);
    };
    initial();
    document.addEventListener('DOMContentLoaded', initial, { once: true });
  }
  function runOnYouTubesSide(fn) {
    // Very early on there's no page to add code to yet, so wait for one
    if (!document.documentElement) {
      new MutationObserver((_, observer) => {
        if (!document.documentElement) return;
        observer.disconnect();
        runOnYouTubesSide(fn);
      }).observe(document, { childList: true });
      return;
    }
    try {
      let code = `(${fn})();`;
      // YouTube only accepts code that has been stamped by a "policy"
      if (window.trustedTypes && window.trustedTypes.createPolicy) {
        code = window.trustedTypes
          .createPolicy('background-audio', { createScript: (text) => text })
          .createScript(code);
      }
      const tag = document.createElement('script');
      tag.textContent = code;
      (document.head || document.documentElement).appendChild(tag);
      tag.remove();
    } catch (e) {
      console.warn('Background Audio: could not start', e);
    }
  }

  runOnYouTubesSide(backgroundAudio);
})();
