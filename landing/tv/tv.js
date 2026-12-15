const SUPABASE_URL = 'https://fpyaipqcesbycyanflsq.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImZweWFpcHFjZXNieWN5YW5mbHNxIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTQ3MDUxNDAsImV4cCI6MjExMDI4MTE0MH0.yK4GcpBWzkiM7lk3qSZFJplzRcrI-lJ_iA9xeN01CRk';

const PHASE_LABELS = {
  lobby: 'LOBBY • CHECK-IN OPEN',
  act1_mingle: 'ACT 1 • SOCIAL MINGLE',
  murder_reveal: 'BREAKING • MURDER REVEALED',
  act2_investigation: 'ACT 2 • INVESTIGATION',
  voting: 'FINAL • POLICE BALLOTS',
  solution_reveal: 'SOLUTION REVEAL',
  completed: 'CASE ARCHIVED',
};

const RECENT_STORAGE_KEY = 'ludivic_recent_tv_codes';

const entryView = document.getElementById('entry-view');
const tvView = document.getElementById('tv-view');
const codeForm = document.getElementById('code-form');
const codeInput = document.getElementById('room-code-input');
const launchBtn = document.getElementById('launch-btn');
const entryError = document.getElementById('entry-error');
const recentWrap = document.getElementById('recent-rooms-wrap');
const recentRooms = document.getElementById('recent-rooms');

const tvEventTag = document.getElementById('tv-event-tag');
const tvPackTitle = document.getElementById('tv-pack-title');
const tvClockBox = document.getElementById('tv-clock-box');
const tvClockValue = document.getElementById('tv-clock-value');
const tvClockStatus = document.getElementById('tv-clock-status');
const tvPhaseBadge = document.getElementById('tv-phase-badge');
const tvConnDot = document.getElementById('tv-conn-dot');
const tvStage = document.getElementById('tv-stage');
const btnSound = document.getElementById('btn-sound');
const btnFullscreen = document.getElementById('btn-fullscreen');
const btnSwitchRoom = document.getElementById('btn-switch-room');
const murderOverlay = document.getElementById('murder-overlay');
const murderOverlaySub = document.getElementById('murder-overlay-sub');
const freezeOverlay = document.getElementById('freeze-overlay');
const freezeOverlaySub = document.getElementById('freeze-overlay-sub');

let currentCode = '';
let tvState = null;
let lastPhase = null;
let pollTimer = null;
let clockTimer = null;
let freezeTimeout = null;
let murderTimeout = null;
let supabaseClient = null;
let realtimeChannel = null;
let subscribedSessionId = null;
let qrModulePromise = null;
let soundEnabled = false;
let audioCtx = null;
let wakeLock = null;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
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
    // ignore storage errors on locked browsers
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
    const notes = [73.42, 110, 146.83, 174.61, 207.65];
    notes.forEach((freq) => {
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
    // ignore audio failures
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
    // ignore audio failures
  }
}

