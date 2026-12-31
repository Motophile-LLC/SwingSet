import { put } from '@vercel/blob';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');
const landingDir = path.join(repoRoot, 'landing');
const scriptJsPath = path.join(landingDir, 'script.js');

const BLOB_PATHNAME = 'downloads/ludivic-android.apk';
const APK_CONTENT_TYPE = 'application/vnd.android.package-archive';

function parseArgs(argv) {
  const args = { url: null, file: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--url' && argv[i + 1]) {
      args.url = argv[i + 1];
      i += 1;
    } else if (arg === '--file' && argv[i + 1]) {
      args.file = argv[i + 1];
      i += 1;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        [
          'Usage: node scripts/publish-android-apk.mjs [--url <apk-url> | --file <local-apk-path>]',
          '',
          'With no flags, fetches the latest finished Android preview EAS build URL.',
          'Uploads the APK to Vercel Blob at downloads/ludivic-android.apk and updates',
          'BETA_CONFIG.androidApkUrl in landing/script.js if the URL changed.',
        ].join('\n')
      );
      process.exit(0);
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }
  if (args.url && args.file) {
    throw new Error('Pass only one of --url or --file.');
  }
  return args;
}

function getLatestEasApkUrl() {
  const args = [
    'build:list',
    '--platform',
    'android',
    '--profile',
    'preview',
    '--status',
    'finished',
    '--limit',
    '1',
    '--json',
    '--non-interactive',
  ];
  const raw =
    process.platform === 'win32'
      ? execFileSync('cmd.exe', ['/d', '/s', '/c', `eas ${args.join(' ')}`], {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'inherit'],
        })
      : execFileSync('eas', args, {
          cwd: repoRoot,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'inherit'],
        });
  const builds = JSON.parse(raw);
  const latest = Array.isArray(builds) ? builds[0] : builds;
  if (!latest) {
    throw new Error('No finished Android preview EAS build found.');
  }
  const buildUrl = latest?.artifacts?.buildUrl;
  if (!buildUrl) {
    throw new Error(`Build ${latest.id} has no artifacts.buildUrl (it may have expired).`);
  }
  console.log(
    `Latest finished Android preview build: ${latest.id} (versionCode=${latest.appBuildVersion ?? 'n/a'}, finishedAt=${latest.completedAt ?? 'n/a'})`
  );
  return buildUrl;
}

async function downloadApk(url, destPath) {
  console.log(`Downloading APK from ${url} ...`);
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Failed to download APK: HTTP ${res.status} ${res.statusText}`);
  }
  const arrayBuffer = await res.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  if (buffer.length === 0) {
    throw new Error('Downloaded APK is empty.');
  }
  fs.writeFileSync(destPath, buffer);
  const sizeMb = (buffer.length / (1024 * 1024)).toFixed(1);
  console.log(`Downloaded ${sizeMb} MB to ${destPath}`);
}

function getBlobToken() {
  if (process.env.BLOB_READ_WRITE_TOKEN?.trim()) {
    return process.env.BLOB_READ_WRITE_TOKEN.trim();
  }
  const envLocalPath = path.join(landingDir, '.env.local');
  if (fs.existsSync(envLocalPath)) {
    const lines = fs.readFileSync(envLocalPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const match = line.match(/^BLOB_READ_WRITE_TOKEN=(.+)$/);
      if (match) {
        return match[1].trim().replace(/^["']|["']$/g, '');
      }
    }
  }
  throw new Error(
    'Missing BLOB_READ_WRITE_TOKEN. Set it in the environment or in landing/.env.local.'
  );
}

async function uploadToVercelBlob(apkPath) {
  const token = getBlobToken();
  const stats = fs.statSync(apkPath);
  const sizeMb = (stats.size / (1024 * 1024)).toFixed(1);
  console.log(`Uploading ${sizeMb} MB to Vercel Blob (${BLOB_PATHNAME}) ...`);

  const blob = await put(BLOB_PATHNAME, fs.createReadStream(apkPath), {
    access: 'public',
    token,
    multipart: true,
    addRandomSuffix: false,
    allowOverwrite: true,
    contentType: APK_CONTENT_TYPE,
    cacheControlMaxAge: 300,
  });
  return blob.url;
}

function updateLandingScript(blobUrl) {
  const source = fs.readFileSync(scriptJsPath, 'utf8');
  const pattern = /(androidApkUrl:\s*')([^']*)(')/;
  const match = source.match(pattern);
  if (!match) {
    throw new Error(`Could not find androidApkUrl in ${scriptJsPath}`);
  }
  if (match[2] === blobUrl) {
    console.log('landing/script.js already points to this Blob URL.');
    return false;
  }
  const updated = source.replace(pattern, `$1${blobUrl}$3`);
  fs.writeFileSync(scriptJsPath, updated, 'utf8');
  console.log(`Updated landing/script.js androidApkUrl -> ${blobUrl}`);
  return true;
}

async function verifyBlobUrl(blobUrl) {
  const res = await fetch(blobUrl, { method: 'HEAD', redirect: 'follow' });
  if (!res.ok) {
    throw new Error(`Verification HEAD request failed for ${blobUrl}: HTTP ${res.status}`);
  }
  const contentType = res.headers.get('content-type') || 'unknown';
  const contentLength = res.headers.get('content-length') || 'unknown';
  console.log(`Verified ${blobUrl} -> HTTP ${res.status} (${contentType}, ${contentLength} bytes)`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  let tempApkPath = null;
  let apkPath = args.file ? path.resolve(args.file) : null;

  try {
    if (apkPath) {
      if (!fs.existsSync(apkPath)) {
        throw new Error(`File not found: ${apkPath}`);
      }
      const stats = fs.statSync(apkPath);
      if (stats.size === 0) {
        throw new Error(`File is empty: ${apkPath}`);
      }
    } else {
      const sourceUrl = args.url || getLatestEasApkUrl();
      tempApkPath = path.join(os.tmpdir(), `ludivic-android-${Date.now()}.apk`);
      await downloadApk(sourceUrl, tempApkPath);
      apkPath = tempApkPath;
    }

    const blobUrl = await uploadToVercelBlob(apkPath);
    await verifyBlobUrl(blobUrl);
    updateLandingScript(blobUrl);
    console.log(`\nLive permanent Android APK URL:\n${blobUrl}`);
  } finally {
    if (tempApkPath && fs.existsSync(tempApkPath)) {
      fs.unlinkSync(tempApkPath);
    }
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
