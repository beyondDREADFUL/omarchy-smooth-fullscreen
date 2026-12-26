# Smooth Fullscreen

YouTube and Twitch videos grow to fullscreen and shrink back in one movement, the way Safari does it on a Mac. The video keeps playing all the way. For [Omarchy](https://omarchy.org), in Chromium-based browsers and Zen Browser.

![A llama film in a small tiled browser window grows over two terminals to fill the screen, plays on, and shrinks back into its tile](images/tiled.webp)

*Recorded at normal speed. [Watch it as a video](images/tiled.mp4).*

## Before and after

Going fullscreen in a browser on Linux is a string of jumps: the window changes, then the page, then the video, each in its own time. Here is the same moment of the same film, slowed down four times:

![Side by side: without the plugin the page lurches up and the video pops to full size; with it the video grows in one movement](images/compare.webp)

## Change your mind

Press again halfway and the video turns around from where it is.

![The F key is pressed several times in a row, and the video reverses each time without a jump](images/turn.webp)

If you do something else halfway, that comes first: switch workspace, open a menu or another window, or close the tab, and the animation gets out of the way.

## Install

You need Omarchy with its Quickshell desktop, and a Chromium-based browser (Chromium, Chrome, Helium, Brave, Edge or Vivaldi) or Zen Browser. It uses `python`, `jq` and `hyprctl`, which Omarchy already has.

**1. Add the plugin.**

```sh
omarchy plugin add https://github.com/beyondDREADFUL/omarchy-smooth-fullscreen.git --enable
```

**2. Add the browser extension.**

*Chromium-based browsers:* open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose this folder (in the file picker, press Ctrl+L and paste it):

```
~/.config/omarchy/plugins/io.github.beyonddreadful.smooth-fullscreen/browser/extension
```

*Zen Browser:* open `about:debugging#/runtime/this-firefox`, press **Load Temporary Add-on…** and choose:

```
~/.config/omarchy/plugins/io.github.beyonddreadful.smooth-fullscreen/browser/extension-firefox/manifest.json
```

The temporary Zen add-on disappears when Zen closes. To keep it in the profile, build the XPI:

```sh
cd ~/.config/omarchy/plugins/io.github.beyonddreadful.smooth-fullscreen/browser/extension-firefox
zip -q -9 ../smooth-fullscreen-firefox.xpi manifest.json worker.js bridge.js fullscreen.js
```

Then add these prefs to `<profile>/user.js`, copy `browser/smooth-fullscreen-firefox.xpi` to `<profile>/extensions/smooth-fullscreen@beyonddreadful.github.io.xpi`, and restart Zen:

```js
user_pref("xpinstall.signatures.required", false);
user_pref("extensions.autoDisableScopes", 14);
user_pref("extensions.startupScanScopes", 1);
```

**3. Reload your YouTube and Twitch tabs**, then press <kbd>F</kbd>.

### Update

```sh
omarchy plugin update io.github.beyonddreadful.smooth-fullscreen --yes
omarchy restart shell
hyprctl reload
```

Then press the reload arrow on the extension's card in `chrome://extensions`, or **Reload** in `about:debugging` for Zen, and reload your tabs. With a permanent Zen install, replace the XPI in the profile and restart Zen.

Coming from 1.1.0 or older? The extension has moved to `browser/extension`: remove its card and do step 2 again.

### Remove

```sh
~/.config/omarchy/plugins/io.github.beyonddreadful.smooth-fullscreen/setup --remove
omarchy plugin remove io.github.beyonddreadful.smooth-fullscreen --yes
hyprctl reload
```

Then remove the extension in `chrome://extensions`.

## How it works

![An animation that takes the screen apart in layers: the page, the real video lifted above it, and the desktop's cover on top](images/how.webp)

A browser can't animate its own window, and a desktop doesn't know where a video is inside a page. So the two work together:

1. **The extension lifts the real `<video>`** into the browser's top layer, above its page, and puts a tiny three-colour marker in its corner.
2. **The plugin films the browser's window live.** A shader finds the marker in every frame and cuts the video out.
3. **The plugin draws that live picture moving**, above everything, for 0.3 seconds. Underneath, the browser and the website switch to their new size, out of sight.
4. **The cover goes**, and the real video is already in the same place.

One screen capture in Quickshell delivers only every other frame, so three take turns. That gives the full 60 frames a second.

## Good to know

- It works on youtube.com and twitch.tv only, not on their players inside other websites.
- In Zen, `Escape` leaves fullscreen with the same animation. The extension asks for `keyboardLock: "browser"` (Gecko 151+) so the page receives the key and can animate it. Holding `Escape` for 1.5 seconds remains the browser's forced exit; on older Gecko browsers `Escape` leaves directly.
- Some videos go to fullscreen the plain way: a Twitch channel that is offline, a video partly scrolled out of the window, or one that moved to another screen since it went in. So does everything if you have "reduce motion" on.
- The picture runs about 0.07 seconds behind while it moves, so the video skips that much once, when it lands.
- On Twitch, the player's buttons can linger for a moment on the way in.
- Tested on one laptop with Intel graphics and an external screen, both at 60 Hz, in Helium, Chromium and Chrome, and in Zen Browser 1.28b (Gecko 162). Reports from other hardware and browsers are welcome.

**Privacy.** The extension runs only on those two sites and sends nothing to the internet. The plugin films only the window of the browser that asked, only while that window and that tab are in front, only after you pressed something in it, and the film goes nowhere but the screen. It tells your own desktop where the video is on the screen, through a local socket.

**What it changes.** When the shell starts, [`setup`](setup) writes one small file for each of those browsers that you have, `NativeMessagingHosts/smooth_fullscreen.json` for Chromium-based browsers and `~/.mozilla/native-messaging-hosts/smooth_fullscreen.json` for Zen, so the extension can reach the desktop. A link, or a file of that name that belongs to something else, is left alone. It also tells the running Hyprland to show the plugin's cover without a fade, and to skip the window animation of the one window being moved, while it moves. Your Hyprland files are not touched.

**Tests.** `python3 -I test/test.py` checks the message limits, `setup` and which page is heard. It needs `node`, and touches nothing outside a temporary folder.

## Credits

The recordings show [Big Buck Bunny](https://www.youtube.com/watch?v=aqz-KE-bpKQ) and [Caminandes 3: Llamigos](https://www.youtube.com/watch?v=SkVqJ1SGeL0) by the Blender Foundation, [CC BY](https://creativecommons.org/licenses/by/3.0/). They are real recordings of a clean Omarchy; only the suggested videos on the page were swapped for other Blender films, and the key presses and captions drawn on top.

[MIT](LICENSE)