async function acquireWakeLock() {
  try {
    if ('wakeLock' in navigator && document.visibilityState === 'visible') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Wake Lock optional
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

async function fetchTvState(code) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_mystery_tv_state`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ p_invite_code: code }),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return await res.json();
}

function updateClockDisplay() {
  const sess = tvState?.session;
  const phase = sess?.phase || 'lobby';
  if (!sess || (phase !== 'act1_mingle' && phase !== 'act2_investigation')) {
    tvClockBox.hidden = true;
    return;
  }
  tvClockBox.hidden = false;
  if (sess.paused_remaining_sec !== null && sess.paused_remaining_sec !== undefined) {
    tvClockValue.textContent = formatClock(sess.paused_remaining_sec);
    tvClockStatus.textContent = 'PAUSED';
    return;
  }
  const rem = sess.phase_ends_at
    ? Math.max(0, Math.floor((new Date(sess.phase_ends_at).getTime() - Date.now()) / 1000))
    : 0;
  tvClockValue.textContent = formatClock(rem);
  tvClockStatus.textContent = 'LIVE';
}

function buildLobbyView(data) {
  const grid = el('div', 'stage-split stage-split-lobby');

  const qrPanel = el('section', 'tv-panel qr-card');
  qrPanel.appendChild(el('h2', 'panel-heading', 'Scan or Enter Code'));
  const qrFrame = el('div', 'qr-frame');
  const qrImg = el('img');
  qrImg.alt = `QR Invite for room ${data.invite_code}`;
  qrImg.width = 220;
  qrImg.height = 220;
  qrFrame.appendChild(qrImg);
  qrPanel.appendChild(qrFrame);
  qrPanel.appendChild(el('p', 'big-code', data.invite_code));
  qrPanel.appendChild(
    el('p', 'subtle-copy', 'Open Ludivic on your phone and scan or enter this room code.')
  );

  void getQrLib().then((mod) => {
    const QRCode = mod?.default || mod;
    if (!QRCode?.toDataURL) return;
    QRCode.toDataURL(`ludivic://invite/${data.invite_code}`, {
      width: 220,
      margin: 1,
      color: { dark: '#0A0A10', light: '#FFFFFF' },
    })
      .then((url) => {
        qrImg.src = url;
      })
      .catch(() => {});
  });

  const rosterPanel = el('section', 'tv-panel');
  const guests = data.lobby_guests || [];
  rosterPanel.appendChild(el('h2', 'panel-heading', `Checked-In Guests (${guests.length})`));

  if (guests.length === 0) {
    rosterPanel.appendChild(
      el('p', 'subtle-copy', 'Waiting for guests to check in from their phones...')
    );
  } else {
    const chips = el('div', 'guest-chips');
    for (const g of guests) {
      chips.appendChild(el('span', 'guest-chip', g.display_name || 'Guest'));
    }
    rosterPanel.appendChild(chips);
  }

  rosterPanel.appendChild(
    el(
      'p',
      'subtle-copy',
      data.session
        ? 'Roles are being prepared. Watch your phone for your secret Dossier!'
        : 'Host is configuring the Murder Mystery pack on their phone.'
    )
  );

  grid.appendChild(qrPanel);
  grid.appendChild(rosterPanel);
  return grid;
}

function buildCastPanel(roster) {
  const panel = el('section', 'tv-panel');
  panel.appendChild(el('h2', 'panel-heading', `Suspect Cast Board (${roster.length})`));

  const grid = el('div', 'cast-grid');
  for (const m of roster) {
    const card = el('article', 'cast-card');
    card.appendChild(el('h3', 'cast-char', m.character_name || 'VIP Guest'));
    card.appendChild(el('p', 'cast-player', m.display_name || 'Player'));
    card.appendChild(el('p', 'cast-meta', m.archetype || 'VIP Detective'));

    const badges = el('div', 'badge-row');
    if (m.prop_name) {
      badges.appendChild(el('span', 'mini-badge', m.prop_name));
    }
    if (m.lipstick_marks > 0) {
      badges.appendChild(
        el(
          'span',
          'mini-badge crimson',
          m.disqualified_from_innocent
            ? `${m.lipstick_marks}/3 MARKS • DQ`
            : `${m.lipstick_marks}/3 MARKS`
        )
      );
    }
    if (m.is_off_duty) {
      badges.appendChild(el('span', 'mini-badge emerald', 'OFF DUTY / MASK OFF'));
    }
    if (badges.childNodes.length) card.appendChild(badges);
    grid.appendChild(card);
  }
  panel.appendChild(grid);
  return panel;
}

