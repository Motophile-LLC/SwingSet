# Ludivic Beta Landing Page

Static mobile-first beta page explaining every game inside **Ludivic**, giving guests clear **iPhone (TestFlight)** and **Android (APK)** install buttons, and equipping hosts with an interactive group-chat invite builder.

## Before Publishing

Open [`script.js`](./script.js) and paste your build URLs into `BETA_CONFIG`:

```js
const BETA_CONFIG = {
  iosTestFlightUrl: 'https://testflight.apple.com/join/YOUR_CODE',
  androidApkUrl: 'https://YOUR_STORE.public.blob.vercel-storage.com/downloads/ludivic-android.apk',
  feedbackUrl: 'mailto:farah@motophileusa.com?subject=Ludivic%20Beta%20Feedback',
};
```

## Updating the Android APK (Permanent Vercel Blob URL)

EAS build artifact links expire after 30 days. After a new `eas build --platform android --profile preview` finishes, mirror it to the permanent Vercel Blob store (`ludivic-downloads`):

1. Ensure `landing/.env.local` contains `BLOB_READ_WRITE_TOKEN` (from the `ludivic` Vercel project).
2. Run from the repo root:

```bash
node scripts/publish-android-apk.mjs
```

Optional flags: `--url <apk-url>` or `--file <local-apk-path>`. The script uploads to `downloads/ludivic-android.apk` (overwriting the previous APK at the same permanent URL), verifies HTTP 200, and updates `BETA_CONFIG.androidApkUrl` in `landing/script.js` if needed.

*(iOS stays on TestFlight — upload a fresh build every 90 days and attach it to the existing external group; the public TestFlight link never changes.)*

## Deploy Options (Free & Zero Build Step)

### Option A: Vercel (Recommended)
1. Import this GitHub repository in Vercel (`New Project`).
2. Set **Root Directory** to `landing`.
3. Set **Framework Preset** to `Other` (leave Build Command & Output Directory blank).
4. Click **Deploy** to get an instant HTTPS URL.

### Option B: GitHub Pages
1. In your GitHub repo settings, go to **Pages** (or deploy the `landing/` directory via GitHub Actions).
2. Point it at `landing/` on `main` to serve `landing/index.html`.
