// Run the six scripts together against an offline page in headless Chrome.
// The page and media states are synthetic. No YouTube requests or accounts.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

async function exercise() {
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  function check(condition, message) { if (!condition) throw new Error(message); }
  const player = document.getElementById('movie_player');
  const main = player.querySelector('video');
  const preview = document.querySelector('#preview');
  const skip = player.querySelector('button');
  let clicks = 0;
  skip.onclick = () => { clicks++; };
  await wait(100);
  check(document.querySelector('#player-container-id #float-button'), 'float button missing');
  check(document.getElementById('mini-cover'), 'mini player missing');
  check(window.__ytUserscriptsVisibility_v2?.policies.size === 2, 'shared visibility missing');
  check(!document.querySelector('meta[name="apple-itunes-app"]'), 'app banner metadata remains');
  // Synthetic desktop and mobile examples. Check computed styles, including
  // the parent containers, so hidden ordinary items also fail the test.
  function visible(element) {
    for (let node = element; node; node = node.parentElement) {
      if (getComputedStyle(node).display === 'none') return false;
    }
    return true;
  }
  for (const item of document.querySelectorAll('[data-case]')) {
    check(visible(item) === (item.dataset.case === 'keep'), 'unexpected visibility of ' + item.id);
  }
  const nested = document.querySelector('#outer-tab');
  const chip = nested.firstElementChild;
  check(!visible(nested) && !visible(chip), 'nested Shorts label visible');
  chip.firstChild.data = 'Playlists';
  await wait(10);
  check(visible(nested) && visible(chip), 'reused nested tab stayed hidden');
  chip.textContent = 'Shorts';
  await wait(10);
  check(!visible(nested) && !visible(chip), 'nested label not hidden after reuse');

  const reused = document.querySelector('#mobile-short');
  reused.firstElementChild.href = '/watch?v=regular';
  check(visible(reused), 'recycled regular Home video hidden');
  const late = document.createElement('ytm-compact-video-renderer');
  late.innerHTML = '<a href="/shorts/late">New result</a>';
  document.body.append(late);
  check(!visible(late), 'late search Short still visible');
  late.firstElementChild.href = '/watch?v=another';
  check(visible(late), 'ordinary search result hidden after reuse');

  // Stop at the anchor so no actual tab or network request is made.
  const share = document.querySelector('#shared-link');
  for (const modifier of ['metaKey', 'ctrlKey']) {
    let reached = false;
    share.addEventListener('click', event => {
      reached = !event.defaultPrevented;
      event.preventDefault();
    }, { once: true });
    share.firstElementChild.dispatchEvent(new MouseEvent('click',
      { bubbles: true, cancelable: true, [modifier]: true }));
    check(reached, modifier + ' click taken over by the userscript');
  }
  const tab = document.querySelector('[role=tab]');
  check(getComputedStyle(tab).display === 'none', 'Shorts tab still visible');
  tab.firstChild.data = 'Videos';
  const row = document.createElement('ytm-rich-section-renderer');
  row.textContent = 'YouTube Playables';
  document.body.append(row);
  player.classList.add('ad-showing');
  await wait(400);
  check(getComputedStyle(tab).display !== 'none', 'reused tab hidden');
  check(getComputedStyle(row).display === 'none', 'new Playables row visible');
  check(main.muted && !preview.muted && clicks === 0, 'wrong mute or disabled Skip clicked');
  skip.disabled = false;
  await wait(400);
  check(clicks === 1 && main.currentTime === 0, 'enabled Skip failed or playback moved');
  player.classList.remove('ad-showing');
  await wait(100);
  check(!main.muted && !main.hasAttribute('data-yt-suite-ad-muted'), 'mute stuck');
  mockLocation.pathname = '/';
  window.dispatchEvent(new Event('popstate'));
  player.classList.add('ad-showing');
  await wait(400);
  check(!main.muted && !preview.muted && clicks === 1, 'home preview affected');
  if (window.fixtureError) throw new Error(window.fixtureError);
  document.body.dataset.result = 'passed';
}

const scripts = fs.readdirSync(__dirname).filter(name => name.endsWith('.user.js')).sort()
  .map(name => fs.readFileSync(path.join(__dirname, name), 'utf8'));
