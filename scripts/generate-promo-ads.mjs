import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const QRCode = require('qrcode');

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const LOGO_PATH = path.join(ROOT_DIR, 'landing', 'ludivic-logo.png');
const OUT_DIR = path.join(ROOT_DIR, 'landing', 'ads');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
];

function findBrowserExecutable() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not find Chrome or Edge executable for headless screenshot rendering.');
}

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = '89504e470d0a1a0a';
  if (buf.subarray(0, 8).toString('hex') !== pngSig) {
    throw new Error(`${filePath} is not a valid PNG file.`);
  }
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  return { width, height };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function buildAdHtml({ logoDataUri, qrDataUri, ad }) {
  const rootsHtml = ad.latinRoots
    ? `<div class="roots-grid">
        ${ad.latinRoots
          .map(
            (r, idx) => `
          <div class="root-card">
            <span class="root-latin">${escapeHtml(r.word)}</span>
            <span class="root-meaning">${escapeHtml(r.meaning)}</span>
          </div>${idx === 0 ? '<span class="root-plus" aria-hidden="true">+</span>' : ''}
        `
          )
          .join('')}
      </div>`
    : '';

  const modesHtml = ad.modeTags
    ? `<div class="mode-pills">
        ${ad.modeTags.map((tag) => `<span class="mode-pill">${escapeHtml(tag)}</span>`).join('')}
      </div>`
    : '';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body {
    width: 1920px;
    height: 1080px;
    overflow: hidden;
    background: #0a0a10;
    color: #ffffff;
    font-family: 'Segoe UI', Inter, system-ui, -apple-system, sans-serif;
  }
  .canvas {
    position: relative;
    width: 1920px;
    height: 1080px;
    padding: 76px 88px;
    display: grid;
    grid-template-columns: 1.24fr 0.76fr;
    gap: 64px;
    align-items: center;
    background:
      radial-gradient(circle at 12% 14%, rgba(90, 107, 255, 0.34), transparent 44%),
      radial-gradient(circle at 86% 84%, rgba(245, 158, 11, 0.24), transparent 42%),
      linear-gradient(135deg, #0a0a10 0%, #11121d 55%, #0d0e17 100%);
  }
  .canvas::before {
    content: "";
    position: absolute;
    inset: 28px;
    border-radius: 36px;
    border: 2px solid rgba(90, 107, 255, 0.35);
    pointer-events: none;
  }
  .left-col {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 28px;
  }
  .brand-lockup {
    display: inline-flex;
    align-items: center;
    gap: 20px;
    padding: 12px 26px 12px 14px;
    border-radius: 999px;
    background: rgba(22, 22, 34, 0.9);
    border: 2px solid rgba(90, 107, 255, 0.45);
  }
  .brand-lockup img {
    width: 58px;
    height: 58px;
    border-radius: 14px;
    object-fit: contain;
  }
  .brand-name {
    font-size: 32px;
    font-weight: 900;
    letter-spacing: 0.14em;
    color: #ffffff;
  }
  .brand-tagline {
    font-size: 20px;
    font-weight: 700;
    color: #a5b4fc;
    letter-spacing: 0.03em;
  }
  .eyebrow {
    display: inline-flex;
    align-items: center;
    padding: 10px 22px;
    border-radius: 999px;
    background: rgba(245, 158, 11, 0.15);
    border: 2px solid rgba(245, 158, 11, 0.55);
    color: #fde68a;
    font-size: 24px;
    font-weight: 900;
    letter-spacing: 0.11em;
    text-transform: uppercase;
  }
  .headline {
    font-size: ${ad.headlineSize || 112}px;
    font-weight: 900;
    line-height: 1.03;
    letter-spacing: -0.025em;
    color: #ffffff;
    max-width: 1040px;
  }
  .accent-line {
    font-size: ${ad.accentSize || 74}px;
    font-weight: 900;
    line-height: 1.08;
    letter-spacing: -0.02em;
    background: linear-gradient(90deg, #818cf8 0%, #5a6bff 48%, #fbbf24 100%);
    -webkit-background-clip: text;
    color: transparent;
  }
  .body-copy {
    font-size: 34px;
    font-weight: 600;
    line-height: 1.38;
    color: #cbd5e1;
    max-width: 900px;
  }
  .roots-grid {
    display: flex;
    align-items: center;
    gap: 20px;
    margin-top: 4px;
  }
  .root-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 20px 30px;
    border-radius: 22px;
    background: rgba(22, 22, 34, 0.96);
    border: 2px solid rgba(90, 107, 255, 0.55);
  }
  .root-latin {
    font-size: 46px;
    font-weight: 900;
    font-style: italic;
    color: #fde68a;
    line-height: 1;
  }
  .root-meaning {
    font-size: 24px;
    font-weight: 700;
    color: #e2e8f0;
  }
  .root-plus {
    font-size: 46px;
    font-weight: 900;
    color: #5a6bff;
  }
  .mode-pills {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    margin-top: 4px;
  }
  .mode-pill {
    padding: 13px 24px;
    border-radius: 999px;
    background: rgba(90, 107, 255, 0.16);
    border: 2px solid rgba(129, 140, 248, 0.5);
    color: #e0e7ff;
    font-size: 25px;
    font-weight: 800;
    letter-spacing: 0.02em;
  }
  .right-col {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 26px;
    padding: 44px 40px;
    border-radius: 36px;
    background: rgba(18, 18, 28, 0.94);
    border: 3px solid rgba(90, 107, 255, 0.65);
    box-shadow: 0 32px 80px rgba(0, 0, 0, 0.55);
  }
  .qr-cta {
    font-size: 26px;
    font-weight: 900;
    letter-spacing: 0.1em;
    color: #fde68a;
    text-align: center;
    text-transform: uppercase;
  }
  .qr-frame {
    padding: 24px;
    border-radius: 28px;
    background: #ffffff;
    box-shadow: 0 18px 40px rgba(0, 0, 0, 0.45);
  }
  .qr-frame img {
    display: block;
    width: 470px;
    height: 470px;
  }
  .url-pill {
    display: inline-flex;
    align-items: center;
    gap: 12px;
    padding: 14px 32px;
    border-radius: 999px;
    background: #5a6bff;
    color: #ffffff;
    font-size: 34px;
    font-weight: 900;
    letter-spacing: 0.04em;
  }
  .qr-foot {
    font-size: 22px;
    font-weight: 700;
    color: #94a3b8;
    text-align: center;
  }
</style>
</head>
<body>
  <main class="canvas">
    <section class="left-col">
      <div class="brand-lockup">
        <img src="${logoDataUri}" alt="Ludivic Logo" />
        <div>
          <div class="brand-name">LUDIVIC</div>
          <div class="brand-tagline">Your community, in play.</div>
        </div>
      </div>

      <span class="eyebrow">${escapeHtml(ad.eyebrow)}</span>
      <h1 class="headline">${escapeHtml(ad.headline)}</h1>
      <div class="accent-line">${escapeHtml(ad.accentLine)}</div>
      ${rootsHtml}
      ${modesHtml}
      <p class="body-copy">${escapeHtml(ad.body)}</p>
    </section>

    <aside class="right-col">
      <div class="qr-cta">${escapeHtml(ad.ctaLabel)}</div>
      <div class="qr-frame">
        <img src="${qrDataUri}" alt="QR Code to ludivic.com" />
      </div>
      <div class="url-pill">ludivic.com</div>
      <div class="qr-foot">Free for players • iOS &amp; Android</div>
    </aside>
  </main>
</body>
</html>`;
}

const ADS = [
  {
    filename: 'ludivic-ad-join-the-fun.png',
    eyebrow: 'FREE FOR GUESTS • PLAY FROM YOUR PHONE',
    headline: 'Want to Join the Fun?',
    headlineSize: 112,
    accentLine: 'Download Ludivic Now',
    accentSize: 74,
    body: 'Scan the QR code to grab the app and jump straight into tonight’s live room — zero extra hardware required.',
    ctaLabel: 'SCAN TO DOWNLOAD & JOIN',
  },
  {
    filename: 'ludivic-ad-community-games.png',
    eyebrow: 'WHAT DOES LUDIVIC MEAN?',
    headline: 'It Means “Community Games.”',
    headlineSize: 96,
    accentLine: 'Your community, in play.',
    accentSize: 60,
    latinRoots: [
      { word: 'ludi', meaning: 'public games & play' },
      { word: 'vicus', meaning: 'neighborhood & community' },
    ],
    body: 'Made to help people put phones down, laugh together, and connect in real life.',
    ctaLabel: 'SCAN TO JOIN TONIGHT’S PLAY',
  },
  {
    filename: 'ludivic-ad-dont-just-watch.png',
    eyebrow: 'LIVE IN THIS ROOM RIGHT NOW',
    headline: 'Don’t Just Watch.',
    headlineSize: 118,
    accentLine: 'Join Now!',
    accentSize: 92,
    modeTags: ['Live Trivia', 'Party Mode', 'Icebreakers', 'Photo Hunts'],
    body: 'Every round syncs live to your phone. Scan the QR code and jump into the action!',
    ctaLabel: 'SCAN TO JUMP IN FREE',
  },
];

async function main() {
  const browserPath = findBrowserExecutable();
  fs.mkdirSync(OUT_DIR, { recursive: true });

  const logoBase64 = fs.readFileSync(LOGO_PATH).toString('base64');
  const logoDataUri = `data:image/png;base64,${logoBase64}`;

  const qrDataUri = await QRCode.toDataURL('https://ludivic.com', {
    width: 520,
    margin: 2,
    errorCorrectionLevel: 'H',
    color: { dark: '#0A0A10', light: '#FFFFFF' },
  });

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ludivic-ads-'));
  try {
    for (const ad of ADS) {
      const htmlPath = path.join(tempDir, `${ad.filename}.html`);
      const outPath = path.join(OUT_DIR, ad.filename);
      fs.writeFileSync(htmlPath, buildAdHtml({ logoDataUri, qrDataUri, ad }), 'utf8');

      execFileSync(
        browserPath,
        [
          '--headless=new',
          '--disable-gpu',
          '--hide-scrollbars',
          '--force-device-scale-factor=1',
          '--window-size=1920,1080',
          `--screenshot=${outPath}`,
          pathToFileURL(htmlPath).href,
        ],
        { stdio: 'pipe' }
      );

      const dims = readPngDimensions(outPath);
      if (dims.width !== 1920 || dims.height !== 1080) {
        throw new Error(`Expected 1920x1080 for ${ad.filename}, got ${dims.width}x${dims.height}`);
      }
      console.log(`Generated ${path.relative(ROOT_DIR, outPath)} (${dims.width}x${dims.height})`);
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
