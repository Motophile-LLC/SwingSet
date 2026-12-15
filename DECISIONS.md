# Ludivic Decisions Log
**Last Updated:** December 15, 2026

This file records important product, UX, and technical decisions so they remain easy to review without re-reading every phase document.

## Product decisions

### Product identity
- **Main App Name:** **Ludivic**
  - **Name Origin:** Blends the Latin words *"ludi"* (public games/play) and *"vicus"* (neighborhood/community), translating to *"neighborhood games."*
  - **Tagline:** *"Your community, in play."*
  - **Mission Statement:** *"To enrich local communities by connecting people through spontaneous, engaging social gaming experiences right in their own neighborhoods."*
- **SwingSet (Invitation-Only Lifestyle Section):** Reserved strictly as the dedicated, **invitation-only** Lifestyle space inside Ludivic:
  - Hidden from mainstream users in Nearby, Profile, and the Black Book tab; unlocked **only** via a Lifestyle event invitation (invite code, `/invite/[code]` link, or host email invitation in `public.event_invitations`).
  - Requires an **explicit agreement** confirming the user understands what Lifestyle events are.
  - Enforces a strict **Code of Conduct** centered on **body positivity, consent, and acceptance of all**.
  - Keeps Lifestyle connections, personal preferences, and private contact info **isolated** from the general public app.
  - **Onboarding Split:**
    - **Initial Mainstream Sign-Up (`step1-identity.tsx`):** Simple and frictionless—auto-populates from Google/Apple SSO (display name, avatar, email) with minimal setup (confirm nickname & optional home city for Nearby/Local Rankings) and drops straight into Ludivic.
    - **SwingSet Gated Onboarding (`step2-partner.tsx`, `step3-preferences.tsx`):** The multi-step lifestyle setup (Partner Linking, Play Style & Boundaries, and Lifestyle Contact Vault fields like SLS/Club accounts) lives **behind the invitation-only SwingSet gate**, triggered only after receiving a Lifestyle event invitation and accepting the Lifestyle Agreement & Code of Conduct.
- **Default attendee language:** attendees
- **Tone:** premium and exclusive
- **Primary product goal:** encourage people to put phones down and talk
- **Navigation Layout:** Consolidated 4-tab bar (`Play`, `Nearby`, `Black Book` [visible only when `swingsetOptedIn === true`], `Profile`).

### What the app is not
Ludivic should never feel like:
- a dating app
- a hookup app
- a chat app
- an explicit app
- a generic game app

### Audience and access
- Audience includes both hosts and attendees equally
- App supports both **Public** events (discoverable via **Nearby**) and **Private** events (invitation-only)
- Guest-to-guest search/discovery is not allowed (Nearby discovers *events*, not people)
- Profiles are private
- Events can support lifestyle-focused or mainstream/vanilla audiences

### Discovery, visibility, and tiers (Pivot / Expansion)
- **"Nearby" top-level tab:** Replaces "Venues" as the primary discovery surface so users have a reason to open the app between events and see what public events are happening near them. "Venues" remains as an internal event-planning concept (single-venue and multi-venue routes).
- **Event Creation Step 1 — Public vs. Private:** The first question in host event creation is whether the event is **Public** (listed in Nearby) or **Private** (invite-only, hidden from Nearby).
- **Public Event Discovery & Entry:**
  - Public events in **Nearby** display their **address** so attendees know where to go.
  - Joining/checking into a public event happens **at the venue via door code, QR scan, or NFC tap** (no pre-approval queue required).