const html = `<!doctype html><html><head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'">
<meta name="apple-itunes-app" content="test"></head><body>
<div role="tab">Shorts</div><video id="preview"></video>
<yt-tab-shape id="outer-tab"><span role="tab">Shorts</span></yt-tab-shape>
<ytm-reel-shelf-renderer id="mobile-shelf" data-case="hide">Shorts</ytm-reel-shelf-renderer>
<ytm-rich-item-renderer id="mobile-short" data-case="hide"><a href="/shorts/one">Clip</a></ytm-rich-item-renderer>
<ytm-video-with-context-renderer id="mobile-search" data-case="hide"><a href="/shorts/two">Clip</a></ytm-video-with-context-renderer>
<ytd-rich-shelf-renderer id="desktop-shelf" data-case="hide" is-shorts>Shorts</ytd-rich-shelf-renderer>
<ytd-video-renderer id="desktop-search" data-case="hide"><a id="thumbnail" href="/shorts/three">Clip</a></ytd-video-renderer>
<ytd-rich-item-renderer id="desktop-subscription" data-case="hide"><a href="/shorts/four">Clip</a></ytd-rich-item-renderer>
<ytm-rich-section-renderer>
  <ytm-rich-item-renderer id="regular-video" data-case="keep"><a href="/watch?v=normal">Shorts explained</a></ytm-rich-item-renderer>
  <ytm-rich-item-renderer id="playlist" data-case="keep"><a href="/playlist?list=list">Playlist</a></ytm-rich-item-renderer>
</ytm-rich-section-renderer>
<ytd-rich-item-renderer id="channel" data-case="keep"><a href="/@creator">Creator channel</a></ytd-rich-item-renderer>
<ytd-video-renderer id="regular-search" data-case="keep"><a href="/watch?v=long">Full video</a></ytd-video-renderer>
<ytm-pivot-bar-item-renderer id="subscriptions" data-case="keep">Subscriptions</ytm-pivot-bar-item-renderer>
<a id="shared-link" href="https://www.youtube.com/shorts/demo?t=20"><span>Shared clip</span></a>
<div id="player-container-id"><div id="movie_player" class="html5-video-player">
<video class="html5-main-video"></video><button class="ytp-skip-ad-button" disabled>Skip</button>
</div></div>
<script>
window.onerror = message => { window.fixtureError = message; };
const mockLocation = new URL('https://m.youtube.com/watch?v=demo');
document.getElementById('movie_player').getPlayerResponse = () =>
  ({microformat:{playerMicroformatRenderer:{category:'Music'}}});
</script>
${scripts.map(source => `<script>((location) => {\n${source}\n})(mockLocation);</script>`).join('\n')}
<script>(${exercise})().catch(error => document.body.dataset.failure = error.message);</script></body></html>`;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'youtube-dom-'));
try {
  const file = path.join(dir, 'test.html');
  fs.writeFileSync(file, html);
  const dom = execFileSync(process.env.CHROME_BIN || 'google-chrome', [
    '--headless', '--disable-background-networking', '--disable-gpu',
    '--user-data-dir=' + path.join(dir, 'profile'), '--virtual-time-budget=5000',
    '--dump-dom', pathToFileURL(file).href,
  ], { encoding: 'utf8', timeout: 45000 });
  const body = dom.match(/<body[^>]*>/)?.[0] || 'No body';
  if (!body.includes('data-result="passed"')) throw new Error('DOM check failed. ' + body);
  console.log('PASS offline Chrome DOM simulation');
} finally {
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
}

