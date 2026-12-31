const SUPABASE_URL = 'https://fpyaipqcesbycyanflsq.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZweWFpcHFjZXNieWN5YW5mbHNxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3MDUxNDAsImV4cCI6MjExMDI4MTE0MH0.yK4GcpBWzkiM7lk3qSZFJplzRcrI-lJ_iA9xeN01CRk';

const RECENT_STORAGE_KEY = 'ludivic_recent_tv_codes';
const MODE_LABELS = {
  social: 'SOCIAL MIXER',
  trivia: 'LIVE TRIVIA',
  word_games: 'WORD GAMES',
  party: 'PARTY MODE',
  photos: 'PHOTO WALL',
  murder_mystery: 'MURDER MYSTERY',
};

const MYSTERY_PHASES = {
  lobby: 'LOBBY • CHECK-IN OPEN',
  act1_mingle: 'ACT 1 • SOCIAL MINGLE',
  murder_reveal: 'BREAKING • MURDER REVEALED',
  act2_investigation: 'ACT 2 • INVESTIGATION',
  voting: 'FINAL • POLICE BALLOTS',
  solution_reveal: 'SOLUTION REVEAL',
  completed: 'CASE ARCHIVED',
};

const entryView = document.getElementById('entry-view');
const tvView = document.getElementById('tv-view');
const codeForm = document.getElementById('code-form');
const codeInput = document.getElementById('room-code-input');
const launchBtn = document.getElementById('launch-btn');
const entryError = document.getElementById('entry-error');
const recentWrap = document.getElementById('recent-rooms-wrap');
const recentRooms = document.getElementById('recent-rooms');

const tvHostLogo = document.getElementById('tv-host-logo');
const tvEventTag = document.getElementById('tv-event-tag');
const tvHeadline = document.getElementById('tv-headline');
const tvClockBox = document.getElementById('tv-clock-box');
const tvClockValue = document.getElementById('tv-clock-value');
const tvClockStatus = document.getElementById('tv-clock-status');
const tvPhaseBadge = document.getElementById('tv-phase-badge');
const tvConnDot = document.getElementById('tv-conn-dot');
const tvWorkspace = document.getElementById('tv-workspace');
const tvStage = document.getElementById('tv-stage');
const tvCornerQr = document.getElementById('tv-corner-qr');
const tvCornerQrImg = document.getElementById('tv-corner-qr-img');
const tvCornerCode = document.getElementById('tv-corner-code');
const tvSocialFooter = document.getElementById('tv-social-footer');
const tvTickerBar = document.getElementById('tv-ticker-bar');
const tvTickerText = document.getElementById('tv-ticker-text');

const btnSound = document.getElementById('btn-sound');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnSwitchRoom = document.getElementById('btn-switch-room');
const murderOverlay = document.getElementById('murder-overlay');
const murderOverlaySub = document.getElementById('murder-overlay-sub');
const freezeOverlay = document.getElementById('freeze-overlay');
const freezeOverlaySub = document.getElementById('freeze-overlay-sub');

let currentCode = '';
let tvState = null;
let liveTrivia = null;
let liveWord = null;
let liveParty = null;
let liveRecap = null;
let lastRecapKey = '';
let lastMysteryPhase = null;
let slideIndex = 0;

let pollTimer = null;
let clockTimer = null;
let slideTimer = null;
let freezeTimeout = null;
let murderTimeout = null;
let supabaseClient = null;
let activeChannels = [];
let subscribedEventId = null;
let subscribedMysteryId = null;
let qrModulePromise = null;
let soundEnabled = false;
let audioCtx = null;
let wakeLock = null;
let lastQrCodeRendered = '';
const qrDataUrlCache = new Map();

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function isSafeHttpUrl(url) {
  return typeof url === 'string' && /^https?:\/\//i.test(url.trim());
}

function isSafePhotoSrc(src) {
  if (typeof src !== 'string') return false;
  const trimmed = src.trim();
  return /^https?:\/\//i.test(trimmed) || /^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(trimmed);
}

function normalizeCode(raw) {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, '');
}

function extractInitialCode() {
  const pathMatch = window.location.pathname.match(/\/tv\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1] && pathMatch[1].toLowerCase() !== 'index.html') {
    return normalizeCode(decodeURIComponent(pathMatch[1]));
  }
  const params = new URLSearchParams(window.location.search);
  const q = params.get('code');
  if (q) return normalizeCode(q);
  if (window.location.hash) return normalizeCode(window.location.hash.slice(1));
  return '';
}

function loadRecentCodes() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_STORAGE_KEY) || '[]');
    return Array.isArray(parsed) ? parsed.slice(0, 4) : [];
  } catch {
    return [];
  }
}

function saveRecentCode(code) {
  try {
    const next = [code, ...loadRecentCodes().filter((c) => c !== code)].slice(0, 4);
    localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage lock
  }
}

function renderRecentChips() {
  const codes = loadRecentCodes();
  recentRooms.replaceChildren();
  if (!codes.length) {
    recentWrap.hidden = true;
    return;
  }
  recentWrap.hidden = false;
  for (const c of codes) {
    const btn = el('button', 'recent-chip', c);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      codeInput.value = c;
      void connectToRoom(c);
    });
    recentRooms.appendChild(btn);
  }
}

function setEntryError(msg) {
  if (!msg) {
    entryError.hidden = true;
    entryError.textContent = '';
    return;
  }
  entryError.textContent = msg;
  entryError.hidden = false;
}

function formatClock(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

function ensureAudioContext() {
  if (!soundEnabled) return null;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playNoirSting() {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [73.42, 110, 146.83, 174.61, 207.65].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.08, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.45);
    });
  } catch {
    // ignore
  }
}

function playCameraFlashSound() {
  const ctx = ensureAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    [0, 0.075].forEach((offset) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(1650, now + offset);
      osc.frequency.exponentialRampToValueAtTime(320, now + offset + 0.06);
      gain.gain.setValueAtTime(0.16, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.065);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + 0.07);
    });
  } catch {
    // ignore
  }
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // optional
  }
}

function showMurderOverlay(victimName) {
  murderOverlaySub.textContent = `${victimName || 'Our Victim'} has fallen! Check your Ludivic phone now.`;
  murderOverlay.hidden = false;
  playNoirSting();
  if (murderTimeout) clearTimeout(murderTimeout);
  murderTimeout = setTimeout(() => {
    murderOverlay.hidden = true;
  }, 6000);
}

function showFreezeOverlay(actorName) {
  freezeOverlaySub.textContent = `${actorName || 'Paparazzi'} triggered a 5-second Flash Freeze!`;
  freezeOverlay.hidden = false;
  playCameraFlashSound();
  if (freezeTimeout) clearTimeout(freezeTimeout);
  freezeTimeout = setTimeout(() => {
    freezeOverlay.hidden = true;
  }, 5000);
}

async function getQrLib() {
  if (!qrModulePromise) {
    qrModulePromise = import('https://cdn.jsdelivr.net/npm/qrcode@1.5.4/+esm').catch(() => null);
  }
  return qrModulePromise;
}

async function ensureSupabaseClient() {
  if (supabaseClient) return supabaseClient;
  try {
    const mod = await import('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm');
    supabaseClient = mod.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    return supabaseClient;
  } catch {
    return null;
  }
}

async function fetchEventTvState(code) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_event_tv_state`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_invite_code: code }),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.json();
}

function getTvConfig() {
  const raw = tvState?.event?.tv_config || {};
  return {
    screen_mode: raw.screen_mode || 'auto',
    theme_preset: raw.theme_preset || 'electric',
    font_style: raw.font_style || 'modern',
    logo_url: isSafeHttpUrl(raw.logo_url) ? raw.logo_url : null,
    headline: raw.headline || '',
    subtitle: raw.subtitle || '',
    ticker_text: raw.ticker_text || '',
    sponsor_photos: Array.isArray(raw.sponsor_photos)
      ? raw.sponsor_photos.filter((p) => isSafeHttpUrl(p?.url))
      : [],
    social_links: Array.isArray(raw.social_links)
      ? raw.social_links.filter((l) => l && l.label)
      : [],
    show_join_qr: raw.show_join_qr !== false,
    show_leaderboard: raw.show_leaderboard !== false,
    show_ticker: raw.show_ticker !== false,
    show_socials: raw.show_socials !== false,
  };
}

function getJoinQrUrl(inviteCode) {
  const clean = normalizeCode(inviteCode);
  return clean ? `https://ludivic.com/invite/${encodeURIComponent(clean)}` : 'https://ludivic.com/';
}

