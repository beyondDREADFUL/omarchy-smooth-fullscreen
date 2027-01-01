#!/bin/bash
# Films the movement in a real browser, on a hidden desktop of its own: nothing is seen or touched on yours.
#   test/desktop/run.sh <chromium|firefox|zen> <the browser's program> [folder for the films]
#   PACKAGE=/full/path/to.zip   that extension, not one packed now (Firefox and Zen)
#   SIGNED=1   installed for good, as a user does: the browser refuses it without Mozilla's signature
#   ONLY=in-key,out-esc   only these cases        URL=https://www.twitch.tv/...   a live channel instead of YouTube
#   SCALE=1.333333   the scale of its screen        WIDE=1   the browser alone, not beside another window
#   MASKED=1   Firefox and Zen: the browser hides the size of the screen from websites
#   ZOOM=1.25   Chromium: the page zoomed in            STEPS=1   a clip that shows how far behind the picture runs
#   SPEED=calm   or fast: the setting
#   REAL=1   YouTube's own video, if it sends one
#   STILL=1   a clip that stands still: shows a change of colour or sharpness
#   SCROLL=200   the page scrolled, the video partly out of sight; -500: the video so far down
#   SCRIPT=tiled.mjs WIDE=1   instead of the cases: a window that stays in its tile (Omarchy's "Tiled full screen")
#   GAPS=230,700+230   instead of the cases: f, then f again after so many ms, and again
# Look at the .png of each case, not only at "ok". Leave the computer alone meanwhile: a busy one drops frames.
# Needs Omarchy's Hyprland and quickshell, and node, python, ffmpeg, foot, grim, wtype, ss, cc and wayland-scanner.
set -e
[[ $# -ge 2 ]] || { sed -n '2,18p' "$0"; exit 2; }
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
# Everything that is run or trusted is made anew in WORK, which only this user can enter. OUT gets the films and logs, and nothing is ever run from it.
WORK=$(mktemp -d "${TMPDIR:-/tmp}/smooth-fullscreen-work.XXXXXXXX")
trap 'rm -rf "$WORK"' EXIT
OUT=${3:-$(mktemp -d "${TMPDIR:-/tmp}/smooth-fullscreen-films.XXXXXXXX")}
mkdir -p "$OUT"
export KIND=$1 BROWSER=$(readlink -f "$2") PLUGIN=${here%/test/desktop} WORK OUT=$(realpath "$OUT")
echo "films and logs: $OUT"
[[ $KIND == chromium || -n $PACKAGE ]] || { "$PLUGIN/browser/pack-firefox" "$WORK/extension.zip"; export PACKAGE=$WORK/extension.zip; }
mkdir -p "$WORK/home/.config/omarchy"
printf '{"version": 1, "plugins": [{"id": "io.github.beyonddreadful.smooth-fullscreen", "speed": "%s"}]}\n' "${SPEED:-normal}" >"$WORK/home/.config/omarchy/shell.json"
mkdir -p "$WORK/home/.config/$([[ $KIND == chromium ]] && echo chromium || echo zen)"
if [[ -n $STILL ]]; then # one detailed picture for good: whatever changes in the film is our doing, see still.py
  ffmpeg -v error -f lavfi -i "testsrc2=s=1920x1080:r=60:d=1,format=yuv420p,trim=end_frame=1,loop=600:1:0" -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -crf 12 -b:v 0 "$WORK/clip.webm"
elif [[ -n $STEPS ]]; then # each picture a grey of its own, 30 of them, so that a film shows which one is seen: see steps.py
  ffmpeg -v error -f lavfi -i "color=black:s=64x36:r=60:d=20,format=yuv420p,geq=lum='16+7*mod(N,30)':cb=128:cr=128,scale=1920:1080" -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -crf 12 -b:v 0 -g 60 "$WORK/clip.webm"
else
  ffmpeg -v error -f lavfi -i "testsrc2=s=1280x720:r=60:d=20,format=yuv420p" -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -b:v 400k -g 60 "$WORK/clip.webm"
fi
wayland-scanner client-header "$here/wlr-screencopy-unstable-v1.xml" "$WORK/sc.h"
wayland-scanner private-code "$here/wlr-screencopy-unstable-v1.xml" "$WORK/sc.c"
cc -O2 -w -I"$WORK" -o "$WORK/cap" "$here/cap.c" "$WORK/sc.c" -lwayland-client

set +e
outer=$XDG_RUNTIME_DIR run=$(mktemp -d "$XDG_RUNTIME_DIR/sfXXXX") # short: a socket's path has room for 107 letters
# Hyprland ends the session of whoever is logged in when it closes: these two do nothing in here.
mkdir -p "$WORK/bin"
for command in systemctl dbus-update-activation-environment; do ln -sfn /usr/bin/true "$WORK/bin/$command"; done
cat >"$WORK/desktop.sh" <<END
#!/bin/bash
work=\$1 out=\$2 here=\$3
export PATH=\$work/bin:\$PATH HOME=\$work/home XDG_RUNTIME_DIR=$run WAYLAND_DISPLAY=$outer/$WAYLAND_DISPLAY SCALE=${SCALE:-1} HYPRLAND_NO_SD_VARS=1 HYPRLAND_NO_SD_NOTIFY=1 HYPRLAND_NO_SD_TARGET=1
unset HYPRLAND_INSTANCE_SIGNATURE DISPLAY DBUS_SESSION_BUS_ADDRESS NOTIFY_SOCKET XDG_CONFIG_HOME XDG_STATE_HOME XDG_CACHE_HOME XDG_DATA_HOME
echo \$\$ >$run/pid
exec Hyprland --config "\$here/hyprland.lua" >"\$out/hyprland.log" 2>&1
END
chmod +x "$WORK/desktop.sh"
# At once and by its own number, never by Hyprland's own way out: that has ended the real session.
finish() { kill $(jobs -p) 2>/dev/null || true; [[ -f $run/pid ]] && kill -KILL "$(<"$run/pid")" 2>/dev/null; sleep 1; rm -rf "$run" "$WORK" 2>/dev/null || { sleep 1; rm -rf "$run" "$WORK"; }; }
trap finish EXIT
# Quoted for the shell first and for Lua then: the folders may have any name.
command=$(printf '%q ' "$WORK/desktop.sh" "$WORK" "$OUT" "$here") command=${command//\\/\\\\} command=${command//\"/\\\"}
hyprctl eval "hl.exec_cmd(\"$command\", { workspace = 'special:smooth-test silent' })" >/dev/null
for _ in {1..80}; do signature=$(ls "$run/hypr" 2>/dev/null | head -1); [[ -n $signature && -S $run/hypr/$signature/.socket.sock ]] && break; sleep .1; done
[[ -n $signature ]] || { echo "the hidden desktop did not start: $OUT/hyprland.log"; exit 1; }
sleep 1

export HOME=$WORK/home XDG_RUNTIME_DIR=$run HYPRLAND_INSTANCE_SIGNATURE=$signature WAYLAND_DISPLAY=wayland-1 PULSE_SERVER=unix:$outer/pulse/native
export MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 MOZ_ENABLE_WAYLAND=1 QS_NO_RELOAD_POPUP=1 QS_DISABLE_FILE_WATCHER=1 QS_DISABLE_CRASH_HANDLER=1 QT_NO_XDG_DESKTOP_PORTAL=1 QT_QPA_PLATFORMTHEME= SMOOTH_FULLSCREEN_LOG=1
# With NOTIFY_SOCKET left, a session bus that closes tells systemd that the real desktop is stopping.
unset DISPLAY DBUS_SESSION_BUS_ADDRESS NOTIFY_SOCKET XDG_CONFIG_HOME XDG_STATE_HOME XDG_CACHE_HOME XDG_DATA_HOME CHROME_DESKTOP
hyprctl output create headless T1 >/dev/null; sleep .4
hyprctl eval 'hl.monitor({ output = "WAYLAND-1", disabled = true })' >/dev/null; sleep .3
quickshell -n -p "$here/shell" >"$OUT/shell.log" 2>&1 & sleep 1.5
[[ -n $WIDE ]] || foot sh -c 'cat /etc/os-release; sleep 999' >/dev/null 2>&1 & sleep .5
timeout -k 2 "${MAX:-150}" dbus-run-session node "$here/${SCRIPT:-movement.mjs}" 2> >(grep -vE "dbus-daemon|portal|LOG\\]|ERR\\]|bus|^$" >&2)
