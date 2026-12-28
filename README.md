# Safari Userscripts

Six independent userscripts for improving the YouTube experience in Safari, especially on iPhone and iPad. They are designed to work together or individually with a userscript manager.

## Scripts

| File | Version | Features |
| --- | --- | --- |
| [background-audio.user.js](background-audio.user.js) | 1.2.1 | Attempts to maintain audio in the background and through song transitions. |
| [floating-video.user.js](floating-video.user.js) | 1.2.1 | Adds a picture-in-picture button on mobile YouTube; includes music videos. |
| [mini-player.user.js](mini-player.user.js) | 1.1.2 | Swipe down to shrink the current player and keep browsing. |
| [my-ad-block.user.js](my-ad-block.user.js) | 2.1.2 | Filters certain ad data and hides ad units, Playables and community posts. |
| [no-shorts.user.js](no-shorts.user.js) | 1.1.1 | Hides Shorts, redirects Shorts links to the standard player and removes the Safari Smart App Banner metadata. |
| [no-trackers.user.js](no-trackers.user.js) | 1.0.1 | Blocks selected tracking and activity-report endpoints. |

## Installation on iPhone or iPad

1. Install a Safari userscript manager that supports `.user.js` files, such as Userscripts, if you do not already have one.
2. In Safari, open this repository and choose **Code → Download ZIP**. Open the ZIP in the Files app to extract it.
3. Copy the six `.user.js` files into the folder selected by your userscript manager. You can install only the scripts you want.
4. Enable the extension in Safari settings, grant it permission for the websites where you want it to run, and reload YouTube.

### Updates

All six scripts have an `@updateURL` line pointing to this repository. To update them in the Userscripts app, open its menu in Safari, tap the cloud icon and install any updates listed. The app compares version numbers, so each change needs a higher `@version`.

When updating by hand, replace older versions instead of running duplicates. The README and test suite do not need to be copied into the userscript folder.

**Privacy and permissions:** My Ad Block has a broad website match pattern because it also hides ad boxes outside YouTube. Limit the extension's site permissions to sites where you want it active. The other scripts target YouTube. No Trackers blocks selected endpoints, not all tracking.

## Playback compatibility

Background Audio and Floating Video share a visibility controller while remaining independently installable. Mini Player explicitly signals deliberate pauses and closures, and My Ad Block marks temporary ad-related mutes so Background Audio does not undo them.

iOS may suspend background pages or deny automatic playback or unmuting. You may need to press Play on the lock screen manually. Smart App Banner behavior can also depend on Safari's timing. These scripts do not guarantee playback, ad blocking, privacy, or banner removal on every device or site version.

## Tests

With Node.js installed:

```sh
for file in *.user.js; do node --check "$file"; done
node test-suite.cjs
```

The tests simulate player and browser events, including lock-screen pauses, song transitions, ad muting, mini-player actions, independent script loading, and selected network filtering. They do not substitute for testing in real iPhone Safari or against live YouTube.

## Changes

- Background Audio 1.2.1: added update link. No behavior changes.
- No Shorts 1.1.1, My Ad Block 2.1.2, No Trackers 1.0.1, Mini Player 1.1.2, Floating Video 1.2.1: added update links. No behavior changes.
- Background Audio 1.2.0 / Floating Video 1.2.0: shared visibility handling and bounded playback recovery.
- Mini Player 1.1.1: explicit pause and close intent.
- My Ad Block 2.1.1: coordinates temporary ad mute and restores each affected element.
- No Shorts 1.1.0: added removal of the Apple Smart App Banner metadata.

Unofficial project, not affiliated with YouTube or Apple.
