import { SupabaseClient, RealtimeChannel } from '@supabase/supabase-js';
import {
  AudienceBucket,
  AttendeeBucketType,
  CatalystGameConfig,
  EventAttendee,
  GameSkinId,
  GenderType,
  LiveRoundBroadcast,
  LiveRoundTapEvent,
  PlayerRoundAssignment,
  VerificationMethod,
} from '../types/swingset';
import { GAME_SKINS, pickSkin } from '../config/gameSkins';

export interface SocialRoundSummary {
  blockId: string;
  skinId: GameSkinId;
  totalTaps: number;
  tapCountsByAttendee: Record<string, number>;
  catalystPassCount: number;
  firstMatch: { idA: string; idB: string; elapsedSec: number } | null;
  totalPairs: number;
  finalCatalystIds: string[];
}

const SHORT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes 0, O, 1, I
const ANTI_STALL_MS = 18_000;
const BUMP_MATCH_MS = 900;
const BUMP_PRUNE_MS = 1600;
const BUMP_DEDUPE_MS = 250;

export function isAttendeeInterestedIn(
  att: EventAttendee,
  targetGender?: GenderType,
  targetBucket?: AttendeeBucketType
): boolean {
  if (!att.interested_in || att.interested_in.length === 0 || att.interested_in.includes('everyone')) {
    return true;
  }
  if (targetBucket === 'couple' && att.interested_in.includes('couples')) {
    return true;
  }
  if (targetGender === 'man' && att.interested_in.includes('men')) {
    return true;
  }
  if (targetGender === 'woman' && att.interested_in.includes('women')) {
    return true;
  }
  return false;
}

export function areAttendeesCompatible(a?: EventAttendee, b?: EventAttendee): boolean {
  if (!a || !b) return true;
  return (
    isAttendeeInterestedIn(a, b.gender, b.bucket_type) &&
    isAttendeeInterestedIn(b, a.gender, a.bucket_type)
  );
}

function generateShortCode3(): string {
  let code = '';
  for (let i = 0; i < 3; i++) {
    code += SHORT_CODE_ALPHABET[Math.floor(Math.random() * SHORT_CODE_ALPHABET.length)];
  }
  return code;
}