function renderQrIntoImg(imgEl, text, width) {
  const cacheKey = `${text}|${width}`;
  const cached = qrDataUrlCache.get(cacheKey);
  if (cached) {
    imgEl.src = cached;
    return;
  }
  void getQrLib().then((mod) => {
    const QRCode = mod?.default || mod;
    if (!QRCode?.toDataURL) return;
    QRCode.toDataURL(text, {
      width,
      margin: 1,
      color: { dark: '#0A0A10', light: '#FFFFFF' },
    })
      .then((url) => {
        qrDataUrlCache.set(cacheKey, url);
        imgEl.src = url;
      })
      .catch(() => {});
  });
}

function applyBrandingChrome() {
  if (!tvState?.event) return;
  const ev = tvState.event;
  const cfg = getTvConfig();

  document.body.setAttribute('data-theme', cfg.theme_preset);
  document.body.setAttribute('data-font', cfg.font_style);

  tvHostLogo.src = cfg.logo_url || '/ludivic-logo.png';
  tvEventTag.textContent = `${ev.venue_name ? ev.venue_name.toUpperCase() + ' • ' : ''}CODE ${ev.invite_code}`;
  tvHeadline.textContent = cfg.headline || ev.title || 'Ludivic Event';

  const mode = ev.active_mode || 'social';
  if (cfg.screen_mode !== 'auto') {
    tvPhaseBadge.textContent = cfg.screen_mode.toUpperCase();
  } else if (mode === 'murder_mystery' && tvState.murder_mystery?.session) {
    const p = tvState.murder_mystery.session.phase;
    tvPhaseBadge.textContent = MYSTERY_PHASES[p] || p.toUpperCase();
  } else {
    tvPhaseBadge.textContent = MODE_LABELS[mode] || 'LIVE';
  }

  const isTriviaBroadcast = cfg.screen_mode === 'auto' && mode === 'trivia';
  if (tvWorkspace) {
    tvWorkspace.classList.toggle('is-trivia', isTriviaBroadcast);
  }

  // Persistent corner QR (hidden during welcome, mystery lobby, and Trivia broadcast which renders its own branded sidebar QR)
  const hideCorner =
    cfg.screen_mode === 'welcome' ||
    isTriviaBroadcast ||
    (cfg.screen_mode === 'auto' && mode === 'murder_mystery' && tvState.murder_mystery?.session?.phase === 'lobby');

  if (cfg.show_join_qr && !hideCorner) {
    tvCornerQr.hidden = false;
    tvCornerCode.textContent = ev.invite_code;
    if (lastQrCodeRendered !== ev.invite_code) {
      lastQrCodeRendered = ev.invite_code;
      renderQrIntoImg(tvCornerQrImg, getJoinQrUrl(ev.invite_code), 132);
    }
  } else {
    tvCornerQr.hidden = true;
  }

  // Social Links Footer
  tvSocialFooter.replaceChildren();
  if (cfg.show_socials && cfg.social_links.length > 0) {
    tvSocialFooter.hidden = false;
    for (const s of cfg.social_links) {
      const tag = isSafeHttpUrl(s.url) ? 'a' : 'span';
      const item = el(tag, 'social-pill');
      if (tag === 'a') {
        item.href = s.url;
        item.target = '_blank';
        item.rel = 'noopener noreferrer';
      }
      item.appendChild(el('span', 'social-plat', s.platform || 'SOCIAL'));
      item.appendChild(el('span', null, s.label));
      tvSocialFooter.appendChild(item);
    }
  } else {
    tvSocialFooter.hidden = true;
  }

  // Scrolling Ticker Bar
  if (cfg.show_ticker && cfg.ticker_text) {
    tvTickerBar.hidden = false;
    tvTickerText.textContent = cfg.ticker_text;
  } else {
    tvTickerBar.hidden = true;
    tvTickerText.textContent = '';
  }
}

function updateClockDisplay() {
  const ev = tvState?.event;
  if (!ev) {
    tvClockBox.hidden = true;
    return;
  }

  const mode = ev.active_mode || 'social';

  // 1. Live Trivia countdown
  if (mode === 'trivia' && liveTrivia?.phase === 'question' && liveTrivia?.questionEndsAt) {
    tvClockBox.hidden = false;
    const rem = Math.max(0, Math.ceil((liveTrivia.questionEndsAt - Date.now()) / 1000));
    tvClockValue.textContent = formatClock(rem);
    tvClockStatus.textContent = 'TRIVIA';
    return;
  }

  // 2. Live Word Games countdown
  if (mode === 'word_games' && liveWord?.phase === 'playing' && liveWord?.roundEndsAt) {
    tvClockBox.hidden = false;
    const rem = Math.max(0, Math.ceil((liveWord.roundEndsAt - Date.now()) / 1000));
    tvClockValue.textContent = formatClock(rem);
    tvClockStatus.textContent = 'WORDS';
    return;
  }

  // 3. Murder Mystery countdown
  const sess = tvState?.murder_mystery?.session;
  const phase = sess?.phase || 'lobby';
  if (mode === 'murder_mystery' && sess && (phase === 'act1_mingle' || phase === 'act2_investigation')) {
    tvClockBox.hidden = false;
    if (sess.paused_remaining_sec !== null && sess.paused_remaining_sec !== undefined) {
      tvClockValue.textContent = formatClock(sess.paused_remaining_sec);
      tvClockStatus.textContent = 'PAUSED';
    } else {
      const rem = sess.phase_ends_at
        ? Math.max(0, Math.floor((new Date(sess.phase_ends_at).getTime() - Date.now()) / 1000))
        : 0;
      tvClockValue.textContent = formatClock(rem);
      tvClockStatus.textContent = 'LIVE';
    }
    return;
  }

  tvClockBox.hidden = true;
}

function buildLeaderboardPanel(limit) {
  const panel = el('section', 'tv-panel accent-border');
  panel.appendChild(el('h2', 'panel-heading', 'Event Leaderboard'));

  const board = (tvState?.leaderboard || []).slice(0, limit || 12);
  if (!board.length) {
    panel.appendChild(
      el('p', 'subtle-copy', 'Points update automatically as guests play Trivia, tap QR/PINs, and share photos.')
    );
    return panel;
  }

  const list = el('div', 'leader-list');
  board.forEach((row, idx) => {
    const item = el('article', idx === 0 ? 'leader-row top-1' : 'leader-row');
    item.appendChild(el('span', 'leader-rank', `#${idx + 1}`));
    const info = el('div', 'leader-info');
    info.appendChild(el('p', 'leader-name', row.display_name || 'Guest'));
    info.appendChild(
      el(
        'p',
        'leader-breakdown',
        `Trivia ${row.trivia_points || 0} • Taps ${row.taps_count || 0} • Photos ${row.photos_count || 0} • Awards ${row.awards_count || 0}`
      )
    );
    item.appendChild(info);
    item.appendChild(el('span', 'leader-pts', `${row.total_points || 0} pts`));
    list.appendChild(item);
  });
  panel.appendChild(list);
  return panel;
}

const LUDIVIC_HOUSE_ADS = [
  {
    id: 'join_fun',
    eyebrow: 'FREE FOR GUESTS • PLAY FROM YOUR PHONE',
    headline: 'Want to Join the Fun?',
    accentLine: 'Download Ludivic Now',
    body: 'Scan the QR code to grab the app and jump straight into tonight’s live room.',
    ctaLabel: 'SCAN TO DOWNLOAD & JOIN',
  },
  {
    id: 'community_games',
    eyebrow: 'WHAT DOES LUDIVIC MEAN?',
    headline: 'It Means “Community Games.”',
    accentLine: 'Your community, in play.',
    latinRoots: [
      { word: 'ludi', meaning: 'public games & play' },
      { word: 'vicus', meaning: 'neighborhood & community' },
    ],
    body: 'Blends the Latin roots “ludi” + “vicus” — built to get people laughing and talking in real life.',
    ctaLabel: 'SCAN TO JOIN TONIGHT’S PLAY',
  },
  {
    id: 'dont_just_watch',
    eyebrow: 'LIVE IN THIS ROOM RIGHT NOW',
    headline: 'Don’t Just Watch.',
    accentLine: 'Join Now!',
    modeTags: ['Live Trivia', 'Party Mode', 'Icebreakers', 'Photo Hunts'],
    body: 'Live Trivia, Party Games, Icebreakers & Photo Hunts — synced right to your phone.',
    ctaLabel: 'SCAN TO JUMP IN FREE',
  },
];