function buildEvidencePanel(data) {
  const panel = el('section', 'tv-panel');
  panel.appendChild(el('h2', 'panel-heading', 'Forensic Evidence & Room Feed'));

  const progress = data.progress;
  if (progress) {
    panel.appendChild(
      el(
        'div',
        'progress-banner',
        `Objectives Completed: ${progress.objectives_completed} / ${progress.objectives_total}`
      )
    );
  }

  const clues = data.public_clues || [];
  const feed = data.public_feed || [];

  if (clues.length === 0 && feed.length === 0) {
    panel.appendChild(
      el(
        'p',
        'subtle-copy',
        'Public clues unlocked by characters, room dispatches, and power flashes will appear live here.'
      )
    );
    return panel;
  }

  const list = el('div', 'evidence-list');
  for (const c of clues) {
    const item = el('article', 'clue-item');
    item.appendChild(el('span', 'clue-tag', `PUBLIC CLUE #${c.clue_number}`));
    item.appendChild(el('p', null, c.clue_text));
    list.appendChild(item);
  }
  for (const f of feed) {
    const text = f.payload?.summary_text || f.power_code || 'Room Event';
    list.appendChild(el('article', 'feed-item', text));
  }
  panel.appendChild(list);
  return panel;
}

function buildRevealView(data) {
  const wrap = el('div', 'tv-stage');
  wrap.style.padding = '0';
  const results = data.session?.results_summary;
  if (!results) {
    wrap.appendChild(el('p', 'subtle-copy', 'Tallying final official ballots...'));
    return wrap;
  }

  const phase = data.session?.phase;
  const step = phase === 'completed' ? 4 : Math.max(1, data.session?.reveal_step || 1);

  const topGrid = el('div', 'stage-split');

  const tallyPanel = el('section', 'tv-panel');
  tallyPanel.appendChild(el('h2', 'panel-heading', 'Beat 1 • Police Accusation Tally'));
  if (results.most_suspicious) {
    tallyPanel.appendChild(
      el(
        'div',
        'progress-banner',
        `Most Suspected: ${results.most_suspicious.character_name} (${results.most_suspicious.votes} votes)`
      )
    );
  }
  const tallies = results.accused_tally || [];
  if (tallies.length === 0) {
    tallyPanel.appendChild(el('p', 'subtle-copy', 'No ballots cast yet.'));
  } else {
    for (const t of tallies) {
      const row = el('div', 'tally-row');
      row.appendChild(el('span', null, t.character_name));
      row.appendChild(el('span', 'tally-votes', `${t.votes} votes`));
      tallyPanel.appendChild(row);
    }
  }
  topGrid.appendChild(tallyPanel);

  if (step >= 2) {
    const killerPanel = el('section', 'tv-panel killer-card');
    killerPanel.appendChild(el('h2', 'panel-heading', 'Beat 2 • The True Killer'));
    killerPanel.appendChild(el('p', 'killer-name', results.killer_character_name || 'Unknown'));
    killerPanel.appendChild(
      el('p', 'cast-player', `Played by ${results.killer_display_name || 'Guest'}`)
    );
    killerPanel.appendChild(
      el('p', 'subtle-copy', `Motive: ${results.true_motive_label || ''}`)
    );
    if (results.reveal_script) {
      killerPanel.appendChild(el('p', 'subtle-copy', results.reveal_script));
    }
    topGrid.appendChild(killerPanel);
  } else {
    const waitingPanel = el('section', 'tv-panel');
    waitingPanel.appendChild(el('h2', 'panel-heading', 'Waiting on Host'));
    waitingPanel.appendChild(
      el('p', 'subtle-copy', 'Stand by as the Host prepares Beat 2: Unmasking the Killer...')
    );
    topGrid.appendChild(waitingPanel);
  }

  wrap.appendChild(topGrid);

  if (step >= 4) {
    const podiumPanel = el('section', 'tv-panel');
    podiumPanel.appendChild(el('h2', 'panel-heading', 'Beat 4 • Awards Podium'));
    const pGrid = el('div', 'podium-grid');

    const sleuthCard = el('article', 'podium-card');
    sleuthCard.appendChild(el('span', 'podium-label', 'SUPER SLEUTHS'));
    const sleuths = (results.super_sleuths || []).map((w) => w.display_name).join(', ') || 'None';
    sleuthCard.appendChild(el('p', 'podium-value', sleuths));
    pGrid.appendChild(sleuthCard);

    const actorCard = el('article', 'podium-card');
    actorCard.appendChild(el('span', 'podium-label', 'BEST ACTOR'));
    const actors =
      (results.best_actor_winners || []).map((w) => w.display_name).join(', ') || 'No votes';
    actorCard.appendChild(el('p', 'podium-value', actors));
    pGrid.appendChild(actorCard);

    const dressedCard = el('article', 'podium-card');
    dressedCard.appendChild(el('span', 'podium-label', 'BEST DRESSED'));
    const dressed =
      (results.best_dressed_winners || []).map((w) => w.display_name).join(', ') || 'No votes';
    dressedCard.appendChild(el('p', 'podium-value', dressed));
    pGrid.appendChild(dressedCard);

    podiumPanel.appendChild(pGrid);
    wrap.appendChild(podiumPanel);
  }

  return wrap;
}

