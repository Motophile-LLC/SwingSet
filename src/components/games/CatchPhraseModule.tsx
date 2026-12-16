import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import {
  AlertTriangle,
  Flame,
  Play,
  RotateCcw,
  Shuffle,
  Sliders,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { CatchPhrasePlayerView } from '@/src/components/games/CatchPhrasePlayerView';
import {
  PARTY_GAME_SUB_MODES,
} from '@/src/config/gameCategories';
import {
  CATCHPHRASE_CARDS,
  generateShortCode3,
  getAvailableCatchPhraseDecks,
  getCardsForDeck,
  pickNextCatchPhraseCard,
} from '@/src/data/catchphraseBank';
import { useBumpDetector } from '@/src/hooks/useBumpDetector';
import { usePartySoundEffects } from '@/src/hooks/usePartySoundEffects';
import { supabase } from '@/src/lib/supabase';
import {
  CatchPhraseCard,
  CatchPhraseDeckId,
  CatchPhraseLiveState,
  CatchPhrasePlayer,
  CatchPhraseTimerPreset,
  EventAttendee,
  PartyTeamId,
} from '@/src/types/swingset';

interface CatchPhraseModuleProps {
  eventId: string;
  isHost: boolean;
  isLifestyleEvent: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  attendees: EventAttendee[];
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onRoundActiveChange?: (isActive: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

interface PendingBumpSignal {
  role: 'sender' | 'receiver';
  userId: string;
  displayName: string;
  team: PartyTeamId;
  receivedAt: number;
}

type PartyFxPayload =
  | { type: 'tick'; intensity: 'calm' | 'medium' | 'urgent' }
  | { type: 'pass'; newHolderId: string }
  | { type: 'buzz' }
  | { type: 'explosion' };

const TIMER_PRESETS: {
  id: CatchPhraseTimerPreset;
  label: string;
  range: string;
  minSec: number;
  maxSec: number;
}[] = [
  { id: 'quick', label: 'Quick', range: '30–50s', minSec: 30, maxSec: 50 },
  { id: 'classic', label: 'Classic', range: '45–75s', minSec: 45, maxSec: 75 },
  { id: 'marathon', label: 'Marathon', range: '60–90s', minSec: 60, maxSec: 90 },
];

const TARGET_SCORES = [5, 7, 10] as const;
const BUMP_WINDOW_MS = 6000;
const BUMP_MATCH_MS = 1200;
const BUMP_PRUNE_MS = 2000;
const BUZZ_DEBOUNCE_MS = 3000;
const BUZZ_NOTICE_MS = 5500;
const WAKE_LOCK_TAG = 'ludivic-party-round';
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createInitialState(): CatchPhraseLiveState {
  return {
    subMode: 'PARTY_CATCHPHRASE_TABOO',
    phase: 'lobby',
    deckId: 'mixed',
    timerPreset: 'classic',
    pointsToWin: 7,
    teamAScore: 0,
    teamBScore: 0,
    roundNumber: 0,
    roster: [],
    activeHolderUserId: null,
    previousHolderUserId: null,
    currentCard: null,
    skipsUsedThisTurn: 0,
    maxSkipsPerTurn: 2,
    wordsClearedThisRound: 0,
    bumpArmedUntil: null,
    tickIntensity: 'calm',
    lastPassNotice: null,
    activeBuzzNotice: null,
    roundResult: null,
    winnerTeam: null,
    sessionDbId: null,
    roundRecap: null,
  };
}

export function CatchPhraseModule({
  eventId,
  isHost,
  isLifestyleEvent,
  currentUserId,
  currentDisplayName,
  attendees,
  resyncNonce = 0,
  hostJoinsGame: hostJoinsGameProp,
  onToggleHostJoinsGame,
  onRoundActiveChange,
  onRoundRecapChange,
}: CatchPhraseModuleProps) {
  const [state, setState] = useState<CatchPhraseLiveState>(createInitialState);
  const [cardBank, setCardBank] = useState<CatchPhraseCard[]>(() =>
    CATCHPHRASE_CARDS.filter((c) => isLifestyleEvent || !c.isLifestyleOnly)
  );
  const [localHostJoinsGame, setLocalHostJoinsGame] = useState<boolean>(true);
  const hostJoinsGame =
    hostJoinsGameProp !== undefined ? hostJoinsGameProp : localHostJoinsGame;
  const setHostJoinsGame = onToggleHostJoinsGame || setLocalHostJoinsGame;
  const [benchedUserIds, setBenchedUserIds] = useState<string[]>([]);
  const [showSettings, setShowSettings] = useState(false);
  const [codePassError, setCodePassError] = useState<string | null>(null);
  const [clockOffsetMs, setClockOffsetMs] = useState(0);
  const [bumpClockMs, setBumpClockMs] = useState<number>(() => Date.now());
  const [lastRoundRecap, setLastRoundRecap] = useState<HostRoundRecapData | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  const clockOffsetMsRef = useRef(0);
  clockOffsetMsRef.current = clockOffsetMs;

  const cardBankRef = useRef(cardBank);
  cardBankRef.current = cardBank;

  const channelRef = useRef<any>(null);
  const roundEndsAtRef = useRef<number | null>(null);
  const tickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bumpArmTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const buzzNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasReceivedBroadcastRef = useRef(false);
  const recentBumpsRef = useRef<PendingBumpSignal[]>([]);
  const usedWordIdsRef = useRef<string[]>([]);
  const lastBuzzAtRef = useRef<number>(0);
  const sessionDbIdRef = useRef<string | null>(null);
  const roundSolvedCardsRef = useRef<{ word: string; byName: string }[]>([]);
  const roundSkippedWordsRef = useRef<string[]>([]);
  const roundBuzzesRef = useRef<{ byName: string; word: string }[]>([]);

  const {
    playTick,
    playPass,
    playBuzz,
    playExplosion,
    isMuted,
    toggleMute,
  } = usePartySoundEffects();

  const isRoundActive = state.phase === 'playing';

  // Report round active status to Event Room back-navigation lock
  useEffect(() => {
    onRoundActiveChange?.(isRoundActive);
  }, [isRoundActive, onRoundActiveChange]);

  useEffect(() => {
    return () => {
      onRoundActiveChange?.(false);
    };
  }, [onRoundActiveChange]);

  // Keep screen awake while round is playing
  useEffect(() => {
    if (state.phase === 'playing') {
      activateKeepAwakeAsync(WAKE_LOCK_TAG).catch(() => {});
    } else {
      deactivateKeepAwake(WAKE_LOCK_TAG).catch(() => {});
    }
    return () => {
      deactivateKeepAwake(WAKE_LOCK_TAG).catch(() => {});
    };
  }, [state.phase]);

  // Keep bumpClockMs synced (in Host server-clock domain) so bump detector shuts off immediately when 6s window expires
  useEffect(() => {
    const syncOffset = isHost ? 0 : clockOffsetMs;
    const nowServer = Date.now() + syncOffset;
    setBumpClockMs(nowServer);
    if (!state.bumpArmedUntil || state.phase !== 'playing') return;
    const msLeft = state.bumpArmedUntil - nowServer;
    if (msLeft <= 0) return;
    const t = setTimeout(() => {
      setBumpClockMs(Date.now() + (isHost ? 0 : clockOffsetMsRef.current));
    }, msLeft + 50);
    return () => clearTimeout(t);
  }, [state.bumpArmedUntil, state.phase, clockOffsetMs, isHost]);

  // Load cloud word bank if migration 016 is applied; otherwise gracefully keep re-filtered bundled cards
  useEffect(() => {
    let cancelled = false;
    const bundledFiltered = CATCHPHRASE_CARDS.filter(
      (c) => isLifestyleEvent || !c.isLifestyleOnly
    );
    setCardBank(bundledFiltered);

    const loadCloudCards = async () => {
      try {
        const { data, error } = await supabase
          .from('catchphrase_words')
          .select('id, deck_name, is_lifestyle_only, target_word, taboo_words');

        if (cancelled || error || !data || data.length === 0) {
          return;
        }

        const parsed: CatchPhraseCard[] = data
          .filter((row: any) => isLifestyleEvent || !row.is_lifestyle_only)
          .map((row: any) => ({
            id: String(row.id),
            deckName: row.deck_name,
            isLifestyleOnly: Boolean(row.is_lifestyle_only),
            targetWord: String(row.target_word),
            tabooWords: Array.isArray(row.taboo_words)
              ? row.taboo_words.map((w: any) => String(w))
              : [],
          }))
          .filter((c) => c.tabooWords.length >= 3);

        if (!cancelled && parsed.length > 0) {
          setCardBank(parsed);
        }
      } catch {
        // Fallback to bundled CATCHPHRASE_CARDS
      }
    };

    void loadCloudCards();
    return () => {
      cancelled = true;
    };
  }, [isLifestyleEvent]);

  // Reset After Dark deck if event is non-lifestyle
  useEffect(() => {
    if (!isLifestyleEvent && state.deckId === 'after_dark') {
      setState((prev) => ({ ...prev, deckId: 'mixed' }));
    }
  }, [isLifestyleEvent, state.deckId]);

  // Hydrate latest Catch Phrase session snapshot if joining/rejoining mid-game
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;

    const hydrateLatestSession = async () => {
      try {
        const { data, error } = await supabase
          .from('catchphrase_sessions')
          .select('*')
          .eq('event_id', eventId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled || error || !data) return;
        if (hasReceivedBroadcastRef.current) return;
        if (stateRef.current.phase !== 'lobby') return;

        const status = data.status as CatchPhraseLiveState['phase'] | undefined;
        if (status !== 'playing' && status !== 'round_over') return;

        if (isHost) {
          sessionDbIdRef.current = String(data.id);
        }
        if (Array.isArray(data.used_word_ids)) {
          usedWordIdsRef.current = data.used_word_ids.map((id: any) => String(id));
        }

        const rawDeck = String(data.deck_name || 'mixed') as CatchPhraseDeckId;
        const deckId: CatchPhraseDeckId =
          !isLifestyleEvent && rawDeck === 'after_dark' ? 'mixed' : rawDeck;

        const roster: CatchPhrasePlayer[] = Array.isArray(data.roster)
          ? data.roster
          : [];
        const matchedCard =
          data.current_word_id && cardBankRef.current.length > 0
            ? cardBankRef.current.find((c) => c.id === String(data.current_word_id)) ||
              null
            : null;

        // If Host reloads during an active timer round, resume cleanly in round_over so Host starts next round with a fresh fuse
        const restoredPhase: CatchPhraseLiveState['phase'] =
          isHost && status === 'playing' ? 'round_over' : status;

        const hydrated: CatchPhraseLiveState = {
          ...stateRef.current,
          phase: restoredPhase,
          deckId,
          pointsToWin: Number(data.points_to_win) || stateRef.current.pointsToWin,
          teamAScore: Number(data.team_a_score) || 0,
          teamBScore: Number(data.team_b_score) || 0,
          roundNumber: Number(data.round_number) || 0,
          roster,
          activeHolderUserId: data.active_holder_user_id
            ? String(data.active_holder_user_id)
            : null,
          previousHolderUserId: data.previous_holder_user_id
            ? String(data.previous_holder_user_id)
            : null,
          currentCard: restoredPhase === 'playing' ? matchedCard : null,
          wordsClearedThisRound: Number(data.words_cleared_this_round) || 0,
          bumpArmedUntil: null,
          activeBuzzNotice: null,
          roundResult: null,
          sessionDbId: String(data.id),
        };

        stateRef.current = hydrated;
        setState(hydrated);
      } catch {
        // Non-blocking fallback
      }
    };

    void hydrateLatestSession();
    return () => {
      cancelled = true;
    };
  }, [eventId, isHost, isLifestyleEvent]);

  // Clear timers on unmount
  const clearHostTimers = useCallback(() => {
    if (tickTimerRef.current) {
      clearTimeout(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (bumpArmTimerRef.current) {
      clearTimeout(bumpArmTimerRef.current);
      bumpArmTimerRef.current = null;
    }
    if (buzzNoticeTimerRef.current) {
      clearTimeout(buzzNoticeTimerRef.current);
      buzzNoticeTimerRef.current = null;
    }
    roundEndsAtRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      clearHostTimers();
    };
  }, [clearHostTimers]);

  const broadcastState = useCallback((next: CatchPhraseLiveState) => {
    stateRef.current = next;
    setState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'party_state',
      payload: { state: next, sentAtMs: Date.now() },
    });
  }, []);

  const persistSessionSnapshot = useCallback(
    async (next: CatchPhraseLiveState, usedIds: string[]) => {
      if (!isHost) return;
      try {
        const currentWordId =
          next.currentCard && UUID_REGEX.test(next.currentCard.id)
            ? next.currentCard.id
            : null;
        const payload = {
          event_id: eventId,
          status: next.phase,
          deck_name: next.deckId,
          points_to_win: next.pointsToWin,
          team_a_score: next.teamAScore,
          team_b_score: next.teamBScore,
          roster: next.roster,
          active_holder_user_id: next.activeHolderUserId,
          previous_holder_user_id: next.previousHolderUserId,
          current_word_id: currentWordId,
          used_word_ids: usedIds,
          round_number: next.roundNumber,
          words_cleared_this_round: next.wordsClearedThisRound,
          updated_at: new Date().toISOString(),
        };

        if (sessionDbIdRef.current) {
          await supabase
            .from('catchphrase_sessions')
            .update(payload)
            .eq('id', sessionDbIdRef.current);
        } else {
          const { data } = await supabase
            .from('catchphrase_sessions')
            .insert(payload)
            .select('id')
            .single();
          if (data?.id) {
            sessionDbIdRef.current = String(data.id);
          }
        }
      } catch {
        // Non-blocking persistence: live Realtime game works even if migration 016 is pending
      }
    },
    [eventId, isHost]
  );

  const triggerLocalFx = useCallback(
    (fx: PartyFxPayload) => {
      switch (fx.type) {
        case 'tick':
          playTick(fx.intensity);
          break;
        case 'pass':
          playPass(Boolean(fx.newHolderId && fx.newHolderId === currentUserId));
          break;
        case 'buzz':
          playBuzz();
          break;
        case 'explosion':
          playExplosion();
          break;
      }
    },
    [currentUserId, playBuzz, playExplosion, playPass, playTick]
  );

  const emitFx = useCallback(
    (fx: PartyFxPayload) => {
      triggerLocalFx(fx);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_fx',
        payload: fx,
      });
    },
    [triggerLocalFx]
  );

  // Eligible players list for Host roster builder
  const eligiblePlayers = useMemo(() => {
    const map = new Map<
      string,
      { userId: string; displayName: string; preferredCode?: string }
    >();

    attendees
      .filter(
        (a) =>
          !a.is_removed &&
          a.is_checked_in &&
          (hostJoinsGame || !currentUserId || a.user_id !== currentUserId)
      )
      .forEach((a) => {
        map.set(a.user_id, {
          userId: a.user_id,
          displayName: a.display_name,
          preferredCode: a.short_code_3 || undefined,
        });
      });

    if (hostJoinsGame && currentUserId && !map.has(currentUserId)) {
      map.set(currentUserId, {
        userId: currentUserId,
        displayName: currentDisplayName || 'Host',
      });
    }

    return Array.from(map.values());
  }, [attendees, hostJoinsGame, currentUserId, currentDisplayName]);

  // Keep Host lobby/between-round roster synced with eligible players while preserving manual swaps & benching
  useEffect(() => {
    if (!isHost || (state.phase !== 'lobby' && state.phase !== 'round_over')) return;

    const benchSet = new Set(benchedUserIds);
    const existingMap = new Map(
      stateRef.current.roster.map((p) => [p.userId, p])
    );
    const usedCodes = new Set<string>();
    const nextRoster: CatchPhrasePlayer[] = [];

    // 1. Keep existing active players in their assigned teams
    for (const ep of eligiblePlayers) {
      if (benchSet.has(ep.userId)) continue;
      const existing = existingMap.get(ep.userId);
      if (existing) {
        const code =
          existing.shortCode3 && !usedCodes.has(existing.shortCode3)
            ? existing.shortCode3
            : generateShortCode3(usedCodes);
        usedCodes.add(code);
        nextRoster.push({
          ...existing,
          displayName: ep.displayName,
          shortCode3: code,
        });
      }
    }

    // 2. Auto-balance newly added players into whichever team has fewer players
    let countA = nextRoster.filter((p) => p.team === 'A').length;
    let countB = nextRoster.filter((p) => p.team === 'B').length;

    for (const ep of eligiblePlayers) {
      if (benchSet.has(ep.userId) || existingMap.has(ep.userId)) continue;
      const team: PartyTeamId = countA <= countB ? 'A' : 'B';
      if (team === 'A') countA += 1;
      else countB += 1;

      let code = ep.preferredCode?.trim().toUpperCase();
      if (!code || code.length !== 3 || usedCodes.has(code)) {
        code = generateShortCode3(usedCodes);
      } else {
        usedCodes.add(code);
      }

      nextRoster.push({
        userId: ep.userId,
        displayName: ep.displayName,
        team,
        shortCode3: code,
      });
    }

    const prevJson = JSON.stringify(stateRef.current.roster);
    const nextJson = JSON.stringify(nextRoster);
    if (prevJson !== nextJson) {
      broadcastState({
        ...stateRef.current,
        roster: nextRoster,
      });
    }
  }, [isHost, state.phase, eligiblePlayers, benchedUserIds, broadcastState]);

  // ==========================================
  // HOST ARBITER FUNCTIONS
  // ==========================================

  const buildCatchPhraseRecap = useCallback(
    (nextState: CatchPhraseLiveState, stoppedEarly = false): HostRoundRecapData => {
      const highlights: HostRecapHighlight[] = [];
      const rr = nextState.roundResult;

      if (rr) {
        if (stoppedEarly) {
          highlights.push({
            label: 'Round Stopped Early',
            headline: `Team A ${nextState.teamAScore} — Team B ${nextState.teamBScore}`,
            detail: `${rr.caughtHolderName} was holding "${rr.finalWord}" when the round ended.`,
            accent: 'copper',
          });
        } else {
          highlights.push({
            label: nextState.winnerTeam
              ? `Team ${nextState.winnerTeam} Wins the Match!`
              : `Team ${rr.winningTeam} Scores +1`,
            headline: `Team A ${nextState.teamAScore} — Team B ${nextState.teamBScore} (to ${nextState.pointsToWin})`,
            detail: nextState.lastPassNotice
              ? `${nextState.lastPassNotice.fromName} passed the hot potato to ${rr.caughtHolderName} right before the buzzer!`
              : `${rr.caughtHolderName} (Team ${rr.losingTeam}) got caught on "${rr.finalWord}".`,
            accent: 'gold',
          });
        }
      }

      const solved = roundSolvedCardsRef.current;
      if (solved.length > 0) {
        const solverCounts = new Map<string, number>();
        solved.forEach((entry) => {
          solverCounts.set(entry.byName, (solverCounts.get(entry.byName) || 0) + 1);
        });
        const topSolver = Array.from(solverCounts.entries()).sort((a, b) => b[1] - a[1])[0];
        highlights.push({
          label: 'Fastest Clue-Giver',
          headline: `${topSolver[0]} cleared ${topSolver[1]} card${topSolver[1] === 1 ? '' : 's'}`,
          detail: `${solved.length} total word${solved.length === 1 ? '' : 's'} cleared: ${solved
            .slice(-4)
            .map((s) => s.word)
            .join(', ')}`,
          accent: 'emerald',
        });
      } else {
        highlights.push({
          label: 'Words Cleared',
          headline: '0 cards passed this round',
          detail: rr?.finalWord ? `Stuck on "${rr.finalWord}"!` : undefined,
          accent: 'crimson',
        });
      }

      const skipped = roundSkippedWordsRef.current;
      if (skipped.length > 0) {
        highlights.push({
          label: 'Toughest Skips',
          headline: `${skipped.length} word${skipped.length === 1 ? '' : 's'} skipped`,
          detail: `Skipped: ${skipped.slice(0, 4).join(', ')}`,
          accent: 'copper',
        });
      }

      const buzzes = roundBuzzesRef.current;
      if (buzzes.length > 0) {
        const lastBuzz = buzzes[buzzes.length - 1];
        highlights.push({
          label: 'Taboo Buzzes',
          headline: `${buzzes.length} Taboo foul${buzzes.length === 1 ? '' : 's'} called!`,
          detail: `Last buzz by ${lastBuzz.byName} on "${lastBuzz.word}"`,
          accent: 'crimson',
        });
      }

      const micOpener = stoppedEarly
        ? `"Round ${nextState.roundNumber} stopped — score stays Team A ${nextState.teamAScore}, Team B ${nextState.teamBScore}!"`
        : rr
        ? `"BOOM! ${rr.caughtHolderName} got caught holding '${rr.finalWord}'! Team ${rr.winningTeam} takes the point — ${nextState.teamAScore} to ${nextState.teamBScore}!"`
        : `"Round ${nextState.roundNumber} wrapped!"`;

      return {
        gameTitle: 'Catch Phrase / Taboo',
        roundLabel: `Round ${nextState.roundNumber}`,
        micOpener,
        highlights,
      };
    },
    []
  );

  const handleRoundExpired = useCallback(() => {
    if (!isHost) return;
    clearHostTimers();

    const cur = stateRef.current;
    if (cur.phase !== 'playing') return;

    const holder =
      cur.roster.find((p) => p.userId === cur.activeHolderUserId) || null;
    const losingTeam: PartyTeamId = holder?.team || 'A';
    const winningTeam: PartyTeamId = losingTeam === 'A' ? 'B' : 'A';

    const nextTeamA = cur.teamAScore + (winningTeam === 'A' ? 1 : 0);
    const nextTeamB = cur.teamBScore + (winningTeam === 'B' ? 1 : 0);
    const isMatchWin =
      nextTeamA >= cur.pointsToWin || nextTeamB >= cur.pointsToWin;

    const nextBase: CatchPhraseLiveState = {
      ...cur,
      phase: isMatchWin ? 'match_over' : 'round_over',
      teamAScore: nextTeamA,
      teamBScore: nextTeamB,
      bumpArmedUntil: null,
      activeBuzzNotice: null,
      roundResult: {
        losingTeam,
        winningTeam,
        caughtHolderName: holder?.displayName || 'Unknown Player',
        finalWord: cur.currentCard?.targetWord || '---',
        wordsCleared: cur.wordsClearedThisRound,
      },
      winnerTeam: isMatchWin ? winningTeam : null,
      sessionDbId: sessionDbIdRef.current,
    };

    const recap = buildCatchPhraseRecap(nextBase, false);
    const nextState: CatchPhraseLiveState = { ...nextBase, roundRecap: recap };
    setLastRoundRecap(recap);
    emitFx({ type: 'explosion' });
    broadcastState(nextState);
    void persistSessionSnapshot(nextState, usedWordIdsRef.current);
  }, [
    broadcastState,
    buildCatchPhraseRecap,
    clearHostTimers,
    emitFx,
    isHost,
    persistSessionSnapshot,
  ]);

  const scheduleNextTick = useCallback(() => {
    if (!isHost) return;
    if (tickTimerRef.current) {
      clearTimeout(tickTimerRef.current);
      tickTimerRef.current = null;
    }

    const endsAt = roundEndsAtRef.current;
    if (!endsAt || stateRef.current.phase !== 'playing') return;

    const remainingMs = endsAt - Date.now();
    if (remainingMs <= 0) {
      handleRoundExpired();
      return;
    }

    const intensity: 'calm' | 'medium' | 'urgent' =
      remainingMs <= 7000
        ? 'urgent'
        : remainingMs <= 20000
        ? 'medium'
        : 'calm';
    const baseDelay =
      intensity === 'urgent' ? 360 : intensity === 'medium' ? 750 : 1400;
    const nextDelay = Math.max(60, Math.min(baseDelay, remainingMs));

    triggerLocalFx({ type: 'tick', intensity });

    if (stateRef.current.tickIntensity !== intensity) {
      broadcastState({
        ...stateRef.current,
        tickIntensity: intensity,
      });
    }

    tickTimerRef.current = setTimeout(() => {
      scheduleNextTick();
    }, nextDelay);
  }, [broadcastState, emitFx, handleRoundExpired, isHost]);

  const performTransfer = useCallback(
    (nextHolderUserId: string, method: 'bump' | 'code' | 'host') => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing') return;

      const oldHolder = cur.roster.find(
        (p) => p.userId === cur.activeHolderUserId
      );
      const nextHolder = cur.roster.find((p) => p.userId === nextHolderUserId);
      if (!nextHolder || nextHolder.userId === cur.activeHolderUserId) return;

      const pool = getCardsForDeck(
        cur.deckId,
        isLifestyleEvent,
        cardBankRef.current
      );
      const { card, nextUsedIds } = pickNextCatchPhraseCard(
        pool,
        usedWordIdsRef.current,
        cur.currentCard?.id
      );
      usedWordIdsRef.current = nextUsedIds;
      recentBumpsRef.current = [];
      if (bumpArmTimerRef.current) {
        clearTimeout(bumpArmTimerRef.current);
        bumpArmTimerRef.current = null;
      }
      if (buzzNoticeTimerRef.current) {
        clearTimeout(buzzNoticeTimerRef.current);
        buzzNoticeTimerRef.current = null;
      }
      setCodePassError(null);
      if (cur.currentCard?.targetWord) {
        roundSolvedCardsRef.current.push({
          word: cur.currentCard.targetWord,
          byName: oldHolder?.displayName || 'Player',
        });
      }

      const nextState: CatchPhraseLiveState = {
        ...cur,
        previousHolderUserId: cur.activeHolderUserId,
        activeHolderUserId: nextHolder.userId,
        currentCard: card,
        skipsUsedThisTurn: 0,
        wordsClearedThisRound: cur.wordsClearedThisRound + 1,
        bumpArmedUntil: null,
        activeBuzzNotice: null,
        lastPassNotice: {
          fromName: oldHolder?.displayName || 'Player',
          toName: nextHolder.displayName,
          method,
          at: Date.now(),
        },
      };

      emitFx({ type: 'pass', newHolderId: nextHolder.userId });
      broadcastState(nextState);
      void persistSessionSnapshot(nextState, nextUsedIds);
    },
    [
      broadcastState,
      emitFx,
      isHost,
      isLifestyleEvent,
      persistSessionSnapshot,
    ]
  );

  const processArmBump = useCallback(
    (userId: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || cur.activeHolderUserId !== userId) return;
      if (bumpArmTimerRef.current) {
        clearTimeout(bumpArmTimerRef.current);
        bumpArmTimerRef.current = null;
      }
      recentBumpsRef.current = [];
      const armedUntil = Date.now() + BUMP_WINDOW_MS;
      broadcastState({
        ...cur,
        bumpArmedUntil: armedUntil,
      });

      bumpArmTimerRef.current = setTimeout(() => {
        bumpArmTimerRef.current = null;
        const latest = stateRef.current;
        if (latest.phase === 'playing' && latest.bumpArmedUntil === armedUntil) {
          recentBumpsRef.current = [];
          broadcastState({
            ...latest,
            bumpArmedUntil: null,
          });
        }
      }, BUMP_WINDOW_MS + 150);
    },
    [broadcastState, isHost]
  );

  const processCancelBump = useCallback(
    (userId: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || cur.activeHolderUserId !== userId) return;
      if (bumpArmTimerRef.current) {
        clearTimeout(bumpArmTimerRef.current);
        bumpArmTimerRef.current = null;
      }
      recentBumpsRef.current = [];
      broadcastState({
        ...cur,
        bumpArmedUntil: null,
      });
    },
    [broadcastState, isHost]
  );

  const processBumpSignal = useCallback(
    (signal: Omit<PendingBumpSignal, 'receivedAt'>) => {
      if (!isHost) return;
      const cur = stateRef.current;
      const now = Date.now();
      if (cur.phase !== 'playing') return;
      if (!cur.bumpArmedUntil || now > cur.bumpArmedUntil + 800) return;

      const holder = cur.roster.find(
        (p) => p.userId === cur.activeHolderUserId
      );
      if (!holder) return;

      if (signal.role === 'sender') {
        if (signal.userId !== holder.userId) return;
      } else {
        const receiverPlayer = cur.roster.find(
          (p) => p.userId === signal.userId
        );
        if (!receiverPlayer || receiverPlayer.team === holder.team) return;
        const oppCount = cur.roster.filter(
          (p) => p.team !== holder.team
        ).length;
        if (oppCount >= 2 && receiverPlayer.userId === cur.previousHolderUserId) {
          return;
        }
      }

      // Prune stale bump signals
      recentBumpsRef.current = recentBumpsRef.current.filter(
        (b) => now - b.receivedAt <= BUMP_PRUNE_MS
      );

      // Look for opposite role within BUMP_MATCH_MS
      const match = recentBumpsRef.current.find(
        (b) =>
          b.role !== signal.role &&
          now - b.receivedAt <= BUMP_MATCH_MS &&
          (signal.role === 'sender'
            ? b.userId !== holder.userId
            : b.userId === holder.userId)
      );

      if (match) {
        const receiverId =
          signal.role === 'receiver' ? signal.userId : match.userId;
        recentBumpsRef.current = [];
        performTransfer(receiverId, 'bump');
        return;
      }

      // Deduplicate rapid same-user repeats and buffer signal
      const alreadyBuffered = recentBumpsRef.current.some(
        (b) =>
          b.userId === signal.userId &&
          b.role === signal.role &&
          now - b.receivedAt < 250
      );
      if (!alreadyBuffered) {
        recentBumpsRef.current.push({
          ...signal,
          receivedAt: now,
        });
      }
    },
    [isHost, performTransfer]
  );

  const sendCodePassError = useCallback(
    (forUserId: string, message: string) => {
      if (forUserId === currentUserId) {
        setCodePassError(message);
        return;
      }
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_code_error',
        payload: { forUserId, message },
      });
    },
    [currentUserId]
  );

  const processCodePass = useCallback(
    (fromUserId: string, targetCode3: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || cur.activeHolderUserId !== fromUserId) {
        return;
      }

      const normalized = targetCode3.trim().toUpperCase();
      const holder = cur.roster.find((p) => p.userId === fromUserId);
      if (!holder) return;

      const target = cur.roster.find(
        (p) =>
          p.shortCode3.toUpperCase() === normalized && p.team !== holder.team
      );

      if (!target) {
        sendCodePassError(
          fromUserId,
          'No opposing player matches that 3-char code.'
        );
        return;
      }

      const oppCount = cur.roster.filter((p) => p.team !== holder.team).length;
      if (oppCount >= 2 && target.userId === cur.previousHolderUserId) {
        sendCodePassError(
          fromUserId,
          'Pass to a different player on the opposing team!'
        );
        return;
      }

      performTransfer(target.userId, 'code');
    },
    [isHost, performTransfer, sendCodePassError]
  );

  const processSkipWord = useCallback(
    (userId: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || cur.activeHolderUserId !== userId) return;
      if (cur.skipsUsedThisTurn >= cur.maxSkipsPerTurn) return;

      const pool = getCardsForDeck(
        cur.deckId,
        isLifestyleEvent,
        cardBankRef.current
      );
      const { card, nextUsedIds } = pickNextCatchPhraseCard(
        pool,
        usedWordIdsRef.current,
        cur.currentCard?.id
      );
      usedWordIdsRef.current = nextUsedIds;
      if (cur.currentCard?.targetWord) {
        roundSkippedWordsRef.current.push(cur.currentCard.targetWord);
      }

      const nextState: CatchPhraseLiveState = {
        ...cur,
        currentCard: card,
        skipsUsedThisTurn: cur.skipsUsedThisTurn + 1,
        activeBuzzNotice: null,
      };
      broadcastState(nextState);
      void persistSessionSnapshot(nextState, nextUsedIds);
    },
    [broadcastState, isHost, isLifestyleEvent, persistSessionSnapshot]
  );

  const processTabooBuzz = useCallback(
    (userId: string, displayName: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || !cur.currentCard) return;

      const now = Date.now();
      if (now - lastBuzzAtRef.current < BUZZ_DEBOUNCE_MS) return;

      const holder = cur.roster.find(
        (p) => p.userId === cur.activeHolderUserId
      );
      const buzzer = cur.roster.find((p) => p.userId === userId);
      const isHostModerator = userId === currentUserId && !buzzer;
      if (!isHostModerator && (!buzzer || !holder || buzzer.team === holder.team)) {
        return;
      }

      lastBuzzAtRef.current = now;
      recentBumpsRef.current = [];
      if (bumpArmTimerRef.current) {
        clearTimeout(bumpArmTimerRef.current);
        bumpArmTimerRef.current = null;
      }
      if (buzzNoticeTimerRef.current) {
        clearTimeout(buzzNoticeTimerRef.current);
        buzzNoticeTimerRef.current = null;
      }

      const previousCard = cur.currentCard;
      roundBuzzesRef.current.push({
        byName: displayName,
        word: previousCard.targetWord,
      });
      const pool = getCardsForDeck(
        cur.deckId,
        isLifestyleEvent,
        cardBankRef.current
      );
      const { card, nextUsedIds } = pickNextCatchPhraseCard(
        pool,
        usedWordIdsRef.current,
        previousCard.id
      );
      usedWordIdsRef.current = nextUsedIds;

      const buzzId = `buzz-${now}-${Math.random().toString(36).slice(2, 6)}`;
      const nextState: CatchPhraseLiveState = {
        ...cur,
        currentCard: card,
        bumpArmedUntil: null,
        activeBuzzNotice: {
          id: buzzId,
          buzzedByUserId: userId,
          buzzedByName: displayName,
          previousCard,
          buzzedAt: now,
        },
      };

      emitFx({ type: 'buzz' });
      broadcastState(nextState);
      void persistSessionSnapshot(nextState, nextUsedIds);

      buzzNoticeTimerRef.current = setTimeout(() => {
        buzzNoticeTimerRef.current = null;
        const latest = stateRef.current;
        if (latest.phase === 'playing' && latest.activeBuzzNotice?.id === buzzId) {
          broadcastState({
            ...latest,
            activeBuzzNotice: null,
          });
        }
      }, BUZZ_NOTICE_MS);
    },
    [
      broadcastState,
      currentUserId,
      emitFx,
      isHost,
      isLifestyleEvent,
      persistSessionSnapshot,
    ]
  );

  const processUndoBuzz = useCallback(
    (buzzId: string) => {
      if (!isHost) return;
      const cur = stateRef.current;
      if (cur.phase !== 'playing' || !cur.activeBuzzNotice) return;
      if (cur.activeBuzzNotice.id !== buzzId) return;
      if (Date.now() - cur.activeBuzzNotice.buzzedAt > 6500) return;

      if (buzzNoticeTimerRef.current) {
        clearTimeout(buzzNoticeTimerRef.current);
        buzzNoticeTimerRef.current = null;
      }

      const nextState: CatchPhraseLiveState = {
        ...cur,
        currentCard: cur.activeBuzzNotice.previousCard,
        activeBuzzNotice: null,
      };
      broadcastState(nextState);
      void persistSessionSnapshot(nextState, usedWordIdsRef.current);
    },
    [broadcastState, isHost, persistSessionSnapshot]
  );

  // Keep refs to latest Host arbiter handlers for Realtime subscription
  const arbiterRef = useRef({
    processArmBump,
    processCancelBump,
    processBumpSignal,
    processCodePass,
    processSkipWord,
    processTabooBuzz,
    processUndoBuzz,
    triggerLocalFx,
    broadcastState,
  });
  arbiterRef.current = {
    processArmBump,
    processCancelBump,
    processBumpSignal,
    processCodePass,
    processSkipWord,
    processTabooBuzz,
    processUndoBuzz,
    triggerLocalFx,
    broadcastState,
  };

  // ==========================================
  // SUPABASE REALTIME SUBSCRIPTION
  // ==========================================
  useEffect(() => {
    if (!eventId) return;

    const ch = supabase.channel(`party_mode:${eventId}`, {
      config: { broadcast: { self: false } },
    });

    ch.on(
      'broadcast',
      { event: 'party_state' },
      ({
        payload,
      }: {
        payload:
          | { state?: CatchPhraseLiveState; sentAtMs?: number }
          | CatchPhraseLiveState;
      }) => {
        if (!isHost && payload) {
          const nextState =
            'state' in payload && payload.state
              ? payload.state
              : (payload as CatchPhraseLiveState);
          if (!nextState) return;
          hasReceivedBroadcastRef.current = true;
          if ('sentAtMs' in payload && typeof payload.sentAtMs === 'number') {
            setClockOffsetMs(payload.sentAtMs - Date.now());
          }
          stateRef.current = nextState;
          setState(nextState);
          setCodePassError(null);
        }
      }
    )
      .on('broadcast', { event: 'party_request_sync' }, () => {
        if (isHost) {
          arbiterRef.current.broadcastState(stateRef.current);
        }
      })
      .on(
        'broadcast',
        { event: 'party_fx' },
        ({ payload }: { payload: PartyFxPayload }) => {
          if (!isHost && payload) {
            arbiterRef.current.triggerLocalFx(payload);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_code_error' },
        ({ payload }: { payload: { forUserId: string; message: string } }) => {
          if (payload?.forUserId === currentUserId) {
            setCodePassError(payload.message);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_arm_bump' },
        ({ payload }: { payload: { userId: string } }) => {
          if (isHost && payload?.userId) {
            arbiterRef.current.processArmBump(payload.userId);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_cancel_bump' },
        ({ payload }: { payload: { userId: string } }) => {
          if (isHost && payload?.userId) {
            arbiterRef.current.processCancelBump(payload.userId);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_bump_signal' },
        ({ payload }: { payload: Omit<PendingBumpSignal, 'receivedAt'> }) => {
          if (isHost && payload?.userId) {
            arbiterRef.current.processBumpSignal(payload);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_code_pass' },
        ({
          payload,
        }: {
          payload: { fromUserId: string; targetCode3: string };
        }) => {
          if (isHost && payload?.fromUserId && payload?.targetCode3) {
            arbiterRef.current.processCodePass(
              payload.fromUserId,
              payload.targetCode3
            );
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_skip_word' },
        ({ payload }: { payload: { userId: string } }) => {
          if (isHost && payload?.userId) {
            arbiterRef.current.processSkipWord(payload.userId);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_taboo_buzz' },
        ({
          payload,
        }: {
          payload: { userId: string; displayName: string };
        }) => {
          if (isHost && payload?.userId) {
            arbiterRef.current.processTabooBuzz(
              payload.userId,
              payload.displayName || 'Watchdog'
            );
          }
        }
      )
      .on(
        'broadcast',
        { event: 'party_undo_buzz' },
        ({ payload }: { payload: { buzzId: string } }) => {
          if (isHost && payload?.buzzId) {
            arbiterRef.current.processUndoBuzz(payload.buzzId);
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'party_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [eventId, isHost, currentUserId]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    if (isHost) {
      broadcastState(stateRef.current);
      return;
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'party_request_sync',
      payload: { requesterId: currentUserId },
    });
  }, [broadcastState, currentUserId, isHost, resyncNonce]);

  // ==========================================
  // PLAYER ACTION DISPATCHERS (HOST OR GUEST)
  // ==========================================
  const handleArmBump = useCallback(() => {
    if (!currentUserId) return;
    if (isHost) {
      processArmBump(currentUserId);
    } else {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_arm_bump',
        payload: { userId: currentUserId },
      });
    }
  }, [currentUserId, isHost, processArmBump]);

  const handleCancelBump = useCallback(() => {
    if (!currentUserId) return;
    if (isHost) {
      processCancelBump(currentUserId);
    } else {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_cancel_bump',
        payload: { userId: currentUserId },
      });
    }
  }, [currentUserId, isHost, processCancelBump]);

  const handleSendBumpSignal = useCallback(
    (role: 'sender' | 'receiver') => {
      if (!currentUserId) return;
      const me = stateRef.current.roster.find(
        (p) => p.userId === currentUserId
      );
      if (!me) return;
      const payload = {
        role,
        userId: me.userId,
        displayName: me.displayName,
        team: me.team,
      };
      if (isHost) {
        processBumpSignal(payload);
      } else {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'party_bump_signal',
          payload,
        });
      }
    },
    [currentUserId, isHost, processBumpSignal]
  );

  const handleSubmitCodePass = useCallback(
    (code3: string) => {
      if (!currentUserId) return;
      setCodePassError(null);
      if (isHost) {
        processCodePass(currentUserId, code3);
      } else {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'party_code_pass',
          payload: { fromUserId: currentUserId, targetCode3: code3 },
        });
      }
    },
    [currentUserId, isHost, processCodePass]
  );

  const handleSkipWord = useCallback(() => {
    if (!currentUserId) return;
    if (isHost) {
      processSkipWord(currentUserId);
    } else {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_skip_word',
        payload: { userId: currentUserId },
      });
    }
  }, [currentUserId, isHost, processSkipWord]);

  const handleTabooBuzz = useCallback(() => {
    if (!currentUserId) return;
    const me = stateRef.current.roster.find((p) => p.userId === currentUserId);
    const name = me?.displayName || currentDisplayName || 'Watchdog';
    if (isHost) {
      processTabooBuzz(currentUserId, name);
    } else {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_taboo_buzz',
        payload: { userId: currentUserId, displayName: name },
      });
    }
  }, [currentDisplayName, currentUserId, isHost, processTabooBuzz]);

  const handleUndoBuzz = useCallback(
    (buzzId: string) => {
      if (isHost) {
        processUndoBuzz(buzzId);
      } else {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'party_undo_buzz',
          payload: { buzzId },
        });
      }
    },
    [isHost, processUndoBuzz]
  );

  // Determine current client bump role for Accelerometer listener
  const myPlayer = currentUserId
    ? state.roster.find((p) => p.userId === currentUserId) || null
    : null;
  const activeHolder = state.activeHolderUserId
    ? state.roster.find((p) => p.userId === state.activeHolderUserId) || null
    : null;
  const isActiveHolder = Boolean(
    myPlayer && activeHolder && myPlayer.userId === activeHolder.userId
  );
  const isOpposingWatchdog = Boolean(
    myPlayer && activeHolder && myPlayer.team !== activeHolder.team
  );
  const opposingTeamCount = activeHolder
    ? state.roster.filter((p) => p.team !== activeHolder.team).length
    : 0;
  const isAntiBounceBackBlocked = Boolean(
    opposingTeamCount >= 2 &&
      currentUserId &&
      currentUserId === state.previousHolderUserId
  );
  const isBumpWindowOpen = Boolean(
    state.bumpArmedUntil && state.bumpArmedUntil > bumpClockMs
  );

  const myBumpRole: 'sender' | 'receiver' | null =
    state.phase !== 'playing' || !isBumpWindowOpen
      ? null
      : isActiveHolder
      ? 'sender'
      : isOpposingWatchdog && !isAntiBounceBackBlocked
      ? 'receiver'
      : null;

  const { isAvailable: bumpAvailable } = useBumpDetector({
    enabled: myBumpRole !== null,
    onBump: () => {
      if (myBumpRole) {
        handleSendBumpSignal(myBumpRole);
      }
    },
  });

  // ==========================================
  // HOST LOBBY & MATCH CONTROLS
  // ==========================================
  const handleHostSelectDeck = (deckId: CatchPhraseDeckId) => {
    if (!isHost || state.phase === 'playing') return;
    if (!isLifestyleEvent && deckId === 'after_dark') return;
    broadcastState({ ...stateRef.current, deckId });
  };

  const handleHostSelectTargetScore = (pointsToWin: number) => {
    if (!isHost || state.phase === 'playing') return;
    broadcastState({ ...stateRef.current, pointsToWin });
  };

  const handleHostSelectTimerPreset = (timerPreset: CatchPhraseTimerPreset) => {
    if (!isHost || state.phase === 'playing') return;
    broadcastState({ ...stateRef.current, timerPreset });
  };

  const handleCyclePlayerTeam = (userId: string) => {
    if (!isHost || state.phase === 'playing') return;
    const curRoster = stateRef.current.roster;
    const existing = curRoster.find((p) => p.userId === userId);

    if (existing && existing.team === 'A') {
      // Team A -> Team B
      broadcastState({
        ...stateRef.current,
        roster: curRoster.map((p) =>
          p.userId === userId ? { ...p, team: 'B' } : p
        ),
      });
    } else if (existing && existing.team === 'B') {
      // Team B -> Bench
      setBenchedUserIds((prev) =>
        prev.includes(userId) ? prev : [...prev, userId]
      );
      broadcastState({
        ...stateRef.current,
        roster: curRoster.filter((p) => p.userId !== userId),
      });
    } else {
      // Bench -> Team A
      setBenchedUserIds((prev) => prev.filter((id) => id !== userId));
      const ep = eligiblePlayers.find((p) => p.userId === userId);
      if (!ep) return;
      const usedCodes = new Set(curRoster.map((p) => p.shortCode3));
      const code =
        ep.preferredCode &&
        ep.preferredCode.length === 3 &&
        !usedCodes.has(ep.preferredCode)
          ? ep.preferredCode
          : generateShortCode3(usedCodes);
      broadcastState({
        ...stateRef.current,
        roster: [
          ...curRoster,
          {
            userId: ep.userId,
            displayName: ep.displayName,
            team: 'A',
            shortCode3: code,
          },
        ],
      });
    }
  };

  const handleShuffleAndBalance = () => {
    if (!isHost || state.phase === 'playing') return;
    setBenchedUserIds([]);
    const shuffled = [...eligiblePlayers].sort(() => Math.random() - 0.5);
    const usedCodes = new Set<string>();
    const nextRoster: CatchPhrasePlayer[] = shuffled.map((ep, idx) => {
      let code = ep.preferredCode?.trim().toUpperCase();
      if (!code || code.length !== 3 || usedCodes.has(code)) {
        code = generateShortCode3(usedCodes);
      } else {
        usedCodes.add(code);
      }
      return {
        userId: ep.userId,
        displayName: ep.displayName,
        team: idx % 2 === 0 ? 'A' : 'B',
        shortCode3: code,
      };
    });
    broadcastState({
      ...stateRef.current,
      roster: nextRoster,
    });
  };

  const handleHostStartRound = (startFreshMatch = false) => {
    if (!isHost) return;
    const cur = stateRef.current;
    const teamA = cur.roster.filter((p) => p.team === 'A');
    const teamB = cur.roster.filter((p) => p.team === 'B');
    if (teamA.length === 0 || teamB.length === 0) return;

    clearHostTimers();
    recentBumpsRef.current = [];
    lastBuzzAtRef.current = 0;
    roundSolvedCardsRef.current = [];
    roundSkippedWordsRef.current = [];
    roundBuzzesRef.current = [];
    setLastRoundRecap(null);

    if (startFreshMatch || cur.phase === 'match_over') {
      usedWordIdsRef.current = [];
      sessionDbIdRef.current = null;
    }

    const nextRoundNum =
      startFreshMatch || cur.phase === 'match_over' ? 1 : cur.roundNumber + 1;
    const startingTeam: PartyTeamId = nextRoundNum % 2 === 1 ? 'A' : 'B';
    const starters = startingTeam === 'A' ? teamA : teamB;
    const starter = starters[Math.floor(Math.random() * starters.length)];

    const pool = getCardsForDeck(
      cur.deckId,
      isLifestyleEvent,
      cardBankRef.current
    );
    const { card, nextUsedIds } = pickNextCatchPhraseCard(
      pool,
      usedWordIdsRef.current
    );
    usedWordIdsRef.current = nextUsedIds;

    const preset =
      TIMER_PRESETS.find((t) => t.id === cur.timerPreset) || TIMER_PRESETS[1];
    const durationSec =
      preset.minSec +
      Math.floor(Math.random() * (preset.maxSec - preset.minSec + 1));

    // Store hidden expiration STRICTLY in Host memory (never broadcast!)
    roundEndsAtRef.current = Date.now() + durationSec * 1000;

    const nextState: CatchPhraseLiveState = {
      ...cur,
      phase: 'playing',
      teamAScore:
        startFreshMatch || cur.phase === 'match_over' ? 0 : cur.teamAScore,
      teamBScore:
        startFreshMatch || cur.phase === 'match_over' ? 0 : cur.teamBScore,
      roundNumber: nextRoundNum,
      activeHolderUserId: starter.userId,
      previousHolderUserId: null,
      currentCard: card,
      skipsUsedThisTurn: 0,
      wordsClearedThisRound: 0,
      bumpArmedUntil: null,
      tickIntensity: 'calm',
      lastPassNotice: null,
      activeBuzzNotice: null,
      roundResult: null,
      winnerTeam: null,
      sessionDbId: sessionDbIdRef.current,
      roundRecap: null,
    };

    broadcastState(nextState);
    void persistSessionSnapshot(nextState, nextUsedIds);
    scheduleNextTick();
  };

  const handleHostEndRoundEarly = () => {
    if (!isHost) return;
    clearHostTimers();
    recentBumpsRef.current = [];
    const cur = stateRef.current;
    const holder =
      cur.roster.find((p) => p.userId === cur.activeHolderUserId) || null;
    const losingTeam: PartyTeamId = holder?.team || 'A';
    const winningTeam: PartyTeamId = losingTeam === 'A' ? 'B' : 'A';
    const nextBase: CatchPhraseLiveState = {
      ...cur,
      phase: 'round_over',
      bumpArmedUntil: null,
      activeBuzzNotice: null,
      tickIntensity: 'calm',
      roundResult: {
        losingTeam,
        winningTeam,
        caughtHolderName: holder?.displayName || 'Unknown Player',
        finalWord: cur.currentCard?.targetWord || '---',
        wordsCleared: cur.wordsClearedThisRound,
        stoppedEarly: true,
      },
      sessionDbId: sessionDbIdRef.current,
    };
    const recap = buildCatchPhraseRecap(nextBase, true);
    const nextState: CatchPhraseLiveState = { ...nextBase, roundRecap: recap };
    setLastRoundRecap(recap);
    broadcastState(nextState);
    void persistSessionSnapshot(nextState, usedWordIdsRef.current);
  };

  const handleHostResetMatch = () => {
    if (!isHost) return;
    clearHostTimers();
    recentBumpsRef.current = [];
    usedWordIdsRef.current = [];
    roundSolvedCardsRef.current = [];
    roundSkippedWordsRef.current = [];
    roundBuzzesRef.current = [];
    setLastRoundRecap(null);
    sessionDbIdRef.current = null;
    const cur = stateRef.current;
    const nextState: CatchPhraseLiveState = {
      ...cur,
      phase: 'lobby',
      teamAScore: 0,
      teamBScore: 0,
      roundNumber: 0,
      activeHolderUserId: null,
      previousHolderUserId: null,
      currentCard: null,
      skipsUsedThisTurn: 0,
      wordsClearedThisRound: 0,
      bumpArmedUntil: null,
      tickIntensity: 'calm',
      lastPassNotice: null,
      activeBuzzNotice: null,
      roundResult: null,
      winnerTeam: null,
      sessionDbId: null,
      roundRecap: null,
    };
    broadcastState(nextState);
  };

  // ==========================================
  // RENDER: NON-HOST ATTENDEE VIEW
  // ==========================================
  useEffect(() => {
    if (!isHost) return;
    const active =
      state.phase === 'round_over' || state.phase === 'match_over'
        ? state.roundRecap || lastRoundRecap
        : null;
    onRoundRecapChange?.(active);
  }, [isHost, lastRoundRecap, onRoundRecapChange, state.phase, state.roundRecap]);

  useEffect(() => {
    if (!isHost) return;
    return () => {
      onRoundRecapChange?.(null);
    };
  }, [isHost, onRoundRecapChange]);

  if (!isHost) {
    return (
      <CatchPhrasePlayerView
        state={state}
        currentUserId={currentUserId}
        clockOffsetMs={clockOffsetMs}
        bumpAvailable={bumpAvailable}
        isMuted={isMuted}
        codePassError={codePassError}
        onClearCodePassError={() => setCodePassError(null)}
        onToggleMute={toggleMute}
        onArmBump={handleArmBump}
        onCancelBump={handleCancelBump}
        onTriggerBumpSignal={handleSendBumpSignal}
        onSubmitCodePass={handleSubmitCodePass}
        onSkipWord={handleSkipWord}
        onTabooBuzz={handleTabooBuzz}
        onUndoBuzz={handleUndoBuzz}
      />
    );
  }

  // ==========================================
  // RENDER: HOST LIVE PLAYING VIEW
  // ==========================================
  const hostInRoster = Boolean(
    currentUserId && state.roster.some((p) => p.userId === currentUserId)
  );
  const opposingPlayersForForcePass = activeHolder
    ? state.roster.filter((p) => p.team !== activeHolder.team)
    : [];

  if (state.phase === 'playing') {
    if (hostInRoster) {
      // Host is playing in the game: show unified Stop bar + compact Host Controls WITHOUT secret word leaks!
      return (
        <View style={s.wrap}>
          <HostActiveRoundBar
            gameLabel="Catch Phrase"
            statusText={`Round ${state.roundNumber} • Team A ${state.teamAScore} – Team B ${state.teamBScore} • ${state.wordsClearedThisRound} cleared`}
            onStopRound={handleHostEndRoundEarly}
          />
          <View style={s.hostCompactBar}>
            <View style={s.hostCompactTop}>
              <Text style={s.hostCompactLabel}>HOST QUICK CONTROLS</Text>
            </View>

            {opposingPlayersForForcePass.length > 0 ? (
              <View style={s.forcePassWrap}>
                <Text style={s.forcePassLabel}>
                  Force Pass (AFK Rescue):
                </Text>
                <View style={s.chipWrap}>
                  {opposingPlayersForForcePass.map((p) => (
                    <Pressable
                      key={p.userId}
                      style={s.forceChip}
                      onPress={() => performTransfer(p.userId, 'host')}
                    >
                      <Text style={s.forceChipText}>
                        → {p.displayName} ({p.team})
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            ) : null}

            {state.activeBuzzNotice ? (
              <TouchableOpacity
                style={s.hostUndoBtn}
                onPress={() => processUndoBuzz(state.activeBuzzNotice!.id)}
              >
                <RotateCcw size={13} color="#FCA5A5" />
                <Text style={s.hostUndoText}>Host: Undo Last Taboo Buzz</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          <CatchPhrasePlayerView
            state={state}
            currentUserId={currentUserId}
            clockOffsetMs={0}
            bumpAvailable={bumpAvailable}
            isMuted={isMuted}
            codePassError={codePassError}
            onClearCodePassError={() => setCodePassError(null)}
            onToggleMute={toggleMute}
            onArmBump={handleArmBump}
            onCancelBump={handleCancelBump}
            onTriggerBumpSignal={handleSendBumpSignal}
            onSubmitCodePass={handleSubmitCodePass}
            onSkipWord={handleSkipWord}
            onTabooBuzz={handleTabooBuzz}
            onUndoBuzz={handleUndoBuzz}
          />
        </View>
      );
    }

    // Pure Host Moderator View (Host is NOT on either team)
    return (
      <View style={s.wrap}>
        <HostActiveRoundBar
          gameLabel="Catch Phrase"
          statusText={`Round ${state.roundNumber} • Team A ${state.teamAScore} – Team B ${state.teamBScore} (to ${state.pointsToWin})`}
          onStopRound={handleHostEndRoundEarly}
        />
        <View style={s.hostCard}>
          <View style={s.hostHeaderRow}>
            <View style={s.badgeRow}>
              <Flame size={16} color={Colors.accent.copper} />
              <Text style={s.eyebrow}>
                HOST MODERATOR • ROUND {state.roundNumber}
              </Text>
            </View>
            <TouchableOpacity style={s.muteBtn} onPress={toggleMute}>
              {isMuted ? (
                <VolumeX size={16} color={Colors.accent.crimson} />
              ) : (
                <Volume2 size={16} color={Colors.text.primary} />
              )}
            </TouchableOpacity>
          </View>

          <View style={s.scoreStrip}>
            <Text style={s.scoreStripText}>
              TEAM A: {state.teamAScore} • TEAM B: {state.teamBScore} (TO{' '}
              {state.pointsToWin})
            </Text>
          </View>

          <View style={s.moderatorInfoBox}>
            <Text style={s.modLabel}>ACTIVE CLUE-GIVER</Text>
            <Text style={s.modHolder}>
              {activeHolder
                ? `${activeHolder.displayName} (Team ${activeHolder.team})`
                : '---'}
            </Text>
            {state.currentCard ? (
              <>
                <Text style={s.modWord}>{state.currentCard.targetWord}</Text>
                <View style={s.modTabooRow}>
                  {state.currentCard.tabooWords.map((w, i) => (
                    <View key={i} style={s.modTabooPill}>
                      <Text style={s.modTabooText}>{w}</Text>
                    </View>
                  ))}
                </View>
              </>
            ) : null}
          </View>

          <View style={s.modActionRow}>
            <TouchableOpacity
              style={s.modBuzzBtn}
              onPress={() =>
                currentUserId && processTabooBuzz(currentUserId, 'Host')
              }
            >
              <AlertTriangle size={15} color="#FFFFFF" />
              <Text style={s.primaryBtnText}>Host Taboo Buzz</Text>
            </TouchableOpacity>
          </View>

          {state.activeBuzzNotice ? (
            <TouchableOpacity
              style={s.hostUndoBtn}
              onPress={() => processUndoBuzz(state.activeBuzzNotice!.id)}
            >
              <RotateCcw size={13} color="#FCA5A5" />
              <Text style={s.hostUndoText}>Undo Last Taboo Buzz</Text>
            </TouchableOpacity>
          ) : null}

          {opposingPlayersForForcePass.length > 0 ? (
            <View style={s.forcePassWrap}>
              <Text style={s.forcePassLabel}>
                Force Pass To (AFK / Manual):
              </Text>
              <View style={s.chipWrap}>
                {opposingPlayersForForcePass.map((p) => (
                  <Pressable
                    key={p.userId}
                    style={s.forceChip}
                    onPress={() => performTransfer(p.userId, 'host')}
                  >
                    <Text style={s.forceChipText}>
                      → {p.displayName} ({p.team})
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  // ==========================================
  // RENDER: HOST LOBBY / ROUND OVER / MATCH OVER
  // ==========================================
  const subModeDef = PARTY_GAME_SUB_MODES[state.subMode];
  const availableDecks = getAvailableCatchPhraseDecks(isLifestyleEvent);
  const teamAPlayers = state.roster.filter((p) => p.team === 'A');
  const teamBPlayers = state.roster.filter((p) => p.team === 'B');
  const benchedPlayers = eligiblePlayers.filter((ep) =>
    benchedUserIds.includes(ep.userId)
  );
  const canStartRound = teamAPlayers.length >= 1 && teamBPlayers.length >= 1;

  return (
    <View style={s.wrap}>
      {/* Round Over / Match Over Summary Banner for Host */}
      {state.phase === 'round_over' && state.roundResult ? (
        <View style={s.hostResultCard}>
          <Text style={s.hostResultTitle}>
            {state.roundResult.stoppedEarly
              ? 'Round stopped by host (no points awarded)'
              : `BOOM! Team ${state.roundResult.winningTeam} scores +1!`}
          </Text>
          <Text style={s.hostResultSub}>
            {state.roundResult.stoppedEarly ? 'Holding phone: ' : 'Caught: '}
            {state.roundResult.caughtHolderName} (Team{' '}
            {state.roundResult.losingTeam}) • Final Word:{' '}
            {state.roundResult.finalWord}
          </Text>
          <Text style={s.hostResultScore}>
            SCORE: Team A {state.teamAScore} — Team B {state.teamBScore} (First
            to {state.pointsToWin})
          </Text>
        </View>
      ) : null}

      {state.phase === 'match_over' ? (
        <View style={[s.hostResultCard, s.hostMatchWinCard]}>
          <View style={s.badgeRow}>
            <Trophy size={18} color="#FBBF24" />
            <Text style={s.hostMatchWinTitle}>
              TEAM {state.winnerTeam} WINS THE MATCH!
            </Text>
          </View>
          <Text style={s.hostResultScore}>
            Final Score: Team A {state.teamAScore} — Team B {state.teamBScore}
          </Text>
        </View>
      ) : null}

      {(state.phase === 'round_over' || state.phase === 'match_over') && lastRoundRecap ? (
        <HostRoundRecapCard recap={lastRoundRecap} />
      ) : null}

      {state.phase === 'lobby' ? (
        <View style={s.overviewCard}>
          <Text style={s.overviewTitle}>{subModeDef.name}</Text>
          <Text style={s.overviewBody}>{subModeDef.briefOverview}</Text>
          <View style={s.screenKeyBox}>
            <View style={s.screenKeyRow}>
              <View style={[s.screenKeyDot, { backgroundColor: '#10B981' }]} />
              <Text style={s.screenKeyText}>
                <Text style={s.screenKeyBold}>GREEN — Hot Potato:</Text> Give
                clues & bump an opponent’s phone to pass.
              </Text>
            </View>
            <View style={s.screenKeyRow}>
              <View style={[s.screenKeyDot, { backgroundColor: '#EF4444' }]} />
              <Text style={s.screenKeyText}>
                <Text style={s.screenKeyBold}>RED — Watchdog:</Text> Watch the
                same card & smash BUZZ! on any Taboo word.
              </Text>
            </View>
            <View style={s.screenKeyRow}>
              <View style={[s.screenKeyDot, { backgroundColor: '#6366F1' }]} />
              <Text style={s.screenKeyText}>
                <Text style={s.screenKeyBold}>INDIGO — Guessing:</Text> Word
                hidden — listen to your teammate & shout answers!
              </Text>
            </View>
          </View>
        </View>
      ) : null}

      <HostIntroBox
        gameTitle={subModeDef.name}
        readAloudScript={subModeDef.hostIntro.readAloudScript}
        howToPlay={subModeDef.hostIntro.howToPlay}
        defaultExpanded={false}
        isRoundActive={isRoundActive}
      />

      {/* Host Game Config & Roster Card */}
      <View style={s.hostCard}>
        <View style={s.hostHeaderRow}>
          <Text style={s.eyebrow}>TEAMS & LAUNCH</Text>
          <TouchableOpacity style={s.muteBtn} onPress={toggleMute}>
            {isMuted ? (
              <VolumeX size={16} color={Colors.accent.crimson} />
            ) : (
              <Volume2 size={16} color={Colors.text.primary} />
            )}
          </TouchableOpacity>
        </View>

        <TouchableOpacity
          style={s.customizeSummaryRow}
          onPress={() => setShowSettings((prev) => !prev)}
          activeOpacity={0.8}
        >
          <Text style={s.customizeSummaryText} numberOfLines={1}>
            {availableDecks.find((d) => d.id === state.deckId)?.label || 'Mixed'} • First to{' '}
            {state.pointsToWin} •{' '}
            {TIMER_PRESETS.find((t) => t.id === state.timerPreset)?.label || 'Classic'}
          </Text>
          <View style={s.customizeBadge}>
            <Sliders size={12} color={Colors.accent.copper} />
            <Text style={s.customizeBadgeText}>{showSettings ? 'Done' : 'Customize'}</Text>
          </View>
        </TouchableOpacity>

        {showSettings ? (
          <View style={{ gap: 10 }}>
            {/* Word Deck Picker */}
            <Text style={s.sectionLabel}>WORD DECK</Text>
            <View style={s.chipWrap}>
              {availableDecks.map((deck) => {
                const active = state.deckId === deck.id;
                return (
                  <Pressable
                    key={deck.id}
                    onPress={() => handleHostSelectDeck(deck.id)}
                    style={[s.configChip, active && s.configChipActive]}
                  >
                    <Text
                      style={[s.configChipText, active && s.configChipTextActive]}
                    >
                      {deck.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Target Score & Timer Preset */}
            <View style={s.twoColConfig}>
              <View style={{ flex: 1, gap: 6 }}>
                <Text style={s.sectionLabel}>TARGET SCORE</Text>
                <View style={s.chipWrap}>
                  {TARGET_SCORES.map((pts) => {
                    const active = state.pointsToWin === pts;
                    return (
                      <Pressable
                        key={pts}
                        onPress={() => handleHostSelectTargetScore(pts)}
                        style={[s.configChip, active && s.configChipActive]}
                      >
                        <Text
                          style={[
                            s.configChipText,
                            active && s.configChipTextActive,
                          ]}
                        >
                          {pts} pts
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            </View>

            <Text style={s.sectionLabel}>HIDDEN TIMER RANGE</Text>
            <View style={s.chipWrap}>
              {TIMER_PRESETS.map((preset) => {
                const active = state.timerPreset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => handleHostSelectTimerPreset(preset.id)}
                    style={[s.configChip, active && s.configChipActive]}
                  >
                    <Text
                      style={[s.configChipText, active && s.configChipTextActive]}
                    >
                      {preset.label} ({preset.range})
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Host Joins Toggle */}
            <View style={s.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.toggleTitle}>Host Joins Game</Text>
                <Text style={s.toggleSub}>
                  Play on a team while still controlling rounds
                </Text>
              </View>
              <Switch
                value={hostJoinsGame}
                onValueChange={setHostJoinsGame}
                trackColor={{
                  false: Colors.border.steelGray,
                  true: Colors.accent.copper,
                }}
                thumbColor="#FFFFFF"
              />
            </View>
          </View>
        ) : null}

        {/* Team A vs Team B Roster Builder */}
        <View style={s.rosterHeaderRow}>
          <View style={s.badgeRow}>
            <Users size={14} color={Colors.accent.copper} />
            <Text style={s.sectionLabel}>
              TEAMS ({state.roster.length} ACTIVE)
            </Text>
          </View>
          <TouchableOpacity
            style={s.shuffleBtn}
            onPress={handleShuffleAndBalance}
          >
            <Shuffle size={13} color={Colors.text.primary} />
            <Text style={s.shuffleBtnText}>Shuffle & Balance</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.rosterHint}>
          Tap any player chip to cycle Team A → Team B → Bench.
        </Text>

        <View style={s.teamsBuilderRow}>
          <View style={s.teamBuilderCol}>
            <Text style={s.teamBuilderTitle}>
              TEAM A ({teamAPlayers.length})
            </Text>
            {teamAPlayers.length === 0 ? (
              <Text style={s.emptyTeamText}>No players</Text>
            ) : (
              teamAPlayers.map((p) => (
                <Pressable
                  key={p.userId}
                  onPress={() => handleCyclePlayerTeam(p.userId)}
                  style={[s.playerChip, s.playerChipA]}
                >
                  <Text style={s.playerChipName} numberOfLines={1}>
                    {p.displayName}
                  </Text>
                  <Text style={s.playerChipCode}>{p.shortCode3}</Text>
                </Pressable>
              ))
            )}
          </View>

          <View style={s.teamBuilderCol}>
            <Text style={s.teamBuilderTitle}>
              TEAM B ({teamBPlayers.length})
            </Text>
            {teamBPlayers.length === 0 ? (
              <Text style={s.emptyTeamText}>No players</Text>
            ) : (
              teamBPlayers.map((p) => (
                <Pressable
                  key={p.userId}
                  onPress={() => handleCyclePlayerTeam(p.userId)}
                  style={[s.playerChip, s.playerChipB]}
                >
                  <Text style={s.playerChipName} numberOfLines={1}>
                    {p.displayName}
                  </Text>
                  <Text style={s.playerChipCode}>{p.shortCode3}</Text>
                </Pressable>
              ))
            )}
          </View>
        </View>

        {benchedPlayers.length > 0 ? (
          <View style={s.benchBox}>
            <Text style={s.benchLabel}>BENCH / SPECTATORS (tap to add):</Text>
            <View style={s.chipWrap}>
              {benchedPlayers.map((p) => (
                <Pressable
                  key={p.userId}
                  onPress={() => handleCyclePlayerTeam(p.userId)}
                  style={s.benchChip}
                >
                  <Text style={s.benchChipText}>+ {p.displayName}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {!canStartRound ? (
          <Text style={s.needPlayersWarn}>
            Check in at least 1 other guest so Team A and Team B each have at
            least 1 player.
          </Text>
        ) : null}

        <View style={s.launchActionsRow}>
          <TouchableOpacity
            style={[s.primaryBtn, !canStartRound && s.btnDisabled]}
            disabled={!canStartRound}
            onPress={() =>
              handleHostStartRound(state.phase === 'match_over')
            }
          >
            <Play size={16} color="#FFFFFF" />
            <Text style={s.primaryBtnText}>
              {state.phase === 'match_over'
                ? 'Start New Match'
                : state.roundNumber === 0
                ? 'Launch Round 1'
                : `Launch Round ${state.roundNumber + 1}`}
            </Text>
          </TouchableOpacity>

          {state.phase !== 'lobby' ? (
            <TouchableOpacity
              style={s.resetBtn}
              onPress={handleHostResetMatch}
            >
              <RotateCcw size={15} color={Colors.text.primary} />
              <Text style={s.resetBtnText}>Reset Match</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  customizeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  customizeSummaryText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.text.secondary,
  },
  customizeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  customizeBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.text.copper,
  },
  hostCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: 12,
  },
  hostHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  eyebrow: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  muteBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  configChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  configChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  configChipText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  configChipTextActive: {
    color: '#FFFFFF',
  },
  twoColConfig: {
    flexDirection: 'row',
    gap: 10,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  toggleTitle: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
  },
  toggleSub: {
    color: Colors.text.secondary,
    fontSize: 13,
  },
  rosterHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  shuffleBtnText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  rosterHint: {
    color: Colors.text.muted,
    fontSize: 13,
  },
  teamsBuilderRow: {
    flexDirection: 'row',
    gap: 10,
  },
  teamBuilderCol: {
    flex: 1,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
    gap: 6,
  },
  teamBuilderTitle: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '900',
    marginBottom: 2,
  },
  emptyTeamText: {
    color: Colors.text.muted,
    fontSize: 13,
    fontStyle: 'italic',
  },
  playerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 9,
    paddingVertical: 7,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    gap: 4,
  },
  playerChipA: {
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderColor: '#5A6BFF',
  },
  playerChipB: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: '#34D399',
  },
  playerChipName: {
    flex: 1,
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  playerChipCode: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  benchBox: {
    gap: 6,
  },
  benchLabel: {
    color: Colors.text.muted,
    fontSize: 12,
    fontWeight: '800',
  },
  benchChip: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  benchChipText: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  needPlayersWarn: {
    color: '#FBBF24',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  launchActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  resetBtnText: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  hostResultCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1.5,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.lg,
    padding: 14,
    gap: 5,
  },
  hostMatchWinCard: {
    borderColor: '#FBBF24',
  },
  hostResultTitle: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '900',
  },
  hostMatchWinTitle: {
    color: '#FDE68A',
    fontSize: 16,
    fontWeight: '900',
  },
  hostResultSub: {
    color: Colors.text.secondary,
    fontSize: 14,
  },
  hostResultScore: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '800',
    marginTop: 2,
  },
  // Host playing / moderator bars
  hostCompactBar: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 10,
    gap: 8,
  },
  hostCompactTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hostCompactLabel: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  endRoundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DC2626',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
  },
  endRoundChipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  forcePassWrap: {
    gap: 6,
  },
  forcePassLabel: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  forceChip: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  forceChipText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  hostUndoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(220, 38, 38, 0.45)',
  },
  hostUndoText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '800',
  },
  scoreStrip: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 10,
    alignItems: 'center',
  },
  scoreStripText: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '900',
  },
  moderatorInfoBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 14,
    alignItems: 'center',
    gap: 8,
  },
  modLabel: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  modHolder: {
    color: Colors.text.copper,
    fontSize: 15,
    fontWeight: '900',
  },
  modWord: {
    color: Colors.text.primary,
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
    marginTop: 4,
  },
  modTabooRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  modTabooPill: {
    backgroundColor: '#DC2626',
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  modTabooText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  modActionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modBuzzBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#B91C1C',
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
  },
  stopBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
  },
  overviewCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 8,
  },
  overviewTitle: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '900',
  },
  overviewBody: {
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  screenKeyBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 6,
  },
  screenKeyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  screenKeyDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginTop: 4,
  },
  screenKeyText: {
    flex: 1,
    color: Colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
  },
  screenKeyBold: {
    color: Colors.text.primary,
    fontWeight: '800',
  },
});