function formatPublicRecapHeadline(text) {
  return String(text || '')
    .trim()
    .replace(/^["“]|["”]$/g, '')
    .trim();
}

function getActiveRoundRecap() {
  if (!tvState?.event) return null;
  const mode = tvState.event.active_mode || 'social';

  if (mode === 'trivia') {
    if (liveTrivia?.phase !== 'round_complete') return null;
    const candidate = liveTrivia.roundRecap || (liveRecap?.mode === 'trivia' ? liveRecap.recap : null);
    return candidate && (candidate.micOpener || (candidate.highlights && candidate.highlights.length))
      ? candidate
      : null;
  }

  if (mode === 'word_games') {
    if (liveWord?.phase !== 'round_complete') return null;
    const candidate = liveWord.roundRecap || (liveRecap?.mode === 'word_games' ? liveRecap.recap : null);
    return candidate && (candidate.micOpener || (candidate.highlights && candidate.highlights.length))
      ? candidate
      : null;
  }

  if (mode === 'party') {
    const cp = liveParty || tvState.party?.catchphrase;
    const cpPhase = cp?.phase || cp?.status;
    if (cpPhase === 'round_over' || cpPhase === 'match_over') {
      const candidate = liveParty?.roundRecap || (liveRecap?.mode === 'party' ? liveRecap.recap : null);
      return candidate && (candidate.micOpener || (candidate.highlights && candidate.highlights.length))
        ? candidate
        : null;
    }
    const teleStatus = tvState.party?.telestrations?.status;
    if (cpPhase === 'playing') return null;
    if (teleStatus === 'completed' && liveRecap?.mode === 'party' && liveRecap?.recap) {
      return liveRecap.recap;
    }
    return null;
  }

  if (mode === 'social') {
    if (tvState.social?.active_block?.state === 'active') return null;
    return liveRecap?.mode === 'social' && liveRecap?.recap ? liveRecap.recap : null;
  }

  if (mode === 'photos') {
    return liveRecap?.mode === 'photos' && liveRecap?.recap ? liveRecap.recap : null;
  }

  return null;
}

function handlePossibleRecapChange() {
  const mode = tvState?.event?.active_mode || 'social';
  const recap = getActiveRoundRecap();
  if (!recap) {
    lastRecapKey = '';
    return;
  }
  const key = `${mode}|${recap.gameTitle || ''}|${recap.roundLabel || ''}|${recap.micOpener || ''}`;
  if (key !== lastRecapKey) {
    lastRecapKey = key;
    slideIndex = 0;
    scheduleNextSlide();
  }
}

function scheduleNextSlide() {
  if (slideTimer) {
    clearTimeout(slideTimer);
    slideTimer = null;
  }
  if (!currentCode) return;

  const slides = isSpotlightCurrentlyVisible() ? getSpotlightSlides() : [];
  const activeSlide = slides.length ? slides[slideIndex % slides.length] : null;
  const delayMs = activeSlide?.kind === 'recap' ? 12000 : 7000;

  slideTimer = setTimeout(() => {
    if (isSpotlightCurrentlyVisible() && getSpotlightSlides().length > 1) {
      slideIndex += 1;
      renderTvState();
    }
    scheduleNextSlide();
  }, delayMs);
}

function getSpotlightSlides(options = {}) {
  const { includeGuestPhotos = true, includeRecap = true } = options;
  const cfg = getTvConfig();
  const guestPhotos = includeGuestPhotos
    ? (tvState?.photos || [])
        .filter((p) => isSafePhotoSrc(p.image_data_url))
        .map((p) => ({
          kind: 'photo',
          url: p.image_data_url,
          caption: p.story_caption || p.slot_prompt || 'Guest Photo',
          by: p.display_name || 'Guest',
        }))
    : [];
  const sponsorPhotos = cfg.sponsor_photos.map((sp) => ({
    kind: 'photo',
    url: sp.url,
    caption: sp.caption || cfg.headline || tvState?.event?.title || 'Event Spotlight',
    by: 'Host Spotlight',
  }));

  const hostSlides = [...sponsorPhotos, ...guestPhotos];
  const houseSlides = LUDIVIC_HOUSE_ADS.map((ad) => ({ kind: 'house_ad', ad }));

  let baseSlides;
  if (!hostSlides.length) {
    baseSlides = houseSlides;
  } else {
    baseSlides = [];
    const interval = hostSlides.length <= 3 ? 1 : 2;
    let adIdx = 0;

    hostSlides.forEach((slide, idx) => {
      baseSlides.push(slide);
      if ((idx + 1) % interval === 0 && adIdx < houseSlides.length) {
        baseSlides.push(houseSlides[adIdx++]);
      }
    });

    while (adIdx < houseSlides.length) {
      baseSlides.push(houseSlides[adIdx++]);
    }
  }

  if (!includeRecap) return baseSlides;
  const activeRecap = getActiveRoundRecap();
  if (!activeRecap) return baseSlides;

  const recapSlide = { kind: 'recap', recap: activeRecap };
  if (!baseSlides.length) return [recapSlide];

  const mixed = [];
  for (const item of baseSlides) {
    mixed.push(recapSlide, item);
  }
  return mixed;
}

function renderRecapSlideBody(recap, slidePos, totalCount) {
  const wrap = el('div', 'recap-slide-card');

  const head = el('div', 'recap-slide-head');
  head.appendChild(el('span', 'recap-eyebrow-pill', 'ROUND RECAP'));
  head.appendChild(
    el('h3', 'recap-game-title', `${recap.gameTitle || 'Round'} • ${recap.roundLabel || 'Recap'}`)
  );
  wrap.appendChild(head);

  const opener = formatPublicRecapHeadline(recap.micOpener);
  if (opener) {
    wrap.appendChild(el('p', 'recap-opener-banner', opener));
  }

  const highlights = Array.isArray(recap.highlights) ? recap.highlights : [];
  if (highlights.length) {
    const grid = el('div', 'recap-highlights-grid');
    for (const item of highlights) {
      const accent = ['gold', 'emerald', 'copper', 'crimson'].includes(item?.accent)
        ? item.accent
        : 'copper';
      const card = el('article', `recap-highlight-card accent-${accent}`);
      card.appendChild(el('span', 'recap-highlight-label', String(item?.label || 'HIGHLIGHT').toUpperCase()));
      card.appendChild(el('p', 'recap-highlight-headline', item?.headline || ''));
      if (item?.detail) {
        card.appendChild(el('p', 'recap-highlight-detail', item.detail));
      }
      grid.appendChild(card);
    }
    wrap.appendChild(grid);
  }

  wrap.appendChild(
    el('p', 'photo-meta', `Round Recap • ${slidePos} of ${totalCount} • Cycling with Spotlight`)
  );
  return wrap;
}

