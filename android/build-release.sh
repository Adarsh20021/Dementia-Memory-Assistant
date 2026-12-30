#!/usr/bin/env bash
# Builds the signed APK without Gradle or Android Studio (Ubuntu:
# apt install aapt zipalign apksigner dalvik-exchange libandroid-23-java).
#   KEYSTORE=file KEYSTORE_PASSWORD_FILE=file android/build-release.sh
set -euo pipefail
cd "$(dirname "$0")"
version_code=$(grep -oP 'versionCode \K\d+' app/build.gradle)
version_name=$(grep -oP 'versionName "\K[^"]+' app/build.gradle)
jar=/usr/lib/android-sdk/platforms/android-23/android.jar
out=$(mktemp -d); trap 'rm -rf "$out"' EXIT
npm --prefix ../client run build
mkdir -p "$out"/{assets,gen,classes,stub/android/webkit}
cp -r ../client/dist "$out/assets/www"
aapt package -f -m -M app/src/main/AndroidManifest.xml -S app/src/main/res -A "$out/assets" -I "$jar" \
  -J "$out/gen" -F "$out/app.zip" -0 arsc --min-sdk-version 24 --target-sdk-version 34 \
  --version-code "$version_code" --version-name "$version_name"
# This class is newer than the platform we compile against; the phone provides the real one.
echo 'package android.webkit; public class RenderProcessGoneDetail {}' > "$out/stub/android/webkit/RenderProcessGoneDetail.java"
# @Override is not accepted there either, for the same reason.
mkdir "$out/src"; cp -r app/src/main/java/. "$out/src"
perl -0pi -e 's/\@Override\s+(public boolean onRenderProcessGone)/$1/' "$out"/src/com/adarshkulkarni/memoryassistant/MainActivity.java
javac -nowarn -source 8 -target 8 -bootclasspath "$jar" -d "$out/classes" \
  $(find "$out/src" "$out/gen" "$out/stub" -name '*.java')
rm -rf "$out/classes/android"
dalvik-exchange --dex --min-sdk-version=24 --output="$out/classes.dex" "$out/classes"
(cd "$out" && zip -q app.zip classes.dex)
zipalign -f -p 4 "$out/app.zip" "$out/aligned.apk"
mkdir -p ../release
apksigner sign --ks "$KEYSTORE" --ks-key-alias upload --ks-pass "file:$KEYSTORE_PASSWORD_FILE" \
  --min-sdk-version 24 --out ../release/dementia-memory-assistant.apk "$out/aligned.apk"
rm -f ../release/*.idsig
