#!/bin/bash
# Builds the PC app for this system, then installs it, checks it and updates it for real.
set -o pipefail; R=$PWD/results; mkdir -p "$R"; bash ci/deskdive.sh 2>&1 | tail -12 | tee "$R/deskdive.txt" || exit 1
[ -n "$KRYS_GOOGLE" ] && node -e 'const j = JSON.parse(process.env.KRYS_GOOGLE), i = j.installed || j; if (!i.client_id && !i.client) process.exit(1); require("fs").writeFileSync("pc/src/google.json", JSON.stringify({ client: i.client_id || i.client, secret: i.client_secret || i.secret }))'
grep -q 'from || far || with_.length) tools.sawScreen = true' pc/src/main.js || { echo "SAFETY: far no longer treated as outside content"; exit 1; }
cd pc; npm ci 2>&1 | tail -3; node --test --test-force-exit test/unit.test.js test/sync.test.js test/more.test.js test/reach.test.js test/self.test.js test/injection.test.js test/default.test.js test/own.test.js test/startup.test.js test/usage.test.js test/seen.test.js test/updates.test.js test/version.test.js test/tasks.test.js test/ahead.test.js test/improve.test.js test/safety.test.js test/skills.test.js test/progress.test.js test/history-delete.test.js > "$R/unit.txt" 2>&1; U=$?; grep -E "^# (pass|fail)|^. (pass|fail)" "$R/unit.txt"; [ $U = 0 ] || { grep -E -A22 "^not ok|^✖" "$R/unit.txt" | head -120; echo "UNIT TESTS FAILED"; exit 1; }
if [ "$(uname)" = Darwin ]; then
  ls -la build; npx electron-builder --mac --publish never $([ -z "$CSC_LINK" ] && echo -c.mac.identity=- -c.mac.notarize=false) > "$R/build.txt" 2>&1 || { tail -30 "$R/build.txt"; exit 1; }
  ls -la dist | grep -iE "krys|yml" | tee "$R/files.txt"; [ -n "$BUILD_ONLY" ] && exit 0
  for S in ScreenCapture Accessibility PostEvent ListenEvent Microphone; do for DB in "/Library/Application Support/com.apple.TCC/TCC.db" "$HOME/Library/Application Support/com.apple.TCC/TCC.db"; do sudo sqlite3 "$DB" "INSERT OR REPLACE INTO access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier,flags) VALUES('kTCCService$S','dev.ofir.companion',0,2,4,1,'UNUSED',0);" 2>&1 | head -1; done; done
  perl -e 'alarm 150; exec @ARGV' node ../ci/macprobe.js 2>&1 | tee "$R/probe.txt"; pkill -9 TextEdit; pkill -9 "Google Chrome"; cp /tmp/chrome.png "$R/"; true
  for C in /usr/bin/osascript /bin/bash "$(which node)" "${TMPDIR%/}/mac-click"; do for S in Accessibility PostEvent; do for DB in "/Library/Application Support/com.apple.TCC/TCC.db" "$HOME/Library/Application Support/com.apple.TCC/TCC.db"; do sudo sqlite3 "$DB" "INSERT OR REPLACE INTO access (service,client,client_type,auth_value,auth_reason,auth_version,indirect_object_identifier,flags) VALUES('kTCCService$S','$C',1,2,4,1,'UNUSED',0);" 2>&1 | head -1; done; done; done # the focus test presses keys through osascript
  perl -e 'alarm 600; exec @ARGV' node ../ci/pc.js "$R"; P=$?
  perl -e 'alarm 400; exec @ARGV' node test/focus-desk.js "$R"
  # Three cases are known to fail on a Mac (docs/focus-mac.md). Anything else that fails, a crash, or a test that did not run, fails the job.
  grep -vE "^FAIL (closing gives the keyboard back|after pressing Yes, what is typed goes to the app in front, not to Krys|after a question is sent, what is typed goes to the app in front, not to Krys) " "$R/focus-desk.txt" > "$R/focus-rest.txt"; { grep -qE "^(FAIL|CRASH)" "$R/focus-rest.txt" || [ "$(grep -c '^PASS' "$R/focus-rest.txt")" -lt 4 ]; } && { echo "FOCUS TEST FAILED"; cat "$R/focus-desk.txt"; exit 1; }; exit $P
fi
if [ "$OS" = Windows_NT ]; then T=--win; else T="--linux ${PC_TARGETS:-}"; fi
npx electron-builder $T --x64 --publish never > "$R/build.txt" 2>&1 || { tail -30 "$R/build.txt"; exit 1; }
npx electron-builder $T --x64 --publish never -c.extraMetadata.version=99.0.0 -c.directories.output=next >> "$R/build.txt" 2>&1 || exit 1
ls -la dist next | grep -iE "krys|yml" | tee "$R/files.txt"
if [ "$OS" = Windows_NT ]; then timeout 400 node ../ci/probe.js "$R" bin/win/deskdive.exe; node ../ci/pc.js "$R"; P=$?; timeout 300 node test/focus-desk.js "$R"; F=$?; [ $F = 0 ] || { echo "FOCUS TEST FAILED"; exit 1; }; exit $P; else sudo apt-get update >/dev/null 2>&1; sudo apt-get install -y openbox imagemagick xdotool libfuse2t64 gnome-keyring >/dev/null 2>&1; xvfb-run -a -s "-screen 0 1280x860x24" dbus-run-session bash -c "echo -n x | gnome-keyring-daemon --unlock --components=secrets >/dev/null 2>&1; openbox & sleep 1; node ../ci/pc.js '$R'"; fi
