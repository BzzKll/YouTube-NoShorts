# YouTube-NoShorts

Remove YouTube Shorts from your iPhone without giving up regular YouTube videos. Using a free Safari extension called [Userscripts](https://apps.apple.com/app/userscripts/id1463298887), you can hide Shorts and make YouTube in Safari behave more like its native app, including a mini player and floating videos, with optional ad blocking and background audio playback.

Install only No Shorts if you want a less distracting YouTube experience, or combine it with the other five independent scripts for more features.

[Download all six scripts (ZIP)](https://github.com/BzzKll/YouTube-NoShorts/archive/refs/heads/main.zip) · [Get No Shorts only](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-shorts.user.js)

| Script | What it does | Version | Individual file |
| --- | --- | --- | --- |
| [No Shorts](no-shorts.user.js) | Hides Shorts, opens Shorts links in the normal player, and tries to remove the "get the app" banner. | 1.1.4 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-shorts.user.js) |
| [My Ad Block](my-ad-block.user.js) | Attempts to remove video ads, ad boxes, Playables and community posts. | 2.2.1 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/my-ad-block.user.js) |
| [No Trackers](no-trackers.user.js) | Blocks many of YouTube's ad trackers and activity logs. Your watch history still works. | 1.0.3 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-trackers.user.js) |
| [Mini Player](mini-player.user.js) | Swipe down to shrink a video and keep browsing YouTube. | 1.4.1 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/mini-player.user.js) |
| [Floating Video](floating-video.user.js) | Keeps a video playing in a floating window when you leave Safari. Includes music videos. | 1.3.1 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/floating-video.user.js) |
| [Background Audio](background-audio.user.js) | Attempts to keep audio playing even when your iPhone screen is turned off. | 1.2.3 | [Download](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/background-audio.user.js) |

## Quick start