- **Event Vibe / Community (Lifestyle vs. Vanilla):** **Lifestyle** events are always **Private and invitation-only** (hidden from public **Nearby** discovery, with creation restricted to users who have unlocked SwingSet). Mainstream public events carry clear category/vibe badges in Nearby (`Trivia Night`, `Social Mixer`, `Singles`, `Bar / Pub Crawl`, `Corporate / Team`).
- **Monetization model (V1 Commercial Launch vs. Horizon 2 Scale):**
  - **Attendees:** Always free to download, browse Nearby, join events, and play. (Optional paid attendee perks are deferred until post-launch.)
  - **V1 Commercial Launch Lineup (3 Core Offers + Split Rails):**
    - **Free Starter ($0):** Private events up to **8 players**, core casual modes, and standard Ludivic-branded TV.
    - **Event Pass (One-Off, Mobile IAP — $14.99/event target; or $9.99 standard / $19.99 w/ Murder Mystery):** Single event up to ~40 players, all 6 modes (including Murder Mystery packs, unbundled from Lifestyle-only), standard TV companion.
    - **Pro Independent Host (Web Stripe — $29–$39/mo or $290–$350/yr target):** Unlimited single-location events (Public on **Nearby** at any venue address + Private), up to ~100 players, 2,200+ Trivia bank + custom Q&A, all 6 modes, 1–2 co-hosts, and basic Host TV Studio (host logo/theme; no venue sponsor ad slots).
    - **Venue Account / Commercial B2B (Web Stripe / Invoice — $99–$149/mo per location or ~$1,000–$1,490/yr target):** Decoupled venue-owned account (survives staff/host turnover) unlocking full **Host TV Studio** (venue logo, scrolling drink/food specials ticker, direct local sponsor photo slides), Verified Venue badge on **Nearby**, multiple assigned hosts, and multi-venue/route features when shipped.
    - **SwingSet / Lifestyle Promoter (Web-Only Stripe / Invoice — $79/event or $149/mo target):** Private Lifestyle hosting, large room caps, SwingSet-exclusive packs (*Midnight at the Masquerade*), and Little Black Book / private event branding—billed 100% off App Store rails.
  - **Bottom-Up Public Nearby Rule:** Paying Pro Independent Hosts can list Public events at any venue address without requiring the venue to already hold a paid Venue account; official Venue branding, drink tickers, local sponsor slides, and Verified Venue ownership are locked behind the paid Venue tier.
  - **Phased Beta-to-Paid Rollout:**
    - **Phase 1 (Current):** Live 12–20+ player stress testing & App Store/Play Store launch readiness with paywalls bypassed.
    - **Phase 2 (~60-Day Founding Pilot):** Onboard founding hosts/venues at $0 for 60 days using explicit price anchors (Founding Hosts: $39/mo list → $19/mo locked Year 1; Founding Venues: $129/mo list → $69/mo locked Year 1) in exchange for 3+ events, feedback, and testimonials.
    - **Phase 3 (Commercial Activation):** Wire Mobile IAP (Event Passes) and Web Stripe/invoicing (Pro Host, decoupled Venue B2B, SwingSet Promoter), add decoupled Venue schema (`venues` / `venue_members`), and enforce TV Studio & room-cap gating.
  - **Horizon 2 / V2 Scale (Deferred Until Post-Traction & Revenue Density):** Automated host-free national trivia feeds (pilot 1x 60–90 min weekly night first rather than 20 hrs/week), role-based Venue web timeline scheduler, looping video signage (via zero-egress storage like Cloudflare R2 instead of Supabase Storage), pre-configured kiosk streaming sticks, efficiency-normalized & size-bracketed Local/National Venue Leaderboards, and native drop-off/pacing executive dashboards.
- **In-app photo challenges & live downtime feed:**
  - Attendees can take or pick photos through the app (e.g., for photo challenges or MadLib story prompts) with a clear consent notice (*"Challenge photos go to the host and may appear on the live event screen"*).
  - Captured photos land in a **Host Inbox** for moderation; the host approves photos to display live on the in-app downtime screensaver/reel and Big Screen TV (with an optional *Auto-Approve* toggle for casual events).
  - Photos are stored via Supabase Storage (`018_beta_security_and_storage.sql`). Hosts retain access to submitted/approved event photos in their host library; attendees do not get a permanent gallery of other guests.