function renderSpotlightSlideBody(slide, inviteCode, slidePos, totalCount) {
  if (slide.kind === 'recap') {
    return renderRecapSlideBody(slide.recap, slidePos, totalCount);
  }

  if (slide.kind === 'photo') {
    const wrap = el('div', 'spotlight-photo-wrap');
    const img = el('img', 'spotlight-photo');
    img.src = slide.url;
    img.alt = slide.caption;
    wrap.appendChild(img);
    wrap.appendChild(el('p', 'photo-caption', slide.caption));
    wrap.appendChild(el('p', 'photo-meta', `Shared by ${slide.by} • ${slidePos} of ${totalCount}`));
    return wrap;
  }

  const ad = slide.ad;
  const wrap = el('div', 'house-ad-card');
  wrap.setAttribute('data-ad', ad.id);

  const grid = el('div', 'house-ad-grid');

  const mainCol = el('div', 'house-ad-main');
  const brand = el('div', 'house-ad-brand');
  const logo = el('img', 'house-ad-logo');
  logo.src = '/ludivic-logo.png';
  logo.alt = 'Ludivic Logo';
  logo.width = 40;
  logo.height = 40;
  brand.appendChild(logo);
  const brandText = el('div', 'house-ad-brand-text');
  brandText.appendChild(el('span', 'house-ad-brand-name', 'LUDIVIC'));
  brandText.appendChild(el('span', 'house-ad-brand-tag', 'Your community, in play.'));
  brand.appendChild(brandText);
  mainCol.appendChild(brand);

  mainCol.appendChild(el('span', 'house-ad-eyebrow', ad.eyebrow));
  mainCol.appendChild(el('h3', 'house-ad-headline', ad.headline));
  mainCol.appendChild(el('p', 'house-ad-accent', ad.accentLine));

  if (Array.isArray(ad.latinRoots) && ad.latinRoots.length) {
    const rootsRow = el('div', 'house-ad-roots');
    ad.latinRoots.forEach((r, idx) => {
      const pill = el('div', 'root-pill');
      pill.appendChild(el('span', 'root-word', r.word));
      pill.appendChild(el('span', 'root-meaning', r.meaning));
      rootsRow.appendChild(pill);
      if (idx === 0) {
        rootsRow.appendChild(el('span', 'root-plus', '+'));
      }
    });
    mainCol.appendChild(rootsRow);
  }

  if (Array.isArray(ad.modeTags) && ad.modeTags.length) {
    const modesRow = el('div', 'house-ad-modes');
    for (const tag of ad.modeTags) {
      modesRow.appendChild(el('span', 'house-ad-mode-pill', tag));
    }
    mainCol.appendChild(modesRow);
  }

  mainCol.appendChild(el('p', 'house-ad-copy', ad.body));
  grid.appendChild(mainCol);

  const qrCol = el('div', 'house-ad-qr-col');
  qrCol.appendChild(el('span', 'house-ad-cta', ad.ctaLabel));
  const qrFrame = el('div', 'qr-frame house-ad-qr-frame');
  const qrImg = el('img', 'house-ad-qr-img');
  qrImg.alt = `Scan to join Ludivic room ${inviteCode}`;
  qrImg.width = 230;
  qrImg.height = 230;
  qrFrame.appendChild(qrImg);
  qrCol.appendChild(qrFrame);
  renderQrIntoImg(qrImg, getJoinQrUrl(inviteCode), 280);
  if (inviteCode) {
    qrCol.appendChild(el('p', 'house-ad-code', inviteCode));
  }
  qrCol.appendChild(el('span', 'house-ad-url', 'ludivic.com'));
  grid.appendChild(qrCol);

  wrap.appendChild(grid);
  wrap.appendChild(el('p', 'photo-meta', `Ludivic Promo • ${slidePos} of ${totalCount}`));
  return wrap;
}

function buildPhotoWallPanel(titleText, options = {}) {
  const panel = el('section', 'tv-panel photo-wall-panel accent-border');
  panel.appendChild(el('h2', 'panel-heading', titleText || 'Event & Ludivic Spotlight'));

  const all = getSpotlightSlides(options);
  const pos = slideIndex % all.length;
  const current = all[pos];
  const inviteCode = tvState?.event?.invite_code || '';
  panel.appendChild(renderSpotlightSlideBody(current, inviteCode, pos + 1, all.length));
  return panel;
}

function buildWelcomeView() {
  const ev = tvState.event;
  const cfg = getTvConfig();
  const split = el('div', 'stage-split stage-split-lobby');

  const qrPanel = el('section', 'tv-panel qr-card accent-border');
  qrPanel.appendChild(el('h2', 'panel-heading', 'Join the Event'));

  const brandHead = el('div', 'qr-brand-head');
  const brandLogo = el('img', 'qr-brand-logo');
  brandLogo.src = '/ludivic-logo.png';
  brandLogo.alt = 'Ludivic Logo';
  brandLogo.width = 40;
  brandLogo.height = 40;
  brandHead.appendChild(brandLogo);
  const brandText = el('div', 'qr-brand-text');
  brandText.appendChild(el('span', 'qr-brand-name', 'LUDIVIC'));
  brandText.appendChild(el('span', 'qr-brand-sub', 'Get the App • ludivic.com'));
  brandHead.appendChild(brandText);
  qrPanel.appendChild(brandHead);

  const qrFrame = el('div', 'qr-frame');
  const qrImg = el('img', 'welcome-qr-img');
  qrImg.alt = `QR Invite for room ${ev.invite_code}`;
  qrImg.width = 260;
  qrImg.height = 260;
  qrFrame.appendChild(qrImg);
  qrPanel.appendChild(qrFrame);
  renderQrIntoImg(qrImg, getJoinQrUrl(ev.invite_code), 280);
  qrPanel.appendChild(el('p', 'big-code', ev.invite_code));
  qrPanel.appendChild(
    el('p', 'welcome-subtitle', cfg.subtitle || `${(tvState.attendees || []).length} guests checked in`)
  );

  const rightNode = buildPhotoWallPanel('Host & Ludivic Spotlight', { includeRecap: false });

  split.appendChild(qrPanel);
  split.appendChild(rightNode);
  return [split];
}

function buildSocialView() {
  const cfg = getTvConfig();
  const social = tvState.social || {};
  const isIdle = social.active_block?.state !== 'active';
  const hasRecap = Boolean(getActiveRoundRecap());
  const showSpotlight = isIdle || cfg.sponsor_photos.length > 0 || hasRecap;
  const split = el('div', 'stage-split');

  const mainPanel = el('section', 'tv-panel accent-border');
  mainPanel.appendChild(el('h2', 'panel-heading', `Social Mixer • ${social.total_taps || 0} Total Taps`));
  mainPanel.appendChild(
    el(
      'h3',
      'spotlight-title',
      social.active_block?.title || cfg.subtitle || 'Mingle, Tap & Connect Across the Room'
    )
  );

  const attendees = tvState.attendees || [];
  if (attendees.length > 0) {
    const chips = el('div', 'guest-chips');
    for (const a of attendees) {
      chips.appendChild(el('span', 'guest-chip', a.display_name || 'Guest'));
    }
    mainPanel.appendChild(chips);
  } else {
    mainPanel.appendChild(el('p', 'subtle-copy', 'Scan the QR code to check in and join!'));
  }

  if (showSpotlight) {
    split.appendChild(mainPanel);
    split.appendChild(
      buildPhotoWallPanel(hasRecap ? 'Round Recap & Spotlight' : 'Event & Ludivic Spotlight')
    );
    return [split, ...(cfg.show_leaderboard ? [buildLeaderboardPanel(10)] : [])];
  }

  split.appendChild(mainPanel);
  if (cfg.show_leaderboard) split.appendChild(buildLeaderboardPanel(10));
  return [split];
}

function buildBrandedQrCard(inviteCode) {
  const card = el('aside', 'tv-panel trivia-qr-card accent-border');
  card.setAttribute('aria-label', 'Join Event QR Code');

  const brandHead = el('div', 'qr-brand-head');
  const logo = el('img', 'qr-brand-logo');
  logo.src = '/ludivic-logo.png';
  logo.alt = 'Ludivic Logo';
  logo.width = 44;
  logo.height = 44;
  brandHead.appendChild(logo);

  const brandText = el('div', 'qr-brand-text');
  brandText.appendChild(el('span', 'qr-brand-name', 'LUDIVIC'));
  brandText.appendChild(el('span', 'qr-brand-sub', 'Get the App • ludivic.com'));
  brandHead.appendChild(brandText);
  card.appendChild(brandHead);

  card.appendChild(el('p', 'corner-tag', 'SCAN TO JOIN'));

  const qrFrame = el('div', 'qr-frame trivia-qr-frame');
  const qrImg = el('img', 'trivia-qr-img');
  qrImg.alt = `Join room ${inviteCode}`;
  qrImg.width = 220;
  qrImg.height = 220;
  qrFrame.appendChild(qrImg);
  card.appendChild(qrFrame);
  renderQrIntoImg(qrImg, getJoinQrUrl(inviteCode), 240);

  card.appendChild(el('p', 'trivia-qr-code', inviteCode));
  return card;
}

