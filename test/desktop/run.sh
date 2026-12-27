#!/bin/bash
# Films the movement in a real browser, on a hidden desktop of its own: nothing is seen or touched on yours.
#   test/desktop/run.sh <chromium|firefox|zen> <the browser's program> [folder for the films]
#   PACKAGE=/full/path/to.zip   that extension, not one packed now (Firefox and Zen)
#   SIGNED=1   installed for good, as a user does: the browser refuses it without Mozilla's signature
#   ONLY=in-key,out-esc   only these cases        URL=https://www.twitch.tv/...   a live channel instead of YouTube
#   SCALE=1.333333   the scale of its screen        WIDE=1   the browser alone, not beside another window
#   GAPS=230,700+230   instead of the cases: f, then f again after so many ms, and again
# Look at the .png of each case, not only at "ok". Leave the computer alone meanwhile: a busy one drops frames.
# Needs Omarchy's Hyprland and quickshell, and node, python, ffmpeg, foot, grim, wtype, cc and wayland-scanner.
set -e
[[ $# -ge 2 ]] || { sed -n '2,11p' "$0"; exit 2; }
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export KIND=$1 BROWSER=$(readlink -f "$2") PLUGIN=${here%/test/desktop} OUT=$(realpath -m "${3:-/tmp/smooth-fullscreen-films}")
mkdir -p "$OUT"
[[ $KIND == chromium || -n $PACKAGE ]] || { "$PLUGIN/browser/pack-firefox" "$OUT/extension.zip"; export PACKAGE=$OUT/extension.zip; }
mkdir -p "$OUT/home/.config/$([[ $KIND == chromium ]] && echo chromium || echo zen)"
[[ -f $OUT/clip.webm ]] || ffmpeg -v error -f lavfi -i "testsrc2=s=1280x720:r=60:d=20,format=yuv420p" -c:v libvpx-vp9 -deadline realtime -cpu-used 8 -b:v 400k -g 60 "$OUT/clip.webm"
if [[ ! -x $OUT/cap ]]; then
  wayland-scanner client-header "$here/wlr-screencopy-unstable-v1.xml" "$OUT/sc.h"
  wayland-scanner private-code "$here/wlr-screencopy-unstable-v1.xml" "$OUT/sc.c"
  cc -O2 -w -I"$OUT" -o "$OUT/cap" "$here/cap.c" "$OUT/sc.c" -lwayland-client
fi

set +e
outer=$XDG_RUNTIME_DIR run=$(mktemp -d "$XDG_RUNTIME_DIR/sfXXXX") # short: a socket's path has room for 107 letters
# Hyprland ends the session of whoever is logged in when it closes: these two do nothing in here.
mkdir -p "$OUT/bin"
for command in systemctl dbus-update-activation-environment; do ln -sfn /usr/bin/true "$OUT/bin/$command"; done
cat >"$OUT/desktop.sh" <<END
#!/bin/bash
export PATH=$OUT/bin:\$PATH HOME=$OUT/home XDG_RUNTIME_DIR=$run WAYLAND_DISPLAY=$outer/$WAYLAND_DISPLAY SCALE=${SCALE:-1} HYPRLAND_NO_SD_VARS=1 HYPRLAND_NO_SD_NOTIFY=1 HYPRLAND_NO_SD_TARGET=1
unset HYPRLAND_INSTANCE_SIGNATURE DISPLAY DBUS_SESSION_BUS_ADDRESS XDG_CONFIG_HOME XDG_STATE_HOME XDG_CACHE_HOME XDG_DATA_HOME
echo \$\$ >$run/pid
exec Hyprland --config $here/hyprland.lua >$OUT/hyprland.log 2>&1
END
chmod +x "$OUT/desktop.sh"
# At once and by its own number, never by Hyprland's own way out: that has ended the real session.
finish() { kill $(jobs -p) 2>/dev/null || true; [[ -f $run/pid ]] && kill -KILL "$(<"$run/pid")" 2>/dev/null; sleep 1; rm -rf "$run"; }
trap finish EXIT
hyprctl eval "hl.exec_cmd('$OUT/desktop.sh', { workspace = 'special:smooth-test silent' })" >/dev/null
for _ in {1..80}; do signature=$(ls "$run/hypr" 2>/dev/null | head -1); [[ -n $signature && -S $run/hypr/$signature/.socket.sock ]] && break; sleep .1; done
[[ -n $signature ]] || { echo "the hidden desktop did not start: $OUT/hyprland.log"; exit 1; }
sleep 1

export HOME=$OUT/home XDG_RUNTIME_DIR=$run HYPRLAND_INSTANCE_SIGNATURE=$signature WAYLAND_DISPLAY=wayland-1 PULSE_SERVER=unix:$outer/pulse/native
export MOZ_REMOTE_ALLOW_SYSTEM_ACCESS=1 MOZ_ENABLE_WAYLAND=1 QS_NO_RELOAD_POPUP=1 QS_DISABLE_FILE_WATCHER=1 QS_DISABLE_CRASH_HANDLER=1 QT_NO_XDG_DESKTOP_PORTAL=1 QT_QPA_PLATFORMTHEME= SMOOTH_FULLSCREEN_LOG=1
unset DISPLAY DBUS_SESSION_BUS_ADDRESS XDG_CONFIG_HOME XDG_STATE_HOME XDG_CACHE_HOME XDG_DATA_HOME CHROME_DESKTOP
hyprctl output create headless T1 >/dev/null; sleep .4
hyprctl eval 'hl.monitor({ output = "WAYLAND-1", disabled = true })' >/dev/null; sleep .3
quickshell -n -p "$here/shell" >"$OUT/shell.log" 2>&1 & sleep 1.5
[[ -n $WIDE ]] || foot sh -c 'cat /etc/os-release; sleep 999' >/dev/null 2>&1 & sleep .5
timeout -k 2 "${MAX:-150}" dbus-run-session node "$here/movement.mjs" 2> >(grep -vE "dbus-daemon|portal|LOG\\]|ERR\\]|bus|^$" >&2)
