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
