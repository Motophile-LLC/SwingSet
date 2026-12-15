# Ludivic Next Steps
**Last Updated:** December 15, 2026

## Current overall status
- **Live Beta v1.0.0** is running on Expo SDK 58 (`com.motophile.ludivic`) with Supabase backend migrations `001`–`023`.
- **Beta Builds & Web Companion Live:**
  - iOS TestFlight: `https://testflight.apple.com/join/ywCwKVAN`
  - Android APK: EAS `preview` build linked on `landing/`
  - Web Landing Page, Host Playbook & Big Screen TV Companion: `https://www.ludivic.com` and `https://www.ludivic.com/tv` (Vercel static hosting)
- **Shipped Feature Surface:** 4-tab layout (`Play`, `Nearby`, SwingSet-gated `Black Book`, `Profile`), streamlined 1-step mainstream onboarding, invite-only SwingSet Lifestyle gate, QR/PIN/NFC check-in, Saved/Followed Hosts, 6 live room modes (**Social Games**, **Trivia**, **Word Games**, **Party Mode [Catch Phrase & Telestrations]**, **Photo/MadLib Challenges**, **Murder Mystery**), **Play as Host**, and **Universal Big Screen TV + Host TV Studio**.

## Recently Completed (Nov 20 – Dec 14, 2026)
- [x] **Ludivic Rebrand & Invite-Only SwingSet Gate** (`015`, `d4325da`)
- [x] **Saved / Followed Hosts** (`007`) & **Photo / MadLib Challenges with Storage-backed Host Inbox** (`008`, `018`, `7ee2d12`)
- [x] **Monthly Trivia Sync & 2,200+ Question Bank** (`013`, `014`, `ebb2cb3`, solo default `546ed8e`)
- [x] **Word Games Mode** — Anagram Blitz & Vowel Reveal (`012`, `772a991`)
- [x] **Party Mode** — Catch Phrase / Taboo with phone-bump handoffs (`016`, `e5820ab`) & Phone-First Telestrations (`017`, `aebc329`)
- [x] **UI Consolidation (4 Tabs) & QR Invite/Door-PIN Scanning** (`8566d79`, `3ee7626`)
- [x] **Beta Landing Page, Host Playbook, Vercel Web Analytics & EAS Profiles** (`08de284`, `dad67de`, `b27f886`, `661c89d`)
- [x] **12–20+ Player Stress-Test Hardening** — `expo-keep-awake`, Realtime sync, Storage uploads, `SECURITY DEFINER` & RLS hardening (`014`, `018`, `019`, `06f3557`)
- [x] **Play as Host** across Trivia, Word Games, Social, Party, and Photos (`cdae220`)
- [x] **Murder Mystery Module** — 3 story packs (including SwingSet-exclusive *Midnight at the Masquerade*), live Bystander late-joiner, anti-spoiler RLS (`020`, `021`, `310ad95`)
- [x] **Universal Multi-Game Big Screen TV (`ludivic.com/tv`) & Host TV Studio** (`022`, `023`, `3de5444`–`499cff8`)

## Immediate Next Priorities

### 1. Live Venue & 12–20+ Player Beta Stress Test (Primary Focus)
- Run a full live event with 12–20+ mixed iOS TestFlight and Android APK devices plus a Smart TV / laptop connected to `https://www.ludivic.com/tv/<CODE>`.
- Verify **Play as Host**, Trivia (Solo & Captain Consensus), Catch Phrase phone-bump + 3-char fallback, Telestrations synced reveals, Murder Mystery late-joiner (`join_mystery_as_bystander`), and Host TV Studio updates under real venue Wi-Fi/cellular conditions.

### 2. App Store & Google Play Public Launch Readiness
- Add in-app **self-service account deletion** (required by Apple App Store & Google Play).
- Publish finalized **Privacy Policy** and **Terms of Service** URLs (and confirm consent/camera copy).
- Prepare store screenshots, descriptions, age rating, and production EAS submit (`eas.json` `production` profile / ASC App ID `6843199781`).

### 3. Founding Pilot (Phase 2) & Split-Rail Commercial Billing (Phase 3)
- Run a ~60-day paywall-free **Founding Host & Venue Pilot** with explicit price anchors (`$39/mo` → `$19/mo` Year 1 for Founding Hosts; `$129/mo` → `$69/mo` Year 1 for Founding Venues; `$14.99` Event Pass; `$79/event` or `$149/mo` SwingSet Promoter) in exchange for 3+ events, feedback, and testimonials.
- After pilot validation, wire **Mobile IAP** (one-off consumer Event Passes) and **Web Stripe / invoicing** (Pro Independent Host, decoupled Venue B2B via `venues` / `venue_members`, and web-only SwingSet Promoter) to `public.profiles` (`subscription_tier`, `subscription_status`, `subscription_expires_at`, `can_host_events`) protected by `guard_profile_privileged_columns()`.

### 4. Tier 2 Multi-Venue Route Transitions (Phase 5 Polish)
- Complete the live multi-stop transition experience for Tier 2 Pro hosts (15-minute warning alerts, destination travel screen, and next-venue arrival confirmation).

### 5. Horizon 2 / Post-Traction & Content Expansion
- Turn on efficiency-normalized, size-bracketed **Local & National Venue Ranking Boards** once event volume prevents empty boards.
- Pilot a lightweight **weekly 60–90 min automated national trivia** night before scaling multi-night feeds, plus a role-based **Venue web timeline & zero-egress video signage** portal (e.g., Cloudflare R2) and plain-language executive pacing/retention dashboards.
- Ship additional **Murder Mystery** story packs and ongoing monthly **Trivia** packs (`import_trivia_pack`), add the host round-rating feedback loop, and revisit optional **Paid Attendee Tier** perks.

---

## Rule for future sessions
Before proposing new work or asking questions, first review `HANDOVER.md`, `DECISIONS.md`, and this file (`NEXT_STEPS.md`) and summarize:
- what is already shipped/decided,
- what remains open, and
- the single best next focus.
