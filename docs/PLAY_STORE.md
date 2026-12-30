# Android app and Play Store

The app is a Trusted Web Activity: an Android app that opens the deployed site
full screen using Chrome. Recognition still runs on the server.

Package name: `com.adarshkulkarni.memoryassistant`. **It can never be changed
after the first upload.** To change it, edit `android/app/build.gradle`
(`applicationId`, `namespace`) and move the Java files first.

## 1. Deploy the site (Render)

Deploy the `mobile-app` branch and add these environment variables:

| Variable | Value |
|---|---|
| `PHOTO_STORAGE` | `database` (Render's free disk is wiped on restart). Re-upload existing photos once. |
| `ANDROID_PACKAGE_NAME` | `com.adarshkulkarni.memoryassistant` |
| `ANDROID_CERT_SHA256` | Added in steps 3 and 5 |

## 2. Make your upload key (once)

`keytool` comes with any JDK or Android Studio. Run this **outside the project folder**:

```powershell
keytool -genkeypair -v -keystore upload.keystore -alias upload -keyalg RSA -keysize 2048 -validity 10000
[Convert]::ToBase64String([IO.File]::ReadAllBytes("$PWD\upload.keystore")) | Set-Clipboard
```

Keep the file and password safe, and never commit them.

In GitHub, under Settings > Secrets and variables > Actions, add:

- Secret `KEYSTORE_BASE64`: paste the clipboard
- Secret `KEYSTORE_PASSWORD`: the password you chose
- Variable `APP_HOST`: your site, e.g. `my-app.onrender.com` (no `https://`)

## 3. Build

Push `mobile-app`. In the **Actions** tab, open **Android app**; if it ran before you
added the settings, choose **Re-run all jobs**. Download the `android-app` file:

- `memory-assistant.apk`: install directly on a phone (for your college demo)
- `memory-assistant.aab`: upload to Play

The APK people download is `release/dementia-memory-assistant.apk`. Pushing a new
one publishes it. It is signed with the project's own key (kept outside the repo).

If an APK is signed with another key, print your key's fingerprint and put the
`SHA256` value in `ANDROID_CERT_SHA256` on Render:

```powershell
keytool -list -v -keystore upload.keystore -alias upload
```

For each new upload, start a new run (versionCode is the run number; re-running
an old run repeats its number).

## 4. Play Console

1. Create a developer account (one-time $25 fee, identity verification).
2. Create the app and upload the `.aab` to a **closed test**.
3. A personal account made after 13 November 2023 needs **at least 12 testers
   opted in for 14 days in a row** before it can apply for production.
4. Store listing: icon `client/public/icons/icon-512.png`, feature graphic
   `store/feature-graphic.png`, and your own phone screenshots.
5. Privacy policy: `https://<APP_HOST>/privacy`
6. Account deletion link: `https://<APP_HOST>/delete-account`
7. App access: give reviewers a separate caregiver account made only for them,
   with made-up people. Never a real patient's data.
8. Data safety: declare name, email, photos of familiar people (used for face
   recognition), voice recordings (voice typing) and notes. Text and voice go to
   Groq for processing. Data is encrypted in transit and can be deleted.
9. Complete the other declarations Play asks for, including health apps and target
   audience (adults).

Suggested description:

> Memory Assistant helps a person living with dementia recognise familiar people
> and remember recent visits, with a dashboard for their caregiver. It is a memory
> aid, not a medical or diagnostic device.

## 5. After the first upload

Google re-signs the app. In Play Console open **App integrity / App signing**, copy
the app signing key's SHA-256, and set on Render:

```
ANDROID_CERT_SHA256=<app signing SHA-256>,<upload key SHA-256>
```

## Before a public release

- **Face model licence:** InsightFace's models are for non-commercial research
  (see the README). Get permission or switch models before releasing to the public.
- Free Render services sleep after 15 idle minutes, so the first screen can take
  about a minute. Reviewers may see that as broken.