- **Trivia Module (Local Venue / Vanilla Draw):**
  - Supports **both** standalone **Trivia Night** events and Trivia rounds inside mixed social events, leveraging the existing live event room & synced phones.
  - **Play Modes:** Defaults to **Solo** play (`546ed8e`) with **Team Mode (Captain Consensus)** supported—teammates submit suggested answers on their phones, and the Captain sees the group's answers and locks in the final team answer.
  - **Q&A Database & Host Tiers:** Maintain a curated **Trivia Q&A database** organized by **genre** (2,200+ active questions with paginated loading and monthly refresh/import RPCs via `src/services/triviaSyncService.ts` and 30-day host/venue non-repeat tracking in `009`). Free Starter and Event Pass hosts pull from this database; **Pro Host / Venue** accounts (currently exposed as Tier 2 in the Beta UI) can also write/customize their own preplanned Q&A.
  - **Point System & Public Rankings:** While pure Social Catalyst icebreakers stay non-competitive, Trivia, Word Games, Party Mode, and the Unified Event Leaderboard use points across **3 planned ranking tiers**:
    - **Event-Level Leaderboard** (live during an event, on phones and Big Screen TV)
    - **Local-Level Ranking Board** (deferred until post-launch traction)
    - **National-Level Ranking Board** (deferred until post-launch traction)
- **Saved / Followed Hosts:**
  - Attendees can **save/follow favorite hosts** (`007_saved_hosts.sql`) and view their upcoming public events.

### Event model
- Events are event-specific
- Game sets are event-specific
- Event duration is flexible within a fairly rigid overall event start/end timeline
- Multiple hosts are supported
- Hosts can make live edits during the event (including toggling **Play as Host**)
- Events can be single-venue or multi-venue / multi-destination
- For v1, events use a timeline-first model (`timeline_blocks`) rather than a vague date/time field
- Moves between destinations use explicit travel/transition blocks (with optional simple in-transit activity)

### Host creation model
Hosts can create events using:
- a wizard (`app/host/create.tsx`)
- presets and custom options
- template defaults
- duplicated past events
- saved user templates (planned post-beta expansion)
- a linear ordered event timeline with explicit timeline segments
- a wizard order where timeline planning comes before detailed location setup in multi-destination events
- a separate final schedule/publish action after review and draft save

Recommended simplest v1 host roles:
- owner host (`owner`)
- co-host (`co_host`)

Owner host controls structural event management, including:
- deleting an event
- changing co-host assignments
- changing the overall event timeline structure
- ending the event

Co-hosts run and adjust the event live, including:
- opening check-in
- starting, pausing, skipping, or ending active blocks early
- changing prompts or games live
- marking destination transitions
- adjusting timing and other live event operations during the event

### Host targeting model
- Hosts target activities/prompts using simple audience buckets: `everyone`, `singles`, `couples`, `groups` (`everyone` is default)
- Attendee-by-attendee manual targeting is not part of core v1
- Custom host-defined tags are a later feature
- Sensitive profile preferences and boundaries are isolated to SwingSet rather than exposed as mainstream host targeting controls

### Round and timeline block state model
- Activity blocks and travel/transition blocks share the same basic state model (`planned`, `announced`, `active`, `paused`, `ended`, `skipped`, `ended_early`):
  - `planned` → `announced` → `active`
  - `active` → `paused` → `active`
  - `active` → `ended` / `ended_early`
  - `planned` / `announced` → `skipped`

### Host learning loop
- Hosts will be able to rate games for success / what worked / what did not so the product can learn what works for that host (planned post-beta).

### Profile model
- Mainstream profile setup is 1-step at first login; detailed Lifestyle setup happens behind the SwingSet gate prior to Lifestyle events
- Profile picture is not required at install
- Event-day photo / challenge participation happens at event time
- Profiles are **static and persistent across logins** (replacing the earlier "dormant profile" concept) while remaining **strictly private and non-searchable** (`003_static_profiles_black_book_and_tiers.sql`)
- Privileged profile columns (`subscription_tier`, `subscription_status`, `can_host_events`, SwingSet gate audit fields) are protected from direct client modification by `guard_profile_privileged_columns()` (`018`)

### Contact and privacy
- Contact exchange is mutual only
- Attendees choose what contact fields to store in their Contact Vault
- Contact fields unlock only after mutual acceptance
- No in-app messaging
- Contact preferences are confirmed during event check-in

### Event check-in model
Host can provide at least one of:
- QR code (invite link & door-PIN QR scanning via `QrScannerModal.tsx`)
- NFC tag
- 6-digit alphanumeric fallback code

### Event-day activation flow
Current intended order:
1. Invite / access verification
2. Confirm or enter display name
3. Check-in success
4. Take event photo (where required)
5. Confirm or adjust contact preferences
6. Recap event rules
7. Enter ready state

