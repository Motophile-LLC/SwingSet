import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Haptics from 'expo-haptics';
import {
  CheckCircle2,
  Clock,
  Palette,
  Pencil,
  Play,
  RotateCcw,
  Shuffle,
  SkipForward,
  Sliders,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';
import {
  DRAWING_COLORS,
  NormalizedDrawingCanvas,
} from '@/src/components/games/NormalizedDrawingCanvas';
import { TelestrationsPlayerView } from '@/src/components/games/TelestrationsPlayerView';
import { PARTY_GAME_SUB_MODES } from '@/src/config/gameCategories';
import {
  computeChainPlan,
  getAssignedChainIndex,
  getAuthorIndex,
  getAvailableTelestrationsDecks,
  pickUniqueSeedPrompts,
  TELESTRATIONS_PROMPTS,
  TELESTRATIONS_TIMER_PRESETS,
} from '@/src/data/telestrationsBank';
import { usePartySoundEffects } from '@/src/hooks/usePartySoundEffects';
import { supabase } from '@/src/lib/supabase';
import {
  DrawingStroke,
  EventAttendee,
  TelestrationsAwardType,
  TelestrationsChain,
  TelestrationsDeckId,
  TelestrationsEntry,
  TelestrationsPlayer,
  TelestrationsPrompt,
  TelestrationsReaction,
  TelestrationsScoringMode,
  TelestrationsSession,
  TelestrationsTimerPreset,
} from '@/src/types/swingset';

interface TelestrationsModuleProps {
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
  onScrollLockChange?: (locked: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

interface LobbyConfigSnapshot {
  deckId: TelestrationsDeckId;
  timerPreset: TelestrationsTimerPreset;
  scoringMode: TelestrationsScoringMode;
  roster: TelestrationsPlayer[];
}

interface FullStatePayload {
  session: TelestrationsSession | null;
  chains: TelestrationsChain[];
  entries?: TelestrationsEntry[];
  reactions?: TelestrationsReaction[];
  sentAtMs?: number;
}

const WAKE_LOCK_TAG = 'ludivic-telestrations';
const STEP_GRACE_MS = 3000;

function generateUuid(): string {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function TelestrationsModule({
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
  onScrollLockChange,
  onRoundRecapChange,
}: TelestrationsModuleProps) {
  const subModeDef = PARTY_GAME_SUB_MODES.PARTY_TELESTRATIONS;

  // Authoritative session + game collections
  const [session, setSession] = useState<TelestrationsSession | null>(null);
  const [chains, setChains] = useState<TelestrationsChain[]>([]);
  const [entries, setEntries] = useState<TelestrationsEntry[]>([]);
  const [reactions, setReactions] = useState<TelestrationsReaction[]>([]);

  // Prompt bank (hydrated from cloud if migration 017 is live)
  const [promptBank, setPromptBank] = useState<TelestrationsPrompt[]>(() =>
    TELESTRATIONS_PROMPTS.filter((p) => isLifestyleEvent || !p.isLifestyleOnly)
  );

  // Host lobby configuration
  const [deckId, setDeckId] = useState<TelestrationsDeckId>('mixed');
  const [customPromptsText, setCustomPromptsText] = useState<string>('');
  const [scoringMode, setScoringMode] =
    useState<TelestrationsScoringMode>('casual');
  const [timerPreset, setTimerPreset] =
    useState<TelestrationsTimerPreset>('classic');
  const [lengthMode, setLengthMode] = useState<'auto' | 'full'>('auto');
  const [localHostJoinsGame, setLocalHostJoinsGame] = useState<boolean>(true);
  const hostJoinsGame =
    hostJoinsGameProp !== undefined ? hostJoinsGameProp : localHostJoinsGame;
  const setHostJoinsGame = onToggleHostJoinsGame || setLocalHostJoinsGame;
  const [benchedUserIds, setBenchedUserIds] = useState<string[]>([]);
  const [shuffledOrderIds, setShuffledOrderIds] = useState<string[]>([]);

  // Non-host mirrored lobby summary
  const [guestLobbySummary, setGuestLobbySummary] =
    useState<LobbyConfigSnapshot>({
      deckId: 'mixed',
      timerPreset: 'classic',
      scoringMode: 'casual',
      roster: [],
    });

  // Host solo test drawing canvas & settings toggle
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [testCanvasOpen, setTestCanvasOpen] = useState<boolean>(false);
  const [testStrokes, setTestStrokes] = useState<DrawingStroke[]>([]);
  const [testColor, setTestColor] = useState<string>(DRAWING_COLORS[0]);

  // Submission / timing state
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [modNowMs, setModNowMs] = useState<number>(() => Date.now());
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);

  const { playTick, playPass, isMuted, toggleMute } = usePartySoundEffects();

  // Refs for synchronous access in Realtime handlers & timers
  const channelRef = useRef<any>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const chainsRef = useRef(chains);
  chainsRef.current = chains;
  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const reactionsRef = useRef(reactions);
  reactionsRef.current = reactions;
  const clockOffsetMsRef = useRef(0);
  clockOffsetMsRef.current = clockOffsetMs;
  const usedPromptTextsRef = useRef<string[]>([]);
  const advancingStepRef = useRef<string | null>(null);
  const lastWarningTickSecRef = useRef<number | null>(null);

  const isRoundActive = Boolean(
    session &&
      (session.status === 'active_step' || session.status === 'reveal')
  );

  // Report round lock to Event Room back-navigation guard
  useEffect(() => {
    onRoundActiveChange?.(isRoundActive);
  }, [isRoundActive, onRoundActiveChange]);

  useEffect(() => {
    return () => {
      onRoundActiveChange?.(false);
      onScrollLockChange?.(false);
    };
  }, [onRoundActiveChange, onScrollLockChange]);

  // Keep screen awake during active sketching, guessing, or reveal
  useEffect(() => {
    if (isRoundActive) {
      activateKeepAwakeAsync(WAKE_LOCK_TAG).catch(() => {});
    } else {
      deactivateKeepAwake(WAKE_LOCK_TAG).catch(() => {});
    }
    return () => {
      deactivateKeepAwake(WAKE_LOCK_TAG).catch(() => {});
    };
  }, [isRoundActive]);

  // Release scroll lock if Host closes solo test canvas or enters non-draw state
  useEffect(() => {
    if (!testCanvasOpen && (!session || session.status !== 'active_step')) {
      onScrollLockChange?.(false);
    }
  }, [testCanvasOpen, session, onScrollLockChange]);

  // Reset After Dark deck if event is non-lifestyle
  useEffect(() => {
    if (!isLifestyleEvent && deckId === 'after_dark') {
      setDeckId('mixed');
    }
  }, [isLifestyleEvent, deckId]);

  // Re-filter bundled prompts immediately if lifestyle classification changes
  useEffect(() => {
    setPromptBank(
      TELESTRATIONS_PROMPTS.filter((p) => isLifestyleEvent || !p.isLifestyleOnly)
    );
  }, [isLifestyleEvent]);

  // Load cloud prompt bank if migration 017 is applied
  useEffect(() => {
    let cancelled = false;
    const loadPrompts = async () => {
      try {
        const { data, error } = await supabase
          .from('telestrations_prompts')
          .select('id, deck_name, is_lifestyle_only, prompt_text');
        if (cancelled || error || !data || data.length === 0) return;
        const parsed: TelestrationsPrompt[] = data
          .filter((row: any) => isLifestyleEvent || !row.is_lifestyle_only)
          .map((row: any) => ({
            id: String(row.id),
            deckName: row.deck_name,
            isLifestyleOnly: Boolean(row.is_lifestyle_only),
            promptText: String(row.prompt_text),
          }));
        if (!cancelled && parsed.length > 0) {
          setPromptBank(parsed);
        }
      } catch {
        // Fallback cleanly to bundled TELESTRATIONS_PROMPTS
      }
    };
    void loadPrompts();
    return () => {
      cancelled = true;
    };
  }, [isLifestyleEvent]);

  // Hydrate latest active/reveal session for this event on mount (handles reloads & late joiners)
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;

    const hydrateLatest = async () => {
      try {
        const { data: latestSession, error } = await supabase
          .from('telestrations_sessions')
          .select('*')
          .eq('event_id', eventId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (cancelled || error || !latestSession) return;
        if (latestSession.status === 'lobby' || latestSession.status === 'completed') return;
        // Do not overwrite an already active local session from Broadcast
        if (sessionRef.current && sessionRef.current.id !== latestSession.id) {
          return;
        }

        const [chainsRes, entriesRes, reactionsRes] = await Promise.all([
          supabase
            .from('telestrations_chains')
            .select('*')
            .eq('session_id', latestSession.id)
            .order('chain_index', { ascending: true }),
          supabase
            .from('telestrations_entries')
            .select('*')
            .eq('session_id', latestSession.id),
          supabase
            .from('telestrations_reactions')
            .select('*')
            .eq('session_id', latestSession.id),
        ]);

        if (cancelled || sessionRef.current) return;
        sessionRef.current = latestSession as TelestrationsSession;
        chainsRef.current = (chainsRes.data || []) as TelestrationsChain[];
        entriesRef.current = (entriesRes.data || []) as TelestrationsEntry[];
        reactionsRef.current = (reactionsRes.data || []) as TelestrationsReaction[];
        setSession(sessionRef.current);
        setChains(chainsRef.current);
        setEntries(entriesRef.current);
        setReactions(reactionsRef.current);
      } catch {
        // Safe non-blocking hydration
      }
    };

    void hydrateLatest();
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  // Build eligible players + ordered Host lobby roster
  const eligiblePlayers = useMemo(() => {
    const map = new Map<string, TelestrationsPlayer>();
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

  const lobbyRoster = useMemo(() => {
    const benchSet = new Set(benchedUserIds);
    const eligibleMap = new Map(eligiblePlayers.map((p) => [p.userId, p]));
    const ordered: TelestrationsPlayer[] = [];
    const seen = new Set<string>();

    shuffledOrderIds.forEach((uid) => {
      const p = eligibleMap.get(uid);
      if (p && !benchSet.has(uid) && !seen.has(uid)) {
        ordered.push(p);
        seen.add(uid);
      }
    });

    eligiblePlayers.forEach((p) => {
      if (!benchSet.has(p.userId) && !seen.has(p.userId)) {
        ordered.push(p);
        seen.add(p.userId);
      }
    });

    return ordered;
  }, [benchedUserIds, eligiblePlayers, shuffledOrderIds]);

  const lobbySummary = useMemo<LobbyConfigSnapshot>(() => {
    if (isHost) {
      return {
        deckId,
        timerPreset,
        scoringMode,
        roster: lobbyRoster,
      };
    }
    return guestLobbySummary;
  }, [
    deckId,
    guestLobbySummary,
    isHost,
    lobbyRoster,
    scoringMode,
    timerPreset,
  ]);
  const lobbySummaryRef = useRef(lobbySummary);
  lobbySummaryRef.current = lobbySummary;

  // Broadcast helpers (never broadcast full drawing_data arrays over Realtime)
  const broadcastFullState = useCallback((payload: FullStatePayload) => {
    const slimPayload: FullStatePayload = payload.session
      ? {
          session: payload.session,
          chains: payload.chains,
          sentAtMs: Date.now(),
        }
      : {
          session: null,
          chains: [],
          entries: [],
          reactions: [],
          sentAtMs: Date.now(),
        };
    channelRef.current?.send({
      type: 'broadcast',
      event: 'telestrations_full_state',
      payload: slimPayload,
    });
  }, []);

  const broadcastLobbyConfig = useCallback((snapshot: LobbyConfigSnapshot) => {
    channelRef.current?.send({
      type: 'broadcast',
      event: 'telestrations_lobby_config',
      payload: snapshot,
    });
  }, []);

  // Broadcast Host lobby config changes while in lobby
  useEffect(() => {
    if (!isHost || (session && session.status !== 'lobby')) return;
    broadcastLobbyConfig({
      deckId,
      timerPreset,
      scoringMode,
      roster: lobbyRoster,
    });
  }, [
    broadcastLobbyConfig,
    deckId,
    isHost,
    lobbyRoster,
    scoringMode,
    session,
    timerPreset,
  ]);

  // Merge helper for entries (dedupes by chain_id + step_number and preserves non-empty drawing_data)
  const upsertLocalEntry = useCallback((entry: TelestrationsEntry) => {
    const prev = entriesRef.current;
    const idx = prev.findIndex(
      (e) =>
        e.chain_id === entry.chain_id &&
        e.step_number === entry.step_number
    );
    let mergedEntry = entry;
    if (idx >= 0) {
      const existing = prev[idx];
      const existingHasStrokes =
        Array.isArray(existing.drawing_data) && existing.drawing_data.length > 0;
      const incomingHasStrokes =
        Array.isArray(entry.drawing_data) && entry.drawing_data.length > 0;
      if (existingHasStrokes && !incomingHasStrokes && entry.entry_type === 'draw') {
        mergedEntry = {
          ...entry,
          drawing_data: existing.drawing_data,
        };
      }
    }
    const next =
      idx >= 0
        ? prev.map((e, i) => (i === idx ? mergedEntry : e))
        : [...prev, mergedEntry];
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const fetchEntriesForSession = useCallback(
    async (
      targetSession: TelestrationsSession,
      targetChains: TelestrationsChain[] = chainsRef.current
    ) => {
      try {
        if (targetSession.status === 'active_step') {
          const prevStep = targetSession.current_step - 1;
          let prevChainId: string | null = null;
          if (prevStep >= 1 && currentUserId) {
            const myIdx = (targetSession.player_order || []).indexOf(currentUserId);
            if (myIdx >= 0) {
              const chainIdx = getAssignedChainIndex(
                myIdx,
                targetSession.current_step,
                targetSession.player_order.length,
                targetSession.ring_start_offset
              );
              prevChainId =
                targetChains.find((c) => c.chain_index === chainIdx)?.id || null;
            }
          }

          const prevStepPromise =
            prevStep >= 1
              ? prevChainId
                ? supabase
                    .from('telestrations_entries')
                    .select('*')
                    .eq('session_id', targetSession.id)
                    .eq('chain_id', prevChainId)
                    .eq('step_number', prevStep)
                : supabase
                    .from('telestrations_entries')
                    .select('*')
                    .eq('session_id', targetSession.id)
                    .eq('step_number', prevStep)
              : Promise.resolve({ data: null as TelestrationsEntry[] | null });

          const curMetaPromise = supabase
            .from('telestrations_entries')
            .select(
              'id, event_id, session_id, chain_id, step_number, author_user_id, entry_type, guess_text, submitted_at'
            )
            .eq('session_id', targetSession.id)
            .eq('step_number', targetSession.current_step);

          const [prevRes, curRes] = await Promise.all([prevStepPromise, curMetaPromise]);
          if (sessionRef.current?.id !== targetSession.id) return;

          if (Array.isArray(prevRes.data)) {
            prevRes.data.forEach((row) =>
              upsertLocalEntry(row as TelestrationsEntry)
            );
          }
          if (Array.isArray(curRes.data)) {
            curRes.data.forEach((row: any) =>
              upsertLocalEntry({
                ...row,
                drawing_data: null,
              } as TelestrationsEntry)
            );
          }
          return;
        }

        if (
          targetSession.status === 'reveal' ||
          targetSession.status === 'completed'
        ) {
          const [entriesRes, reactionsRes] = await Promise.all([
            supabase
              .from('telestrations_entries')
              .select('*')
              .eq('session_id', targetSession.id),
            supabase
              .from('telestrations_reactions')
              .select('*')
              .eq('session_id', targetSession.id),
          ]);
          if (sessionRef.current?.id !== targetSession.id) return;
          if (Array.isArray(entriesRes.data)) {
            const incoming = entriesRes.data as TelestrationsEntry[];
            entriesRef.current = incoming;
            setEntries(incoming);
          }
          if (Array.isArray(reactionsRes.data)) {
            const incomingReactions = reactionsRes.data as TelestrationsReaction[];
            reactionsRef.current = incomingReactions;
            setReactions(incomingReactions);
          }
        }
      } catch {
        // Non-blocking fallback
      }
    },
    [currentUserId, upsertLocalEntry]
  );

  const applyLocalReactionToggle = useCallback(
    (action: 'add' | 'remove', reaction: TelestrationsReaction) => {
      const prev = reactionsRef.current;
      let next: TelestrationsReaction[];
      if (action === 'add') {
        const exists = prev.some(
          (r) =>
            r.entry_id === reaction.entry_id &&
            r.voter_user_id === reaction.voter_user_id &&
            r.award_type === reaction.award_type
        );
        next = exists ? prev : [...prev, reaction];
      } else {
        next = prev.filter(
          (r) =>
            !(
              r.entry_id === reaction.entry_id &&
              r.voter_user_id === reaction.voter_user_id &&
              r.award_type === reaction.award_type
            )
        );
      }
      reactionsRef.current = next;
      setReactions(next);
    },
    []
  );

  // ==========================================
  // HOST STEP ADVANCEMENT ARBITER
  // ==========================================
  const advanceCurrentStep = useCallback(async () => {
    if (!isHost) return;
    const cur = sessionRef.current;
    if (!cur || cur.status !== 'active_step') return;

    const stepKey = `${cur.id}:${cur.current_step}`;
    if (advancingStepRef.current === stepKey) return;
    advancingStepRef.current = stepKey;

    const totalPlayers = cur.player_order.length;
    const curChains = chainsRef.current;
    const curEntries = entriesRef.current;

    // 1. Auto-fill any missing submissions for the current step
    const filledEntries = [...curEntries];
    for (const chain of curChains) {
      const exists = filledEntries.some(
        (e) => e.chain_id === chain.id && e.step_number === cur.current_step
      );
      if (!exists && totalPlayers > 0) {
        const authorIdx = getAuthorIndex(
          chain.chain_index,
          cur.current_step,
          totalPlayers,
          cur.ring_start_offset
        );
        const authorUserId = cur.player_order[authorIdx];
        if (authorUserId) {
          filledEntries.push({
            id: generateUuid(),
            event_id: cur.event_id,
            session_id: cur.id,
            chain_id: chain.id,
            step_number: cur.current_step,
            author_user_id: authorUserId,
            entry_type: cur.step_type,
            drawing_data: cur.step_type === 'draw' ? [] : null,
            guess_text: cur.step_type === 'guess' ? '(Time Expired)' : null,
            submitted_at: new Date().toISOString(),
          });
        }
      }
    }

    // 2. Compute next step or transition to Reveal
    const nextStep = cur.current_step + 1;
    let nextSession: TelestrationsSession;
    if (nextStep > cur.total_steps) {
      nextSession = {
        ...cur,
        status: 'reveal',
        current_step: cur.total_steps,
        step_deadline: null,
        reveal_chain_index: 0,
        reveal_step_index: 0,
        updated_at: new Date().toISOString(),
      };
    } else {
      const nextType = nextStep % 2 === 1 ? 'draw' : 'guess';
      const durationSec =
        nextType === 'draw' ? cur.draw_duration_sec : cur.guess_duration_sec;
      nextSession = {
        ...cur,
        current_step: nextStep,
        step_type: nextType,
        step_deadline: new Date(Date.now() + durationSec * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      };
    }

    // 3. Persist step advancement to Postgres BEFORE broadcasting so guests can fetch step_number = current_step - 1 cleanly
    try {
      await supabase.rpc('advance_telestrations_step', {
        p_session_id: cur.id,
        p_expected_step: cur.current_step,
      });
    } catch {
      // Non-blocking: live Broadcast session continues smoothly
    }

    // 4. Apply locally + broadcast lightweight state immediately
    sessionRef.current = nextSession;
    entriesRef.current = filledEntries;
    setSession(nextSession);
    setEntries(filledEntries);
    playPass(true);
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      // Safe no-op
    }

    broadcastFullState({
      session: nextSession,
      chains: curChains,
    });
  }, [broadcastFullState, isHost, playPass]);

  const advanceCurrentStepRef = useRef(advanceCurrentStep);
  advanceCurrentStepRef.current = advanceCurrentStep;

  // Watch submission count & deadline during active_step (Host only)
  useEffect(() => {
    if (!isHost || !session || session.status !== 'active_step') return;
    const totalPlayers = session.player_order.length;
    if (totalPlayers <= 0) return;

    const submittedThisStep = entries.filter(
      (e) => e.step_number === session.current_step
    ).length;

    if (submittedThisStep >= totalPlayers) {
      void advanceCurrentStep();
      return;
    }

    if (!session.step_deadline) return;
    const deadlineMs = new Date(session.step_deadline).getTime();
    const waitMs = Math.max(0, deadlineMs + STEP_GRACE_MS - Date.now());
    const timer = setTimeout(() => {
      void advanceCurrentStepRef.current();
    }, waitMs);

    return () => clearTimeout(timer);
  }, [advanceCurrentStep, entries, isHost, session]);

  // Countdown tick for Pure Host Moderator dashboard & optional final-5s chime
  useEffect(() => {
    if (!session || session.status !== 'active_step' || !session.step_deadline) {
      lastWarningTickSecRef.current = null;
      return;
    }
    const isPureHostModerator = Boolean(
      isHost && !(currentUserId && session.player_order.includes(currentUserId))
    );
    if (isPureHostModerator) {
      setModNowMs(Date.now());
    }
    const timer = setInterval(() => {
      const now = Date.now();
      if (isPureHostModerator) {
        setModNowMs(now);
      }
      const deadlineMs = new Date(session.step_deadline!).getTime();
      const remSec = Math.ceil((deadlineMs - now) / 1000);
      if (remSec >= 1 && remSec <= 5 && lastWarningTickSecRef.current !== remSec) {
        lastWarningTickSecRef.current = remSec;
        playTick('urgent');
      }
    }, 300);
    return () => clearInterval(timer);
  }, [currentUserId, isHost, playTick, session?.id, session?.player_order, session?.status, session?.step_deadline]);

  // Keep refs for latest handlers used inside Realtime subscription
  const realtimeHandlersRef = useRef({
    broadcastFullState,
    broadcastLobbyConfig,
    upsertLocalEntry,
    applyLocalReactionToggle,
    fetchEntriesForSession,
    playPass,
  });
  realtimeHandlersRef.current = {
    broadcastFullState,
    broadcastLobbyConfig,
    upsertLocalEntry,
    applyLocalReactionToggle,
    fetchEntriesForSession,
    playPass,
  };

  // ==========================================
  // REALTIME BROADCAST + POSTGRES_CHANGES
  // ==========================================
  useEffect(() => {
    if (!eventId) return;

    const ch = supabase.channel(`telestrations:${eventId}`, {
      config: { broadcast: { self: false } },
    });

    ch.on(
      'broadcast',
      { event: 'telestrations_full_state' },
      ({ payload }: { payload: FullStatePayload }) => {
        if (isHost || !payload) return;
        const prevSessionId = sessionRef.current?.id;
        const prevStep = sessionRef.current?.current_step;
        const prevStatus = sessionRef.current?.status;

        if (!payload.session) {
          sessionRef.current = null;
          chainsRef.current = [];
          entriesRef.current = [];
          reactionsRef.current = [];
          setSession(null);
          setChains([]);
          setEntries([]);
          setReactions([]);
          return;
        }

        if (typeof payload.sentAtMs === 'number') {
          const offset = payload.sentAtMs - Date.now();
          clockOffsetMsRef.current = offset;
          setClockOffsetMs(offset);
        }

        if (payload.session.id !== prevSessionId) {
          entriesRef.current = [];
          reactionsRef.current = [];
          setEntries([]);
          setReactions([]);
        }

        const nextChains = payload.chains || [];
        sessionRef.current = payload.session;
        chainsRef.current = nextChains;
        setSession(payload.session);
        setChains(nextChains);

        if (
          payload.session.current_step !== prevStep ||
          payload.session.status !== prevStatus
        ) {
          realtimeHandlersRef.current.playPass(true);
        }

        void realtimeHandlersRef.current.fetchEntriesForSession(
          payload.session,
          nextChains
        );
      }
    )
      .on(
        'broadcast',
        { event: 'telestrations_lobby_config' },
        ({ payload }: { payload: LobbyConfigSnapshot }) => {
          if (!isHost && payload) {
            setGuestLobbySummary(payload);
          }
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_entry_submit' },
        ({ payload }: { payload: { entry: TelestrationsEntry } }) => {
          if (!isHost || !payload?.entry) return;
          if (payload.entry.session_id !== sessionRef.current?.id) return;
          realtimeHandlersRef.current.upsertLocalEntry(payload.entry);
          // Rebroadcast lightweight ready-check metadata without vector strokes
          ch.send({
            type: 'broadcast',
            event: 'telestrations_entry_added',
            payload: {
              entry: {
                ...payload.entry,
                drawing_data: null,
              },
            },
          });
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_entry_added' },
        ({ payload }: { payload: { entry: TelestrationsEntry } }) => {
          if (isHost || !payload?.entry) return;
          if (payload.entry.session_id !== sessionRef.current?.id) return;
          realtimeHandlersRef.current.upsertLocalEntry(payload.entry);
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_reveal_cursor' },
        ({
          payload,
        }: {
          payload: {
            sessionId: string;
            reveal_chain_index: number;
            reveal_step_index: number;
            status: 'reveal' | 'completed';
          };
        }) => {
          if (isHost || !payload) return;
          setSession((prev) => {
            if (!prev || prev.id !== payload.sessionId) return prev;
            const next: TelestrationsSession = {
              ...prev,
              status: payload.status,
              reveal_chain_index: payload.reveal_chain_index,
              reveal_step_index: payload.reveal_step_index,
            };
            sessionRef.current = next;
            return next;
          });
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_reaction_toggle' },
        ({
          payload,
        }: {
          payload: { action: 'add' | 'remove'; reaction: TelestrationsReaction };
        }) => {
          if (!isHost || !payload?.reaction) return;
          if (payload.reaction.session_id !== sessionRef.current?.id) return;
          realtimeHandlersRef.current.applyLocalReactionToggle(
            payload.action,
            payload.reaction
          );
          ch.send({
            type: 'broadcast',
            event: 'telestrations_reaction_update',
            payload,
          });
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_reaction_update' },
        ({
          payload,
        }: {
          payload: { action: 'add' | 'remove'; reaction: TelestrationsReaction };
        }) => {
          if (isHost || !payload?.reaction) return;
          if (payload.reaction.session_id !== sessionRef.current?.id) return;
          realtimeHandlersRef.current.applyLocalReactionToggle(
            payload.action,
            payload.reaction
          );
        }
      )
      .on(
        'broadcast',
        { event: 'telestrations_chain_matches' },
        ({
          payload,
        }: {
          payload: { sessionId: string; chain_matches: Record<string, boolean> };
        }) => {
          if (isHost || !payload) return;
          setSession((prev) => {
            if (!prev || prev.id !== payload.sessionId) return prev;
            const next = { ...prev, chain_matches: payload.chain_matches };
            sessionRef.current = next;
            return next;
          });
        }
      )
      .on('broadcast', { event: 'telestrations_request_sync' }, () => {
        if (!isHost) return;
        realtimeHandlersRef.current.broadcastLobbyConfig(
          lobbySummaryRef.current
        );
        if (sessionRef.current) {
          realtimeHandlersRef.current.broadcastFullState({
            session: sessionRef.current,
            chains: chainsRef.current,
          });
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'telestrations_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;

    // Secondary DB change listener (non-blocking if migration 017 hasn't run yet)
    let pgChannel: any = null;
    try {
      pgChannel = supabase
        .channel(`telestrations_pg:${eventId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'telestrations_sessions',
            filter: `event_id=eq.${eventId}`,
          },
          (payload: any) => {
            if (isHost || !payload?.new) return;
            const incoming = payload.new as TelestrationsSession;
            if (
              sessionRef.current &&
              sessionRef.current.id === incoming.id
            ) {
              setSession(incoming);
              sessionRef.current = incoming;
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'telestrations_entries',
            filter: `event_id=eq.${eventId}`,
          },
          (payload: any) => {
            if (!payload?.new) return;
            const incoming = payload.new as TelestrationsEntry;
            if (incoming.session_id === sessionRef.current?.id) {
              realtimeHandlersRef.current.upsertLocalEntry(incoming);
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'telestrations_reactions',
            filter: `event_id=eq.${eventId}`,
          },
          (payload: any) => {
            if (!payload?.new) return;
            const incoming = payload.new as TelestrationsReaction;
            if (incoming.session_id === sessionRef.current?.id) {
              realtimeHandlersRef.current.applyLocalReactionToggle(
                'add',
                incoming
              );
            }
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'telestrations_reactions',
            filter: `event_id=eq.${eventId}`,
          },
          (payload: any) => {
            if (!payload?.old) return;
            const oldRow = payload.old as Partial<TelestrationsReaction>;
            if (oldRow.id) {
              setReactions((prev) => prev.filter((r) => r.id !== oldRow.id));
            }
          }
        )
        .subscribe();
    } catch {
      // Safe fallback to Broadcast-only
    }

    return () => {
      supabase.removeChannel(ch);
      if (pgChannel) {
        supabase.removeChannel(pgChannel);
      }
      channelRef.current = null;
    };
  }, [currentUserId, eventId, isHost]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    if (isHost) {
      if (sessionRef.current) {
        broadcastFullState({
          session: sessionRef.current,
          chains: chainsRef.current,
        });
      } else {
        broadcastLobbyConfig(lobbySummaryRef.current);
      }
      return;
    }

    channelRef.current?.send({
      type: 'broadcast',
      event: 'telestrations_request_sync',
      payload: { requesterId: currentUserId },
    });
    if (sessionRef.current) {
      void fetchEntriesForSession(sessionRef.current, chainsRef.current);
    }
  }, [
    broadcastFullState,
    broadcastLobbyConfig,
    currentUserId,
    fetchEntriesForSession,
    isHost,
    resyncNonce,
  ]);

  // ==========================================
  // PLAYER & HOST GAMEPLAY ACTIONS
  // ==========================================
  const handleSubmitDrawing = useCallback(
    async (chainId: string, strokes: DrawingStroke[]) => {
      const cur = sessionRef.current;
      if (!cur || !currentUserId || cur.status !== 'active_step') return;

      setSubmitting(true);
      setErrorMsg(null);

      const newEntry: TelestrationsEntry = {
        id: generateUuid(),
        event_id: eventId,
        session_id: cur.id,
        chain_id: chainId,
        step_number: cur.current_step,
        author_user_id: currentUserId,
        entry_type: 'draw',
        drawing_data: strokes,
        guess_text: null,
        submitted_at: new Date().toISOString(),
      };

      upsertLocalEntry(newEntry);
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Safe no-op
      }

      try {
        await supabase.from('telestrations_entries').upsert(newEntry, {
          onConflict: 'chain_id,step_number',
        });
      } catch {
        // Non-blocking DB persistence
      } finally {
        setSubmitting(false);
      }

      if (isHost) {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'telestrations_entry_added',
          payload: {
            entry: {
              ...newEntry,
              drawing_data: null,
            },
          },
        });
      } else {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'telestrations_entry_submit',
          payload: { entry: newEntry },
        });
      }
    },
    [currentUserId, eventId, isHost, upsertLocalEntry]
  );

  const handleSubmitGuess = useCallback(
    async (chainId: string, rawGuessText: string) => {
      const cur = sessionRef.current;
      if (!cur || !currentUserId || cur.status !== 'active_step') return;

      const cleaned = rawGuessText
        .replace(/[\r\n]+/g, ' ')
        .trim()
        .slice(0, 50);
      if (!cleaned) return;

      setSubmitting(true);
      setErrorMsg(null);

      const newEntry: TelestrationsEntry = {
        id: generateUuid(),
        event_id: eventId,
        session_id: cur.id,
        chain_id: chainId,
        step_number: cur.current_step,
        author_user_id: currentUserId,
        entry_type: 'guess',
        drawing_data: null,
        guess_text: cleaned,
        submitted_at: new Date().toISOString(),
      };

      upsertLocalEntry(newEntry);
      try {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      } catch {
        // Safe no-op
      }

      try {
        await supabase.from('telestrations_entries').upsert(newEntry, {
          onConflict: 'chain_id,step_number',
        });
      } catch {
        // Non-blocking DB persistence
      } finally {
        setSubmitting(false);
      }

      if (isHost) {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'telestrations_entry_added',
          payload: { entry: newEntry },
        });
      } else {
        channelRef.current?.send({
          type: 'broadcast',
          event: 'telestrations_entry_submit',
          payload: { entry: newEntry },
        });
      }
    },
    [currentUserId, eventId, isHost, upsertLocalEntry]
  );

  const handleToggleReaction = useCallback(
    async (entryId: string, awardType: TelestrationsAwardType) => {
      const cur = sessionRef.current;
      if (!cur || !currentUserId) return;

      const existing = reactionsRef.current.find(
        (r) =>
          r.entry_id === entryId &&
          r.voter_user_id === currentUserId &&
          r.award_type === awardType
      );

      const action: 'add' | 'remove' = existing ? 'remove' : 'add';
      const reactionObj: TelestrationsReaction = existing || {
        id: generateUuid(),
        event_id: eventId,
        session_id: cur.id,
        entry_id: entryId,
        voter_user_id: currentUserId,
        award_type: awardType,
        created_at: new Date().toISOString(),
      };

      applyLocalReactionToggle(action, reactionObj);

      channelRef.current?.send({
        type: 'broadcast',
        event: isHost
          ? 'telestrations_reaction_update'
          : 'telestrations_reaction_toggle',
        payload: { action, reaction: reactionObj },
      });

      try {
        if (action === 'add') {
          await supabase
            .from('telestrations_reactions')
            .insert(reactionObj);
        } else {
          await supabase
            .from('telestrations_reactions')
            .delete()
            .eq('entry_id', entryId)
            .eq('voter_user_id', currentUserId)
            .eq('award_type', awardType);
        }
      } catch {
        // Non-blocking DB persistence
      }
    },
    [applyLocalReactionToggle, currentUserId, eventId, isHost]
  );

  const handleNavigateReveal = useCallback(
    async (chainIndex: number, stepIndex: number) => {
      if (!isHost) return;
      const cur = sessionRef.current;
      if (!cur) return;

      const nextSession: TelestrationsSession = {
        ...cur,
        status: 'reveal',
        reveal_chain_index: chainIndex,
        reveal_step_index: stepIndex,
        updated_at: new Date().toISOString(),
      };
      sessionRef.current = nextSession;
      setSession(nextSession);

      channelRef.current?.send({
        type: 'broadcast',
        event: 'telestrations_reveal_cursor',
        payload: {
          sessionId: cur.id,
          reveal_chain_index: chainIndex,
          reveal_step_index: stepIndex,
          status: 'reveal' as const,
        },
      });

      try {
        await supabase
          .from('telestrations_sessions')
          .update({
            status: 'reveal',
            reveal_chain_index: chainIndex,
            reveal_step_index: stepIndex,
            updated_at: nextSession.updated_at,
          })
          .eq('id', cur.id);
      } catch {
        // Non-blocking
      }
    },
    [isHost]
  );

  const handleCompleteReveal = useCallback(async () => {
    if (!isHost) return;
    const cur = sessionRef.current;
    if (!cur) return;

    const nextSession: TelestrationsSession = {
      ...cur,
      status: 'completed',
      updated_at: new Date().toISOString(),
    };
    sessionRef.current = nextSession;
    setSession(nextSession);

    channelRef.current?.send({
      type: 'broadcast',
      event: 'telestrations_reveal_cursor',
      payload: {
        sessionId: cur.id,
        reveal_chain_index: cur.reveal_chain_index,
        reveal_step_index: cur.reveal_step_index,
        status: 'completed' as const,
      },
    });

    try {
      await supabase
        .from('telestrations_sessions')
        .update({
          status: 'completed',
          updated_at: nextSession.updated_at,
        })
        .eq('id', cur.id);
    } catch {
      // Non-blocking
    }
  }, [isHost]);

  const handleToggleChainMatch = useCallback(
    async (chainId: string, matched: boolean) => {
      if (!isHost) return;
      const cur = sessionRef.current;
      if (!cur) return;

      const nextMatches = {
        ...(cur.chain_matches || {}),
        [chainId]: matched,
      };
      const nextSession: TelestrationsSession = {
        ...cur,
        chain_matches: nextMatches,
        updated_at: new Date().toISOString(),
      };
      sessionRef.current = nextSession;
      setSession(nextSession);

      channelRef.current?.send({
        type: 'broadcast',
        event: 'telestrations_chain_matches',
        payload: { sessionId: cur.id, chain_matches: nextMatches },
      });

      try {
        await supabase
          .from('telestrations_sessions')
          .update({
            chain_matches: nextMatches,
            updated_at: nextSession.updated_at,
          })
          .eq('id', cur.id);
      } catch {
        // Non-blocking
      }
    },
    [isHost]
  );

  const handleBackToLobby = useCallback(async () => {
    if (!isHost) return;
    const prevSession = sessionRef.current;
    advancingStepRef.current = null;
    sessionRef.current = null;
    chainsRef.current = [];
    entriesRef.current = [];
    reactionsRef.current = [];
    setSession(null);
    setChains([]);
    setEntries([]);
    setReactions([]);
    setErrorMsg(null);
    onScrollLockChange?.(false);

    broadcastFullState({
      session: null,
      chains: [],
      entries: [],
      reactions: [],
    });
    broadcastLobbyConfig({
      deckId,
      timerPreset,
      scoringMode,
      roster: lobbyRoster,
    });

    if (prevSession && prevSession.status !== 'completed') {
      try {
        await supabase
          .from('telestrations_sessions')
          .update({
            status: 'completed',
            step_deadline: null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', prevSession.id);
      } catch {
        // Non-blocking
      }
    }
  }, [
    broadcastFullState,
    broadcastLobbyConfig,
    deckId,
    isHost,
    lobbyRoster,
    onScrollLockChange,
    scoringMode,
    timerPreset,
  ]);

  const handleStopToRevealOrComplete = useCallback(async () => {
    if (!isHost) return;
    const cur = sessionRef.current;
    if (!cur) return;

    if (entriesRef.current.length === 0) {
      await handleCompleteReveal();
      return;
    }

    const nextSession: TelestrationsSession = {
      ...cur,
      status: 'reveal',
      step_deadline: null,
      reveal_chain_index: 0,
      reveal_step_index: 0,
      updated_at: new Date().toISOString(),
    };
    sessionRef.current = nextSession;
    setSession(nextSession);

    broadcastFullState({
      session: nextSession,
      chains: chainsRef.current,
      entries: entriesRef.current,
      reactions: reactionsRef.current,
    });

    try {
      await supabase
        .from('telestrations_sessions')
        .update({
          status: 'reveal',
          step_deadline: null,
          reveal_chain_index: 0,
          reveal_step_index: 0,
          updated_at: nextSession.updated_at,
        })
        .eq('id', cur.id);
    } catch {
      // Non-blocking
    }
  }, [broadcastFullState, handleCompleteReveal, isHost]);

  // ==========================================
  // HOST LOBBY ACTIONS
  // ==========================================
  const handleToggleBenchPlayer = (userId: string) => {
    if (!isHost || isRoundActive) return;
    setBenchedUserIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId]
    );
  };

  const handleShuffleRing = () => {
    if (!isHost || isRoundActive) return;
    const ids = [...lobbyRoster.map((p) => p.userId)].sort(
      () => Math.random() - 0.5
    );
    setShuffledOrderIds(ids);
  };

  const handleLaunchGame = async () => {
    if (!isHost || lobbyRoster.length < 2) return;
    setErrorMsg(null);
    advancingStepRef.current = null;

    const timerDef =
      TELESTRATIONS_TIMER_PRESETS.find((t) => t.id === timerPreset) ||
      TELESTRATIONS_TIMER_PRESETS[1];
    const { totalSteps, ringStartOffset } = computeChainPlan(
      lobbyRoster.length,
      lengthMode
    );
    const { prompts, nextUsed } = pickUniqueSeedPrompts(
      lobbyRoster.length,
      deckId,
      isLifestyleEvent,
      customPromptsText,
      promptBank,
      usedPromptTextsRef.current
    );
    usedPromptTextsRef.current = nextUsed;

    const sessionId = generateUuid();
    const nowIso = new Date().toISOString();
    const step1DeadlineIso = new Date(
      Date.now() + timerDef.drawSec * 1000
    ).toISOString();

    const newSession: TelestrationsSession = {
      id: sessionId,
      event_id: eventId,
      host_user_id: currentUserId || lobbyRoster[0].userId,
      status: 'active_step',
      deck_name: deckId,
      scoring_mode: scoringMode,
      draw_duration_sec: timerDef.drawSec,
      guess_duration_sec: timerDef.guessSec,
      current_step: 1,
      total_steps: totalSteps,
      ring_start_offset: ringStartOffset,
      step_type: 'draw',
      step_deadline: step1DeadlineIso,
      player_order: lobbyRoster.map((p) => p.userId),
      player_roster: lobbyRoster,
      reveal_chain_index: 0,
      reveal_step_index: 0,
      chain_matches: {},
      created_at: nowIso,
      updated_at: nowIso,
    };

    const newChains: TelestrationsChain[] = lobbyRoster.map((player, idx) => ({
      id: generateUuid(),
      event_id: eventId,
      session_id: sessionId,
      owner_user_id: player.userId,
      chain_index: idx,
      seed_prompt: prompts[idx] || 'Mystery Sketch',
      created_at: nowIso,
    }));

    try {
      await supabase.from('telestrations_sessions').insert(newSession);
      await supabase.from('telestrations_chains').insert(newChains);
    } catch {
      // Non-blocking: live Broadcast session runs cleanly
    }

    sessionRef.current = newSession;
    chainsRef.current = newChains;
    entriesRef.current = [];
    reactionsRef.current = [];
    setSession(newSession);
    setChains(newChains);
    setEntries([]);
    setReactions([]);
    setTestCanvasOpen(false);
    playPass(true);

    broadcastFullState({
      session: newSession,
      chains: newChains,
    });
  };

  // ==========================================
  // RENDER: NON-HOST ATTENDEE VIEW
  // ==========================================
  if (!isHost) {
    return (
      <TelestrationsPlayerView
        session={session}
        chains={chains}
        entries={entries}
        reactions={reactions}
        currentUserId={currentUserId}
        isHost={false}
        lobbySummary={lobbySummary}
        isMuted={isMuted}
        clockOffsetMs={clockOffsetMs}
        submitting={submitting}
        errorMsg={errorMsg}
        onToggleMute={toggleMute}
        onSubmitDrawing={handleSubmitDrawing}
        onSubmitGuess={handleSubmitGuess}
        onToggleReaction={handleToggleReaction}
        onScrollLockChange={onScrollLockChange}
        onNavigateReveal={handleNavigateReveal}
        onCompleteReveal={handleCompleteReveal}
        onToggleChainMatch={handleToggleChainMatch}
        onBackToLobby={handleBackToLobby}
      />
    );
  }

  // ==========================================
  // RENDER: HOST LIVE ACTIVE STEP
  // ==========================================
  if (session && session.status === 'active_step') {
    const hostInSession = Boolean(
      currentUserId && session.player_order.includes(currentUserId)
    );
    const stepEntries = entries.filter(
      (e) => e.step_number === session.current_step
    );
    const submittedSet = new Set(stepEntries.map((e) => e.author_user_id));
    const totalPlayers = session.player_order.length;
    const deadlineMs = session.step_deadline
      ? new Date(session.step_deadline).getTime()
      : null;
    const modSecondsLeft =
      deadlineMs !== null
        ? Math.max(0, Math.ceil((deadlineMs - modNowMs) / 1000))
        : 0;

    if (hostInSession) {
      return (
        <View style={s.wrap}>
          <HostActiveRoundBar
            gameLabel="Telestrations"
            statusText={`Step ${session.current_step} of ${session.total_steps} (${session.step_type.toUpperCase()}) • ${submittedSet.size}/${totalPlayers} ready`}
            stopLabel="Stop & Reveal"
            confirmMessage="Stop sketching/guessing now and jump to the Reveal & Host Recap?"
            onStopRound={handleStopToRevealOrComplete}
            secondaryActions={
              <>
                <TouchableOpacity
                  style={s.forceChip}
                  onPress={() => void advanceCurrentStep()}
                >
                  <SkipForward size={13} color="#FFFFFF" />
                  <Text style={s.forceChipText}>Force Next Step</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={s.cancelLobbyChip}
                  onPress={() => void handleBackToLobby()}
                >
                  <RotateCcw size={13} color={Colors.text.secondary} />
                  <Text style={s.cancelLobbyChipText}>Cancel to Lobby</Text>
                </TouchableOpacity>
              </>
            }
          />

          <TelestrationsPlayerView
            session={session}
            chains={chains}
            entries={entries}
            reactions={reactions}
            currentUserId={currentUserId}
            isHost={true}
            lobbySummary={lobbySummary}
            isMuted={isMuted}
            clockOffsetMs={0}
            submitting={submitting}
            errorMsg={errorMsg}
            onToggleMute={toggleMute}
            onSubmitDrawing={handleSubmitDrawing}
            onSubmitGuess={handleSubmitGuess}
            onToggleReaction={handleToggleReaction}
            onScrollLockChange={onScrollLockChange}
            onNavigateReveal={handleNavigateReveal}
            onCompleteReveal={handleCompleteReveal}
            onToggleChainMatch={handleToggleChainMatch}
            onBackToLobby={handleBackToLobby}
          />
        </View>
      );
    }

    // Pure Host Moderator Phone Dashboard
    return (
      <View style={s.wrap}>
        <HostActiveRoundBar
          gameLabel="Telestrations"
          statusText={`Step ${session.current_step} of ${session.total_steps} • ${formatClock(modSecondsLeft)} left • ${submittedSet.size}/${totalPlayers} ready`}
          stopLabel="Stop & Reveal"
          confirmMessage="Stop sketching/guessing now and jump to the Reveal & Host Recap?"
          onStopRound={handleStopToRevealOrComplete}
          secondaryActions={
            <>
              <TouchableOpacity
                style={s.forceChip}
                onPress={() => void advanceCurrentStep()}
              >
                <SkipForward size={13} color="#FFFFFF" />
                <Text style={s.forceChipText}>Force Next Step</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={s.cancelLobbyChip}
                onPress={() => void handleBackToLobby()}
              >
                <RotateCcw size={13} color={Colors.text.secondary} />
                <Text style={s.cancelLobbyChipText}>Cancel to Lobby</Text>
              </TouchableOpacity>
            </>
          }
        />
        <View style={s.hostCard}>
          <View style={s.hostHeaderRow}>
            <View style={s.badgeRow}>
              <Palette size={16} color={Colors.accent.copper} />
              <Text style={s.eyebrow}>
                HOST MODERATOR • STEP {session.current_step} OF{' '}
                {session.total_steps}
              </Text>
            </View>
            <View style={s.hostModRight}>
              <View style={s.timerPill}>
                <Clock size={12} color={Colors.accent.emerald} />
                <Text style={s.timerPillText}>
                  {formatClock(modSecondsLeft)}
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
          </View>

          <Text style={s.modHeadline}>
            {session.step_type === 'draw'
              ? 'Sketching Round in Progress'
              : 'Guessing Round in Progress'}
          </Text>
          <Text style={s.modSub}>
            {submittedSet.size} of {totalPlayers} players submitted
          </Text>

          <View style={s.checklistWrap}>
            {(session.player_roster || []).map((p) => {
              const done = submittedSet.has(p.userId);
              return (
                <View
                  key={p.userId}
                  style={[s.checkRow, done && s.checkRowDone]}
                >
                  <CheckCircle2
                    size={15}
                    color={done ? Colors.accent.emerald : Colors.text.muted}
                  />
                  <Text style={s.checkName}>{p.displayName}</Text>
                  <Text style={s.checkStatus}>
                    {done ? 'Ready' : 'Working...'}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    );
  }

  // ==========================================
  // RENDER: HOST REVEAL & COMPLETED VIEW
  // ==========================================
  if (
    session &&
    (session.status === 'reveal' || session.status === 'completed')
  ) {
    return (
      <View style={s.wrap}>
        {session.status === 'reveal' ? (
          <HostActiveRoundBar
            gameLabel="Telestrations Reveal"
            statusText={`Book ${(session.reveal_chain_index || 0) + 1} of ${Math.max(1, chains.length)}`}
            stopLabel="Finish & Show Recap"
            confirmTitle="Finish Reveal Early?"
            confirmMessage="Wrap up the sketchbook reveal now and jump straight to Awards & Host Mic Recap?"
            onStopRound={handleCompleteReveal}
          />
        ) : null}

        <TelestrationsPlayerView
          session={session}
          chains={chains}
          entries={entries}
          reactions={reactions}
          currentUserId={currentUserId}
          isHost={true}
          lobbySummary={lobbySummary}
          isMuted={isMuted}
          clockOffsetMs={0}
          submitting={submitting}
          errorMsg={errorMsg}
          onToggleMute={toggleMute}
          onSubmitDrawing={handleSubmitDrawing}
          onSubmitGuess={handleSubmitGuess}
          onToggleReaction={handleToggleReaction}
          onScrollLockChange={onScrollLockChange}
          onNavigateReveal={handleNavigateReveal}
          onCompleteReveal={handleCompleteReveal}
          onToggleChainMatch={handleToggleChainMatch}
          onBackToLobby={handleBackToLobby}
          onRoundRecapChange={onRoundRecapChange}
        />
      </View>
    );
  }

  // ==========================================
  // RENDER: HOST LOBBY & CONFIGURATION
  // ==========================================
  const availableDecks = getAvailableTelestrationsDecks(isLifestyleEvent);
  const benchedPlayers = eligiblePlayers.filter((ep) =>
    benchedUserIds.includes(ep.userId)
  );
  const canLaunch = lobbyRoster.length >= 2;
  const { totalSteps: previewSteps } = computeChainPlan(
    lobbyRoster.length,
    lengthMode
  );

  return (
    <View style={s.wrap}>
      <View style={s.overviewCard}>
        <Text style={s.overviewTitle}>{subModeDef.name}</Text>
        <Text style={s.overviewBody}>{subModeDef.briefOverview}</Text>
      </View>

      <HostIntroBox
        gameTitle={subModeDef.name}
        readAloudScript={subModeDef.hostIntro.readAloudScript}
        howToPlay={subModeDef.hostIntro.howToPlay}
        defaultExpanded={false}
        isRoundActive={isRoundActive}
      />

      <View style={s.hostCard}>
        <View style={s.hostHeaderRow}>
          <Text style={s.eyebrow}>PLAYER RING & LAUNCH</Text>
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
            {availableDecks.find((d) => d.id === deckId)?.label || 'Mixed'} •{' '}
            {scoringMode === 'competitive' ? 'Competitive' : 'Casual'} •{' '}
            {(
              TELESTRATIONS_TIMER_PRESETS.find((t) => t.id === timerPreset) ||
              TELESTRATIONS_TIMER_PRESETS[1]
            ).drawSec}
            s/
            {(
              TELESTRATIONS_TIMER_PRESETS.find((t) => t.id === timerPreset) ||
              TELESTRATIONS_TIMER_PRESETS[1]
            ).guessSec}
            s
          </Text>
          <View style={s.customizeBadge}>
            <Sliders size={12} color={Colors.accent.copper} />
            <Text style={s.customizeBadgeText}>{showSettings ? 'Done' : 'Customize'}</Text>
          </View>
        </TouchableOpacity>

        {showSettings ? (
          <View style={{ gap: 10 }}>
            {/* Prompt Deck Picker */}
            <Text style={s.sectionLabel}>PROMPT DECK</Text>
            <View style={s.chipWrap}>
              {availableDecks.map((d) => {
                const active = deckId === d.id;
                return (
                  <Pressable
                    key={d.id}
                    style={[s.configChip, active && s.configChipActive]}
                    onPress={() => setDeckId(d.id)}
                  >
                    <Text
                      style={[s.configChipText, active && s.configChipTextActive]}
                    >
                      {d.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {deckId === 'custom' ? (
              <View style={s.customPromptWrap}>
                <Text style={s.sectionLabel}>
                  CUSTOM PROMPTS (ONE PER LINE — UNFILLED SLOTS USE CLASSIC)
                </Text>
                <TextInput
                  style={s.customPromptInput}
                  value={customPromptsText}
                  onChangeText={setCustomPromptsText}
                  placeholder={
                    'A flamingo stealing tacos\nParallel parking in a monster truck\nKaraoke gone sideways'
                  }
                  placeholderTextColor={Colors.text.muted}
                  multiline
                  textAlignVertical="top"
                />
              </View>
            ) : null}

            {/* Scoring Mode */}
            <Text style={s.sectionLabel}>SCORING MODE</Text>
            <View style={s.chipWrap}>
              <Pressable
                style={[
                  s.configChip,
                  scoringMode === 'casual' && s.configChipActive,
                ]}
                onPress={() => setScoringMode('casual')}
              >
                <Text
                  style={[
                    s.configChipText,
                    scoringMode === 'casual' && s.configChipTextActive,
                  ]}
                >
                  Casual (Awards Only)
                </Text>
              </Pressable>
              <Pressable
                style={[
                  s.configChip,
                  scoringMode === 'competitive' && s.configChipActive,
                ]}
                onPress={() => setScoringMode('competitive')}
              >
                <Text
                  style={[
                    s.configChipText,
                    scoringMode === 'competitive' && s.configChipTextActive,
                  ]}
                >
                  Competitive (+1 Match / Awards)
                </Text>
              </Pressable>
            </View>

            {/* Timer Preset */}
            <Text style={s.sectionLabel}>STEP TIMERS</Text>
            <View style={s.chipWrap}>
              {TELESTRATIONS_TIMER_PRESETS.map((preset) => {
                const active = timerPreset === preset.id;
                return (
                  <Pressable
                    key={preset.id}
                    style={[s.configChip, active && s.configChipActive]}
                    onPress={() => setTimerPreset(preset.id)}
                  >
                    <Text
                      style={[s.configChipText, active && s.configChipTextActive]}
                    >
                      {preset.label} ({preset.drawSec}s / {preset.guessSec}s)
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Chain Length */}
            <Text style={s.sectionLabel}>CHAIN LENGTH</Text>
            <View style={s.chipWrap}>
              <Pressable
                style={[
                  s.configChip,
                  lengthMode === 'auto' && s.configChipActive,
                ]}
                onPress={() => setLengthMode('auto')}
              >
                <Text
                  style={[
                    s.configChipText,
                    lengthMode === 'auto' && s.configChipTextActive,
                  ]}
                >
                  Auto (Up to 6 Steps)
                </Text>
              </Pressable>
              <Pressable
                style={[
                  s.configChip,
                  lengthMode === 'full' && s.configChipActive,
                ]}
                onPress={() => setLengthMode('full')}
              >
                <Text
                  style={[
                    s.configChipText,
                    lengthMode === 'full' && s.configChipTextActive,
                  ]}
                >
                  Full Ring
                </Text>
              </Pressable>
            </View>

            {/* Host Joins Game Toggle */}
            <View style={s.toggleRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.toggleTitle}>Host Joins Game</Text>
                <Text style={s.toggleSub}>
                  Sketch & guess on your own phone alongside guests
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

            {/* Solo Test Drawing Canvas Preview */}
            <TouchableOpacity
              style={s.testCanvasToggle}
              onPress={() => {
                const next = !testCanvasOpen;
                setTestCanvasOpen(next);
                if (!next) onScrollLockChange?.(false);
              }}
            >
              <Pencil size={14} color={Colors.text.copper} />
              <Text style={s.testCanvasToggleText}>
                {testCanvasOpen
                  ? 'Hide Test Drawing Canvas'
                  : 'Test Drawing Canvas'}
              </Text>
            </TouchableOpacity>

            {testCanvasOpen ? (
              <View style={s.testCanvasBox}>
                <NormalizedDrawingCanvas
                  strokes={testStrokes}
                  onStrokesChange={setTestStrokes}
                  color={testColor}
                  strokeWidth={7}
                  editable={true}
                  onDrawingActiveChange={onScrollLockChange}
                />
                <View style={s.testToolsRow}>
                  <View style={s.testSwatches}>
                    {DRAWING_COLORS.slice(0, 6).map((c) => (
                      <Pressable
                        key={c}
                        onPress={() => setTestColor(c)}
                        style={[
                          s.testSwatch,
                          { backgroundColor: c },
                          c === '#FFFFFF' && {
                            borderWidth: 1,
                            borderColor: '#64748B',
                          },
                          testColor === c && {
                            borderWidth: 2.5,
                            borderColor: Colors.accent.copper,
                          },
                        ]}
                      />
                    ))}
                  </View>
                  <TouchableOpacity
                    style={s.testClearBtn}
                    onPress={() => setTestStrokes([])}
                  >
                    <Trash2 size={13} color={Colors.accent.crimson} />
                    <Text style={s.testClearText}>Clear</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Ring Roster Builder */}
        <View style={s.rosterHeaderRow}>
          <View style={s.badgeRow}>
            <Users size={14} color={Colors.accent.copper} />
            <Text style={s.sectionLabel}>
              PLAYER RING ({lobbyRoster.length} ACTIVE
              {canLaunch ? ` • ${previewSteps} STEPS` : ''})
            </Text>
          </View>
          <TouchableOpacity style={s.shuffleBtn} onPress={handleShuffleRing}>
            <Shuffle size={13} color={Colors.text.primary} />
            <Text style={s.shuffleBtnText}>Shuffle Order</Text>
          </TouchableOpacity>
        </View>
        <Text style={s.rosterHint}>
          Tap a player chip to bench them, or tap below to bring them back in.
        </Text>

        <View style={s.chipWrap}>
          {lobbyRoster.length === 0 ? (
            <Text style={s.emptyTeamText}>
              No players in ring yet. Checked-in guests appear automatically!
            </Text>
          ) : (
            lobbyRoster.map((p, idx) => (
              <Pressable
                key={p.userId}
                style={s.activePlayerChip}
                onPress={() => handleToggleBenchPlayer(p.userId)}
              >
                <Text style={s.activePlayerText}>
                  {idx + 1}. {p.displayName}
                </Text>
              </Pressable>
            ))
          )}
        </View>

        {benchedPlayers.length > 0 ? (
          <View style={s.benchBox}>
            <Text style={s.benchLabel}>
              BENCH / SPECTATORS (tap to add back):
            </Text>
            <View style={s.chipWrap}>
              {benchedPlayers.map((p) => (
                <Pressable
                  key={p.userId}
                  style={s.benchChip}
                  onPress={() => handleToggleBenchPlayer(p.userId)}
                >
                  <Text style={s.benchChipText}>+ {p.displayName}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        {!canLaunch ? (
          <Text style={s.warnText}>
            Check in at least 1 other guest so 2+ players are in the ring (4+
            players recommended for the funniest chains!).
          </Text>
        ) : lobbyRoster.length < 4 ? (
          <Text style={s.tipText}>
            Tip: 4+ players produces the funniest chain transformations — 2–3
            player mode is ready to play too!
          </Text>
        ) : null}

        <TouchableOpacity
          style={[s.primaryBtn, !canLaunch && s.btnDisabled]}
          disabled={!canLaunch}
          onPress={() => void handleLaunchGame()}
        >
          <Play size={16} color="#FFFFFF" />
          <Text style={s.primaryBtnText}>Launch Telestrations</Text>
        </TouchableOpacity>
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
  overviewCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: 6,
  },
  overviewTitle: {
    color: Colors.text.primary,
    fontSize: 19,
    fontWeight: '900',
  },
  overviewBody: {
    color: Colors.text.secondary,
    fontSize: 15,
    lineHeight: 20,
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
  hostModRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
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
    letterSpacing: 0.7,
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
  customPromptWrap: {
    gap: 6,
  },
  customPromptInput: {
    minHeight: 86,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
    color: Colors.text.primary,
    fontSize: 15,
    lineHeight: 20,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  toggleTitle: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
  },
  toggleSub: {
    color: Colors.text.secondary,
    fontSize: 13,
    marginTop: 2,
  },
  rosterHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shuffleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  shuffleBtnText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  rosterHint: {
    color: Colors.text.muted,
    fontSize: 13,
  },
  emptyTeamText: {
    color: Colors.text.muted,
    fontSize: 14,
    fontStyle: 'italic',
  },
  activePlayerChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(90, 107, 255, 0.16)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  activePlayerText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  benchBox: {
    gap: 6,
    paddingTop: 4,
  },
  benchLabel: {
    color: Colors.text.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  benchChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  benchChipText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  testCanvasToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 9,
  },
  testCanvasToggleText: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '800',
  },
  testCanvasBox: {
    gap: 8,
  },
  testToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  testSwatches: {
    flexDirection: 'row',
    gap: 8,
  },
  testSwatch: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  testClearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  testClearText: {
    color: Colors.accent.crimson,
    fontSize: 13,
    fontWeight: '800',
  },
  warnText: {
    color: Colors.accent.crimson,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  tipText: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  hostCompactBar: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  hostCompactTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  hostCompactLabel: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.4,
    flex: 1,
  },
  hostCompactBtns: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  forceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  forceChipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  cancelLobbyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  cancelLobbyChipText: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  endRoundChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.crimson,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  endRoundChipText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 9,
    paddingVertical: 4,
  },
  timerPillText: {
    color: Colors.accent.emerald,
    fontSize: 14,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  modHeadline: {
    color: Colors.text.primary,
    fontSize: 18,
    fontWeight: '900',
  },
  modSub: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
  checklistWrap: {
    gap: 6,
  },
  checkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  checkRowDone: {
    borderColor: Colors.accent.emerald,
  },
  checkName: {
    flex: 1,
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  checkStatus: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  modActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  forceNextBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
});