function buildTriviaTop5Panel() {
  const panel = el('section', 'tv-panel trivia-leader-card');
  const teams =
    liveTrivia?.playMode === 'teams' ? liveTrivia.teams || tvState.trivia?.teams || [] : [];

  if (teams.length > 0) {
    panel.appendChild(el('h2', 'panel-heading', 'Top 5 Teams'));
    const sorted = [...teams].sort((a, b) => (b.score || 0) - (a.score || 0)).slice(0, 5);
    const list = el('div', 'mini-leader-list');
    sorted.forEach((t, idx) => {
      const row = el('div', idx === 0 ? 'mini-leader-row top-1' : 'mini-leader-row');
      row.appendChild(el('span', 'mini-leader-rank', `#${idx + 1}`));
      row.appendChild(el('span', 'mini-leader-name', t.name || 'Team'));
      row.appendChild(el('span', 'mini-leader-pts', `${t.score || 0} pts`));
      list.appendChild(row);
    });
    panel.appendChild(list);
    return panel;
  }

  panel.appendChild(el('h2', 'panel-heading', 'Top 5 Leaderboard'));
  const baseRows = new Map();
  for (const row of tvState?.leaderboard || []) {
    if (!row?.user_id) continue;
    baseRows.set(row.user_id, {
      user_id: row.user_id,
      display_name: row.display_name || 'Guest',
      trivia_points: row.trivia_points || 0,
      total_points: row.total_points || 0,
    });
  }

  const soloScores = liveTrivia?.soloScores || {};
  for (const [uid, info] of Object.entries(soloScores)) {
    const liveScore = Number(info?.score || 0);
    const existing = baseRows.get(uid);
    if (existing) {
      if (liveScore > existing.trivia_points) {
        existing.total_points += liveScore - existing.trivia_points;
        existing.trivia_points = liveScore;
      }
      if (info?.name && (!existing.display_name || existing.display_name === 'Guest')) {
        existing.display_name = info.name;
      }
    } else {
      baseRows.set(uid, {
        user_id: uid,
        display_name: info?.name || 'Player',
        trivia_points: liveScore,
        total_points: liveScore,
      });
    }
  }

  const top5 = Array.from(baseRows.values())
    .sort((a, b) => (b.total_points || 0) - (a.total_points || 0) || a.display_name.localeCompare(b.display_name))
    .slice(0, 5);

  if (!top5.length) {
    panel.appendChild(el('p', 'subtle-copy', 'Scores update live every round!'));
    return panel;
  }

  const list = el('div', 'mini-leader-list');
  top5.forEach((row, idx) => {
    const item = el('div', idx === 0 ? 'mini-leader-row top-1' : 'mini-leader-row');
    item.appendChild(el('span', 'mini-leader-rank', `#${idx + 1}`));
    item.appendChild(el('span', 'mini-leader-name', row.display_name || 'Guest'));
    item.appendChild(el('span', 'mini-leader-pts', `${row.total_points || 0} pts`));
    list.appendChild(item);
  });
  panel.appendChild(list);
  return panel;
}

function buildTriviaView() {
  const cfg = getTvConfig();
  const ev = tvState.event;
  const q = liveTrivia?.activeQuestion;
  const phase = liveTrivia?.phase || 'lobby';
  const revealed = phase === 'revealed';
  const questionText = q?.question || q?.prompt || '';

  const hasSidebar = cfg.show_join_qr || cfg.show_leaderboard;
  const layout = el('div', hasSidebar ? 'trivia-broadcast' : 'trivia-broadcast single-col');

  const qPanel = el('section', 'tv-panel trivia-main-stage accent-border');
  const metaRow = el('div', 'trivia-meta-row');
  metaRow.appendChild(
    el(
      'h2',
      'panel-heading',
      liveTrivia ? `LIVE TRIVIA • ROUND ${liveTrivia.roundNumber || 1}` : 'LIVE TRIVIA'
    )
  );
  if (liveTrivia?.questionsPerRound && q) {
    metaRow.appendChild(
      el('span', 'trivia-chip', `Q${(liveTrivia.roundQuestionIndex || 0) + 1} / ${liveTrivia.questionsPerRound}`)
    );
  }
  if (q?.genre) {
    metaRow.appendChild(el('span', 'trivia-chip', String(q.genre).toUpperCase()));
  }
  if (q?.points) {
    metaRow.appendChild(el('span', 'trivia-chip', `${q.points} PTS`));
  }
  if (revealed) {
    metaRow.appendChild(el('span', 'trivia-chip revealed', 'ANSWER REVEALED'));
  }
  qPanel.appendChild(metaRow);

  if (q && (phase === 'question' || phase === 'revealed')) {
    const qWrap = el('div', 'trivia-question-wrap');
    qWrap.appendChild(el('p', 'trivia-question', questionText));
    qPanel.appendChild(qWrap);

    const opts = el('div', 'trivia-options-grid');
    (q.options || []).forEach((opt, idx) => {
      const isCorrect = revealed && idx === q.correctIndex;
      const cls = isCorrect
        ? 'trivia-option-card correct'
        : revealed
          ? 'trivia-option-card dimmed'
          : 'trivia-option-card';
      const card = el('div', cls);
      card.appendChild(el('span', 'option-letter', String.fromCharCode(65 + idx)));
      card.appendChild(el('span', 'option-text', opt));
      opts.appendChild(card);
    });
    qPanel.appendChild(opts);
  } else {
    const hasRecap = Boolean(getActiveRoundRecap());
    const banner = el('div', 'idle-stage-banner');
    banner.appendChild(
      el('span', 'eyebrow', phase === 'round_complete' ? 'ROUND COMPLETE' : 'BETWEEN ROUNDS • GET READY')
    );
    banner.appendChild(
      el(
        'span',
        'idle-stage-title',
        phase === 'round_complete'
          ? hasRecap
            ? `Round ${liveTrivia?.roundNumber || 1} Recap • Next Round Starting Soon`
            : `Round ${liveTrivia?.roundNumber || 1} Complete — Next Round Starting Soon!`
          : 'Trivia Night Is Live — Scan QR to Join on Your Phone'
      )
    );
    qPanel.appendChild(banner);

    const all = getSpotlightSlides({ includeGuestPhotos: true });
    const pos = slideIndex % all.length;
    qPanel.appendChild(renderSpotlightSlideBody(all[pos], ev.invite_code, pos + 1, all.length));
  }

  layout.appendChild(qPanel);

  if (hasSidebar) {
    const sidebar = el('aside', 'trivia-sidebar');
    if (cfg.show_join_qr) {
      sidebar.appendChild(buildBrandedQrCard(ev.invite_code));
    }
    if (cfg.show_leaderboard) {
      sidebar.appendChild(buildTriviaTop5Panel());
    }
    layout.appendChild(sidebar);
  }

  return [layout];
}

function maskVowelsForTv(phrase) {
  return String(phrase || '')
    .toUpperCase()
    .replace(/[AEIOU]/g, '_');
}

function buildWordGamesView() {
  const cfg = getTvConfig();
  const split = el('div', 'stage-split');
  const panel = el('section', 'tv-panel accent-border');

  const subMode = liveWord?.subMode || 'WORD_ANAGRAM_BLITZ';
  const phase = liveWord?.phase || 'lobby';
  panel.appendChild(
    el('h2', 'panel-heading', subMode === 'WORD_ANAGRAM_BLITZ' ? 'Word Game • Anagram Blitz' : 'Word Game • Missing Vowels')
  );

  const anagramLetters = Array.isArray(liveWord?.anagramPrompt?.shuffledLetters)
    ? liveWord.anagramPrompt.shuffledLetters.join('')
    : liveWord?.anagramPrompt?.scrambled || '';
  const vowelMasked = liveWord?.vowelPrompt?.masked || maskVowelsForTv(liveWord?.vowelPrompt?.phrase);
  const promptText = subMode === 'WORD_ANAGRAM_BLITZ' ? anagramLetters : vowelMasked;
  const category =
    subMode === 'WORD_ANAGRAM_BLITZ'
      ? liveWord?.anagramPrompt?.hint || liveWord?.anagramPrompt?.category
      : liveWord?.vowelPrompt?.category;

  if (phase === 'playing' && promptText) {
    if (category) {
      panel.appendChild(
        el(
          'span',
          'progress-banner',
          subMode === 'WORD_ANAGRAM_BLITZ' ? `HINT: ${category}` : `CATEGORY: ${category}`
        )
      );
    }
    const tiles = el('div', 'word-tiles');
    for (const ch of String(promptText).split('')) {
      tiles.appendChild(el('span', 'word-tile', ch === ' ' ? '·' : ch));
    }
    panel.appendChild(tiles);
  } else if (phase === 'round_complete' || phase === 'revealed') {
    const answer =
      subMode === 'WORD_ANAGRAM_BLITZ'
        ? liveWord?.anagramPrompt?.bonusWord || liveWord?.anagramPrompt?.word
        : liveWord?.vowelPrompt?.phrase || liveWord?.vowelPrompt?.answer;
    const banner = el('div', 'idle-stage-banner');
    banner.appendChild(
      el('span', 'eyebrow', subMode === 'WORD_ANAGRAM_BLITZ' ? 'MASTER BONUS WORD' : 'THE PHRASE WAS')
    );
    banner.appendChild(el('span', 'idle-stage-title', answer || 'ROUND COMPLETE'));
    panel.appendChild(banner);

    const all = getSpotlightSlides({ includeGuestPhotos: true });
    const pos = slideIndex % all.length;
    panel.appendChild(renderSpotlightSlideBody(all[pos], tvState?.event?.invite_code || '', pos + 1, all.length));
  } else {
    const banner = el('div', 'idle-stage-banner');
    banner.appendChild(el('span', 'eyebrow', 'WORD GAMES • NEXT ROUND STARTING SOON'));
    banner.appendChild(
      el('span', 'idle-stage-title', 'Watch this screen for scrambled letters and race to solve on your phone!')
    );
    panel.appendChild(banner);

    const all = getSpotlightSlides({ includeGuestPhotos: true });
    const pos = slideIndex % all.length;
    panel.appendChild(renderSpotlightSlideBody(all[pos], tvState?.event?.invite_code || '', pos + 1, all.length));
  }

  split.appendChild(panel);
  if (cfg.show_leaderboard) split.appendChild(buildLeaderboardPanel(10));
  return [split];
}