function renderTvState() {
  if (!tvState) return;
  const sess = tvState.session;
  const phase = sess?.phase || 'lobby';

  tvEventTag.textContent = `${tvState.event_title || 'LUDIVIC'} • CODE ${tvState.invite_code}`;
  tvPackTitle.textContent = tvState.pack_title || 'Murder Mystery Night';
  tvPhaseBadge.textContent = PHASE_LABELS[phase] || phase.toUpperCase();
  updateClockDisplay();

  if (lastPhase && lastPhase !== 'murder_reveal' && phase === 'murder_reveal') {
    showMurderOverlay(tvState.victim_name);
  }
  lastPhase = phase;

  const nodes = [];

  if (phase === 'lobby') {
    nodes.push(buildLobbyView(tvState));
  } else if (phase === 'act1_mingle') {
    const hero = el('section', 'hero-spotlight');
    hero.appendChild(el('span', 'eyebrow', 'ACT 1 IN PROGRESS'));
    hero.appendChild(
      el('h2', 'spotlight-title', `Welcome to ${tvState.pack_title || 'Tonight’s Mystery'}`)
    );
    hero.appendChild(
      el(
        'p',
        'subtle-copy',
        `Toast with ${tvState.victim_name || 'our guest of honor'}, stay in character, and finish your 3 phone Objectives before midnight strikes.`
      )
    );
    if (tvState.progress) {
      hero.appendChild(
        el(
          'div',
          'progress-banner',
          `Room Objectives Completed: ${tvState.progress.objectives_completed} / ${tvState.progress.objectives_total}`
        )
      );
    }
    nodes.push(hero);
    const split = el('div', 'stage-split');
    split.appendChild(buildCastPanel(tvState.cast_roster || []));
    split.appendChild(buildEvidencePanel(tvState));
    nodes.push(split);
  } else if (phase === 'murder_reveal') {
    const murder = el('section', 'hero-spotlight murder');
    murder.appendChild(el('span', 'eyebrow', 'CRIME SCENE DISCOVERY'));
    murder.appendChild(
      el('h2', 'spotlight-title', `${(tvState.victim_name || 'THE VICTIM').toUpperCase()} IS DEAD!`)
    );
    murder.appendChild(
      el('p', 'subtle-copy', tvState.victim_cause_of_death || 'Foul play confirmed.')
    );
    nodes.push(murder);
  } else if (phase === 'act2_investigation') {
    if (tvState.victim_cause_of_death) {
      const strip = el('div', 'victim-strip');
      const strong = el('strong', null, `VICTIM: ${tvState.victim_name}`);
      const cause = el('span', 'subtle-copy', tvState.victim_cause_of_death);
      strip.appendChild(strong);
      strip.appendChild(cause);
      nodes.push(strip);
    }
    const split = el('div', 'stage-split');
    split.appendChild(buildCastPanel(tvState.cast_roster || []));
    split.appendChild(buildEvidencePanel(tvState));
    nodes.push(split);
  } else if (phase === 'voting') {
    const vote = el('section', 'hero-spotlight');
    vote.appendChild(el('span', 'eyebrow', 'BALLOT BOX OPEN'));
    vote.appendChild(
      el('h2', 'spotlight-title', 'Police Have Arrived — Cast Your Vote')
    );
    vote.appendChild(
      el(
        'p',
        'subtle-copy',
        'Open your Ludivic phone to accuse the Killer, pick their Motive, and vote Best Actor & Best Dressed.'
      )
    );
    if (tvState.progress) {
      vote.appendChild(
        el(
          'div',
          'progress-banner',
          `Ballots Submitted: ${tvState.progress.ballots_submitted} / ${tvState.progress.total_voters}`
        )
      );
    }
    nodes.push(vote);
  } else {
    nodes.push(buildRevealView(tvState));
  }

  tvStage.replaceChildren(...nodes);
}

