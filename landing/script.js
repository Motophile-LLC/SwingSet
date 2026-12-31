// Update these links once your TestFlight Public Link and Android APK build are ready.
const BETA_CONFIG = {
  iosTestFlightUrl: 'https://testflight.apple.com/join/ywCwKVAN',
  androidApkUrl: 'https://li4hkgxejiuxyofd.public.blob.vercel-storage.com/downloads/ludivic-android.apk',
  feedbackUrl: 'mailto:farah@motophileusa.com?subject=Ludivic%20Beta%20Feedback',
};

const iosBtn = document.getElementById('ios-download-btn');
const androidBtn = document.getElementById('android-download-btn');
const inviteIosBtn = document.getElementById('invite-ios-btn');
const inviteAndroidBtn = document.getElementById('invite-android-btn');
const roomJoinBanner = document.getElementById('room-join-banner');
const roomJoinCodeEl = document.getElementById('room-join-code');
const roomJoinCodeInlineEl = document.getElementById('room-join-code-inline');
const openInAppBtn = document.getElementById('open-in-app-btn');
const feedbackBtn = document.getElementById('feedback-btn');
const downloadNotice = document.getElementById('download-notice');
const inviteCodeInput = document.getElementById('invite-code-input');
const doorPinInput = document.getElementById('door-pin-input');
const inviteSnippet = document.getElementById('guest-invite-snippet');

function wireDownloadButton(button, url, platformLabel) {
  if (!button) return;
  if (url) {
    button.href = url;
    button.target = '_blank';
    button.rel = 'noopener noreferrer';
    return;
  }

  button.addEventListener('click', (event) => {
    event.preventDefault();
    if (downloadNotice) {
      downloadNotice.textContent = `${platformLabel} beta link is being finalized—check back shortly or ask your host for the latest build.`;
    }
  });
}

wireDownloadButton(iosBtn, BETA_CONFIG.iosTestFlightUrl, 'iPhone (TestFlight)');
wireDownloadButton(androidBtn, BETA_CONFIG.androidApkUrl, 'Android (APK)');
wireDownloadButton(inviteIosBtn, BETA_CONFIG.iosTestFlightUrl, 'iPhone (TestFlight)');
wireDownloadButton(inviteAndroidBtn, BETA_CONFIG.androidApkUrl, 'Android (APK)');

function extractInviteCodeFromLocation() {
  const pathMatch = window.location.pathname.match(/^\/invite\/([^/?#]+)/i);
  const raw = pathMatch?.[1]
    ? decodeURIComponent(pathMatch[1])
    : new URLSearchParams(window.location.search).get('join') ||
      new URLSearchParams(window.location.search).get('code') ||
      '';
  return raw.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
}

const pendingRoomCode = extractInviteCodeFromLocation();
if (pendingRoomCode && roomJoinBanner) {
  let robotsMeta = document.querySelector('meta[name="robots"]');
  if (!robotsMeta) {
    robotsMeta = document.createElement('meta');
    robotsMeta.setAttribute('name', 'robots');
    document.head.appendChild(robotsMeta);
  }
  robotsMeta.setAttribute('content', 'noindex, nofollow');

  if (roomJoinCodeEl) roomJoinCodeEl.textContent = pendingRoomCode;
  if (roomJoinCodeInlineEl) roomJoinCodeInlineEl.textContent = pendingRoomCode;
  if (openInAppBtn) {
    openInAppBtn.href = `ludivic://invite/${encodeURIComponent(pendingRoomCode)}`;
  }
  roomJoinBanner.hidden = false;
  if (inviteCodeInput && !inviteCodeInput.value) {
    inviteCodeInput.value = pendingRoomCode;
  }
}

if (feedbackBtn && BETA_CONFIG.feedbackUrl) {
  feedbackBtn.href = BETA_CONFIG.feedbackUrl;
}

function updateGuestInviteSnippet() {
  if (!inviteSnippet) return;
  const code = (inviteCodeInput?.value || '').trim() || '[INVITE CODE]';
  const pin = (doorPinInput?.value || '').trim() || '[DOOR PIN]';
  const iosLine = BETA_CONFIG.iosTestFlightUrl || '[iPhone TestFlight Link]';
  const androidLine = BETA_CONFIG.androidApkUrl || '[Android APK Link]';

  inviteSnippet.textContent = [
    "We're testing a party game app tonight called Ludivic! Grab it before you get here:",
    `iPhone: ${iosLine}`,
    `Android: ${androidLine}`,
    `Sign in, open the Play tab, and enter Invite Code ${code} + Door PIN ${pin} to join the room!`,
  ].join('\n');
}

inviteCodeInput?.addEventListener('input', updateGuestInviteSnippet);
doorPinInput?.addEventListener('input', updateGuestInviteSnippet);
updateGuestInviteSnippet();

// Copy button (Invoker Commands with click fallback; single registration path)
const copyTimers = new WeakMap();
let lastAnnouncement = '';

function reportCopyStatus(button, ok) {
  const tip = button.nextElementSibling;
  if (!tip) return;
  clearTimeout(copyTimers.get(button));
  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');

  let message = ok ? 'Copied' : 'Copy failed';
  if (message === lastAnnouncement) {
    message += '\u00A0';
  }
  lastAnnouncement = message;

  tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');
  requestAnimationFrame(() => {
    tip.textContent = message;
  });

  copyTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      tip.textContent = '';
    }, 2000)
  );
}

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

async function copyElementText(button, target) {
  const text = target.matches('input, textarea')
    ? target.value
    : target.innerText.trim();
  if (!text) return;

  try {
    await navigator.clipboard.writeText(text);
    reportCopyStatus(button, true);
  } catch {
    if (legacyCopy(text)) {
      reportCopyStatus(button, true);
    } else {
      reportCopyStatus(button, false);
    }
  }
}

if ('CommandEvent' in window) {
  document.addEventListener(
    'command',
    (event) => {
      if (event.command === '--copy' && event.target) {
        void copyElementText(event.source, event.target);
      }
    },
    true
  );
} else {
  document.addEventListener('click', (event) => {
    if (event.defaultPrevented) return;
    const button = event.target.closest('button[command="--copy"]');
    if (!button) return;
    const targetId = button.getAttribute('commandfor');
    const target = targetId ? document.getElementById(targetId) : null;
    if (target) {
      void copyElementText(button, target);
    }
  });
}