function buildTelestrationsSvg(strokes) {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 100');
  svg.setAttribute('class', 'tele-svg');

  if (!Array.isArray(strokes)) return svg;
  for (const stroke of strokes) {
    const pts = stroke?.points;
    if (!Array.isArray(pts) || pts.length === 0) continue;
    let d = `M ${(pts[0].x * 100).toFixed(2)} ${(pts[0].y * 100).toFixed(2)}`;
    for (let i = 1; i < pts.length; i++) {
      d += ` L ${(pts[i].x * 100).toFixed(2)} ${(pts[i].y * 100).toFixed(2)}`;
    }
    if (pts.length === 1) d += ` l 0.1 0.1`;

    const path = document.createElementNS(svgNS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', typeof stroke.color === 'string' ? stroke.color : '#000000');
    path.setAttribute('stroke-width', String(Math.max(0.8, (stroke.width || 6) * 0.25)));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.appendChild(path);
  }
  return svg;
}

function buildPartyModeView() {
  const cfg = getTvConfig();
  const cp = liveParty || tvState.party?.catchphrase;
  const cpPhase = cp?.phase || cp?.status || 'lobby';
  const tele = tvState.party?.telestrations;
  const nodes = [];

  const hasCpBoard = Boolean(cp && cpPhase !== 'lobby');
  const hasTele = Boolean(tele && tele.status !== 'lobby');
  const partyActive = hasCpBoard || hasTele;
  const hasRecap = Boolean(getActiveRoundRecap());

  if (hasCpBoard) {
    const board = el('section', 'tv-panel accent-border');
    board.appendChild(
      el('h2', 'panel-heading', `Party Catchphrase • First to ${cp.pointsToWin ?? cp.points_to_win ?? 7}`)
    );
    const versus = el('div', 'score-versus');
    const teamA = el('div', 'team-score-box a');
    teamA.appendChild(el('p', 'panel-heading', 'TEAM A'));
    teamA.appendChild(el('p', 'team-score-val', String(cp.teamAScore ?? cp.team_a_score ?? 0)));
    const vs = el('p', 'big-code', 'VS');
    const teamB = el('div', 'team-score-box b');
    teamB.appendChild(el('p', 'panel-heading', 'TEAM B'));
    teamB.appendChild(el('p', 'team-score-val', String(cp.teamBScore ?? cp.team_b_score ?? 0)));
    versus.appendChild(teamA);
    versus.appendChild(vs);
    versus.appendChild(teamB);
    board.appendChild(versus);

    let holderName = cp.active_holder_name || null;
    if (!holderName && cp.activeHolderUserId && Array.isArray(cp.roster)) {
      const found = cp.roster.find((p) => p.userId === cp.activeHolderUserId);
      holderName = found?.displayName || null;
    }
    const statusLine =
      cpPhase === 'match_over'
        ? `TEAM ${cp.winnerTeam || ''} WINS THE MATCH!`
        : cpPhase === 'round_over'
          ? `Round ${cp.roundNumber ?? cp.round_number ?? 1} Complete!`
          : holderName
            ? `Hot Device Holder: ${holderName}`
            : `Round ${cp.roundNumber ?? cp.round_number ?? 1} • Secret words stay phone-only!`;
    board.appendChild(el('p', 'subtle-copy', statusLine));
    nodes.push(board);
  }

  if (hasTele) {
    const tPanel = el('section', 'tv-panel accent-border');
    tPanel.appendChild(el('h2', 'panel-heading', `Telestrations Sketch • ${String(tele.status || 'lobby').toUpperCase()}`));

    if (tele.reveal_chain) {
      tPanel.appendChild(
        el('div', 'progress-banner', `ORIGINAL SEED PROMPT: "${tele.reveal_chain.seed_prompt}"`)
      );
      const grid = el('div', 'tele-steps');
      for (const entry of tele.reveal_chain.entries || []) {
        const card = el('article', 'tele-card');
        card.appendChild(
          el('span', 'clue-tag', `STEP ${entry.step_number + 1} • ${entry.author_name}`)
        );
        if (entry.entry_type === 'draw' && entry.drawing_data) {
          card.appendChild(buildTelestrationsSvg(entry.drawing_data));
        } else {
          card.appendChild(el('p', 'cast-char', `"${entry.guess_text || 'No guess'}"`));
        }
        grid.appendChild(card);
      }
      tPanel.appendChild(grid);
    } else {
      tPanel.appendChild(
        el(
          'p',
          'subtle-copy',
          `Step ${(tele.current_step || 0) + 1} of ${tele.total_steps || 1} (${String(tele.step_type || 'draw').toUpperCase()}) in progress on phones!`
        )
      );
    }
    nodes.push(tPanel);
  }

  if (!partyActive || hasRecap) {
    nodes.push(buildPhotoWallPanel(hasRecap ? 'Round Recap & Spotlight' : 'Up Next: Party Mode • Spotlight'));
  }

  if (cfg.show_leaderboard) nodes.push(buildLeaderboardPanel(8));
  return nodes;
}

function buildMysteryViews(mm) {
  const sess = mm?.session;
  const phase = sess?.phase || 'lobby';
  const ev = tvState.event;
  const nodes = [];

  if (phase === 'lobby') {
    const grid = el('div', 'stage-split stage-split-lobby');
    const qrPanel = el('section', 'tv-panel qr-card accent-border');
    qrPanel.appendChild(el('h2', 'panel-heading', 'Join the Mystery'));
    const qrFrame = el('div', 'qr-frame');
    const qrImg = el('img');
    qrImg.alt = `QR Invite for room ${ev.invite_code}`;
    qrImg.width = 210;
    qrImg.height = 210;
    qrFrame.appendChild(qrImg);
    qrPanel.appendChild(qrFrame);
    renderQrIntoImg(qrImg, getJoinQrUrl(ev.invite_code), 210);
    qrPanel.appendChild(el('p', 'big-code', ev.invite_code));

    const rosterPanel = el('section', 'tv-panel');
    const guests = mm.lobby_guests || [];
    rosterPanel.appendChild(el('h2', 'panel-heading', `Checked-In Guests (${guests.length})`));
    const chips = el('div', 'guest-chips');
    for (const g of guests) chips.appendChild(el('span', 'guest-chip', g.display_name || 'Guest'));
    rosterPanel.appendChild(chips);
    grid.appendChild(qrPanel);
    grid.appendChild(rosterPanel);
    nodes.push(grid);
    nodes.push(buildPhotoWallPanel('Host & Ludivic Spotlight'));
    return nodes;
  }

  if (phase === 'act1_mingle') {
    const hero = el('section', 'hero-spotlight');
    hero.appendChild(el('span', 'eyebrow', 'ACT 1 IN PROGRESS'));
    hero.appendChild(el('h2', 'spotlight-title', `Welcome to ${mm.pack_title || 'Mystery Night'}`));
    hero.appendChild(
      el(
        'p',
        'subtle-copy',
        `Toast with ${mm.victim_name || 'our guest of honor'}, stay in character, and complete your 3 Social Objectives.`
      )
    );
    if (mm.progress) {
      hero.appendChild(
        el(
          'div',
          'progress-banner',
          `Objectives Completed: ${mm.progress.objectives_completed} / ${mm.progress.objectives_total}`
        )
      );
    }
    nodes.push(hero);
  } else if (phase === 'murder_reveal') {
    const murder = el('section', 'hero-spotlight murder');
    murder.appendChild(el('span', 'eyebrow', 'CRIME SCENE DISCOVERY'));
    murder.appendChild(el('h2', 'spotlight-title', `${(mm.victim_name || 'VICTIM').toUpperCase()} IS DEAD!`));
    murder.appendChild(el('p', 'subtle-copy', mm.victim_cause_of_death || 'Foul play confirmed.'));
    nodes.push(murder);
  } else if (phase === 'act2_investigation') {
    if (mm.victim_cause_of_death) {
      const strip = el('div', 'victim-strip');
      strip.appendChild(el('strong', null, `VICTIM: ${mm.victim_name}`));
      strip.appendChild(el('span', 'subtle-copy', mm.victim_cause_of_death));
      nodes.push(strip);
    }
    const split = el('div', 'stage-split');
    const castPanel = el('section', 'tv-panel');
    const roster = mm.cast_roster || [];
    castPanel.appendChild(el('h2', 'panel-heading', `Suspect Cast Board (${roster.length})`));
    const grid = el('div', 'cast-grid');
    for (const m of roster) {
      const card = el('article', 'cast-card');
      card.appendChild(el('h3', 'cast-char', m.character_name || 'VIP Guest'));
      card.appendChild(el('p', 'cast-player', m.display_name || 'Player'));
      card.appendChild(el('p', 'cast-meta', m.archetype || 'VIP Detective'));
      const badges = el('div', 'badge-row');
      if (m.prop_name) badges.appendChild(el('span', 'mini-badge', m.prop_name));
      if (m.lipstick_marks > 0) {
        badges.appendChild(
          el('span', 'mini-badge crimson', m.disqualified_from_innocent ? `${m.lipstick_marks}/3 DQ` : `${m.lipstick_marks}/3 MARKS`)
        );
      }
      if (m.is_off_duty) badges.appendChild(el('span', 'mini-badge emerald', 'OFF DUTY'));
      if (badges.childNodes.length) card.appendChild(badges);
      grid.appendChild(card);
    }
    castPanel.appendChild(grid);

    const evPanel = el('section', 'tv-panel');
    evPanel.appendChild(el('h2', 'panel-heading', 'Forensic Evidence & Room Feed'));
    const list = el('div', 'evidence-list');
    for (const c of mm.public_clues || []) {
      const item = el('article', 'clue-item');
      item.appendChild(el('span', 'clue-tag', `PUBLIC CLUE #${c.clue_number}`));
      item.appendChild(el('p', null, c.clue_text));
      list.appendChild(item);
    }
    for (const f of mm.public_feed || []) {
      list.appendChild(el('article', 'feed-item', f.payload?.summary_text || f.power_code));
    }
    evPanel.appendChild(list);

    split.appendChild(castPanel);
    split.appendChild(evPanel);
    nodes.push(split);
  } else if (phase === 'voting') {
    const vote = el('section', 'hero-spotlight');
    vote.appendChild(el('span', 'eyebrow', 'BALLOT BOX OPEN'));
    vote.appendChild(el('h2', 'spotlight-title', 'Police Have Arrived — Cast Your Vote'));
    if (mm.progress) {
      vote.appendChild(
        el(
          'div',
          'progress-banner',
          `Ballots Submitted: ${mm.progress.ballots_submitted} / ${mm.progress.total_voters}`
        )
      );
    }
    nodes.push(vote);
  } else if (sess?.results_summary) {
    const results = sess.results_summary;
    const step = phase === 'completed' ? 4 : Math.max(1, sess.reveal_step || 1);
    const split = el('div', 'stage-split');
    const tally = el('section', 'tv-panel');
    tally.appendChild(el('h2', 'panel-heading', 'Beat 1 • Accusation Tally'));
    for (const t of results.accused_tally || []) {
      const row = el('div', 'tally-row');
      row.appendChild(el('span', null, t.character_name));
      row.appendChild(el('span', 'tally-votes', `${t.votes} votes`));
      tally.appendChild(row);
    }
    split.appendChild(tally);
    if (step >= 2) {
      const killer = el('section', 'tv-panel killer-card');
      killer.appendChild(el('h2', 'panel-heading', 'Beat 2 • The True Killer'));
      killer.appendChild(el('p', 'killer-name', results.killer_character_name || 'Unknown'));
      killer.appendChild(el('p', 'cast-player', `Played by ${results.killer_display_name || 'Guest'}`));
      killer.appendChild(el('p', 'subtle-copy', results.true_motive_label || ''));
      split.appendChild(killer);
    }
    nodes.push(split);
    if (step >= 4) {
      const podium = el('section', 'tv-panel');
      podium.appendChild(el('h2', 'panel-heading', 'Beat 4 • Awards Podium'));
      const pGrid = el('div', 'podium-grid');
      [
        ['SUPER SLEUTHS', (results.super_sleuths || []).map((w) => w.display_name).join(', ') || 'None'],
        ['BEST ACTOR', (results.best_actor_winners || []).map((w) => w.display_name).join(', ') || 'No votes'],
        ['BEST DRESSED', (results.best_dressed_winners || []).map((w) => w.display_name).join(', ') || 'No votes'],
      ].forEach(([lbl, val]) => {
        const card = el('article', 'podium-card');
        card.appendChild(el('span', 'podium-label', lbl));
        card.appendChild(el('p', 'podium-value', val));
        pGrid.appendChild(card);
      });
      podium.appendChild(pGrid);
      nodes.push(podium);
    }
    if (phase === 'completed') {
      nodes.push(buildPhotoWallPanel('Host & Ludivic Spotlight'));
    }
  }
  return nodes;
}

function isSpotlightCurrentlyVisible() {
  if (!tvState?.event) return false;
  const cfg = getTvConfig();
  if (cfg.screen_mode === 'leaderboard') return false;
  if (cfg.screen_mode === 'welcome' || cfg.screen_mode === 'photos') return true;
  if (getActiveRoundRecap()) return true;

  const mode = tvState.event.active_mode || 'social';
  if (mode === 'photos') return true;

  if (mode === 'trivia') {
    const q = liveTrivia?.activeQuestion;
    const phase = liveTrivia?.phase || 'lobby';
    return !q || (phase !== 'question' && phase !== 'revealed');
  }

  if (mode === 'word_games') {
    const subMode = liveWord?.subMode || 'WORD_ANAGRAM_BLITZ';
    const phase = liveWord?.phase || 'lobby';
    const hasPrompt =
      subMode === 'WORD_ANAGRAM_BLITZ'
        ? Boolean(liveWord?.anagramPrompt)
        : Boolean(liveWord?.vowelPrompt);
    return phase !== 'playing' || !hasPrompt;
  }

  if (mode === 'party') {
    const cp = liveParty || tvState.party?.catchphrase;
    const cpPhase = cp?.phase || cp?.status || 'lobby';
    const tele = tvState.party?.telestrations;
    if (cp && cpPhase === 'playing') return false;
    if (cp && (cpPhase === 'round_over' || cpPhase === 'match_over')) {
      return Boolean(getActiveRoundRecap());
    }
    const partyActive = (cp && cpPhase !== 'lobby') || (tele && tele.status !== 'lobby');
    return !partyActive;
  }

  if (mode === 'murder_mystery') {
    const mmPhase = tvState.murder_mystery?.session?.phase || 'lobby';
    return mmPhase === 'lobby' || mmPhase === 'completed';
  }

  // Social mode
  const social = tvState.social || {};
  return social.active_block?.state !== 'active' || cfg.sponsor_photos.length > 0;
}

function renderTvState() {
  if (!tvState?.event) return;
  applyBrandingChrome();
  updateClockDisplay();

  const mmPhase = tvState.murder_mystery?.session?.phase || 'lobby';
  if (lastMysteryPhase && lastMysteryPhase !== 'murder_reveal' && mmPhase === 'murder_reveal') {
    showMurderOverlay(tvState.murder_mystery?.victim_name);
  }
  lastMysteryPhase = mmPhase;

  const cfg = getTvConfig();
  const mode = tvState.event.active_mode || 'social';

  let nodes = [];
  if (cfg.screen_mode === 'welcome') {
    nodes = buildWelcomeView();
  } else if (cfg.screen_mode === 'leaderboard') {
    nodes = [buildLeaderboardPanel(15)];
  } else if (cfg.screen_mode === 'photos' || mode === 'photos') {
    const split = el('div', 'stage-split');
    split.appendChild(
      buildPhotoWallPanel(getActiveRoundRecap() ? 'Photo Story Recap & Wall' : 'Live Event Photo Wall')
    );
    if (cfg.show_leaderboard) split.appendChild(buildLeaderboardPanel(10));
    nodes = [split];
  } else if (mode === 'murder_mystery') {
    nodes = buildMysteryViews(tvState.murder_mystery);
  } else if (mode === 'trivia') {
    nodes = buildTriviaView();
  } else if (mode === 'word_games') {
    nodes = buildWordGamesView();
  } else if (mode === 'party') {
    nodes = buildPartyModeView();
  } else {
    nodes = buildSocialView();
  }

  tvStage.replaceChildren(...nodes);
}

async function clearRealtimeChannels() {
  if (!supabaseClient || !activeChannels.length) {
    activeChannels = [];
    return;
  }
  for (const ch of activeChannels) {
    try {
      await supabaseClient.removeChannel(ch);
    } catch {
      // ignore
    }
  }
  activeChannels = [];
  subscribedEventId = null;
  subscribedMysteryId = null;
}

async function syncRealtimeSubscriptions() {
  const eventId = tvState?.event?.id || null;
  const mysteryId = tvState?.murder_mystery?.session?.id || null;
  if (!eventId) return;
  if (eventId === subscribedEventId && mysteryId === subscribedMysteryId) return;

  const client = await ensureSupabaseClient();
  if (!client) return;

  if (eventId !== subscribedEventId) {
    await clearRealtimeChannels();
    subscribedEventId = eventId;

    const studioCh = client
      .channel(`tv_studio:${eventId}`)
      .on('broadcast', { event: 'tv_config_updated' }, () => void refreshState())
      .on('broadcast', { event: 'mode_changed' }, () => void refreshState())
      .on('broadcast', { event: 'round_recap' }, ({ payload }) => {
        liveRecap = payload?.recap ? payload : null;
        handlePossibleRecapChange();
        renderTvState();
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          tvConnDot.textContent = 'LIVE SYNC';
          tvConnDot.classList.remove('offline');
          void studioCh.send({ type: 'broadcast', event: 'tv_recap_request_sync', payload: {} });
        }
      });

    const triviaCh = client
      .channel(`trivia:${eventId}`)
      .on('broadcast', { event: 'trivia_state' }, ({ payload }) => {
        liveTrivia = payload;
        handlePossibleRecapChange();
        renderTvState();
        if (payload?.phase === 'revealed' || payload?.phase === 'round_complete') {
          void refreshState();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void triviaCh.send({ type: 'broadcast', event: 'trivia_request_sync', payload: {} });
        }
      });

    const wordCh = client
      .channel(`word_game:${eventId}`)
      .on('broadcast', { event: 'word_game_state' }, ({ payload }) => {
        liveWord = payload?.state || payload;
        handlePossibleRecapChange();
        renderTvState();
        if (liveWord?.phase === 'round_complete') {
          void refreshState();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void wordCh.send({ type: 'broadcast', event: 'word_game_request_sync', payload: {} });
        }
      });

    const partyCh = client
      .channel(`party_mode:${eventId}`)
      .on('broadcast', { event: 'party_state' }, ({ payload }) => {
        liveParty = payload?.state || payload;
        handlePossibleRecapChange();
        renderTvState();
        const cpPhase = liveParty?.phase || liveParty?.status;
        if (cpPhase === 'round_over' || cpPhase === 'match_over') {
          void refreshState();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void partyCh.send({ type: 'broadcast', event: 'party_request_sync', payload: {} });
        }
      });

    const photoCh = client
      .channel(`photos:${eventId}`)
      .on('broadcast', { event: 'photo_refresh' }, () => void refreshState())
      .on('broadcast', { event: 'photo_config' }, () => void refreshState())
      .subscribe();

    activeChannels.push(studioCh, triviaCh, wordCh, partyCh, photoCh);
  }

  if (mysteryId && mysteryId !== subscribedMysteryId) {
    subscribedMysteryId = mysteryId;
    const mmCh = client
      .channel(`room:${mysteryId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'MURDER_TRIGGERED' }, () => {
        showMurderOverlay(tvState?.murder_mystery?.victim_name);
        void refreshState();
      })
      .on('broadcast', { event: 'BREAKING_NEWS_FREEZE' }, ({ payload }) => {
        showFreezeOverlay(payload?.actor_name);
        void refreshState();
      })
      .on('broadcast', { event: 'THE_WILL_OPENED' }, () => void refreshState())
      .on('broadcast', { event: 'BALLOT_PROGRESS' }, () => void refreshState())
      .subscribe();
    activeChannels.push(mmCh);
  }
}

async function refreshState() {
  if (!currentCode) return;
  try {
    const data = await fetchEventTvState(currentCode);
    if (data?.event) {
      tvState = data;
      handlePossibleRecapChange();
      renderTvState();
      void syncRealtimeSubscriptions();
    }
  } catch {
    tvConnDot.textContent = 'POLLING';
    tvConnDot.classList.add('offline');
  }
}

async function connectToRoom(rawCode) {
  const clean = normalizeCode(rawCode);
  if (!clean) {
    setEntryError('Enter the 6-character event code shown on the Ludivic Host screen.');
    return;
  }

  setEntryError('');
  launchBtn.disabled = true;
  launchBtn.textContent = 'Connecting...';
  try {
    const data = await fetchEventTvState(clean);
    if (!data?.event) {
      setEntryError(`No active Ludivic event matched room code "${clean}". Double-check the Host screen.`);
      return;
    }

    currentCode = data.event.invite_code || clean;
    tvState = data;
    liveTrivia = null;
    liveWord = null;
    liveParty = null;
    liveRecap = null;
    lastRecapKey = '';
    lastMysteryPhase = data.murder_mystery?.session?.phase || 'lobby';
    saveRecentCode(currentCode);
    try {
      window.history.replaceState(null, '', `/tv/${encodeURIComponent(currentCode)}`);
    } catch {
      // ignore
    }

    entryView.hidden = true;
    tvView.hidden = false;
    window.scrollTo(0, 0);
    renderTvState();
    void syncRealtimeSubscriptions();
    void acquireWakeLock();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => void refreshState(), 4000);
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(updateClockDisplay, 1000);
    scheduleNextSlide();
  } catch (err) {
    setEntryError(`Could not reach Ludivic live server (${err?.message || 'network error'}).`);
  } finally {
    launchBtn.disabled = false;
    launchBtn.textContent = 'Launch Big Screen';
  }
}

function disconnectToEntry() {
  if (pollTimer) clearInterval(pollTimer);
  if (clockTimer) clearInterval(clockTimer);
  if (slideTimer) clearTimeout(slideTimer);
  pollTimer = null;
  clockTimer = null;
  slideTimer = null;
  void clearRealtimeChannels();
  currentCode = '';
  tvState = null;
  liveTrivia = null;
  liveWord = null;
  liveParty = null;
  liveRecap = null;
  lastRecapKey = '';
  lastMysteryPhase = null;
  lastQrCodeRendered = '';
  document.body.setAttribute('data-theme', 'electric');
  document.body.setAttribute('data-font', 'modern');
  if (tvWorkspace) tvWorkspace.classList.remove('is-trivia');
  try {
    window.history.replaceState(null, '', '/tv');
  } catch {
    // ignore
  }
  tvView.hidden = true;
  entryView.hidden = false;
  window.scrollTo(0, 0);
  renderRecentChips();
  codeInput.focus();
}

codeForm.addEventListener('submit', (e) => {
  e.preventDefault();
  void connectToRoom(codeInput.value);
});

btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnSound.setAttribute('aria-pressed', String(soundEnabled));
  btnSound.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
  if (soundEnabled) ensureAudioContext();
});

btnFullscreen.addEventListener('click', () => {
  if (!document.fullscreenElement) {
    void document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    void document.exitFullscreen?.().catch(() => {});
  }
});

btnSwitchRoom.addEventListener('click', disconnectToEntry);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !tvView.hidden) {
    void acquireWakeLock();
    void refreshState();
  }
});

renderRecentChips();
const initialCode = extractInitialCode();
if (initialCode) {
  let robotsMeta = document.querySelector('meta[name="robots"]');
  if (!robotsMeta) {
    robotsMeta = document.createElement('meta');
    robotsMeta.setAttribute('name', 'robots');
    document.head.appendChild(robotsMeta);
  }
  robotsMeta.setAttribute('content', 'noindex, nofollow');

  codeInput.value = initialCode;
  void connectToRoom(initialCode);
}
