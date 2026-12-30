#!/usr/bin/env bash
# Installs the APK on a phone WITHOUT Chrome and checks everything the app needs from Android.
set -u
pkg=com.adarshkulkarni.memoryassistant
here=$(dirname "$0")
mkdir -p shots
passed=''
shot() { adb exec-out screencap -p > "shots/$1.png"; }
ok() { passed="$passed $1;"; echo "PASS $1"; }
fail() {
  shot failed
  crash=$(adb logcat -d -s AndroidRuntime:E | tail -12 | tr '\n' '|' | head -c 1200)
  echo "::error title=Android app::$1 -- Passed before that:$passed Crash log: $crash"
  exit 1
}
ui() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb shell cat /sdcard/ui.xml 2>/dev/null; }
front() { adb shell dumpsys activity activities | grep -m1 -oE '(topResumedActivity|mResumedActivity).*'; }
connect() {
  for i in $(seq 1 30); do
    pid=$(adb shell pidof "$pkg" | tr -d '\r')
    if [ -n "$pid" ]; then
      adb forward tcp:9222 "localabstract:webview_devtools_remote_$pid" >/dev/null
      curl -sf http://127.0.0.1:9222/json | grep -q '"page"' && return 0
    fi
    sleep 3
  done
  return 1
}
js() { node "$here/inspect-app.mjs" "$1" 2>&1; }
# wait_js <expression that becomes true> <tries, 3 s each>
wait_js() { for i in $(seq 1 "$2"); do [ "$(js "$1")" = true ] && return 0; sleep 3; done; return 1; }
start_app() { adb shell am start -W -n "$pkg/.MainActivity" | grep -q 'Status: ok'; }

adb shell settings put global hide_error_dialogs 1
adb shell pm disable-user --user 0 com.android.chrome >/dev/null 2>&1
adb shell pm list packages -e | grep -q com.android.chrome && fail "Could not switch Chrome off for this test."
# Wake the free server first (it sleeps when nobody uses it).
for i in $(seq 1 10); do curl -sf -m 60 "${SITE}api/health" && break; sleep 20; done
sleep 20

adb install -r "$1" || fail "The APK did not install."
adb logcat -c
start_app || start_app || fail "The app did not open."
connect || fail "The app window did not start. In front: $(front)"
wait_js 'document.body.innerText.includes("I am a caregiver")' 40 || fail "No welcome screen. It shows: $(js 'document.body.innerText.slice(0,300)')"
shot welcome
front | grep -q "$pkg" || fail "Another app is in front: $(front)"
ok "opens in its own window with Chrome switched off"

[ "$(js 'fetch("/api/health").then(r=>r.json()).then(j=>j.status==="ok")')" = true ] || fail "The app cannot reach the server."
[ "$(js 'fetch("/api/auth/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:"nobody@example.com",password:"not-a-real-one"})}).then(r=>r.status===401||r.status===429)')" = true ] || fail "Sending data to the server does not work."
ok "talks to the server"

# Camera and microphone: Android must ask, and the answer must reach the app.
js 'window.__cam="wait";navigator.mediaDevices.getUserMedia({video:true}).then(s=>{window.__cam="ok "+s.getVideoTracks()[0].readyState;s.getTracks().forEach(t=>t.stop())}).catch(e=>window.__cam=e.name+" "+e.message);1' >/dev/null
allow() {
  for i in $(seq 1 10); do
    sleep 3
    b=$(ui | grep -oE '<node[^>]*(permission_allow_foreground_only_button|text="While using the app")[^>]*>' | head -1 | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | tr '\n' ' ')
    if [ -n "$b" ]; then set -- $b; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); return 0; fi
  done
  return 1
}
allow || fail "Android did not ask for the camera. Result: $(js 'window.__cam')"
wait_js 'window.__cam.startsWith("ok")' 10 || fail "The camera does not work: $(js 'window.__cam')"
ok "camera permission and camera"
js 'window.__mic="wait";navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{const r=new MediaRecorder(s);r.ondataavailable=e=>{window.__mic="ok "+e.data.size;s.getTracks().forEach(t=>t.stop())};r.start();setTimeout(()=>r.stop(),1500)}).catch(e=>window.__mic=e.name+" "+e.message);1' >/dev/null
allow || fail "Android did not ask for the microphone. Result: $(js 'window.__mic')"
if wait_js 'window.__mic.startsWith("ok")' 10; then
  ok "microphone permission and recording"
elif js 'window.__mic' | grep -qE 'NotReadable|NotFound'; then
  ok "microphone permission"
  echo "::notice title=Android app::This virtual phone has no working microphone, so recording was not tested."
else
  fail "The microphone does not work: $(js 'window.__mic')"
fi

# The phone's own voice (this emulator may come without one).
if [ "$(js 'AndroidApp.canSpeak()')" = true ]; then
  js 'AndroidApp.speak("This is Priya, your daughter.","en-IN",0.9);1' >/dev/null
  spoke=$(js 'AndroidApp.isSpeaking()')
  wait_js '!AndroidApp.isSpeaking()' 15 || fail "The voice never finished."
  ok "voice (started: $spoke)"
else
  echo "::notice title=Android app::This virtual phone has no voice engine, so the voice was not tested."
fi

# Leave, come back, press Back.
adb shell input keyevent KEYCODE_HOME; sleep 2; start_app; sleep 3
front | grep -q "$pkg" || fail "The app did not come back after leaving it."
js 'document.querySelector("a[href=\"/login\"]").click();1' >/dev/null; sleep 2
[ "$(js 'location.pathname')" = /login ] || fail "The sign-in screen did not open."
shot sign-in
adb shell input keyevent KEYCODE_BACK; sleep 2
[ "$(js 'location.pathname')" = / ] || fail "The Back button did not go back."
ok "leaving, coming back and the Back button"

# No internet: the screens still open and explain the problem; then it recovers by itself.
adb shell am force-stop "$pkg"; adb shell svc wifi disable; adb shell svc data disable; sleep 6
start_app; connect || fail "The app does not start without internet."
wait_js 'document.body.innerText.includes("connect right now")' 15 || fail "No clear message without internet. It shows: $(js 'document.body.innerText.slice(0,200)')"
shot no-internet
adb shell svc wifi enable; adb shell svc data enable
wait_js 'document.body.innerText.includes("I am a caregiver")' 40 || fail "The app did not recover when the internet came back."
ok "clear message without internet, recovers by itself"

adb logcat -d -s AndroidRuntime:E | grep -q "$pkg" && fail "The app crashed at some point."
echo "::notice title=Android app::All passed:$passed"
