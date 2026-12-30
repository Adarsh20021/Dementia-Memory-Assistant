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
trail=''
for i in $(seq 1 20); do
  sleep 12
  adb exec-out screencap -p > "shots/open-$i.png"
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
  text=$(adb shell cat /sdcard/ui.xml 2>/dev/null | grep -oE '(text|content-desc)="[^"]+"' | cut -d'"' -f2 | sort -u | tr '\n' '|' | head -c 900)
  front=$(adb shell dumpsys activity activities | grep -m1 -oE 'topResumedActivity.*' | grep -oE 'u0 [^ ]+' | cut -c4-90)
  if echo "$text" | grep -qi 'I am a caregiver'; then
    echo "::notice title=Android app::Installed, opened and showed the welcome screen. Steps: $trail welcome."
    # Full screen: Chrome's address bar must not be there.
    for t in 1 2 3; do
      adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
      bar=$(adb shell cat /sdcard/ui.xml | grep -oE 'com.android.chrome:id/(url_bar|title_url_container|close_button)|text="[^"]*onrender.com[^"]*"' | sort -u | tr '\n' ' ')
      [ -z "$bar" ] && break
      adb shell am force-stop "$pkg"; sleep 5; start_app >/dev/null; sleep 20
    done
    adb exec-out screencap -p > shots/full-screen.png
    [ -z "$bar" ] || fail "Opened with Chrome's bar showing: $bar Browser: $chrome"
    echo "::notice title=Android app::Full screen, no Chrome address bar. Browser: $chrome"
    # Lock and unlock, leave and come back: the app must still be there.
    adb shell input keyevent KEYCODE_HOME; sleep 3; start_app >/dev/null; sleep 12
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    if adb shell cat /sdcard/ui.xml | grep -qi 'I am a caregiver'; then
      echo "::notice title=Android app::Still fine after leaving the app and opening it again."
      exit 0
    fi
    start_app >/dev/null; sleep 12
    adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1
    adb shell cat /sdcard/ui.xml | grep -qi 'I am a caregiver' && exit 0
    fail "The app opened, but not after leaving it and opening it again."
  fi
  if echo "$text" | grep -q 'Too Many Requests'; then
    trail="$trail 429,"
    adb shell am force-stop com.android.chrome
    adb shell am force-stop "$pkg"
    sleep 45
    start_app >/dev/null
  elif echo "$text" | grep -q "isn't responding"; then
    trail="$trail emulator-slow,"
    adb shell input keyevent KEYCODE_BACK
    adb shell am force-stop "$pkg"
    start_app >/dev/null
  elif echo "$front" | grep -qi launcher; then
    trail="$trail home-screen,"
    start_app >/dev/null
  else
    trail="$trail ${front##*/},"
  fi
done
crash=$(adb logcat -d -s AndroidRuntime:E | tail -5 | tr '\n' '|' | head -c 800)
fail "The welcome screen did not appear. Site answered: $code. Browser: $chrome. Steps: $trail On screen: $text  Crash log: $crash"
