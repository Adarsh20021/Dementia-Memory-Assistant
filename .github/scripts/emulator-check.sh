#!/usr/bin/env bash
# Installs the APK, opens it and checks that the welcome screen appears.
set -u
pkg=com.adarshkulkarni.memoryassistant
mkdir -p shots
fail() { echo "::error title=Android app::$1"; exit 1; }

# A fresh emulator is slow for a while; its own "not responding" pop-ups are not about our app.
adb shell settings put global hide_error_dialogs 1
adb shell settings put secure show_first_crash_dialog 0
# Wake the free site first (it sleeps when nobody uses it).
for i in $(seq 1 10); do
  code=$(curl -s -o /dev/null -m 60 -w '%{http_code}' "$SITE")
  echo "Site answered $code"
  [ "$code" = 200 ] && break
  sleep 20
done
sleep 30

adb install -r "$1" || fail "The APK did not install."
# Skip Chrome's own first-run screens, which are not part of the app.
adb shell "echo 'chrome --disable-fre --no-first-run --no-default-browser-check' > /data/local/tmp/chrome-command-line"
adb shell am set-debug-app --persistent com.android.chrome
adb logcat -c
start_app() { adb shell am start -W -n "$pkg/$pkg.LauncherActivity"; }
start_app | grep -q 'Status: ok' || start_app | grep -q 'Status: ok' || fail "The app did not open."
chrome=$(adb shell dumpsys package com.android.chrome | grep -m1 versionName | tr -d ' \r')

text=''
for i in $(seq 1 18); do # the free site can take a minute to wake up
  sleep 10
  adb exec-out screencap -p > "shots/open-$i.png"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  text=$(adb shell cat /sdcard/ui.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | cut -d'"' -f2 | sort -u | tr '\n' '|' | head -c 1200)
  if echo "$text" | grep -q 'Too Many Requests'; then
    # Render's own answer while the free site is waking up. Close, wait, open again, like a person would.
    adb shell am force-stop com.android.chrome
    sleep 45
    start_app >/dev/null
    continue
  fi
  if echo "$text" | grep -q "isn't responding"; then
    adb shell input keyevent KEYCODE_BACK
    adb shell input keyevent KEYCODE_HOME
    start_app >/dev/null
    continue
  fi
  if echo "$text" | grep -qi 'I am a caregiver'; then
    echo "::notice title=Android app::Installed, opened and showed the welcome screen after about $((i * 10)) seconds."
    exit 0
  fi
done
crash=$(adb logcat -d -s AndroidRuntime:E | tail -5 | tr '\n' '|' | head -c 800)
fail "The welcome screen did not appear. Site answered: $code. Browser: $chrome. In front: $(adb shell dumpsys activity activities | grep -m1 -oE "topResumedActivity.*" | head -c 160). On screen: $text  Crash log: $crash"
