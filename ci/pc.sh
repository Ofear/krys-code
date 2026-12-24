#!/bin/bash
# Builds the PC app for this system, then installs it, checks it and updates it for real.
set -o pipefail; R=$PWD/results; mkdir -p "$R"; bash ci/deskdive.sh 2>&1 | tail -12 | tee "$R/deskdive.txt" || exit 1
[ -n "$KRYS_GOOGLE" ] && node -e 'const j = JSON.parse(process.env.KRYS_GOOGLE), i = j.installed || j; if (!i.client_id && !i.client) process.exit(1); require("fs").writeFileSync("pc/src/google.json", JSON.stringify({ client: i.client_id || i.client, secret: i.client_secret || i.secret }))'
cd pc; npm ci 2>&1 | tail -3; node --test --test-force-exit test/unit.test.js test/sync.test.js test/more.test.js test/reach.test.js test/self.test.js > "$R/unit.txt" 2>&1; grep -E "^# (pass|fail)|^. (pass|fail)" "$R/unit.txt"
if [ "$OS" = Windows_NT ]; then T=--win; else T="--linux ${PC_TARGETS:-}"; fi
npx electron-builder $T --x64 --publish never > "$R/build.txt" 2>&1 || { tail -30 "$R/build.txt"; exit 1; }
npx electron-builder $T --x64 --publish never -c.extraMetadata.version=99.0.0 -c.directories.output=next >> "$R/build.txt" 2>&1 || exit 1
ls -la dist next | grep -iE "krys|yml" | tee "$R/files.txt"
if [ "$OS" = Windows_NT ]; then timeout 400 node ../ci/probe.js "$R" bin/win/deskdive.exe; node ../ci/pc.js "$R"; else sudo apt-get install -y openbox imagemagick libfuse2t64 >/dev/null 2>&1; xvfb-run -a -s "-screen 0 1280x860x24" dbus-run-session bash -c "openbox & sleep 1; node ../ci/pc.js '$R'"; fi
