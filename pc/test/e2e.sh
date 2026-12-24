#!/bin/bash
# needs: xvfb openbox picom xdotool imagemagick google-chrome.  bash test/e2e.sh outdir
cd "$(dirname "$0")/.."; export OUT=${1:-/tmp/e2e}; mkdir -p $OUT; cp test/target.html /tmp/target.html
xvfb-run -a -s "-screen 0 1280x800x24" dbus-run-session bash -c '
openbox 2>/dev/null & sleep 1; picom --backend xrender >/dev/null 2>&1 &
google-chrome --no-sandbox --password-store=basic --user-data-dir=$(mktemp -d) --no-first-run --window-position=0,0 --window-size=900,600 --app=file:///tmp/target.html >/dev/null 2>&1 &
sleep 5; timeout 100 node test/e2e.js $OUT' 2>&1 | grep -v "dbus-daemon\|Openbox-Message\|X connection"
