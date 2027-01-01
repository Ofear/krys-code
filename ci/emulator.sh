#!/bin/bash
adb root; sleep 3; adb wait-for-device; F=ci/phone.js; [ -f ci/only-teach ] && F=ci/teach.js
timeout 1650 node $F "results/api$1" android/app/build/outputs/apk/debug/app-debug.apk; R=$?; [ $R = 0 ] && [ -z "$(ls ci/only-teach 2>/dev/null)" ] && { timeout 600 node ci/phone-tasks.js "results/api$1/tasks" android/app/build/outputs/apk/debug/app-debug.apk; R=$?; [ $R = 0 ] && { timeout 300 node ci/phone-services.js "results/api$1/services" android/app/build/outputs/apk/debug/app-debug.apk; R=$?; }; }
echo $R > "results/api$1/exit"; exit $(cat "results/api$1/exit")
