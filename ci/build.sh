#!/bin/bash
# Builds the phone app and runs the tests that need no phone.
set -o pipefail; mkdir -p results
J=android/app/src/main/java/dev/ofir/companion
grep -q 'Permits.grant(far.said())' $J/CompanionService.java && { echo "SAFETY: forwarded text can grant autonomy again"; exit 1; }
grep -q 'if (far != null) tools.fromAfar();' $J/CompanionService.java || { echo "SAFETY: device requests not marked as outside content"; exit 1; }
grep -q 'tools.standing = far == null;' $J/CompanionService.java && grep -q 'tools.words = far == null ? q : far.said();' $J/CompanionService.java && grep -q '"always_allow") && !standing' $J/PhoneTools.java || { echo "SAFETY: device requests can use standing permissions again"; exit 1; }
cd android; gradle --version | grep Gradle
gradle -q :app:assembleDebug :app:assembleRelease :app:desk 2>&1 | tail -60 | tee ../results/build.txt; [ ${PIPESTATUS[0]} = 0 ] || exit 1
cp app/build/outputs/apk/debug/app-debug.apk ../results/now.apk; gradle -q :app:assembleDebug -PverCode=1 2>&1 | tail -20; mv app/build/outputs/apk/debug/app-debug.apk ../old.apk; mv ../results/now.apk app/build/outputs/apk/debug/app-debug.apk # old.apk: the same app that believes it is an old version
cp app/build/outputs/apk/release/app-release-unsigned.apk ../results/krys-unsigned.apk; ls -la ../results/*.apk
D=$(ls app/build/desk/*.jar | tr '\n' ':'); mkdir -p /tmp/t; javac -nowarn -cp "$D" -sourcepath app/src/main/java -d /tmp/t test/ClientTest.java test/VoiceTest.java test/SelfTest.java 2>&1 | grep -E "error" && { echo "DESK TESTS DID NOT COMPILE"; exit 1; }; { java -cp "/tmp/t:$D" ClientTest; java -cp "/tmp/t:$D" dev.ofir.companion.VoiceTest; java -cp "/tmp/t:$D" dev.ofir.companion.SelfTest; } 2>&1 | grep -E "PASS|FAIL|Exception" | tee ../results/desk.txt
grep -qE "FAIL|Exception" ../results/desk.txt && { echo "DESK TESTS FAILED"; exit 1; }; [ "$(grep -c PASS ../results/desk.txt)" -ge 150 ] || { echo "DESK TESTS DID NOT RUN"; exit 1; }
(cd ../pc && npm ci --ignore-scripts >/dev/null 2>&1; node --test --test-force-exit test/signin.test.js) > ../results/signin.txt 2>&1; grep -q 'the phone signs in' ../results/signin.txt && ! grep -qE '^not ok|^✖|# SKIP|^﹣' ../results/signin.txt || { echo "PHONE SIGN-IN TEST FAILED"; tail -40 ../results/signin.txt; exit 1; }
