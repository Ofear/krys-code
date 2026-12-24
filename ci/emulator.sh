#!/bin/bash
adb root; sleep 3; adb wait-for-device; F=ci/phone.js; [ -f ci/only-teach ] && F=ci/teach.js
timeout 1300 node $F "results/api$1" android/app/build/outputs/apk/debug/app-debug.apk; echo $? > "results/api$1/exit"; exit $(cat "results/api$1/exit")