function generateEphemeralBleId(): string {
  return `LV-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
}

function isAttendeeTargeted(attendee: EventAttendee, target: AudienceBucket): boolean {
  if (attendee.is_removed || !attendee.is_checked_in) return false;
  if (target === 'everyone') return true;
  if (target === 'singles') return attendee.bucket_type === 'single';
  if (target === 'couples') return attendee.bucket_type === 'couple';
  if (target === 'groups') return attendee.bucket_type === 'group';
  return true;
}

export class CatalystGameEngine {
  private supabase: SupabaseClient;
  private channel: RealtimeChannel | null = null;
  private state: LiveRoundBroadcast | null = null;
  private isHost = false;
  private pausedAt: number | null = null;
  private remainingPhaseMs: number | null = null;
  private currentMingleDurationSec = 180;
  private antiStallInterval: ReturnType<typeof setInterval> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private onStateUpdate?: (state: LiveRoundBroadcast | null) => void;
  private onRoundEnded?: (blockId: string, summary?: SocialRoundSummary) => void;
  private roundStartedAtMs = 0;
  private tapCountsByAttendee: Record<string, number> = {};
  private catalystPassCount = 0;
  private totalTapsCount = 0;
  private firstMatch: { idA: string; idB: string; elapsedSec: number } | null = null;
  private totalPairsCount = 0;
  private recentBumps: Array<{ attendeeId: string; receivedAt: number }> = [];

  constructor(
    supabase: SupabaseClient,
    onStateUpdate?: (state: LiveRoundBroadcast | null) => void,
    onRoundEnded?: (blockId: string, summary?: SocialRoundSummary) => void
  ) {
    this.supabase = supabase;
    this.onStateUpdate = onStateUpdate;
    this.onRoundEnded = onRoundEnded;
  }

  /**
   * Subscribe to the event's live Realtime Broadcast channel (used by both Hosts & Attendees)
   */
  public connectToEventChannel(eventId: string, isHost = false): RealtimeChannel {
    this.isHost = isHost;
    if (this.channel) {
      this.supabase.removeChannel(this.channel);
    }

    this.channel = this.supabase.channel(`ludivic:event:${eventId}`, {
      config: {
        broadcast: { self: false, ack: true },
      },
    });

    this.channel
      .on('broadcast', { event: 'round_state' }, ({ payload }) => {
        if (this.isHost) return;
        this.state = payload as LiveRoundBroadcast;
        this.onStateUpdate?.(this.state);
      })
      .on('broadcast', { event: 'round_ended' }, () => {
        if (this.isHost) return;
        this.state = null;
        this.onStateUpdate?.(null);
      })
      .on('broadcast', { event: 'tap_attempt' }, async ({ payload }) => {
        // Host device acts as sole authoritative arbiter
        if (!this.isHost) return;
        await this.processTapAttempt(
          payload.initiatorId,
          payload.targetId,
          payload.method as VerificationMethod
        );
      })
      .on('broadcast', { event: 'bump_signal' }, async ({ payload }) => {
        if (!this.isHost || !payload?.attendeeId) return;
        await this.processBumpSignal(String(payload.attendeeId));
      })
      .on('broadcast', { event: 'request_round_sync' }, async () => {
        if (this.isHost && this.state) {
          await this.broadcastState();
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !this.isHost) {
          this.channel?.send({
            type: 'broadcast',
            event: 'request_round_sync',
            payload: {},
          });
        }
      });

    return this.channel;
  }

  public disconnect(): void {
    this.clearTimers();
    this.pausedAt = null;
    this.remainingPhaseMs = null;
    this.recentBumps = [];
    if (this.channel) {
      this.supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }

  public getCurrentState(): LiveRoundBroadcast | null {
    return this.state;
  }

  public requestSync(): void {
    if (this.isHost && this.state) {
      void this.broadcastState();
      return;
    }
    if (!this.isHost && this.channel) {
      void this.channel.send({
        type: 'broadcast',
        event: 'request_round_sync',
        payload: {},
      });
    }
  }

  /**
   * HOST ACTION: Initialize and start Phase 1 (The Scramble)
   */
  public async startRound(params: {
    eventId: string;
    blockId: string;
    attendees: EventAttendee[];
    targetBucket: AudienceBucket;
    config: CatalystGameConfig;
  }): Promise<LiveRoundBroadcast> {
    this.clearTimers();
    this.pausedAt = null;
    this.remainingPhaseMs = null;
    this.recentBumps = [];
    this.currentMingleDurationSec = params.config.mingle_duration_sec ?? 180;

    const skin = pickSkin(params.config.skin_id);
    const activePlayers = params.attendees.filter((a) =>
      isAttendeeTargeted(a, params.targetBucket)
    );
    const spectators = params.attendees.filter(
      (a) => !a.is_removed && a.is_checked_in && !isAttendeeTargeted(a, params.targetBucket)
    );

    const shuffled = [...activePlayers].sort(() => Math.random() - 0.5);

    const catalystCount =
      shuffled.length <= 2 ? 0 : shuffled.length === 3 ? 1 : Math.max(1, Math.floor(shuffled.length / 8));

    const usedCodes = new Set<string>();
    const uniqueCode = () => {
      let c = generateShortCode3();
      while (usedCodes.has(c)) c = generateShortCode3();
      usedCodes.add(c);
      return c;
    };

    const now = Date.now();
    this.roundStartedAtMs = now;
    this.tapCountsByAttendee = {};
    this.catalystPassCount = 0;
    this.totalTapsCount = 0;
    this.firstMatch = null;
    this.totalPairsCount = 0;
    const minSec = Math.max(15, params.config.scramble_min_sec || 30);
    const maxSec = Math.max(minSec, params.config.scramble_max_sec || 60);
    const randomDurationMs =
      (Math.floor(Math.random() * (maxSec - minSec + 1)) + minSec) * 1000;

    const assignments: Record<string, PlayerRoundAssignment> = {};
    const hunters = shuffled.slice(catalystCount);
    const assignedHunterTokens: typeof skin.hunterTokens = [];

    // Assign hunters in complementary pairs; if odd count >= 3, give final hunter an already-present pair's token
    hunters.forEach((player, hIdx) => {
      const isOddTrailing = hunters.length >= 3 && hunters.length % 2 === 1 && hIdx === hunters.length - 1;
      let assignedToken: (typeof skin.hunterTokens)[number];
      let matchToken: (typeof skin.hunterTokens)[number];

      if (isOddTrailing) {
        assignedToken = skin.hunterTokens[0];
        matchToken =
          skin.hunterTokens.find((t) => t.id === assignedToken.matchesWithId) ||
          skin.hunterTokens[1] ||
          assignedToken;
      } else {
        const pairGroup = Math.floor(hIdx / 2) % Math.max(1, Math.floor(skin.hunterTokens.length / 2));
        const isSecondInPair = hIdx % 2 === 1;
        const baseToken = skin.hunterTokens[pairGroup * 2] || skin.hunterTokens[0];
        const partnerToken =
          skin.hunterTokens.find((t) => t.id === baseToken.matchesWithId) ||
          skin.hunterTokens[pairGroup * 2 + 1] ||
          skin.hunterTokens[1] ||
          baseToken;

        assignedToken = isSecondInPair ? partnerToken : baseToken;
        matchToken = isSecondInPair ? baseToken : partnerToken;
      }

      assignedHunterTokens.push(assignedToken);

      assignments[player.id] = {
        attendee_id: player.id,
        display_name: player.display_name,
        ephemeral_ble_id: generateEphemeralBleId(),
        short_code_3: uniqueCode(),
        is_catalyst: false,
        role_label: assignedToken.label,
        role_color_hex: assignedToken.colorHex,
        role_icon: assignedToken.icon,
        target_label: matchToken.label,
        target_icon: matchToken.icon,
        paired_with_ids: [],
      };
    });

    // Assign Catalysts targeting only tokens actually held by hunters in this round
    const catalystPool = assignedHunterTokens.length > 0 ? assignedHunterTokens : skin.hunterTokens;
    shuffled.slice(0, catalystCount).forEach((player, cIdx) => {
      const targetToken = catalystPool[cIdx % catalystPool.length];
      assignments[player.id] = {
        attendee_id: player.id,
        display_name: player.display_name,
        ephemeral_ble_id: generateEphemeralBleId(),
        short_code_3: uniqueCode(),
        is_catalyst: true,
        role_label: skin.catalystRole.label,
        role_color_hex: skin.catalystRole.colorHex,
        role_icon: skin.catalystRole.icon,
        target_label: targetToken.label,
        target_icon: targetToken.icon,
        last_catalyst_received_at: now,
        paired_with_ids: [],
      };
    });

    // Non-targeted attendees get a clean Lounge / Spectator card
    spectators.forEach((spec) => {
      assignments[spec.id] = {
        attendee_id: spec.id,
        display_name: spec.display_name,
        ephemeral_ble_id: generateEphemeralBleId(),
        short_code_3: uniqueCode(),
        is_catalyst: false,
        role_label: 'LOUNGE BREAK',
        role_color_hex: '#334155',
        role_icon: 'coffee',
        target_label: 'Mingle freely until next round',
        target_icon: 'users',
        paired_with_ids: [],
      };
    });

    const roundState: LiveRoundBroadcast = {
      block_id: params.blockId,
      event_id: params.eventId,
      skin_id: skin.id,
      phase: 'scramble',
      is_paused: false,
      phase_started_at: now,
      phase_ends_at: now + randomDurationMs,
      promo_reward_text: params.config.promo_reward_text,
      last_tap: null,
      assignments,
    };

    this.state = roundState;
    await this.broadcastState();
    this.startHostTimers(this.currentMingleDurationSec);

    return roundState;
  }

  /**
   * HOST ACTION: Cleanly end the current round, stop timers, and notify all phones
   */
  public async endRound(markDbEnded = false): Promise<SocialRoundSummary | null> {
    const prevState = this.state;
    const finishedBlockId = prevState?.block_id;
    const summary: SocialRoundSummary | null =
      prevState && this.isHost
        ? {
            blockId: prevState.block_id,
            skinId: prevState.skin_id,
            totalTaps: this.totalTapsCount,
            tapCountsByAttendee: { ...this.tapCountsByAttendee },
            catalystPassCount: this.catalystPassCount,
            firstMatch: this.firstMatch,
            totalPairs: this.totalPairsCount,
            finalCatalystIds: Object.values(prevState.assignments)
              .filter((a) => a.is_catalyst)
              .map((a) => a.attendee_id),
          }
        : null;

    this.clearTimers();
    this.pausedAt = null;
    this.remainingPhaseMs = null;
    this.recentBumps = [];
    this.state = null;
    this.onStateUpdate?.(null);

    if (this.channel) {
      await this.channel.send({
        type: 'broadcast',
        event: 'round_ended',
        payload: { blockId: finishedBlockId },
      });
    }

    if (markDbEnded && this.isHost && finishedBlockId) {
      try {
        await this.supabase
          .from('timeline_blocks')
          .update({ state: 'ended' })
          .eq('id', finishedBlockId);
        this.onRoundEnded?.(finishedBlockId, summary || undefined);
      } catch {
        // Non-blocking DB status sync
      }
    }
    return summary;
  }

  /**
   * ATTENDEE ACTION: Broadcast a tap/code verification request to the Host arbiter
   */
  public async submitTap(
    initiatorId: string,
    targetId: string,
    method: VerificationMethod
  ): Promise<void> {
    if (this.isHost) {
      await this.processTapAttempt(initiatorId, targetId, method);
      return;
    }
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'tap_attempt',
      payload: { initiatorId, targetId, method },
    });
  }

  /**
   * ATTENDEE ACTION: Broadcast an accelerometer phone-bump signal to the Host arbiter
   */
  public async submitBump(attendeeId: string): Promise<void> {
    if (this.isHost) {
      await this.processBumpSignal(attendeeId);
      return;
    }
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'bump_signal',
      payload: { attendeeId },
    });
  }

  private resolveBumpMatch(
    a: PlayerRoundAssignment,
    b: PlayerRoundAssignment
  ): { initiatorId: string; targetId: string; priority: number } | null {
    if (
      a.attendee_id === b.attendee_id ||
      a.role_label === 'LOUNGE BREAK' ||
      b.role_label === 'LOUNGE BREAK'
    ) {
      return null;
    }

    // Catalyst -> Target Hunter (highest priority; overrides existing hunter pairing)
    if (a.is_catalyst && !b.is_catalyst && b.role_label === a.target_label) {
      return { initiatorId: a.attendee_id, targetId: b.attendee_id, priority: 3 };
    }
    if (b.is_catalyst && !a.is_catalyst && a.role_label === b.target_label) {
      return { initiatorId: b.attendee_id, targetId: a.attendee_id, priority: 3 };
    }

    // Hunter <-> Complementary Hunter (at least one unpaired so already-matched players don't cross-pair)
    if (
      !a.is_catalyst &&
      !b.is_catalyst &&
      a.target_label === b.role_label &&
      !a.paired_with_ids.includes(b.attendee_id) &&
      (a.paired_with_ids.length === 0 || b.paired_with_ids.length === 0)
    ) {
      const priority =
        a.paired_with_ids.length === 0 && b.paired_with_ids.length === 0 ? 2 : 1;
      return { initiatorId: a.attendee_id, targetId: b.attendee_id, priority };
    }

    return null;
  }

  /**
   * HOST ARBITER: Correlates simultaneous phone bumps within BUMP_MATCH_MS
   */
  public async processBumpSignal(attendeeId: string): Promise<boolean> {
    if (!this.isHost || !this.state || this.state.phase !== 'scramble' || this.state.is_paused) {
      return false;
    }

    const self = this.state.assignments[attendeeId];
    if (!self || self.role_label === 'LOUNGE BREAK') {
      return false;
    }

    const now = Date.now();
    this.recentBumps = this.recentBumps.filter((b) => now - b.receivedAt <= BUMP_PRUNE_MS);

    let bestMatch: {
      partnerId: string;
      initiatorId: string;
      targetId: string;
      priority: number;
      receivedAt: number;
    } | null = null;

    for (const candidateBump of this.recentBumps) {
      if (candidateBump.attendeeId === attendeeId) continue;
      if (now - candidateBump.receivedAt > BUMP_MATCH_MS) continue;

      const candidate = this.state.assignments[candidateBump.attendeeId];
      if (!candidate) continue;

      const match = this.resolveBumpMatch(self, candidate);
      if (!match) continue;

      if (
        !bestMatch ||
        match.priority > bestMatch.priority ||
        (match.priority === bestMatch.priority && candidateBump.receivedAt > bestMatch.receivedAt)
      ) {
        bestMatch = {
          partnerId: candidateBump.attendeeId,
          initiatorId: match.initiatorId,
          targetId: match.targetId,
          priority: match.priority,
          receivedAt: candidateBump.receivedAt,
        };
      }
    }

    if (bestMatch) {
      this.recentBumps = this.recentBumps.filter(
        (b) => b.attendeeId !== attendeeId && b.attendeeId !== bestMatch!.partnerId
      );
      return await this.processTapAttempt(bestMatch.initiatorId, bestMatch.targetId, 'nfc');
    }

    const alreadyBuffered = this.recentBumps.some(
      (b) => b.attendeeId === attendeeId && now - b.receivedAt < BUMP_DEDUPE_MS
    );
    if (!alreadyBuffered) {
      this.recentBumps.push({ attendeeId, receivedAt: now });
    }
    return false;
  }

  /**
   * HOST ARBITER: Validates tap rules, transfers Catalyst or pairs Hunters, and logs Taps Tonight
   */
  public async processTapAttempt(
    initiatorId: string,
    targetId: string,
    method: VerificationMethod
  ): Promise<boolean> {
    if (!this.state || this.state.phase !== 'scramble' || this.state.is_paused) {
      return false;
    }

    const initiator = this.state.assignments[initiatorId];
    const target = this.state.assignments[targetId];
    if (!initiator || !target || initiatorId === targetId) return false;
    if (initiator.role_label === 'LOUNGE BREAK' || target.role_label === 'LOUNGE BREAK') {
      return false;
    }

    const skin = GAME_SKINS[this.state.skin_id];
    const now = Date.now();
    let interactionContext = '';
    let tapKind: 'catalyst_pass' | 'hunter_pair';

    // CASE A: Catalyst transfers the heat to a Hunter (overrides Hunter's current pair)
    if (initiator.is_catalyst && !target.is_catalyst) {
      if (target.role_label !== initiator.target_label) return false;
      tapKind = 'catalyst_pass';

      // Clear target's old hunter pairing if they had one
      target.paired_with_ids.forEach((oldPartnerId) => {
        const oldPartner = this.state?.assignments[oldPartnerId];
        if (oldPartner) {
          oldPartner.paired_with_ids = oldPartner.paired_with_ids.filter((id) => id !== targetId);
        }
      });

      // Pick next target token from remaining active non-catalyst hunters
      const remainingHunters = Object.values(this.state.assignments).filter(
        (p) => !p.is_catalyst && p.attendee_id !== targetId && p.role_label !== 'LOUNGE BREAK'
      );
      const liveTokenPool = remainingHunters
        .map((h) => skin.hunterTokens.find((t) => t.label === h.role_label))
        .filter((t): t is (typeof skin.hunterTokens)[number] => Boolean(t));
      const targetPool = liveTokenPool.length > 0 ? liveTokenPool : skin.hunterTokens;
      const nextTargetToken = targetPool[Math.floor(Math.random() * targetPool.length)];

      target.is_catalyst = true;
      target.role_label = skin.catalystRole.label;
      target.role_color_hex = skin.catalystRole.colorHex;
      target.role_icon = skin.catalystRole.icon;
      target.target_label = nextTargetToken.label;
      target.target_icon = nextTargetToken.icon;
      target.last_catalyst_received_at = now;
      target.paired_with_ids = [];

      // Former catalyst becomes a standard Hunter
      const restoredToken =
        skin.hunterTokens[Math.floor(Math.random() * skin.hunterTokens.length)];
      const restoredMatch =
        skin.hunterTokens.find((t) => t.id === restoredToken.matchesWithId) ||
        skin.hunterTokens[0];

      initiator.is_catalyst = false;
      initiator.role_label = restoredToken.label;
      initiator.role_color_hex = restoredToken.colorHex;
      initiator.role_icon = restoredToken.icon;
      initiator.target_label = restoredMatch.label;
      initiator.target_icon = restoredMatch.icon;

      interactionContext = `Passed the ${skin.catalystRole.label} in ${skin.name}`;
      this.catalystPassCount += 1;
    }
    // CASE B: Two Hunters complete a complementary pair
    else if (!initiator.is_catalyst && !target.is_catalyst) {
      if (initiator.target_label !== target.role_label) return false;
      if (initiator.paired_with_ids.includes(targetId)) return false;
      tapKind = 'hunter_pair';

      initiator.paired_with_ids = Array.from(new Set([...initiator.paired_with_ids, targetId]));
      target.paired_with_ids = Array.from(new Set([...target.paired_with_ids, initiatorId]));
      interactionContext = `Paired up in ${skin.name}`;
      this.totalPairsCount += 1;
      if (!this.firstMatch) {
        const elapsedSec = Math.max(
          1,
          Math.round((now - (this.roundStartedAtMs || now)) / 1000)
        );
        this.firstMatch = { idA: initiatorId, idB: targetId, elapsedSec };
      }
    } else {
      return false;
    }

    this.totalTapsCount += 1;
    this.tapCountsByAttendee[initiatorId] = (this.tapCountsByAttendee[initiatorId] || 0) + 1;
    this.tapCountsByAttendee[targetId] = (this.tapCountsByAttendee[targetId] || 0) + 1;

    if (method === 'nfc' || method === 'ble_code') {
      const tapEvent: LiveRoundTapEvent = {
        id: `${now}-${initiatorId}-${targetId}`,
        initiator_id: initiatorId,
        initiator_name: initiator.display_name || 'A guest',
        target_id: targetId,
        target_name: target.display_name || 'A guest',
        kind: tapKind,
        method: method === 'nfc' ? 'bump' : 'code',
        at_ms: now,
      };
      this.state.last_tap = tapEvent;
    }

    await this.recordTapToDatabase(initiatorId, targetId, interactionContext, method);
    await this.broadcastState();
    return true;
  }

  /**
   * HOST ACTION: Transition from Phase 1 (Scramble) to Phase 2 (Mingle)
   * Automatically resolves odd-number solos via BLE proximity into pairs or trios.
   */
  public async transitionToMingle(
    mingleDurationSec: number,
    bleProximityPairs?: Array<[string, string]>
  ): Promise<void> {
    if (!this.state) return;
    this.clearTimers();
    this.recentBumps = [];
    this.state.last_tap = null;

    const skin = GAME_SKINS[this.state.skin_id];
    const allAssignments = Object.values(this.state.assignments).filter(
      (a) => a.role_label !== 'LOUNGE BREAK'
    );

    // 1. Award promo banner to final Catalyst holders
    allAssignments.forEach((p) => {
      if (p.is_catalyst && this.state?.promo_reward_text) {
        p.won_promo_reward = true;
      }
    });

    // 2. Collect all unpaired non-catalyst players so nobody stands alone
    const unpaired = allAssignments.filter(
      (p) => !p.is_catalyst && p.paired_with_ids.length === 0
    );

    const remaining = [...unpaired];
    if (bleProximityPairs && bleProximityPairs.length > 0) {
      for (const [idA, idB] of bleProximityPairs) {
        const idxA = remaining.findIndex((p) => p.attendee_id === idA);
        const idxB = remaining.findIndex((p) => p.attendee_id === idB);
        if (idxA !== -1 && idxB !== -1) {
          const pA = remaining[idxA];
          const pB = remaining[idxB];
          pA.paired_with_ids = [pB.attendee_id];
          pB.paired_with_ids = [pA.attendee_id];
          await this.recordTapToDatabase(
            pA.attendee_id,
            pB.attendee_id,
            `Mingle Match in ${skin.name}`,
            'ble_auto_pair'
          );
          remaining.splice(Math.max(idxA, idxB), 1);
          remaining.splice(Math.min(idxA, idxB), 1);
        }
      }
    }

    while (remaining.length >= 2) {
      const pA = remaining.shift()!;
      const pB = remaining.shift()!;
      pA.paired_with_ids = [pB.attendee_id];
      pB.paired_with_ids = [pA.attendee_id];
      await this.recordTapToDatabase(
        pA.attendee_id,
        pB.attendee_id,
        `Mingle Match in ${skin.name}`,
        'ble_auto_pair'
      );
    }

    if (remaining.length === 1) {
      const oddSolo = remaining[0];
      const existingPairMember = allAssignments.find(
        (p) => !p.is_catalyst && p.paired_with_ids.length === 1 && p.attendee_id !== oddSolo.attendee_id
      );
      if (existingPairMember) {
        const partnerId = existingPairMember.paired_with_ids[0];
        const partner = this.state.assignments[partnerId];
        oddSolo.paired_with_ids = partnerId
          ? [existingPairMember.attendee_id, partnerId]
          : [existingPairMember.attendee_id];
        existingPairMember.paired_with_ids.push(oddSolo.attendee_id);
        if (partner) partner.paired_with_ids.push(oddSolo.attendee_id);

        await this.recordTapToDatabase(
          oddSolo.attendee_id,
          existingPairMember.attendee_id,
          `Trio Mingle Match in ${skin.name}`,
          'ble_auto_pair'
        );
        if (partnerId) {
          await this.recordTapToDatabase(
            oddSolo.attendee_id,
            partnerId,
            `Trio Mingle Match in ${skin.name}`,
            'ble_auto_pair'
          );
        }
      }
    }

    // 3. Assign identical icebreaker prompt to each matched pair/trio
    const assignedPromptGroups = new Set<string>();
    allAssignments.forEach((p) => {
      if (assignedPromptGroups.has(p.attendee_id)) return;
      const prompt =
        skin.minglePrompts[Math.floor(Math.random() * skin.minglePrompts.length)];
      p.mingle_prompt = prompt;
      assignedPromptGroups.add(p.attendee_id);

      p.paired_with_ids.forEach((partnerId) => {
        const partner = this.state?.assignments[partnerId];
        if (partner) {
          partner.mingle_prompt = prompt;
          assignedPromptGroups.add(partnerId);
        }
      });
    });

    const now = Date.now();
    this.state.phase = 'mingle';
    this.state.phase_started_at = now;
    this.state.phase_ends_at = now + Math.max(0, mingleDurationSec) * 1000;

    if (mingleDurationSec > 0) {
      this.phaseTimer = setTimeout(() => {
        void this.endRound(true);
      }, Math.max(1000, mingleDurationSec * 1000));
    }

    await this.broadcastState();
  }

  /**
   * HOST LIVE CONTROLS: Extend Mingle (+1 min) or Toggle Pause
   */
  public async extendMingle(extraSeconds = 60): Promise<void> {
    if (!this.state || this.state.phase !== 'mingle') return;
    this.state.phase_ends_at = Math.max(Date.now(), this.state.phase_ends_at) + extraSeconds * 1000;

    if (this.state.is_paused) {
      this.remainingPhaseMs = (this.remainingPhaseMs ?? 0) + extraSeconds * 1000;
    } else {
      if (this.phaseTimer) {
        clearTimeout(this.phaseTimer);
        this.phaseTimer = null;
      }
      this.phaseTimer = setTimeout(() => {
        void this.endRound(true);
      }, Math.max(1000, this.state.phase_ends_at - Date.now()));
    }

    await this.broadcastState();
  }

  public async togglePause(paused: boolean): Promise<void> {
    if (!this.state) return;

    if (paused && !this.state.is_paused) {
      this.clearTimers();
      this.recentBumps = [];
      this.pausedAt = Date.now();
      this.remainingPhaseMs = Math.max(1000, this.state.phase_ends_at - Date.now());
      this.state.is_paused = true;
      await this.broadcastState();
      return;
    }

    if (!paused && this.state.is_paused) {
      const now = Date.now();
      const pauseDelta = this.pausedAt ? Math.max(0, now - this.pausedAt) : 0;
      const remMs = this.remainingPhaseMs ?? 15000;

      this.state.phase_ends_at = now + remMs;
      Object.values(this.state.assignments).forEach((a) => {
        if (a.is_catalyst && a.last_catalyst_received_at) {
          a.last_catalyst_received_at += pauseDelta;
        }
      });

      this.pausedAt = null;
      this.remainingPhaseMs = null;
      this.state.is_paused = false;

      if (this.state.phase === 'scramble') {
        this.startHostTimers(this.currentMingleDurationSec);
      } else if (this.state.phase === 'mingle') {
        this.phaseTimer = setTimeout(() => {
          void this.endRound(true);
        }, Math.max(1000, this.state.phase_ends_at - Date.now()));
      }

      await this.broadcastState();
    }
  }

  private startHostTimers(mingleDurationSec: number): void {
    if (!this.state) return;

    // 1. Anti-Stall Check every 3s: auto-transfer any Catalyst held > 18s
    this.antiStallInterval = setInterval(async () => {
      if (!this.state || this.state.phase !== 'scramble' || this.state.is_paused) return;
      const now = Date.now();
      const players = Object.values(this.state.assignments).filter(
        (p) => p.role_label !== 'LOUNGE BREAK'
      );
      const stalledCatalysts = players.filter(
        (p) =>
          p.is_catalyst &&
          p.last_catalyst_received_at &&
          now - p.last_catalyst_received_at >= ANTI_STALL_MS
      );
      const availableHunters = players.filter((p) => !p.is_catalyst);

      if (stalledCatalysts.length > 0 && availableHunters.length > 0) {
        const stalled = stalledCatalysts[0];
        const randomHunter =
          availableHunters[Math.floor(Math.random() * availableHunters.length)];
        stalled.target_label = randomHunter.role_label;
        await this.processTapAttempt(stalled.attendee_id, randomHunter.attendee_id, 'ble_auto_pair');
      }
    }, 3000);

    // 2. Randomized Scramble End Timer -> Auto-transition to Mingle
    const remainingMs = Math.max(1000, this.state.phase_ends_at - Date.now());
    this.phaseTimer = setTimeout(async () => {
      await this.transitionToMingle(mingleDurationSec);
    }, remainingMs);
  }

  private clearTimers(): void {
    if (this.antiStallInterval) {
      clearInterval(this.antiStallInterval);
      this.antiStallInterval = null;
    }
    if (this.phaseTimer) {
      clearTimeout(this.phaseTimer);
      this.phaseTimer = null;
    }
  }

  private async broadcastState(): Promise<void> {
    if (!this.state) return;
    const payload: LiveRoundBroadcast = {
      ...this.state,
      sent_at_ms: Date.now(),
    };
    this.state = payload;
    if (this.isHost) {
      this.onStateUpdate?.({ ...payload });
    }
    if (!this.channel) return;
    await this.channel.send({
      type: 'broadcast',
      event: 'round_state',
      payload,
    });
  }

  private async recordTapToDatabase(
    id1: string,
    id2: string,
    interactionContext: string,
    method: VerificationMethod
  ): Promise<void> {
    if (!this.state) return;
    const [attendee_a_id, attendee_b_id] = id1 < id2 ? [id1, id2] : [id2, id1];

    const { error } = await this.supabase.from('event_taps').upsert(
      {
        event_id: this.state.event_id,
        block_id: this.state.block_id,
        attendee_a_id,
        attendee_b_id,
        interaction_context: interactionContext,
        verification_method: method,
      },
      { onConflict: 'event_id,block_id,attendee_a_id,attendee_b_id' }
    );
    if (error) {
      console.warn('recordTapToDatabase error:', error.message);
    }
  }
}
