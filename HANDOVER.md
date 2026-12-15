# Ludivic (`com.motophile.ludivic`) — Project State & Architecture Handover
**Last Updated:** December 15, 2026
**Local Path:** `D:\My Documents\nfc-icebreaker`
**Backend:** Supabase (`https://fpyaipqcesbycyanflsq.supabase.co`) — 23 migrations (`001`–`023`) + 5 trivia seed files
**Web & TV Companion:** Vercel static hosting (`landing/` → `https://www.ludivic.com` & `https://www.ludivic.com/tv`)
**Stack:** Expo SDK 58 (`~58.1.1`), React Native (`0.88.1`), React (`19.3.0`), Expo Router (`~58.0.34`), TypeScript (`~6.0.3`), `@supabase/supabase-js` (`^2.118.0`), EAS Build (`eas.json`), NFC/BLE/code proximity (`src/hardware/proximityAndNfc.ts`)

---

## 1. Current State & Completed Architecture

### Brand, Onboarding & Navigation
- **Brand & Product Boundary (`constants/brand.ts`, `BRAND.md`):** **Ludivic** (*"Your community, in play."*) powers mainstream neighborhood social gaming, while **SwingSet** is strictly separated as an invitation-only Lifestyle space.
- **Consolidated 4-Tab Layout (`app/(tabs)/_layout.tsx`):** `Play` (`index`), `Nearby` (`locations`), `Black Book` (`leaderboard`, hidden unless `profile.swingsetOptedIn === true`), and `Profile` (`profile`).
- **Streamlined 1-Step Mainstream Sign-Up (`app/(onboarding)/step1-identity.tsx`):** Auto-populates SSO name/avatar/email from Google/Apple OAuth, confirms Display Name + optional Home City, and routes directly into `/(tabs)`. Runtime OAuth/invite URLs are normalized across Web, Expo Go, and standalone builds via `src/lib/runtimeUrls.ts` and `src/lib/authRouting.ts`.
- **Invitation-Only SwingSet Lifestyle Gate (`app/swingset-gate.tsx`, `src/components/EventInvitationsCard.tsx`, `015_swingset_invite_only_gate.sql`):** Lifestyle events, SwingSet onboarding (`step2-partner.tsx`, `step3-preferences.tsx`), Little Black Book, Lifestyle hosting, Lifestyle Murder Mystery packs, and Lifestyle Contact Vault fields (`SLS`, `Club Account`) stay completely hidden until unlocked via an invite code, `/invite/[code]` link, or host email invitation + Code of Conduct acceptance.
- **Logo-Matched Dark Theme (`constants/theme.ts`, `app.json`):** `#0A0A10` / `#12121C` / `#161622` dark surfaces paired with the Ludivic Play Pin logo (`assets/ludivic-logo.png`) and electric periwinkle-blue (`#5A6BFF`) accents.

### Discovery, Event Creation & Check-In
- **Nearby Public Event Discovery (`app/(tabs)/locations.tsx`, `004_public_events_and_categories.sql`, `007_saved_hosts.sql`):** Queries live `is_public = true` events from Supabase with search, time filters (`All`, `Tonight`, `This Weekend`), category badges (`Trivia Night`, `Social Mixer`, `Singles`, `Bar / Pub Crawl`, `Lifestyle`, `Corporate / Team`), Saved/Followed Hosts (`saved_hosts`), and Lifestyle visibility controls.
- **Host Event Creation (`app/host/create.tsx`):** Step 1 **Public** vs. **Private**; Step 2 **Category / Vibe**; Step 3 **Tier 1 (Standard, single-location)** vs. **Tier 2 (Pro, multi-location/custom)** planner with Venue Name & Address.
- **Event Check-In & QR Scanning (`app/event/[id]/checkin.tsx`, `src/components/QrCodeSvg.tsx`, `src/components/QrScannerModal.tsx`, `src/lib/qrPayloads.ts`):** Supports invite codes, QR invite/door-PIN scanning, NFC tag tap, and 6-character alphanumeric fallback codes.

### Live 6-Mode Game Suite & Host Controls (`app/event/[id]/index.tsx`)
Hosts control room modes (`events.active_mode`: `'social' | 'trivia' | 'word_games' | 'party' | 'photos' | 'murder_mystery'`) with unified stop controls, verbatim read-aloud scripts (`HostIntroBox.tsx`), round recaps (`HostActiveRoundBar.tsx`, `HostRoundRecapCard.tsx`, `HostLiveDashboard.tsx`), and a **Play as Host** toggle across Trivia, Word Games, Social, Party, and Photos:
1. **Social Games (`social`, `src/engine/catalystGameEngine.ts`, `src/config/gameSkins.ts`):** Two-phase Catalyst engine (*The Scramble* + *The Mingle*) with 5 skins (`fuse_spark`, `outbreak`, `drop_beat`, `secret_agent`, `cocktail_mixer`), NFC/BLE/3-char code handshakes, 18s anti-stall transfer, and `TapsTonightDrawer.tsx`.
2. **Trivia (`trivia`, `src/components/TriviaModule.tsx`, `src/data/triviaBank.ts`, `src/services/triviaSyncService.ts`):** Defaults to **Solo** mode with **Teams (Captain Consensus)** option; paginated loading of 2,200+ active questions (`triviaBank.json` + `trivia_vol_1*.sql`), monthly pack sync/import (`013`, `014`), 30-day host/venue non-repeat history (`009`), and Tier 2 custom Q&A.
3. **Word Games (`word_games`, `src/components/games/WordGameModule.tsx`, `WordGamePlayerView.tsx`, `src/data/wordGamesBank.ts`, `012`):** `Anagram Blitz` (60s shuffled tile word builder) and `Vowel Reveal` (30s progressive vowel reveal).
4. **Party Mode (`party`, `src/components/games/PartyModeModule.tsx`):**
   - **Catch Phrase / Taboo (`CatchPhraseModule.tsx`, `CatchPhrasePlayerView.tsx`, `src/hooks/useBumpDetector.ts`, `src/hooks/usePartySoundEffects.ts`, `016`):** 120 seeded cards, Team A vs. Team B hot-potato hidden timer, accelerometer phone-bump handoffs (+ 3-char fallback), and opponent watchdog BUZZ.
   - **Phone-First Telestrations (`TelestrationsModule.tsx`, `TelestrationsPlayerView.tsx`, `TelestrationsRevealView.tsx`, `NormalizedDrawingCanvas.tsx`, `017`):** 120 seeded prompts, alternating sketch/guess chains, synchronized phone-by-phone animated stroke reveal, and live reaction voting.
