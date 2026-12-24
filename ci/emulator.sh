#!/bin/bash
adb root; sleep 3; adb wait-for-device; timeout 1300 node ci/phone.js "results/api$1" android/app/build/outputs/apk/debug/app-debug.apk; echo $? > "results/api$1/exit"; exit $(cat "results/api$1/exit")