### Ready state concept
After check-in, attendees enter a host-controlled waiting/ready state where hosts can:
- preload trivia/questions
- add photos/content
- select a game mode (`social`, `trivia`, `word_games`, `party`, `photos`, `murder_mystery`)
- start the first activity when ready

---

## Phase-Specific Decisions (Phases 3–7)

### Game System Design Decisions (Phase 3)
- **Unified Social Engine:** Interactive social icebreakers use a single two-phase Catalyst engine (**Phase 1: The Scramble** + **Phase 2: The Mingle**) with swappable visual/prompt **Skins** (`fuse_spark`, `outbreak`, `drop_beat`, `secret_agent`, `cocktail_mixer`).
- **No Scoring for Pure Social Icebreakers:** Pure Social Catalyst rounds have no points or competitive leaderboards; hosts may optionally configure physical/promo rewards for final Catalyst holders or matched pairs. (Points apply to Trivia, Word Games, Party Mode, and the Unified Event Leaderboard.)
- **Simultaneous Activity:** Every targeted player has an active objective during Phase 1 (Catalyst holders offload; Hunters pair up) so nobody stands idle.
- **Independent Devices & Couple Reconnect:** Every attendee phone plays independently; multi-venue and long events can include scheduled **Couple Reconnect** windows before venue transitions or at host-defined intervals.
- **Odd-Number & Anti-Stall Rules:** Unpaired players at Phase 1 end are auto-paired via BLE proximity (forming a trio if odd); stagnant Catalysts auto-transfer after 18 seconds.

### Real-World Interaction & "Taps Tonight" Decisions (Phase 4)
- **Fast Handshake:** Player-to-player game verification uses **NFC Tap** with a **3-character short code** fallback gated by **BLE proximity** (no camera QR scanning during fast Catalyst rounds; QR scanning is used for event check-in and door-PIN entry).
- **Taps Tonight History:** Every verified tap logs a connection (Display Name + Event-Day Photo + Context) in a private **Taps Tonight** list (`TapsTonightDrawer.tsx`) and persists to the user's all-time tapped log.
- **Contact Exchange Bridge:** Attendees initiate mutual contact exchange requests directly from **Taps Tonight** or **Little Black Book** without ever exposing a searchable guest directory.

### Venue and Route Decisions (Phase 5)
- **Event Scope:** v1 supports both single-venue (Tier 1) and multi-destination/multi-venue (Tier 2) event creation.
- **Venue Transitions (Planned Full Polish):** Features an automated 15-minute warning notification, an in-app travel message ("It's time to go!" with the destination address), and an arrival confirmation prompt.
- **Check-in Flexibility:** Check-in is optional during event creation; co-hosts can display a check-in QR code directly on their phone for locations lacking printable versions.
- **Venue Content & Games:** Venue content is customizable per event/block.

### Contact Exchange and Privacy Decisions (Phase 6)
- **Strictly Mutual Exchange:** Contact information is only shared when both parties mutually consent. No in-app messaging.
- **v1 Supported Contact Fields:** Includes Phone Number, Email, Instagram, **Club accounts** (SwingSet), **SLS** (SwingSet), and **custom labelled fields** for community apps.
- **Consent UX ("Request Exchange"):** Initiated from **"Taps Tonight"** or **"Little Black Book"**; recipient receives a request with **Accept / Decline**. Once accepted, permitted contact fields uncloak and remain mutually available.

### Persistence and Production Hardening Decisions (Phase 7)
- **Backend Stack:** **Supabase** (PostgreSQL + Auth + Storage + Realtime WebSockets) with 23 SQL migrations (`001`–`023`).
- **Mutual Contact Persistence:** Users retain permanent access to all mutually accepted contacts across past events in a private persistent address book.
- **Host Moderation:** Hosts can remove attendees as a last resort, safeguarded by confirmation prompts.
- **Offline & Load Resilience:** Wake-lock (`expo-keep-awake`), local timers, hardened `SECURITY DEFINER` RPCs (`set search_path = ''`), and covering FK indexes support 12–20+ concurrent players in live venues.

---

## Beta Expansion Decisions (November–December 2026)

