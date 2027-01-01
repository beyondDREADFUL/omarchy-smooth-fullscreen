# Smooth Fullscreen

YouTube and Twitch videos grow to fullscreen and shrink back in one movement, the way Safari does it on a Mac. The video keeps playing all the way. For [Omarchy](https://omarchy.org), in Chromium-based browsers, Zen and Firefox.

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

You need Omarchy with its Quickshell desktop, and a Chromium-based browser (Chromium, Chrome, Helium, Brave, Edge or Vivaldi), Zen or Firefox. It uses `python`, `jq` and `hyprctl`, which Omarchy already has.

**1. Add the plugin.**

```sh
omarchy plugin add https://github.com/beyondDREADFUL/omarchy-smooth-fullscreen.git --enable
```

**2. Add the browser extension.**

*Chromium-based browsers:* open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose this folder (in the file picker, press Ctrl+L and paste it):

```
~/.config/omarchy/plugins/io.github.beyonddreadful.smooth-fullscreen/browser/extension
```

*Zen and Firefox:* download `smooth-fullscreen-firefox.xpi` from the [latest release](https://github.com/beyondDREADFUL/omarchy-smooth-fullscreen/releases/latest) and open it in the browser. Mozilla has signed it, so there is nothing to turn off. It needs version 140 or newer.

**3. Reload your YouTube and Twitch tabs**, then press <kbd>F</kbd>.

### Speed

It moves at a normal speed. To make it calmer or faster:

```sh
omarchy-shell smooth-fullscreen speed calm
```

`calm`, `normal` or `fast`. It is saved as `"speed"` on the plugin's own line in `~/.config/omarchy/shell.json`.

### Update

```sh
omarchy plugin update io.github.beyonddreadful.smooth-fullscreen --yes
omarchy restart shell
hyprctl reload
```

Then press the reload arrow on the extension's card in `chrome://extensions`, and reload your tabs. Zen and Firefox fetch a new version of the extension by themselves, usually within a day.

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
3. **The plugin draws that live picture moving**, above everything, for 0.3 seconds, or as you set it. Underneath, the browser and the website switch to their new size, out of sight.
4. **The cover goes**, and the real video is already in the same place.

One screen capture in Quickshell delivers only every other frame, so three take turns. That gives the full 60 frames a second.

## Good to know

- It works on youtube.com and twitch.tv only, not on their players inside other websites.
- In Zen and Firefox, `Escape` leaves fullscreen with the same animation. The extension asks for `keyboardLock: "browser"` (Gecko 151+) so the page receives the key and can animate it. Holding `Escape` for 1.5 seconds remains the browser's forced exit; on older versions `Escape` leaves directly. If you have turned on `privacy.resistFingerprinting`, videos go to fullscreen the plain way.
- In "Tiled full screen" (Super+Ctrl+F) the window stays in its tile, so the video switches inside it at once, without the movement.
- Some videos go to fullscreen the plain way: a Twitch channel that is offline, a video that is almost all scrolled out of the window or too large for it, or one that moved to another screen since it went in. So does everything if you have "reduce motion" on.
- The picture runs about 0.07 seconds behind while it moves. In Chromium-based browsers it catches up little by little after landing. In Zen and Firefox, when a partly scrolled video goes back to its page, and on a computer that is too busy for that, the video skips that much once.
- A video that is partly scrolled out of the window starts to move about 0.1 seconds later than others.
- On Twitch, the player's buttons can linger for a moment on the way in.
- Tested on one laptop with Intel graphics and an external screen, both at 60 Hz, in Helium, Chromium and Chrome, and in Zen 1.28b and Firefox 162 on a test desktop. Reports from other hardware and browsers are welcome.

**Privacy.** The extension runs only on those two sites and sends nothing to the internet. The plugin films only the window of the browser that asked, only while that window and that tab are in front, only after you pressed something in it, and the film goes nowhere but the screen. For the moment after landing the extension keeps the last few pictures of the video in the page's own memory, and then lets them go. It tells your own desktop where the video is on the screen, through a local socket.

**What it changes.** When the shell starts, [`setup`](setup) writes one small file for each of those browsers that you have, `NativeMessagingHosts/smooth_fullscreen.json` for Chromium-based browsers and `~/.mozilla/native-messaging-hosts/smooth_fullscreen.json` for Zen and Firefox, so the extension can reach the desktop. A link, or a file of that name that belongs to something else, is left alone. It also tells the running Hyprland to show the plugin's cover without a fade, and to skip the window animation of the one window being moved, while it moves. Your Hyprland files are not touched.

**Tests.** `python3 -I test/test.py` checks the message limits, `setup` and which page is heard. It needs `node`, and touches nothing outside a temporary folder.

`test/desktop/run.sh` films the movement in a real browser, on a hidden desktop.

`browser/check-firefox smooth-fullscreen-firefox.xpi` shows that the signed add-on is made from the source in this folder, file by file.

## Credits

Zen support is by [cjung875](https://github.com/cjung875).

The recordings show [Big Buck Bunny](https://www.youtube.com/watch?v=aqz-KE-bpKQ) and [Caminandes 3: Llamigos](https://www.youtube.com/watch?v=SkVqJ1SGeL0) by the Blender Foundation, [CC BY](https://creativecommons.org/licenses/by/3.0/). They are real recordings of a clean Omarchy; only the suggested videos on the page were swapped for other Blender films, and the key presses and captions drawn on top.

[MIT](LICENSE)
