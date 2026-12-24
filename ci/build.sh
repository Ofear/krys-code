#!/bin/bash
# Builds the phone app and runs the tests that need no phone.
set -o pipefail; mkdir -p results; cd android; gradle --version | grep Gradle
gradle -q :app:assembleDebug :app:assembleRelease :app:desk 2>&1 | tail -60 | tee ../results/build.txt; [ ${PIPESTATUS[0]} = 0 ] || exit 1
cp app/build/outputs/apk/release/app-release-unsigned.apk ../results/krys-unsigned.apk; ls -la ../results/*.apk
D=$(ls app/build/desk/*.jar | tr '\n' ':'); mkdir -p /tmp/t; javac -nowarn -cp "$D" -sourcepath app/src/main/java -d /tmp/t test/ClientTest.java test/VoiceTest.java test/SelfTest.java 2>&1 | grep -E "error" ; { java -cp "/tmp/t:$D" ClientTest; java -cp "/tmp/t:$D" dev.ofir.companion.VoiceTest; java -cp "/tmp/t:$D" dev.ofir.companion.SelfTest; } 2>&1 | grep -E "PASS|FAIL|Exception" | tee ../results/desk.txt; true
