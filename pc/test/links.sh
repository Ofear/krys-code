#!/bin/bash
# bash test/links.sh outdir folder-with-the-official-packages
cd "$(dirname "$0")/.."; mkdir -p $1; O=$1 X=$2 xvfb-run -a -s "-screen 0 1280x860x24" dbus-run-session bash -c 'openbox 2>/dev/null & sleep 1; picom --backend xrender >/dev/null 2>&1 & timeout 170 node test/links.js $O $X' 2>&1 | grep -E "^(PASS|FAIL|CRASH|all|[0-9]+ failed|  (err|page))"