5. **Photo & MadLib Challenges (`photos`, `src/components/PhotoMadLibModule.tsx`, `src/data/photoMadLibs.ts`, `008`, `018`):** Supabase Storage-backed photo uploads, Host Inbox moderation, and live downtime event story reel.
6. **Murder Mystery (`murder_mystery`, `src/components/games/MurderMysteryModule.tsx`, `src/components/games/mystery/*`, `020`, `021`):** Noir social deduction with 3 seeded packs (*The Last Kiss at the Velvet Lounge*, *The Silent Night*, and SwingSet-exclusive *Midnight at the Masquerade*), private character dossiers & asymmetric powers, forensic clues, anti-spoiler RLS, live Bystander late-joiner RPC (`join_mystery_as_bystander`), and audio effects (`assets/sounds/murder_sting.wav`, `camera_shutter.wav`).

### Universal Big Screen TV & Host TV Studio
- **Web TV Companion (`landing/tv/index.html`, `landing/tv/tv.js`, `landing/tv/tv.css`, `landing/vercel.json`) & In-App TV View (`app/tv/[inviteCode].tsx`):** Hosted on Vercel at `https://www.ludivic.com/tv` (with `/tv/:code` rewrite). Uses zero-login `get_event_tv_state(p_invite_code)` (`022`, `023`) to broadcast Trivia questions, Social rounds, Word Games, Catch Phrase, Telestrations reveals, Photo Reel, and Murder Mystery alongside a branded Join QR, top-5 Unified Event Leaderboard (Trivia points, taps, photos, awards), and venue-scaled ticker/socials/spotlight.
- **Host TV Studio (`src/components/EventTvStudioModal.tsx`, `src/types/tvStudio.ts`):** 1-tap mobile TV setup backed by `update_event_tv_config(p_event_id, p_tv_config)` supporting `screen_mode` (`auto`, `leaderboard`, `welcome`, `photos`), 5 theme presets (`electric`, `noir_crimson`, `gold_gala`, `emerald_lounge`, `clean_mono`), 4 font styles (`modern`, `editorial`, `display`, `mono`), custom logo/headline/subtitle, ticker text, sponsor photos, and social links.

### Static Profiles, Little Black Book & Security Hardening
- **Persistent Static Profiles & Contact Vault (`app/(tabs)/profile.tsx`, `003`, `018`):** Profiles persist across logins while staying non-searchable. Includes `subscription_tier` (`free`, `plus`, `vip`, `host_pro`), `subscription_status`, `can_host_events`, and privileged-column update guard trigger (`guard_profile_privileged_columns()`).
- **Little Black Book (`app/(tabs)/leaderboard.tsx`, `src/services/contactExchangeService.ts`):** Mutual Contact Vault + All-Time Tapped History with 1-tap Request/Accept/Decline mutual exchange.
- **Beta Distribution & Stress-Test Hardening (`landing/`, `eas.json`, `014`, `018`, `019`):** Static beta landing page + Host Playbook with Vercel Web Analytics and live iOS TestFlight (`https://testflight.apple.com/join/ywCwKVAN`) + Android APK (`eas.json` preview profile, Expo project `133add43-bed2-4e6e-9683-54d16855d765`). Hardened for 12–20+ concurrent players with `expo-keep-awake`, Realtime sync fixes, `SECURITY DEFINER` `set search_path = ''` hardening, and covering FK indexes.

---

## 2. Beta & Venue Verification Checklist
1. **12–20+ Player Stress Test & Play as Host:**
   - Run full rounds across Trivia (Solo & Captain Consensus), Word Games, Catch Phrase (phone-bump + 3-char fallback), Telestrations (draw/guess/reveal), Social Catalyst, Photo MadLibs, and Murder Mystery with **Play as Host** enabled.
2. **Big Screen TV Companion (`ludivic.com/tv`) & Host TV Studio:**
   - Open `https://www.ludivic.com/tv/<INVITE_CODE>` on a Smart TV / laptop browser, customize theme/font/headline/ticker/QR in **Host TV Studio**, and verify live updates across Trivia questions, Telestrations reveals, Murder Mystery phases, and the top-5 Unified Event Leaderboard.
3. **Murder Mystery Pack Gating & Late Joiner:**
   - Verify *Midnight at the Masquerade* stays hidden unless `swingset_opted_in = true`, and test `join_mystery_as_bystander` mid-Act 1 / Act 2.
4. **Mobile Beta Builds, OAuth & Check-In:**
   - Verify iOS TestFlight and Android APK builds for Google/Apple SSO redirect, QR invite & door-PIN scanning, Storage-backed photo uploads, and Little Black Book mutual exchange.
