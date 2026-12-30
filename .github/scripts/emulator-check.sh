#!/usr/bin/env bash
# Installs the APK on a phone WITHOUT Chrome and checks everything the app needs from Android.
set -u
API=${API:-34}
pkg=com.adarshkulkarni.memoryassistant
here=$(dirname "$0")
mkdir -p shots
passed=''
failed=''
# Screenshots also go into the log as text, so they can be read without downloading the artifact.
shot() {
  adb exec-out screencap -p > "shots/$1.png"
  echo "::group::screenshot $1"; echo "SHOT $1 $(base64 -w0 "shots/$1.png")"; echo "::endgroup::"
}
# Why did the app stop? Android keeps a record, and native crashes leave a trace.
why() {
  echo "::group::Why the app stopped"
  adb shell dumpsys activity exit-info "$pkg" | head -60
  adb logcat -b crash -d | tail -120
  adb logcat -d | grep -iE "$pkg|chromium|cr_|camera|lowmemory|am_kill|am_proc_died|FATAL|libc  " | tail -150
  echo "::endgroup::"
}
# Report a problem but carry on with the other checks.
bad() {
  echo "::error title=Android $API::$(echo "$1" | tr '\n' ' ' | head -c 700) -- Exit record: $(adb shell dumpsys activity exit-info "$pkg" | grep -m1 -oE 'reason=.*' | tr -d '\r' | head -c 300)"
  failed="$failed $1;"
  shot "problem-$(date +%s)"; why
  adb shell am force-stop "$pkg"; start_app; connect
  wait_js 'document.body.innerText.includes("I am a caregiver")' 20
}
ok() { passed="$passed $1;"; echo "PASS $1"; }
fail() {
  shot failed; why
  echo "::error title=Android $API::$(echo "$1" | tr '\n' ' ' | head -c 900) -- Passed before that:$passed"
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
adb shell wm size 824x1784; adb shell wm density 320 # like a normal phone
adb shell dumpsys webviewupdate | head -12
adb shell pm disable-user --user 0 com.android.chrome >/dev/null 2>&1
adb shell pm list packages -e | grep -q com.android.chrome && fail "Could not switch Chrome off for this test."
# Wake the free server first (it sleeps when nobody uses it).
for i in $(seq 1 10); do curl -sf -m 60 "${SITE}api/health" && break; sleep 20; done
sleep 20

# On its first start a virtual phone updates Google Play Services, and Android then closes
# every app connected to it. Wait until that has settled (same process for a minute).
gms() { adb shell pidof com.google.android.gms.persistent | tr -d '\r'; }
steady=0; last=$(gms)
for i in $(seq 1 40); do
  sleep 10; now=$(gms)
  if [ -n "$now" ] && [ "$now" = "$last" ]; then steady=$((steady + 1)); else steady=0; fi
  last=$now
  [ $steady -ge 9 ] && break
done
# True only when Android itself closed us because Play Services restarted.
closed_by_play_services() {
  adb shell dumpsys activity exit-info "$pkg" | grep -A2 "process=$pkg " | grep -q 'DEPENDENCY DIED' &&
    adb shell dumpsys activity exit-info "$pkg" | grep -q 'in dying proc com.google.android.gms'
}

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
# Uses the camera like the app does: show it for a few seconds, then close it.
open_camera() {
  js 'window.__cam="wait";navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:"environment"},width:{ideal:1280},height:{ideal:720}},audio:false}).then(async s=>{window.__cam="opened";const v=document.createElement("video");v.muted=true;v.playsInline=true;v.srcObject=s;v.style.cssText="position:fixed;inset:0;width:100%;z-index:99";document.body.append(v);await v.play();await new Promise(r=>setTimeout(r,4000));const c=document.createElement("canvas");c.width=v.videoWidth;c.height=v.videoHeight;c.getContext("2d").drawImage(v,0,0);const b=await new Promise(r=>c.toBlob(r,"image/jpeg"));window.__cam="ok "+c.width+"x"+c.height+" "+b.size;setTimeout(()=>{s.getTracks().forEach(t=>t.stop());v.remove()},6000)}).catch(e=>window.__cam=e.name+" "+e.message);1' >/dev/null
}
open_camera
allow() {
  for i in $(seq 1 10); do
    sleep 3
    b=$(ui | grep -oE '<node[^>]*(permission_allow_foreground_only_button|text="While using the app")[^>]*>' | head -1 | grep -oE 'bounds="[^"]+"' | grep -oE '[0-9]+' | tr '\n' ' ')
    if [ -n "$b" ]; then set -- $b; adb shell input tap $((($1 + $3) / 2)) $((($2 + $4) / 2)); return 0; fi
  done
  return 1
}
allow || fail "Android did not ask for the camera. Result: $(js 'window.__cam')"
if wait_js 'window.__cam.startsWith("ok")' 12; then
  shot camera; ok "camera permission and camera ($(js 'window.__cam'))"
elif [ -z "$(adb shell pidof "$pkg")" ] && closed_by_play_services; then
  echo "::notice title=Android $API::Play Services restarted and Android closed the app; trying the camera again."
  start_app; connect; wait_js 'document.body.innerText.includes("I am a caregiver")' 20
  open_camera
  if wait_js 'window.__cam.startsWith("ok")' 12; then shot camera; ok "camera permission and camera ($(js 'window.__cam'))"
  else bad "Camera: $(js 'window.__cam')"; fi
else
  bad "Camera, first time: $(js 'window.__cam')"
  open_camera # permission is there now: does it work the second time?
  if wait_js 'window.__cam.startsWith("ok")' 12; then shot camera; ok "camera, second time ($(js 'window.__cam'))"
  else bad "Camera, second time: $(js 'window.__cam')"; fi
fi
sleep 7
js 'window.__mic="wait";navigator.mediaDevices.getUserMedia({audio:true}).then(s=>{const r=new MediaRecorder(s);r.ondataavailable=e=>{window.__mic="ok "+e.data.size;s.getTracks().forEach(t=>t.stop())};r.start();setTimeout(()=>r.stop(),1500)}).catch(e=>window.__mic=e.name+" "+e.message);1' >/dev/null
allow || bad "Android did not ask for the microphone. Result: $(js 'window.__mic')"
if wait_js 'window.__mic.startsWith("ok")' 10; then
  ok "microphone permission and recording"
elif js 'window.__mic' | grep -qE 'NotReadable|NotFound'; then
  ok "microphone permission"
  echo "::notice title=Android $API::This virtual phone has no working microphone, so recording was not tested."
else
  bad "Microphone: $(js 'window.__mic')"
fi

# The phone's own voice (this emulator may come without one).
if [ "$(js 'AndroidApp.canSpeak()')" = true ]; then
  js 'AndroidApp.speak("This is Priya, your daughter.","en-IN",0.9);1' >/dev/null
  spoke=$(js 'AndroidApp.isSpeaking()')
  wait_js '!AndroidApp.isSpeaking()' 15 && ok "voice (started: $spoke)" || bad "The voice never finished."
else
  echo "::notice title=Android $API::This virtual phone has no voice engine, so the voice was not tested."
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
[ -z "$failed" ] || { echo "::error title=Android $API::Problems:$failed Passed:$passed"; exit 1; }
echo "::notice title=Android $API::All passed:$passed"
