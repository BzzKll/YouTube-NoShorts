# Safari Userscripts

Using a free Safari extension called Userscripts, you can make YouTube behave more like its native app, with features such as floating videos and a mini player, while also enjoying ad-free viewing and background audio playback with your screen off—features typically associated with YouTube Premium.

| Script | What it does |
| --- | --- |
| [No Shorts](no-shorts.user.js) | Hides Shorts, opens Shorts links in the normal player, and tries to remove the "get the app" banner. |
| [My Ad Block](my-ad-block.user.js) | Removes video ads, ad boxes, Playables and community posts. |
| [No Trackers](no-trackers.user.js) | Blocks many of YouTube's ad trackers and activity logs. Your watch history still works. |
| [Mini Player](mini-player.user.js) | Swipe down to shrink a video and keep browsing YouTube. |
| [Floating Video](floating-video.user.js) | Keeps a video playing in a floating window when you leave Safari. Includes music videos. |
| [Background Audio](background-audio.user.js) | Can keep videos playing even when your iphone screen is turned off. |

## Setup on iPhone

You only need to do this once. Menu names can differ a little between iOS versions.

### 1. Install the Userscripts app

Get **Userscripts** from the App Store and open it once. It's the app that runs these scripts in Safari, and opening it creates the folder they go in.

### 2. Turn it on in Safari

1. Go to **Settings > Apps > Safari > Extensions > Userscripts**. On older iOS versions it's **Settings > Safari > Extensions**.
2. Turn on **Allow Extension**.

### 3. Add the scripts

1. In Safari, open [this ZIP download](https://github.com/BzzKll/Safari-Userscripts/archive/refs/heads/main.zip).
2. In the Files app, open **Downloads** and tap the ZIP. It turns into a normal folder.
3. Copy the files ending in `.user.js` into **On My iPhone > Userscripts**. You can copy all of them or only the ones you want. Skip the README and the test file.

### 4. Delete the YouTube app

If the app is installed, YouTube links and the sign-in page keep jumping to it instead of staying in Safari. Your subscriptions, playlists and history are tied to your Google account, so they'll still be there. Videos you downloaded in the app will be removed.

### 5. Allow the scripts on YouTube

1. In Safari, go to **m.youtube.com** and sign in.
2. Tap the page menu button in the address bar, then **Userscripts**.
3. When it asks for access, choose **Always Allow** for this website.
4. Reload the page.
5. If the "get the YouTube app" banner is at the top, tap the **X**.

**To check that it worked:** the Shorts button should be gone from the bottom bar, and the Userscripts menu should list your scripts. New scripts may not run until you've opened that menu once.

### 6. Put YouTube on your Home Screen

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

If you'd rather update by hand, download the ZIP again and choose **Replace** when you copy the files over.

## If something isn't working

| Problem | Try this |
| --- | --- |
| Nothing changed on YouTube | Check that the scripts are in the Userscripts folder, end in `.user.js`, and are listed and switched on in the Userscripts menu. Then reload. |
| The Home Screen icon opens without the scripts | It was saved as a web app, or it's opening another browser. Redo step 6. |
| YouTube keeps opening the app | Delete the YouTube app. |
| A script seems to run twice | You have two copies. Look for names with a number added, or both `no-shorts.user.js` and `No Shorts.user.js`, and delete one. The green **Tap to re-install** bar can cause this if you installed from the ZIP. |
| YouTube is acting strange | Turn the scripts off one at a time in the Userscripts menu to find the cause. |
| An ad or a Short got through | YouTube probably changed something. Check for updates. |

## Good to know

- **Permissions:** My Ad Block can also hide ad boxes on other websites, but only on sites where you allow Userscripts. The other scripts only run on YouTube.
- **No guarantees:** YouTube and iOS change often, so any of these can stop working until they're updated.
- **Privacy:** No Trackers doesn't block everything. If you're signed in, Google still knows what you search for and watch.

Unofficial project, not affiliated with YouTube or Apple. Blocking ads goes against YouTube's terms, so use these at your own risk.
