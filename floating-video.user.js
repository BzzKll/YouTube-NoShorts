// ==UserScript==
// @name         Floating Video
// @description  Keeps YouTube's floating window (picture in picture) open when you leave Safari, and adds a float button.
// @version      1.3.1
// @updateURL    https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/floating-video.user.js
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

  // How it works: when you swipe home from a full screen video, your iPhone
  // floats it in a small window. YouTube's player notices, waits a second or
  // two, then closes it, but only in Safari. In the US, YouTube's own app lets
  // you float regular videos for free, so this makes Safari act the same way.
  //
  // Music videos are included.
  //
  // Your iPhone only floats a video by itself from full screen. For a video
  // that isn't full screen it insists on a tap, so there's also a button.
  //
  // The function below runs on YouTube's side of the page.
  function keepFloating() {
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
    const reallyHidden = visibility.hidden;
    const mainVideo = () => document.querySelector('#player-container-id .html5-main-video, #player-container-id video');

    // Does this video have a known category? If we can't tell, leave YouTube alone.
    function allowed() {
      try {
        const info = document.querySelector('#player-container-id #movie_player').getPlayerResponse();
        const kind = info.microformat.playerMicroformatRenderer.category;
        return Boolean(kind);
      } catch (e) {
        return false;
      }
    }

    const floating = (v) => v.webkitPresentationMode === 'picture-in-picture' || document.pictureInPictureElement === v;
    const fullScreen = (v) =>
      v.webkitPresentationMode === 'fullscreen' || v.webkitDisplayingFullscreen ||
      Boolean(document.fullscreenElement || document.webkitFullscreenElement);

    // Leaving full screen and starting to float don't happen at the same
    // instant, so remember full screen for a couple of seconds.
    let lastFullScreen = -Infinity;
    let watched = null, wasFullScreen = false;
    let retry = null;
    const videoChanges = new MutationObserver(() => refresh());
    function refresh(attempt = 0) {
      if (retry !== null) clearTimeout(retry);
      retry = null;
      if (reallyHidden() || !document.documentElement) return;
      const v = mainVideo();
      if (v !== watched) {
        videoChanges.disconnect();
        watched = v;
        wasFullScreen = false;
        lastFullScreen = -Infinity;
        if (v) videoChanges.observe(v, { attributes: true, attributeFilter: ['disablepictureinpicture'] });
      }
      const ready = Boolean(v) && allowed();
      document.documentElement.toggleAttribute('data-can-float', ready);
      if (!v) return;
      const isFullScreen = fullScreen(v);
      if (isFullScreen || wasFullScreen) lastFullScreen = Date.now();
      wasFullScreen = isFullScreen;
      if (ready && v.disablePictureInPicture) v.disablePictureInPicture = false;
      // The response can arrive after the video. Bound retries to this load.
      if (!ready && attempt < 4) retry = setTimeout(() => refresh(attempt + 1), 250 * 2 ** attempt);
    }

    for (const name of ['DOMContentLoaded', 'yt-navigate-finish', 'pageshow', 'popstate',
                        'loadedmetadata', 'canplay', 'playing', 'emptied', 'webkitbeginfullscreen',
                        'webkitendfullscreen', 'fullscreenchange', 'webkitfullscreenchange']) {
      window.addEventListener(name, (event) => {
        if (name === 'webkitendfullscreen' && event.target === mainVideo()) lastFullScreen = Date.now();
        if ((name === 'fullscreenchange' || name === 'webkitfullscreenchange') && wasFullScreen) {
          lastFullScreen = Date.now();
        }
        refresh();
      }, true);
    }
    visibility.observers.set('floating-video', (hidden) => { if (!hidden) refresh(); });
    refresh();

    function keepGoing() {
      const v = mainVideo();
      if (!v || document.documentElement.getAttribute('data-mini') === 'closed') return false;
      const justLeft = fullScreen(v) || Date.now() - lastFullScreen < 2000;
      return (floating(v) || justLeft) && allowed();
    }

    // 1. Don't tell YouTube's player that the video started floating
    for (const name of ['webkitpresentationmodechanged', 'enterpictureinpicture']) {
      window.addEventListener(name, (event) => {
        if (event.target === mainVideo() && floating(event.target) && allowed()) event.stopImmediatePropagation();
      }, true);
    }

    // 2. Share visibility masking with Background Audio, without changing native getters.
    visibility.policies.set('floating-video', keepGoing);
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
          .createPolicy('floating-video', { createScript: (text) => text })
          .createScript(code);
      }
      const tag = document.createElement('script');
      tag.textContent = code;
      (document.head || document.documentElement).appendChild(tag);
      tag.remove();
    } catch (e) {
      console.warn('Floating Video: could not start', e);
    }
  }

  runOnYouTubesSide(keepFloating);

  // ---- The float button --------------------------------------------------
  const BUTTON_FADE = 0.45; // how visible the button is when idle, from 0 to 1

  const button = document.createElement('button');
  button.id = 'float-button';
  button.setAttribute('aria-label', 'Float video');

  // The icon: a big box with a small filled box in its corner
  const shape = (name, details) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [key, value] of Object.entries(details)) el.setAttribute(key, value);
    return el;
  };
  const icon = shape('svg', { viewBox: '0 0 24 24', width: 22, height: 22, fill: 'none', stroke: '#fff', 'stroke-width': 2 });
  icon.append(
    shape('rect', { x: 3, y: 5, width: 18, height: 14, rx: 2 }),
    shape('rect', { x: 12, y: 12, width: 6, height: 4, rx: 0.5, fill: '#fff' })
  );
  button.append(icon);

  button.addEventListener('click', (event) => {
    event.preventDefault();
    event.stopPropagation();
    const v = document.querySelector('#player-container-id video');
    if (!v) return;
    v.disablePictureInPicture = false;
    if (v.webkitSetPresentationMode) {
      const floatingNow = v.webkitPresentationMode === 'picture-in-picture';
      v.webkitSetPresentationMode(floatingNow ? 'inline' : 'picture-in-picture');
    } else if (v.requestPictureInPicture) {
      v.requestPictureInPicture().catch(() => {});
    }
  });
  // Don't let YouTube treat a tap on the button as a tap on the video
  for (const name of ['touchstart', 'touchend', 'pointerdown', 'pointerup', 'mousedown', 'mouseup']) {
    button.addEventListener(name, (event) => event.stopPropagation());
  }

  const style = document.createElement('style');
  style.textContent = `
    #float-button {
      position: absolute; top: 58px; left: 6px; z-index: 1000; display: none;
      align-items: center; justify-content: center; width: 40px; height: 40px;
      padding: 0; border: 0; border-radius: 20px; background: rgba(0, 0, 0, .6); opacity: ${BUTTON_FADE};
    }
    #float-button:active { opacity: 1; }
    html[data-can-float] #float-button { display: flex; }
  `;

  // The player can be rebuilt during in-page navigation. Reattach once
  // when the button is removed or a fresh player becomes eligible.
  function attach() {
    if (!document.documentElement) return;
    if (!style.isConnected) document.documentElement.appendChild(style);
    const player = document.querySelector('#player-container-id');
    if (player && button.parentNode !== player) player.appendChild(button);
  }
  const mount = new MutationObserver(() => {
    if (!style.isConnected || (!button.isConnected && document.documentElement?.hasAttribute('data-can-float'))) attach();
  });
  mount.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-can-float'] });
  document.addEventListener('DOMContentLoaded', attach);
  document.addEventListener('yt-navigate-finish', attach);
  attach();
})();
