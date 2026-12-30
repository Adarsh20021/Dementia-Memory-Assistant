# Android app and Play Store

The app shows its own screens in its own window (Android WebView). It does not open
or need Chrome. The screens are packed inside the APK; accounts, people and face
recognition stay on the server, so it needs the internet.

Package name: `com.adarshkulkarni.memoryassistant`. **It can never be changed
after the first upload.** To change it, edit `android/app/build.gradle`
(`applicationId`, `namespace`) and move the Java files first.

## 1. Deploy the site (Render)

Deploy the `mobile-app` branch and add these environment variables:

| Variable | Value |
|---|---|
| `PHOTO_STORAGE` | `database` (Render's free disk is wiped on restart). Re-upload existing photos once. |

## 2. Signing key

The key is kept outside the repo (`dementia-memory-assistant.keystore`). Keep the
file and its password safe and never commit them: updates must use the same key.

## 3. Build

1. Raise `versionCode` and `versionName` in `android/app/build.gradle`.
2. On Ubuntu, run `android/build-release.sh` (the needed packages are listed in it).
3. Push. `release/dementia-memory-assistant.apk` is tested and published by GitHub
   Actions (change `TAG` in `phone-tests.yml` for a new version).

Changes to the screens reach phones only with a new APK. Server changes reach them at once.
Play needs an `.aab` bundle and a recent target version: open `android/` in Android
Studio and use Build > Generate Signed Bundle.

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

> Dementia Memory Assistant helps a person living with dementia recognise familiar people
> and remember recent visits, with a dashboard for their caregiver. It is a memory
> aid, not a medical or diagnostic device.

## Before a public release

- **Face model licence:** InsightFace's models are for non-commercial research
  (see the README). Get permission or switch models before releasing to the public.
- Free Render services sleep after 15 idle minutes, so the first screen can take
  about a minute. Reviewers may see that as broken.