// Use an actual history entry and reload. The outer test page stays open so
// Chrome can report the result after the simulated watch tab navigates.
async function refreshCheck() {
  const tab = document.getElementById('tab');
  function check(ok, message) { if (!ok) throw new Error(message); }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  function loaded(frame) {
    return new Promise(resolve => frame.addEventListener('load', resolve, { once: true }));
  }
  const watch = loaded(tab);
  tab.src = '/watch?v=previous&list=queue';
  await watch;
  const win = tab.contentWindow;
  const doc = tab.contentDocument;
  const player = doc.querySelector('#player-container-id');
  function touch(name, y) {
    const event = new win.Event(name, { bubbles: true, cancelable: true });
    Object.defineProperty(event, 'touches', { value: [{clientX: 10, clientY: y, identifier: 1}] });
    player.dispatchEvent(event);
  }
  touch('touchstart', 10);
  touch('touchmove', 140);
  touch('touchend', 140);
  const feed = doc.getElementById('mini-feed');
  check(feed, 'minimize failed');
  await loaded(feed);
  feed.contentWindow.scrollTo(0, 300);
  const scroll = feed.contentWindow.scrollY;
  check(scroll > 0, 'feed did not scroll');
  doc.querySelector('#mini-cover button:last-child').click();
  await wait(1100);
  check(win.location.href === location.origin + '/', 'closed tab kept watch address');
  check(doc.documentElement.dataset.mini === 'closed', 'closed feed disappeared');
  check(feed.contentWindow.scrollY === scroll, 'close lost feed scroll position');
  const reload = loaded(tab);
  win.location.reload();
  await reload;
  check(tab.contentDocument.querySelector('#home'), 'reload reopened the watch page');
  // Begin on a real scrolling page. Each Home request returns different
  // recommendations, so both document replacement and feed reloads fail.
  const home = tab.contentDocument;
  const original = home.querySelector('#selection');
  const batch = original.textContent;
  win.scrollTo(0, 480);
  const entryScroll = win.scrollY;
  check(entryScroll > 0, 'could not scroll the original Home');
  function tap(target) {
    const point = { identifier: 2, clientX: 30, clientY: 140 };
    for (const type of ['touchstart', 'touchend']) {
      const event = new win.Event(type, {bubbles:true, cancelable:true});
      Object.defineProperty(event, 'touches', {value:type==='touchstart'?[point]:[]});
      Object.defineProperty(event, 'changedTouches', {value:[point]});
      target.dispatchEvent(event);
    }
  }
  tap(home.querySelector('.thumb'));
  const watchFrame = home.getElementById('mini-watch');
  check(watchFrame, 'Home link did not open watch layer');
  await loaded(watchFrame);
  const videoPage = watchFrame.contentDocument;
  const watchPlayer = videoPage.querySelector('#player-container-id');
  const cover = home.getElementById('mini-cover');
  function minimizeWatch() {
    for (const [name, y] of [['touchstart',10],['touchmove',140],['touchend',140]]) {
      const event = new watchFrame.contentWindow.Event(name, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: [{clientX: 10, clientY: y, identifier: 1}] });
      watchPlayer.dispatchEvent(event);
    }
    check(home.documentElement.dataset.miniWatch === 'small', 'watch did not shrink');
    check(watchFrame.contentDocument === videoPage, 'watch loaded twice');
    check(cover.getBoundingClientRect().width > 0, 'missing mini controls');
    check(!home.getElementById('mini-feed'), 'requested fresh recommendations');
    check(tab.contentDocument === home && home.querySelector('#selection') === original, 'lost original Home');
    check(original.textContent === batch && win.location.pathname === '/', 'wrong recommendations or URL');
  }
  minimizeWatch();
  check(win.scrollY === entryScroll, 'lost original scroll position');
  win.scrollTo(0, 850);
  const nextScroll = win.scrollY;
  cover.click();
  check(home.documentElement.dataset.miniWatch === 'full', 'expand failed');
  minimizeWatch();
  check(win.scrollY === nextScroll, 'expand then minimize lost scroll position');
  cover.querySelector('button:last-child').click();
  check(!watchFrame.isConnected, 'X left the watch frame connected, mode ' + home.documentElement.dataset.miniWatch);
  check(win.scrollY === nextScroll, 'X changed scroll from ' + nextScroll + ' to ' + win.scrollY);
  check(home.querySelector('#selection') === original && win.location.pathname === '/', 'close replaced recommendations');
  const manualReload = loaded(tab);
  win.location.reload();
  await manualReload;
  check(tab.contentDocument.querySelector('#selection')?.textContent !== batch &&
    tab.contentDocument.querySelector('#home'), 'pull-to-refresh did not get a new Home');
  // Force the watch frame to redirect to about:blank. The top-level
  // watch page should still show the previous batch, without fetching Home.
  const before = tab.contentDocument;
  const batchBefore = before.querySelector('#selection').textContent;
  win.scrollTo(0,480);
  const fallback = loaded(tab);
  tap(before.querySelector('#blocked'));
  await fallback;
  check(win.location.pathname === '/watch', 'blocked frame did not use watch fallback');
  const direct = tab.contentDocument;
  const directPlayer = direct.querySelector('#player-container-id');
  for (const [name,y] of [['touchstart',12],['touchmove',140],['touchend',140]]) {
    const e = new win.Event(name, { bubbles:true, cancelable:true });
    Object.defineProperty(e,'touches',{value:[{clientX:5,clientY:y,identifier:1}]});
    directPlayer.dispatchEvent(e);
  }
  const saved = direct.getElementById('mini-feed');
  check(saved && !saved.hasAttribute('src'), 'fallback fetched a replacement Home');
  const list = saved.contentDocument;
  check(list.querySelector('a')?.textContent === batchBefore, 'fallback lost original recommendations');
  check(list.querySelectorAll('a').length === 2, 'saved card count changed');
  direct.querySelector('#mini-cover button:last-child').click();
  await wait(1100);
  check(win.location.pathname === '/' && saved.isConnected, 'closing saved list reopened previous video');
  const explicit = loaded(tab);
  win.location.reload();
  await explicit;
  check(tab.contentDocument.querySelector('#home') &&
    tab.contentDocument.querySelector('#selection').textContent !== batchBefore, 'saved list survived manual refresh');
  document.body.dataset.result = 'passed';
}

