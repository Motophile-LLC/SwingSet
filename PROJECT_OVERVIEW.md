# Ludivic Project Overview
**Last Updated:** December 15, 2026 (**Live Beta v1.0.0**)

## Product brand
- **Brand Name:** **Ludivic**
- **Name Origin:** Blends the Latin words *"ludi"* (public games/play) and *"vicus"* (neighborhood/community), translating to *"neighborhood games."*
- **Tagline:** *"Your community, in play."*
- **Mission Statement:** *"To enrich local communities by connecting people through spontaneous, engaging social gaming experiences right in their own neighborhoods."*
- **Gated Lifestyle Space:** **SwingSet** (strictly invitation-only inside Ludivic)

## Product summary
Ludivic is a hyper-local social gaming and interaction app for hosted events—supporting both **Public** neighborhood events discoverable via **Nearby** and **Private** invitation-only events (including the isolated, invite-only **SwingSet** Lifestyle space). It brings people together in person through 6 live room modes—**Social Games**, **Trivia**, **Word Games**, **Party Mode** (**Catch Phrase / Taboo** and **Phone-First Telestrations**), **Photo & MadLib Challenges**, and **Murder Mystery**—plus **Play as Host** participation, a **Universal Big Screen TV Companion** (`https://www.ludivic.com/tv`) with **Host TV Studio**, and privacy-respecting mutual contact exchange.

The product supports mainstream neighborhood audiences and—strictly behind the invitation-only SwingSet gate—lifestyle communities. The app is not intended to promote sex, hookups, explicit content, or in-app chatting. Its purpose is to create fun, structured, real-world social interaction.

## Core goals
- Encourage people to put phones down and talk
- Help hosts run better social events (in-person and on venue Big Screen TVs)
- Help attendees connect through guided participation
- Support consent-aware, privacy-respecting interaction
- Make event experiences feel premium, exclusive, and intentional

## Product positioning
Ludivic should feel:
- premium
- exclusive
- event-based
- private
- intentional
- socially engaging

Ludivic should not feel like:
- a dating app
- a hookup app
- a chat app
- an explicit app
- a generic party game app

## Audience
Primary audience:
- event hosts / promoters
- attendees

Audience support model:
- adaptable to mainstream neighborhood / vanilla social events (Trivia Nights, Social Mixers, Singles, Bar/Pub Crawls, Corporate/Team)
- supports invitation-only Lifestyle communities strictly behind the SwingSet gate
- configurable by event type, category, and host tier

## Access model
- **Nearby** discovery for **Public** mainstream neighborhood events (events-first discovery; Lifestyle events are always private and never shown in Nearby), plus **Saved / Followed Hosts**
- Invitation-only access for **Private** events and the gated **SwingSet** Lifestyle space (`app/swingset-gate.tsx`)
- No attendee search/discovery
- Private, persistent profiles
- Event-specific participation
- Attendees are free; hosts monetize via a 3-offer V1 lineup (**Free Starter** up to 8 players, Mobile IAP one-off **Event Pass**, and Web Stripe **Pro Independent Host** / **Decoupled Venue B2B** accounts, plus web-only **SwingSet Promoter** billing), rolled out after a 60-day Founding Pilot

## Core product rules already established
- App name: Ludivic (with SwingSet as the invitation-only Lifestyle section)
- Default attendee language: attendees
- Streamlined 1-step mainstream sign-up (Google/Apple SSO auto-fill + Display Name + optional Home City); multi-step Lifestyle setup lives strictly behind the SwingSet invite gate
- Profiles persist across logins (static private profiles & Contact Vault) while remaining non-searchable; event-specific check-ins and contact confirmation still govern live events
- Event-day / challenge photos use explicit consent notices and Storage-backed uploads
- Contact exchange is mutual only (unlocked via **Taps Tonight** or the SwingSet-gated **Little Black Book**)
- No in-app messaging
- Hosts can manage events live (including **Play as Host**, live mode switching, and **Host TV Studio** customization)
- Events may be single-venue or multi-venue (Tier 2)

## Current roadmap structure
- Phase 0 — Product Rules and Scope
- Phase 1 — Foundation, Onboarding, Check-in, and Event Activation
- Phase 2 — Host Event Creation and Management
- Phase 3 — Game System Design
- Phase 4 — Real-World Interaction Layer
- Phase 5 — Venue and Route System
- Phase 6 — Contact Exchange and Privacy
- Phase 7 — Persistence and Production Hardening

## Current project status
- **Built & Live in Beta (v1.0.0):**
  - Core Expo Router mobile/web app (`com.motophile.ludivic`), Supabase backend (migrations `001`–`023`), iOS TestFlight & Android APK builds, and Vercel-hosted landing page (`ludivic.com`) + Host Playbook.
  - 4-tab layout (`Play`, `Nearby`, gated `Black Book`, `Profile`), streamlined onboarding, SwingSet invite-only gate, QR/PIN check-in, and Saved Hosts.
  - All 6 live room modes (Social Catalyst Games, Solo/Team Trivia with 2,200+ questions & monthly sync, Word Games, Catch Phrase/Taboo with phone-bump handoffs, Phone-First Telestrations, Photo/MadLib Challenges with Host Inbox, and Murder Mystery with 3 story packs) + **Play as Host**.
  - **Universal Big Screen TV Companion** (`ludivic.com/tv`) and **Host TV Studio** (`EventTvStudioModal.tsx`) broadcasting all games + top-5 Unified Event Leaderboard.
  - Hardened for 12–20+ concurrent players (`expo-keep-awake`, Realtime sync, Storage-backed photo uploads, `SECURITY DEFINER` `search_path` hardening, and profile column protection).
- **Remaining for Public Launch & Post-Beta:**
  - Live 12–20+ player venue & Big Screen TV stress testing.
  - App Store / Google Play public launch requirements (in-app account deletion, public privacy/terms pages, store listing assets).
  - Phase 2 (60-day paywall-free Founding Pilot) followed by Phase 3 split-rail billing (Mobile IAP Event Passes + Web Stripe Pro Host / decoupled `venues` B2B / web-only SwingSet Promoter) tied to `subscription_tier` / `can_host_events`.
  - Full Tier 2 multi-venue route transition UX polish, plus **Horizon 2 (post-traction)** upgrades: efficiency-normalized Local/National Venue Leaderboards, a lightweight 60–90 min weekly automated national trivia pilot, and a Venue web timeline/signage portal.

## Recommended working method
- Keep tracking docs (`HANDOVER.md`, `DECISIONS.md`, `NEXT_STEPS.md`, `ROADMAP.md`) aligned with shipped code
- Validate multi-player flows on real iOS/Android devices and venue TVs before public store release
- Preserve privacy, consent, and non-technical host usability as core constraints

## Key principles for future development
- Real-world interaction comes first
- The phone should support connection, not replace it
- Privacy and consent are part of the product, not bolt-ons
- Hosts need flexible live control
- The app must be usable by non-technical operators and guests