async function syncRealtimeSubscription() {
  const sid = tvState?.session?.id || null;
  if (!sid || sid === subscribedSessionId) return;

  const client = await ensureSupabaseClient();
  if (!client) return;

  if (realtimeChannel) {
    void client.removeChannel(realtimeChannel);
    realtimeChannel = null;
  }

  subscribedSessionId = sid;
  realtimeChannel = client
    .channel(`room:${sid}`, { config: { broadcast: { self: false } } })
    .on('broadcast', { event: 'MURDER_TRIGGERED' }, () => {
      showMurderOverlay(tvState?.victim_name);
      void refreshState();
    })
    .on('broadcast', { event: 'BREAKING_NEWS_FREEZE' }, ({ payload }) => {
      showFreezeOverlay(payload?.actor_name);
      void refreshState();
    })
    .on('broadcast', { event: 'THE_WILL_OPENED' }, () => void refreshState())
    .on('broadcast', { event: 'BALLOT_PROGRESS' }, () => void refreshState())
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        tvConnDot.textContent = 'LIVE SYNC';
        tvConnDot.classList.remove('offline');
      } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
        tvConnDot.textContent = 'POLLING';
        tvConnDot.classList.add('offline');
      }
    });
}

async function refreshState() {
  if (!currentCode) return;
  try {
    const data = await fetchTvState(currentCode);
    if (data) {
      tvState = data;
      renderTvState();
      void syncRealtimeSubscription();
    }
  } catch {
    tvConnDot.textContent = 'RECONNECTING';
    tvConnDot.classList.add('offline');
  }
}

async function connectToRoom(rawCode) {
  const clean = normalizeCode(rawCode);
  if (!clean) {
    setEntryError('Enter the 6-character event code shown in the Ludivic Host screen.');
    return;
  }

  setEntryError('');
  launchBtn.disabled = true;
  try {
    const data = await fetchTvState(clean);
    if (!data) {
      setEntryError(`No active Ludivic event matched room code "${clean}". Double-check the Host screen.`);
      return;
    }

    currentCode = data.invite_code || clean;
    tvState = data;
    lastPhase = data.session?.phase || 'lobby';
    saveRecentCode(currentCode);
    try {
      window.history.replaceState(null, '', `/tv/${encodeURIComponent(currentCode)}`);
    } catch {
      // ignore history update failure
    }

    entryView.hidden = true;
    tvView.hidden = false;
    renderTvState();
    void syncRealtimeSubscription();
    void acquireWakeLock();

    if (pollTimer) clearInterval(pollTimer);
    pollTimer = setInterval(() => void refreshState(), 4000);
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(updateClockDisplay, 1000);
  } catch (err) {
    setEntryError(`Could not reach Ludivic live server (${err?.message || 'network error'}).`);
  } finally {
    launchBtn.disabled = false;
  }
}

function disconnectToEntry() {
  if (pollTimer) clearInterval(pollTimer);
  if (clockTimer) clearInterval(clockTimer);
  pollTimer = null;
  clockTimer = null;
  if (realtimeChannel && supabaseClient) {
    void supabaseClient.removeChannel(realtimeChannel);
  }
  realtimeChannel = null;
  subscribedSessionId = null;
  currentCode = '';
  tvState = null;
  lastPhase = null;
  try {
    window.history.replaceState(null, '', '/tv');
  } catch {
    // ignore
  }
  tvView.hidden = true;
  entryView.hidden = false;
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
  codeInput.value = initialCode;
  void connectToRoom(initialCode);
}