1. Get the free [Userscripts app](https://apps.apple.com/app/userscripts/id1463298887) and enable the extension in Safari settings.
2. Download [No Shorts](https://raw.githubusercontent.com/BzzKll/YouTube-NoShorts/main/no-shorts.user.js) or the [complete ZIP](https://github.com/BzzKll/YouTube-NoShorts/archive/refs/heads/main.zip).
3. Save the `.user.js` files to your Userscripts folder in Files.
4. Delete the YouTube app (optional, but highly recommended) to prevent links from automatically opening the native app.
5. Open [YouTube in Safari](https://m.youtube.com/), allow Userscripts, and reload the page.
6. Add YouTube to your Home Screen as a Safari shortcut (optional, but highly recommended).

If an individual file opens as source text instead of downloading, use the ZIP method below. Follow the detailed setup below, especially the Home Screen instructions.

## Detailed setup on iPhone

You only need to do this once. Menu names can differ a little between iOS versions.

### 1. Install the Userscripts app

Get **Userscripts** from the App Store and open it once. It's the app that runs these scripts in Safari, and opening it creates the folder they go in.

### 2. Turn it on in Safari

1. Go to **Settings > Apps > Safari > Extensions > Userscripts**. On older iOS versions it's **Settings > Safari > Extensions**.
2. Turn on **Allow Extension**.

### 3. Add the scripts

1. In Safari, open [this ZIP download](https://github.com/BzzKll/YouTube-NoShorts/archive/refs/heads/main.zip).
2. In the Files app, open **Downloads** and tap the ZIP. It turns into a normal folder.
3. Copy the files ending in `.user.js` into **On My iPhone > Userscripts**. You can copy all of them or only the ones you want. Skip the README and the test files.

### 4. Delete the YouTube app (optional, but highly recommended)

If the YouTube app is still installed, YouTube links and the sign-in page can automatically open the native app instead of staying in Safari, where the scripts run. Deleting the app avoids this problem. Your subscriptions, playlists and watch history are tied to your Google account and will still be there. Videos downloaded for offline viewing in the app will be removed.

### 5. Allow the scripts on YouTube

1. In Safari, go to **m.youtube.com** and sign in.
2. Tap the page menu button in the address bar, then **Userscripts**.
3. When it asks for access, choose **Always Allow** for this website.
4. Reload the page.
5. If the "get the YouTube app" banner is at the top, tap the **X**.

**To check that it worked:** the Shorts button should be gone from the bottom bar, and the Userscripts menu should list your scripts. New scripts may not run until you've opened that menu once.

### 6. Put YouTube on your Home Screen (optional, but highly recommended)

This gives you an app-like icon so you can open YouTube directly in Safari without having to type its address every time.

Don't use Safari's own **Add to Home Screen** with **Open as Web App** turned on. That opens YouTube outside of Safari, and the scripts won't run there.

**If Safari is your default browser:** use **Share > Add to Home Screen** and turn **Open as Web App** off.

**If you use a different default browser** (DuckDuckGo, Chrome and so on), make the icon with Apple's **Shortcuts** app, so it always opens in Safari:

1. Open Shortcuts, tap **+**, and add the **Open URLs** action.
2. Tap **Edit** if you don't see the steps, then set the URL to exactly this:

   ```
   x-safari-https://m.youtube.com
   ```

3. Press play to test it. YouTube should open in Safari without asking for a URL. If it asks for one, or says "No URL Specified," the address didn't save. Go back to **Edit** and paste it into the Open URLs step.
4. Rename it YouTube, then use the menu next to its name to add it to your Home Screen.

The `x-safari-` part makes the link open in Safari whatever your default browser is. Apple doesn't document it, so it could stop working in a future iOS version.

## Using it

- **Mini player:** swipe down on a video to shrink it and keep browsing. Tap it to go back to full size. Tap **✕** or swipe it down to close it.
- **Floating window, full screen:** swipe up to your Home Screen while a video is full screen, and it floats.
- **Floating window, not full screen:** tap the round button on the left side of the video first, then leave Safari. iOS only floats a web video on its own when it's full screen.
- **If videos never float:** turn on **Settings > General > Picture in Picture > Start PiP Automatically**.

## Updates

1. In Safari, open the Userscripts menu.
2. Tap the **cloud icon**.
3. Install any updates it lists.

If you'd rather update by hand, download the ZIP again and choose **Replace** when you copy the files over. If your installed scripts still point to the old repository name (`Safari-Userscripts`), replace them once with the latest versions using the links above. All six scripts now point to `YouTube-NoShorts` for update checks.

### Playback and performance changes

- My Ad Block 2.2.0 checks for ads when the player changes. It uses YouTube’s visible, enabled Skip button and never seeks to the end of the video. If an ad gets through with no Skip button, it may play muted until the break ends.
- Mini Player 1.4.1 stops and resets playing Home previews when you select a video, restoring their static thumbnails instead of temporarily muting them. Previews can play normally again when you continue browsing after closing the video.
- Mini Player 1.4.0 handles mobile taps on Home thumbnails and titles. The address stays on Home while a video plays above the feed. Use YouTube's Share button for the video link.
- If YouTube opens a separate watch page, Mini Player tries to recover up to 160 loaded recommendations and your approximate position. It passes video IDs, titles and position through this tab's session storage, reads them once for the matching video and ignores transfers older than 90 seconds. This fallback shows clickable cards without live previews. Tap “Load live Home feed” at the bottom or close the player and pull to refresh for new recommendations. A direct link or missing saved list can still open a fresh feed.
- Update all installed scripts together. The other five scripts now recognize the watch frame Mini Player creates on m.youtube.com. Each feature still has its own switch.
- Floating Video 1.3.0 responds to player and full-screen events. No Shorts 1.1.3 keeps the same filters and checks new or changed tabs as you browse.

## If something isn't working

| Problem | Try this |
| --- | --- |
| Nothing changed on YouTube | Check that the scripts are in the Userscripts folder, end in `.user.js`, and are listed and switched on in the Userscripts menu. Then reload. |
| The Home Screen icon opens without the scripts | It was saved as a web app, or it's opening another browser. Redo step 6. |
| YouTube keeps opening the app | Delete the YouTube app (see step 4). |
| A script seems to run twice | You have two copies. Look for names with a number added, or both `no-shorts.user.js` and `No Shorts.user.js`, and delete one. The green **Tap to re-install** bar can cause this if you installed from the ZIP. |
| YouTube is acting strange | Turn the scripts off one at a time in the Userscripts menu to find the cause. |
| An ad or a Short got through | YouTube probably changed something. Check for updates. |

## Testing and compatibility

[GitHub Actions](https://github.com/BzzKll/YouTube-NoShorts/actions/workflows/userscripts.yml) checks syntax, runs 44 simulated compatibility cases, and tests page changes and reloading after closing the mini player in headless Chrome on pushes and pull requests. To run the checks locally with Node.js 24 and Chrome, use the following commands.

```sh
for file in *.user.js test-*.cjs; do node --check "$file" || exit 1; done
node test-suite.cjs
node test-dom.cjs  # Set CHROME_BIN if Chrome is not on your PATH as google-chrome.
```

These simulations are not live Safari tests. Background audio, picture-in-picture, ad filtering, and banner removal may vary by iOS version and YouTube changes. If reporting a bug, include your iOS version, script version and whether other scripts are enabled.

## Good to know

- **Permissions:** My Ad Block can also hide ad boxes on other websites, but only on sites where you allow Userscripts. The other scripts only run on YouTube.
- **No guarantees:** YouTube and iOS change often, so any of these can stop working until they're updated.
- **Privacy:** No Trackers doesn't block everything. If you're signed in, Google still knows what you search for and watch.

Unofficial project, not affiliated with YouTube or Apple. Blocking ads goes against YouTube's terms, so use these at your own risk.