- **6-Mode Live Room Architecture + Play as Host (`010`, `012`, `016`, `017`, `020`, `cdae220`):**
  - `events.active_mode` syncs host mode switches in real time across `social`, `trivia`, `word_games`, `party`, `photos`, and `murder_mystery`.
  - Hosts can toggle **Play as Host** across Trivia, Word Games, Social, Party, and Photos to join the game from their own phone while keeping host stop/recap controls (`HostActiveRoundBar.tsx`, `HostRoundRecapCard.tsx`).
- **Word Games (`word_games`):** Fast 30s–60s mobile rounds (**Anagram Blitz** and **Vowel Reveal**) designed for mingling breaks.
- **Party Mode (`party`):**
  - **Catch Phrase / Taboo (`016`):** 120 seeded cards, Team A vs. Team B hot potato with accelerometer phone-bump handoffs (`useBumpDetector.ts`), 3-char fallback, sound FX (`usePartySoundEffects.ts`), and opponent watchdog BUZZ.
  - **Phone-First Telestrations (`017`):** 120 seeded prompts, normalized cross-screen drawing canvas (`NormalizedDrawingCanvas.tsx`), alternating sketch/guess chains, synchronized animated reveal, and live reaction voting.
- **Murder Mystery (`murder_mystery`, `020`, `021`):**
  - Noir social deduction with 3 seeded story packs (*The Last Kiss at the Velvet Lounge*, *The Silent Night*, and SwingSet-exclusive *Midnight at the Masquerade*).
  - Anti-spoiler RLS + `SECURITY DEFINER` RPCs, private character dossiers and asymmetric powers, forensic clue unlocks, live **Bystander** late-joiner RPC (`join_mystery_as_bystander`), and audio stings (`murder_sting.wav`, `camera_shutter.wav`).
- **Universal Big Screen TV Companion & Host TV Studio (`022`, `023`, `landing/tv/`, `EventTvStudioModal.tsx`):**
  - Zero-login web TV companion hosted on Vercel at `https://www.ludivic.com/tv` (with `/tv/:code` rewrite in `landing/vercel.json`) plus in-app viewer (`app/tv/[inviteCode].tsx`), powered by `get_event_tv_state(p_invite_code)`.
  - Broadcasts all 6 game modes (including full-screen Trivia question text, Telestrations reveals, Murder Mystery alerts/boards, Photo Reel), branded Join QR, and a Top-5 Unified Event Leaderboard (Trivia points, taps, photos, awards).
  - Hosts customize screen mode, 5 theme presets, 4 font styles, logo, headline/subtitle, ticker, sponsor photos, and social links via `update_event_tv_config(p_event_id, p_tv_config)`.
- **Beta Distribution & Landing Page (`landing/`, `eas.json`):**
  - Static landing page + Host Playbook hosted on Vercel with Vercel Web Analytics, distributing live iOS TestFlight and Android EAS preview APK builds.

---

## Phase completion notes
- **Phases 0, 1, 2, 3, 4, 6, and 7:** Implemented in Beta (`v1.0.0`, migrations `001`–`023`), subject to live multi-player venue validation and App Store / Google Play polish.
- **Phase 5 (Venue & Route System):** Single-venue & Nearby discovery implemented; Tier 2 multi-venue route transitions remain partially implemented.

## Current open decision areas (Post-Beta)
- **Host & Venue Billing Implementation (Phase 3):** Split-rail checkout decided (Mobile IAP for Event Passes; Web Stripe/invoicing for Pro Host, decoupled Venue B2B, and SwingSet Promoter accounts); final list prices to be validated during the 60-day Founding Pilot before wiring checkout and the decoupled `venues` schema.
- **Tier 2 Multi-Venue Route UX:** Finalizing live 15-minute warning notifications, travel prompts, and multi-stop arrival confirmations.
- **Public Ranking Activation:** Threshold for turning on Local and National ranking boards once city/event density supports non-empty boards.
- **Store Compliance & Retention:** Self-service account deletion flow, finalized public Privacy Policy / Terms URLs, and automated media/event retention policies.
- **Paid Attendee Tier (Deferred):** Defining future optional attendee perks post-launch.

## Usage note
When a new important decision is made, add it here and keep `HANDOVER.md` and `NEXT_STEPS.md` aligned.
