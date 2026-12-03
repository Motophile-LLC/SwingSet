# Ludivic Beta Landing Page

Static mobile-first beta page explaining every game inside **Ludivic**, giving guests clear **iPhone (TestFlight)** and **Android (APK)** install buttons, and equipping hosts with an interactive group-chat invite builder.

## Before Publishing

Open [`script.js`](./script.js) and paste your build URLs into `BETA_CONFIG`:

```js
const BETA_CONFIG = {
  iosTestFlightUrl: 'https://testflight.apple.com/join/YOUR_CODE',
  androidApkUrl: 'https://expo.dev/artifacts/eas/YOUR_APK_URL.apk',
  feedbackUrl: 'mailto:farah@motophileusa.com?subject=Ludivic%20Beta%20Feedback',
};
```

## Deploy Options (Free & Zero Build Step)

### Option A: Vercel (Recommended)
1. Import this GitHub repository in Vercel (`New Project`).
2. Set **Root Directory** to `landing`.
3. Set **Framework Preset** to `Other` (leave Build Command & Output Directory blank).
4. Click **Deploy** to get an instant HTTPS URL.

### Option B: GitHub Pages
1. In your GitHub repo settings, go to **Pages** (or deploy the `landing/` directory via GitHub Actions).
2. Point it at `landing/` on `main` to serve `landing/index.html`.
