#!/usr/bin/env bash
# Installs the APK, opens it and checks that the welcome screen appears.
set -u
pkg=com.adarshkulkarni.memoryassistant
mkdir -p shots
fail() { echo "::error title=Android app::$1"; exit 1; }

adb install -r "$1" || fail "The APK did not install."
# Skip Chrome's own first-run screens, which are not part of the app.
adb shell "echo 'chrome --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb logcat -c
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null || fail "The app did not open."

text=''
for i in $(seq 1 16); do # the free site can take a minute to wake up
  sleep 10
  adb exec-out screencap -p > "shots/open-$i.png"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  text=$(adb shell cat /sdcard/ui.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | cut -d'"' -f2 | sort -u | tr '\n' '|' | head -c 1200)
  if echo "$text" | grep -qi 'I am a caregiver'; then
    echo "::notice title=Android app::Installed, opened and showed the welcome screen after about $((i * 10)) seconds."
    exit 0
  fi
done
crash=$(adb logcat -d -s AndroidRuntime:E | tail -5 | tr '\n' '|' | head -c 800)
fail "The welcome screen did not appear. On screen: $text  Crash log: $crash"
