#!/bin/bash
# Runs every test that drives the real app, each on a hidden screen of its own with its own sound, one at a time on a small computer: ci/apps.sh outdir [name:seconds ...]
# Needs xvfb, openbox, pipewire, wireplumber, pulseaudio-utils, imagemagick, xdotool and Chrome.
export R=$(mkdir -p "${1:?where the results go}"; cd "$1"; pwd); shift; cd "$(dirname "$0")/../pc" || exit 1
[ $# = 0 ] && set -- about:60 agent:60 ahead:60 better:60 crystal:60 far:90 history-delete:60 join:60 links:80 live:90 mute:60 own:90 progress:60 safety:90 seek:60 seen:90 self:90 services:60 skills:90 startup:60 tasks:90 usage:60
npx electron --version >/dev/null 2>&1 # fetches it now, so that no two tests do it at once
export EXT=/tmp/krys-ext; [ -d $EXT/node_modules ] || npm i --silent --prefix $EXT @modelcontextprotocol/server-filesystem @modelcontextprotocol/sdk >/dev/null 2>&1
one() { n=${1%%:*}; O=$R/test-$n; H=$(mktemp -d); mkdir -p $O $H/run; chmod 700 $H/run; A=$O; [ $n = links ] && A="$O $EXT"
  cat > $H/go.sh <<G
openbox >/dev/null 2>&1 & pipewire >/dev/null 2>&1 & sleep .4; wireplumber >/dev/null 2>&1 & pipewire-pulse >/dev/null 2>&1 & sleep 1.5
pactl load-module module-null-sink sink_name=quiet >/dev/null 2>&1; pactl set-default-sink quiet >/dev/null 2>&1
CHROME=\${CHROME:-/usr/bin/google-chrome} timeout ${1##*:} node test/$n.js $A; echo "EXIT \$?"; kill \$(jobs -p) 2>/dev/null
G
  env -u WAYLAND_DISPLAY -u DISPLAY -u DBUS_SESSION_BUS_ADDRESS -u APPIMAGE -u PULSE_SERVER XDG_SESSION_TYPE=x11 XDG_RUNTIME_DIR=$H/run XDG_CONFIG_HOME=$H/c XDG_DATA_HOME=$H/d XDG_STATE_HOME=$H/s xvfb-run -a -s "-screen 0 1280x860x24" dbus-run-session bash $H/go.sh > $R/$n.txt 2>&1
  echo "$n: $(grep -c '^PASS' $R/$n.txt) pass, $(grep -c '^FAIL' $R/$n.txt) fail, $(grep '^EXIT' $R/$n.txt)" | tee -a $R/apps.txt; }
export -f one; : > $R/apps.txt; printf '%s\n' "$@" | xargs -P $(( $(nproc) > 16 ? 3 : 1 )) -I{} bash -c 'one {}'
bad=$(grep -vc 'fail, EXIT 0$' $R/apps.txt); [ "$bad" = 0 ] && [ "$(wc -l < $R/apps.txt)" = $# ] || { echo "APP TESTS FAILED"; grep -h '^FAIL\|^CRASH' $R/*.txt | cut -c1-300; exit 1; }