async function testRefresh() {
  const http = require('node:http');
  const { execFile } = require('node:child_process');
  const run = require('node:util').promisify(execFile);
  const mini = fs.readFileSync(path.join(__dirname, 'mini-player.user.js'), 'utf8');
  let homeLoads = 0, blockedLoads = 0;
  const server = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html', 'Cache-Control': 'no-store' });
    if (req.url === '/case') {
      res.end(`<!doctype html><iframe id="tab" width="400" height="700"></iframe>
        <script>(${refreshCheck})().catch(e => document.body.dataset.failure = e.message);</script>`);
    } else if (req.url === '/watch?v=blocked' && ++blockedLoads === 1) {
      res.end(`<!doctype html><script>location.replace('about:blank')</script>`);
    } else if (req.url.startsWith('/watch?')) {
      // Mini Player itself only runs in the tab, not the inner watch frame.
      const topScript = req.url.includes('v=fromhome') ? '' : mini;
      res.end(`<!doctype html><meta http-equiv="Content-Security-Policy" content="img-src 'none'"><div id="player-container-id"><video></video></div><script>${topScript}</script>`);
    } else if (req.url === '/') {
      res.end(`<!doctype html><div id="home" style="height:3000px">
        <ytm-rich-item-renderer style="display:block;padding-top:550px">
          <div role="button" class="thumb">Play preview</div>
          <a id="selection" href="/watch?v=fromhome"><h3>Batch ${++homeLoads}</h3></a>
        </ytm-rich-item-renderer>
        <ytm-rich-item-renderer style="display:block"><a id="blocked" href="/watch?v=blocked">Second video</a></ytm-rich-item-renderer>
        </div><script>${mini}</script>`);
    } else res.end();
  });
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'mini-refresh-'));
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    const { stdout } = await run(process.env.CHROME_BIN || 'google-chrome', [
      '--headless', '--disable-background-networking', '--disable-gpu',
      '--user-data-dir=' + profile, '--virtual-time-budget=6000', '--dump-dom',
      'http://127.0.0.1:' + server.address().port + '/case',
    ], { timeout: 45000 });
    const body = stdout.match(/<body[^>]*>/)?.[0] || 'No body';
    if (!body.includes('data-result="passed"')) throw new Error('Reload check failed. ' + body);
    if (homeLoads !== 4 || blockedLoads !== 2) throw new Error('Unexpected Home request count ' + homeLoads);
    console.log('PASS Chrome mobile taps, repeated minimize, blocked frame recovery, close and reload');
  } finally {
    server.close();
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}
testRefresh().catch(error => { console.error(error); process.exitCode = 1; });
