import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Platform,
  View,
  Text,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  ScrollView,
  Switch,
} from 'react-native';
import {
  Trophy,
  Users,
  User,
  Crown,
  CheckCircle2,
  Clock,
  Play,
  Eye,
  PlusCircle,
  RotateCcw,
  Sliders,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { supabase } from '@/src/lib/supabase';
import { EventAttendee } from '@/src/types/swingset';
import {
  CURATED_TRIVIA_BANK,
  TRIVIA_GENRES,
  TriviaGenre,
  TriviaQuestion,
} from '@/src/data/triviaBank';
import {
  fetchAllActiveTriviaQuestions,
  fetchRecentUsedQuestionIds,
  pickRandomTriviaQuestion,
  shuffleArray,
  syncMonthlyTriviaFeedIfNeeded,
} from '@/src/services/triviaSyncService';

export type TriviaPlayMode = 'teams' | 'solo';
export type TriviaGenreSelection = TriviaGenre | 'Random Mix';

const GENRE_CHOICES: TriviaGenreSelection[] = ['Random Mix', ...TRIVIA_GENRES];

interface TeamMemberPick {
  userId: string;
  displayName: string;
  optionIndex: number;
}

interface TriviaTeam {
  id: string;
  name: string;
  captainUserId: string;
  captainName: string;
  members: { userId: string; displayName: string }[];
  score: number;
}

interface TriviaLiveState {
  playMode: TriviaPlayMode;
  genre: TriviaGenreSelection;
  phase: 'lobby' | 'question' | 'revealed' | 'round_complete';
  activeQuestion: TriviaQuestion | null;
  questionIndex: number;
  roundNumber: number;
  questionsPerRound: number;
  roundQuestionIndex: number;
  questionDurationSec: number;
  questionEndsAt: number | null;
  teams: TriviaTeam[];
  soloScores: Record<string, { name: string; score: number }>;
  // Teammate suggested picks keyed by teamId -> userId -> pick
  teamSuggestions: Record<string, Record<string, TeamMemberPick>>;
  // Final locked answer keyed by teamId (in teams mode) or userId (in solo mode)
  lockedAnswers: Record<string, { optionIndex: number; label: string; answeredAtMs?: number }>;
  hostPlaying?: boolean;
  hostPlayer?: { userId: string; displayName: string } | null;
  roundRecap?: HostRoundRecapData | null;
  sentAtMs?: number;
}

interface TriviaQuestionLogAnswer {
  id: string;
  name: string;
  optionIndex: number;
  optionText: string;
  elapsedMs: number | null;
  isCorrect: boolean;
}

interface TriviaQuestionLog {
  questionId: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  answers: TriviaQuestionLogAnswer[];
}

type TriviaTeamActionPayload =
  | { action: 'create'; userId: string; displayName: string; teamName: string }
  | { action: 'join'; userId: string; displayName: string; teamId: string };

interface TriviaAnswerPayload {
  mode: 'solo' | 'suggest' | 'captain_lock';
  userId: string;
  displayName: string;
  teamId?: string;
  optionIndex: number;
  questionId?: string;
}

interface TriviaModuleProps {
  eventId: string;
  isHost: boolean;
  isTier2Pro: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  attendees?: EventAttendee[];
  hostUserId?: string;
  venueName?: string;
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onRoundActiveChange?: (isActive: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

const OPTION_LETTERS = ['A', 'B', 'C', 'D'] as const;

type TriviaLeaderboardRow = { id: string; name: string; score: number; sub: string };

function computeTriviaLeaderboard(
  curState: TriviaLiveState,
  attendees: EventAttendee[],
  hostUserId?: string
): TriviaLeaderboardRow[] {
  if (curState.playMode === 'teams') {
    return [...curState.teams]
      .sort((a, b) => b.score - a.score)
      .map((t) => ({ id: t.id, name: t.name, score: t.score, sub: `Capt: ${t.captainName}` }));
  }

  const merged = new Map<string, TriviaLeaderboardRow>();
  const includeHostId = curState.hostPlaying ? curState.hostPlayer?.userId || hostUserId : null;
  const excludeHostId = curState.hostPlaying ? null : hostUserId;

  attendees
    .filter((a) => !a.is_removed && a.user_id !== excludeHostId)
    .forEach((a) => {
      merged.set(a.user_id, {
        id: a.user_id,
        name: a.display_name,
        score: 0,
        sub: a.user_id === includeHostId ? 'Host (Playing)' : 'Checked In',
      });
    });

  if (curState.hostPlaying && curState.hostPlayer && !merged.has(curState.hostPlayer.userId)) {
    merged.set(curState.hostPlayer.userId, {
      id: curState.hostPlayer.userId,
      name: curState.hostPlayer.displayName,
      score: 0,
      sub: 'Host (Playing)',
    });
  }

  Object.entries(curState.soloScores).forEach(([uid, val]) => {
    if (uid === excludeHostId) return;
    merged.set(uid, {
      id: uid,
      name: val.name,
      score: val.score,
      sub: uid === includeHostId ? 'Host (Playing)' : 'Solo Player',
    });
  });

  return Array.from(merged.values()).sort(
    (a, b) => b.score - a.score || a.name.localeCompare(b.name)
  );
}

function buildTriviaRoundRecap(
  curState: TriviaLiveState,
  logs: TriviaQuestionLog[],
  leaderboard: TriviaLeaderboardRow[]
): HostRoundRecapData {
  const highlights: HostRecapHighlight[] = [];
  const leader = leaderboard[0];
  const runnerUp = leaderboard[1];

  if (leader && leader.score > 0) {
    const tiedLeaders = leaderboard.filter((r) => r.score === leader.score);
    if (tiedLeaders.length > 1) {
      highlights.push({
        label: 'Co-Leaders on Top',
        headline: `${tiedLeaders.map((t) => t.name).join(' & ')} (${leader.score} pts)`,
        detail: 'Deadlocked at the top of the board!',
        accent: 'gold',
      });
    } else {
      const marginText =
        runnerUp && runnerUp.score > 0
          ? `Leading ${runnerUp.name} by ${leader.score - runnerUp.score} pts`
          : 'Holding the #1 spot';
      highlights.push({
        label: 'Top Scorer',
        headline: `${leader.name} — ${leader.score} pts`,
        detail: marginText,
        accent: 'gold',
      });
    }
  }

  const allAnswers = logs.flatMap((q) =>
    q.answers.map((a) => ({ ...a, questionPrompt: q.prompt }))
  );

  if (allAnswers.length > 0) {
    const pickBuckets = new Map<
      string,
      { optionText: string; count: number; isCorrect: boolean; questionPrompt: string; names: string[] }
    >();
    allAnswers.forEach((a) => {
      const key = `${a.questionPrompt}::${a.optionIndex}`;
      const existing = pickBuckets.get(key) || {
        optionText: a.optionText,
        count: 0,
        isCorrect: a.isCorrect,
        questionPrompt: a.questionPrompt,
        names: [],
      };
      existing.count += 1;
      existing.names.push(a.name);
      pickBuckets.set(key, existing);
    });

    const sortedBuckets = Array.from(pickBuckets.values()).sort((a, b) => b.count - a.count);
    const mostCommon = sortedBuckets[0];
    if (mostCommon && mostCommon.count >= 2) {
      highlights.push({
        label: 'Most Common Answer',
        headline: `"${mostCommon.optionText}" (${mostCommon.count} picks)`,
        detail: mostCommon.isCorrect
          ? 'The room nailed this one together.'
          : 'Crowd trap — everyone walked right into the wrong answer!',
        accent: mostCommon.isCorrect ? 'emerald' : 'crimson',
      });
    }

    const loneWrong = sortedBuckets.find((b) => b.count === 1 && !b.isCorrect);
    const loneAny = sortedBuckets.find((b) => b.count === 1);
    const oddest = loneWrong || loneAny;
    if (oddest) {
      highlights.push({
        label: 'Oddest / Lone-Wolf Pick',
        headline: `${oddest.names[0]} went rogue with "${oddest.optionText}"`,
        detail: oddest.isCorrect
          ? 'Only one in the room to get it right!'
          : `Nobody else guessed that on "${oddest.questionPrompt.slice(0, 52)}${oddest.questionPrompt.length > 52 ? '...' : ''}"`,
        accent: 'copper',
      });
    }

    const fastestCorrect = allAnswers
      .filter((a) => a.isCorrect && typeof a.elapsedMs === 'number')
      .sort((a, b) => (a.elapsedMs ?? 999999) - (b.elapsedMs ?? 999999))[0];
    if (fastestCorrect && fastestCorrect.elapsedMs !== null) {
      highlights.push({
        label: 'Fastest Fingers',
        headline: `${fastestCorrect.name} locked "${fastestCorrect.optionText}" in ${(fastestCorrect.elapsedMs / 1000).toFixed(1)}s`,
        accent: 'emerald',
      });
    }

    const correctCount = allAnswers.filter((a) => a.isCorrect).length;
    const accuracyPct = Math.round((correctCount / allAnswers.length) * 100);
    highlights.push({
      label: 'Room Accuracy',
      headline: `${accuracyPct}% correct across ${logs.length} question${logs.length === 1 ? '' : 's'}`,
      detail: `${correctCount} of ${allAnswers.length} locked answers scored points`,
      accent: 'copper',
    });
  } else {
    highlights.push({
      label: 'Round Summary',
      headline: `${logs.length} question${logs.length === 1 ? '' : 's'} played`,
      detail: 'No locked answers were recorded this round.',
      accent: 'copper',
    });
  }

  const micOpener =
    leader && leader.score > 0
      ? `"Round ${curState.roundNumber} is in the books! ${leader.name} leads the room with ${leader.score} points — let's hear it for them!"`
      : `"Round ${curState.roundNumber} of ${curState.genre} is wrapped! Ready to jump into the next round?"`;

  return {
    gameTitle: `Trivia (${curState.genre})`,
    roundLabel: `Round ${curState.roundNumber}`,
    micOpener,
    highlights,
  };
}

export function TriviaModule({
  eventId,
  isHost,
  isTier2Pro,
  currentUserId,
  currentDisplayName,
  attendees = [],
  hostUserId,
  venueName = '',
  resyncNonce = 0,
  hostJoinsGame,
  onToggleHostJoinsGame,
  onRoundActiveChange,
  onRoundRecapChange,
}: TriviaModuleProps) {
  const [localHostJoinsGame, setLocalHostJoinsGame] = useState<boolean>(true);
  const effectiveHostJoinsGame =
    hostJoinsGame !== undefined ? hostJoinsGame : localHostJoinsGame;
  const setEffectiveHostJoinsGame = onToggleHostJoinsGame || setLocalHostJoinsGame;

  const [state, setState] = useState<TriviaLiveState>(() => ({
    playMode: 'solo',
    genre: 'Random Mix',
    phase: 'lobby',
    activeQuestion: null,
    questionIndex: 0,
    roundNumber: 1,
    questionsPerRound: 5,
    roundQuestionIndex: 0,
    questionDurationSec: 30,
    questionEndsAt: null,
    teams: [],
    soloScores: {},
    teamSuggestions: {},
    lockedAnswers: {},
    hostPlaying: isHost ? effectiveHostJoinsGame : false,
    hostPlayer:
      isHost && effectiveHostJoinsGame && currentUserId
        ? { userId: currentUserId, displayName: currentDisplayName }
        : null,
    roundRecap: null,
  }));

  const [customBank, setCustomBank] = useState<TriviaQuestion[]>([]);
  const [remoteBank, setRemoteBank] = useState<TriviaQuestion[]>([]);
  const [monthlyFeedBank, setMonthlyFeedBank] = useState<TriviaQuestion[]>([]);
  const [usedQuestionIds, setUsedQuestionIds] = useState<string[]>([]);
  const [teamNameInput, setTeamNameInput] = useState('');
  const [showCustomForm, setShowCustomForm] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [customQ, setCustomQ] = useState('');
  const [customOpts, setCustomOpts] = useState<[string, string, string, string]>(['', '', '', '']);
  const [customCorrect, setCustomCorrect] = useState<0 | 1 | 2 | 3>(0);
  const [secondsLeft, setSecondsLeft] = useState<number>(30);
  const [roundQuestionLogs, setRoundQuestionLogs] = useState<TriviaQuestionLog[]>([]);

  const channelRef = useRef<any>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const clockOffsetMsRef = useRef(0);
  const questionStartedAtRef = useRef<number | null>(null);
  const roundQuestionLogsRef = useRef<TriviaQuestionLog[]>([]);
  const answerBroadcastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const isRoundActive = state.phase === 'question' || state.phase === 'revealed';

  useEffect(() => {
    onRoundActiveChange?.(isRoundActive);
  }, [isRoundActive, onRoundActiveChange]);

  useEffect(() => {
    return () => {
      onRoundActiveChange?.(false);
    };
  }, [onRoundActiveChange]);

  // Synced countdown computed from broadcast questionEndsAt timestamp + clock offset
  useEffect(() => {
    if (state.phase !== 'question' || !state.questionEndsAt) {
      setSecondsLeft(state.questionDurationSec || 30);
      return;
    }
    const tick = () => {
      const serverNow = isHost ? Date.now() : Date.now() + clockOffsetMsRef.current;
      const remaining = Math.max(0, Math.ceil((state.questionEndsAt! - serverNow) / 1000));
      setSecondsLeft(remaining);
    };
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [isHost, state.phase, state.questionEndsAt, state.questionDurationSec]);

  const isTimeUp = state.phase === 'question' && Boolean(state.questionEndsAt) && secondsLeft <= 0;

  const broadcastState = useCallback(
    (next: TriviaLiveState) => {
      if (!isHost) return;
      if (answerBroadcastTimerRef.current) {
        clearTimeout(answerBroadcastTimerRef.current);
        answerBroadcastTimerRef.current = null;
      }
      const withTs: TriviaLiveState = { ...next, sentAtMs: Date.now() };
      stateRef.current = withTs;
      setState(withTs);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'trivia_state',
        payload: withTs,
      });
    },
    [isHost]
  );

  // Helper to apply team join / create cleanly with Captain promotion
  const applyTeamAction = useCallback(
    (cur: TriviaLiveState, action: TriviaTeamActionPayload): TriviaLiveState => {
      const stripMember = (teams: TriviaTeam[]) =>
        teams
          .map((t) => {
            const withoutMe = t.members.filter((m) => m.userId !== action.userId);
            if (withoutMe.length === 0) return null;
            if (t.captainUserId === action.userId) {
              return {
                ...t,
                captainUserId: withoutMe[0].userId,
                captainName: withoutMe[0].displayName,
                members: withoutMe,
              };
            }
            return { ...t, members: withoutMe };
          })
          .filter((t): t is TriviaTeam => t !== null);

      if (action.action === 'create') {
        const cleaned = action.teamName.trim();
        if (!cleaned) return cur;
        const baseTeams = stripMember(cur.teams);
        const newTeam: TriviaTeam = {
          id: `team_${Date.now()}_${action.userId.slice(0, 4)}`,
          name: cleaned,
          captainUserId: action.userId,
          captainName: action.displayName,
          members: [{ userId: action.userId, displayName: action.displayName }],
          score: 0,
        };
        return { ...cur, teams: [...baseTeams, newTeam] };
      }

      // Join existing team
      const targetExists = cur.teams.some((t) => t.id === action.teamId);
      if (!targetExists) return cur;
      const baseTeams = stripMember(cur.teams);
      const nextTeams = baseTeams.map((t) => {
        if (t.id !== action.teamId) return t;
        return {
          ...t,
          members: [...t.members, { userId: action.userId, displayName: action.displayName }],
        };
      });
      return { ...cur, teams: nextTeams };
    },
    []
  );

  const applyAnswerAction = useCallback(
    (cur: TriviaLiveState, ans: TriviaAnswerPayload): TriviaLiveState | null => {
      if (cur.phase !== 'question') return null;
      if (ans.questionId && cur.activeQuestion?.id && ans.questionId !== cur.activeQuestion.id) {
        return null;
      }

      if (ans.mode === 'solo') {
        return {
          ...cur,
          lockedAnswers: {
            ...cur.lockedAnswers,
            [ans.userId]: {
              optionIndex: ans.optionIndex,
              label: ans.displayName,
              answeredAtMs: Date.now(),
            },
          },
        };
      }

      const team =
        cur.teams.find((t) => t.id === ans.teamId) ||
        cur.teams.find((t) => t.members.some((m) => m.userId === ans.userId));
      if (!team) return null;

      if (ans.mode === 'captain_lock') {
        if (team.captainUserId !== ans.userId) return null;
        return {
          ...cur,
          lockedAnswers: {
            ...cur.lockedAnswers,
            [team.id]: {
              optionIndex: ans.optionIndex,
              label: team.name,
              answeredAtMs: Date.now(),
            },
          },
        };
      }

      const prevTeamPicks = cur.teamSuggestions[team.id] || {};
      return {
        ...cur,
        teamSuggestions: {
          ...cur.teamSuggestions,
          [team.id]: {
            ...prevTeamPicks,
            [ans.userId]: {
              userId: ans.userId,
              displayName: ans.displayName,
              optionIndex: ans.optionIndex,
            },
          },
        },
      };
    },
    []
  );

  // Load questions used in the last 30 days for this venue or host (auto-rotates monthly)
  useEffect(() => {
    if (!isHost || !hostUserId) return;
    const loadUsedHistory = async () => {
      try {
        const ids = await fetchRecentUsedQuestionIds(hostUserId, venueName);
        setUsedQuestionIds(ids);
      } catch {
        // Ignore if migration 009 not applied yet
      }
    };
    loadUsedHistory();
  }, [isHost, hostUserId, venueName]);

  const realtimeHandlersRef = useRef({
    broadcastState,
    applyTeamAction,
    applyAnswerAction,
  });
  realtimeHandlersRef.current = {
    broadcastState,
    applyTeamAction,
    applyAnswerAction,
  };

  useEffect(() => {
    if (!eventId) return;
    const ch = supabase.channel(`trivia:${eventId}`, {
      config: { broadcast: { self: false } },
    });

    ch.on('broadcast', { event: 'trivia_state' }, ({ payload }: { payload: TriviaLiveState }) => {
      if (isHost || !payload) return;
      if (typeof payload.sentAtMs === 'number') {
        clockOffsetMsRef.current = payload.sentAtMs - Date.now();
      }
      stateRef.current = payload;
      setState(payload);
    })
      .on('broadcast', { event: 'trivia_request_sync' }, () => {
        if (!isHost) return;
        realtimeHandlersRef.current.broadcastState(stateRef.current);
      })
      .on(
        'broadcast',
        { event: 'trivia_team_action' },
        ({ payload }: { payload: TriviaTeamActionPayload }) => {
          if (!isHost || !payload?.userId) return;
          const next = realtimeHandlersRef.current.applyTeamAction(stateRef.current, payload);
          realtimeHandlersRef.current.broadcastState(next);
        }
      )
      .on(
        'broadcast',
        { event: 'trivia_answer' },
        ({ payload }: { payload: TriviaAnswerPayload }) => {
          if (!isHost || !payload?.userId) return;
          const next = realtimeHandlersRef.current.applyAnswerAction(stateRef.current, payload);
          if (!next) return;
          stateRef.current = next;
          setState(next);

          if (next.playMode === 'solo') {
            return;
          }

          if (answerBroadcastTimerRef.current) {
            clearTimeout(answerBroadcastTimerRef.current);
          }
          answerBroadcastTimerRef.current = setTimeout(() => {
            answerBroadcastTimerRef.current = null;
            realtimeHandlersRef.current.broadcastState(stateRef.current);
          }, 250);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'trivia_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;
    return () => {
      if (answerBroadcastTimerRef.current) {
        clearTimeout(answerBroadcastTimerRef.current);
        answerBroadcastTimerRef.current = null;
      }
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [currentUserId, eventId, isHost]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    if (isHost) {
      broadcastState(stateRef.current);
      return;
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'trivia_request_sync',
      payload: { requesterId: currentUserId },
    });
  }, [broadcastState, currentUserId, isHost, resyncNonce]);

  useEffect(() => {
    if (!isHost) return;
    let cancelled = false;
    const loadActiveQuestions = async () => {
      try {
        const [remote, monthly] = await Promise.all([
          fetchAllActiveTriviaQuestions(state.genre),
          syncMonthlyTriviaFeedIfNeeded(false),
        ]);
        if (cancelled) return;
        setRemoteBank(remote);
        setMonthlyFeedBank(monthly.questions);
      } catch {
        // Fallback to CURATED_TRIVIA_BANK if offline or migration 005 not applied yet
      }
    };
    loadActiveQuestions();
    return () => {
      cancelled = true;
    };
  }, [isHost, state.genre]);

  const genreQuestions = useMemo(() => {
    const base = remoteBank.length > 0 ? remoteBank : CURATED_TRIVIA_BANK;
    const combined = [...customBank, ...monthlyFeedBank, ...base];
    const all =
      state.genre === 'Random Mix'
        ? combined
        : combined.filter((q) => q.genre === state.genre);
    const unused = all.filter((q) => !usedQuestionIds.includes(q.id));
    const pool = unused.length > 0 ? unused : all;
    return shuffleArray(pool);
  }, [customBank, monthlyFeedBank, remoteBank, state.genre, usedQuestionIds]);

  const myTeam = useMemo(
    () =>
      currentUserId
        ? state.teams.find((t) => t.members.some((m) => m.userId === currentUserId)) || null
        : null,
    [state.teams, currentUserId]
  );

  const isCaptain = Boolean(myTeam && currentUserId && myTeam.captainUserId === currentUserId);
  const canParticipate = !isHost || effectiveHostJoinsGame;

  // Keep hostPlaying & hostPlayer synced in lobby / between rounds (and strip host from teams if toggled off)
  useEffect(() => {
    if (!isHost) return;
    if (state.phase !== 'lobby' && state.phase !== 'round_complete') return;

    const cur = stateRef.current;
    const nextHostPlayer =
      effectiveHostJoinsGame && currentUserId
        ? { userId: currentUserId, displayName: currentDisplayName }
        : null;

    let nextTeams = cur.teams;
    if (!effectiveHostJoinsGame && currentUserId) {
      nextTeams = cur.teams
        .map((t) => {
          const withoutHost = t.members.filter((m) => m.userId !== currentUserId);
          if (withoutHost.length === 0) return null;
          if (t.captainUserId === currentUserId) {
            return {
              ...t,
              captainUserId: withoutHost[0].userId,
              captainName: withoutHost[0].displayName,
              members: withoutHost,
            };
          }
          return { ...t, members: withoutHost };
        })
        .filter((t): t is TriviaTeam => t !== null);
    }

    const hostChanged =
      Boolean(cur.hostPlaying) !== effectiveHostJoinsGame ||
      (cur.hostPlayer?.userId || null) !== (nextHostPlayer?.userId || null) ||
      (cur.hostPlayer?.displayName || null) !== (nextHostPlayer?.displayName || null);
    const teamsChanged = nextTeams !== cur.teams && JSON.stringify(nextTeams) !== JSON.stringify(cur.teams);

    if (hostChanged || teamsChanged) {
      broadcastState({
        ...cur,
        teams: nextTeams,
        hostPlaying: effectiveHostJoinsGame,
        hostPlayer: nextHostPlayer,
      });
    }
  }, [broadcastState, currentDisplayName, currentUserId, effectiveHostJoinsGame, isHost, state.phase]);

  // Team actions (attendees send granular events to Host arbiter; playing Host applies directly)
  const handleCreateTeam = () => {
    if (!canParticipate || !currentUserId || !teamNameInput.trim()) return;
    const payload: TriviaTeamActionPayload = {
      action: 'create',
      userId: currentUserId,
      displayName: currentDisplayName,
      teamName: teamNameInput.trim(),
    };
    setTeamNameInput('');
    if (isHost) {
      broadcastState(applyTeamAction(stateRef.current, payload));
      return;
    }
    setState((prev) => applyTeamAction(prev, payload));
    channelRef.current?.send({
      type: 'broadcast',
      event: 'trivia_team_action',
      payload,
    });
  };

  const handleJoinTeam = (teamId: string) => {
    if (!canParticipate || !currentUserId) return;
    const payload: TriviaTeamActionPayload = {
      action: 'join',
      userId: currentUserId,
      displayName: currentDisplayName,
      teamId,
    };
    if (isHost) {
      broadcastState(applyTeamAction(stateRef.current, payload));
      return;
    }
    setState((prev) => applyTeamAction(prev, payload));
    channelRef.current?.send({
      type: 'broadcast',
      event: 'trivia_team_action',
      payload,
    });
  };

  const recordQuestionUsed = useCallback(
    async (questionId: string) => {
      setUsedQuestionIds((prev) => (prev.includes(questionId) ? prev : [...prev, questionId]));
      if (!hostUserId) return;
      try {
        await supabase.from('trivia_question_history').insert({
          host_user_id: hostUserId,
          venue_key: (venueName || '').trim().toLowerCase(),
          question_id: questionId,
          event_id: eventId,
        });
      } catch {
        // Ignore if migration 009 not applied yet
      }
    },
    [eventId, hostUserId, venueName]
  );

  // Host actions
  const handleStartQuestion = useCallback(
    (indexOverride?: number, roundQIdxOverride?: number, nextRoundNum?: number) => {
      if (!isHost) return;
      const cur = stateRef.current;
      const idx = indexOverride !== undefined ? indexOverride : cur.questionIndex;
      const q = pickRandomTriviaQuestion(
        genreQuestions,
        usedQuestionIds,
        cur.activeQuestion?.id
      );
      const dur = cur.questionDurationSec || 30;
      questionStartedAtRef.current = Date.now();
      void recordQuestionUsed(q.id);
      broadcastState({
        ...cur,
        phase: 'question',
        activeQuestion: q,
        questionIndex: idx,
        roundNumber: nextRoundNum ?? cur.roundNumber ?? 1,
        roundQuestionIndex: roundQIdxOverride ?? cur.roundQuestionIndex ?? 0,
        questionEndsAt: Date.now() + dur * 1000,
        teamSuggestions: {},
        lockedAnswers: {},
        roundRecap: null,
      });
    },
    [broadcastState, genreQuestions, isHost, recordQuestionUsed, usedQuestionIds]
  );

  const handleStartNewRound = () => {
    const cur = stateRef.current;
    const nextRound = cur.phase === 'round_complete' ? (cur.roundNumber || 1) + 1 : cur.roundNumber || 1;
    roundQuestionLogsRef.current = [];
    setRoundQuestionLogs([]);
    handleStartQuestion(0, 0, nextRound);
  };

  const scoreAndLogQuestion = useCallback(
    (cur: TriviaLiveState): { teams: TriviaTeam[]; soloScores: Record<string, { name: string; score: number }> } => {
      if (!cur.activeQuestion) {
        return { teams: cur.teams, soloScores: cur.soloScores };
      }
      const correctIdx = cur.activeQuestion.correctIndex;
      const pts = cur.activeQuestion.points;
      const qStartedAt = questionStartedAtRef.current;
      const qOptions = cur.activeQuestion.options;

      let nextTeams = cur.teams;
      const nextSolo = { ...cur.soloScores };
      const loggedAnswers: TriviaQuestionLogAnswer[] = [];

      if (cur.playMode === 'teams') {
        nextTeams = cur.teams.map((t) => {
          const locked = cur.lockedAnswers[t.id];
          if (locked) {
            const isCorrect = locked.optionIndex === correctIdx;
            loggedAnswers.push({
              id: t.id,
              name: t.name,
              optionIndex: locked.optionIndex,
              optionText: qOptions[locked.optionIndex] || `Option ${OPTION_LETTERS[locked.optionIndex] || '?'}`,
              elapsedMs:
                qStartedAt && locked.answeredAtMs
                  ? Math.max(0, locked.answeredAtMs - qStartedAt)
                  : null,
              isCorrect,
            });
            if (isCorrect) {
              return { ...t, score: t.score + pts };
            }
          }
          return t;
        });
      } else {
        Object.entries(cur.lockedAnswers).forEach(([uid, ans]) => {
          const prev = nextSolo[uid] || { name: ans.label, score: 0 };
          const isCorrect = ans.optionIndex === correctIdx;
          loggedAnswers.push({
            id: uid,
            name: ans.label,
            optionIndex: ans.optionIndex,
            optionText: qOptions[ans.optionIndex] || `Option ${OPTION_LETTERS[ans.optionIndex] || '?'}`,
            elapsedMs:
              qStartedAt && ans.answeredAtMs
                ? Math.max(0, ans.answeredAtMs - qStartedAt)
                : null,
            isCorrect,
          });
          nextSolo[uid] = {
            name: ans.label,
            score: prev.score + (isCorrect ? pts : 0),
          };
        });
      }

      const logEntry: TriviaQuestionLog = {
        questionId: cur.activeQuestion.id,
        prompt: cur.activeQuestion.question,
        options: qOptions,
        correctIndex: correctIdx,
        answers: loggedAnswers,
      };
      const existingIdx = roundQuestionLogsRef.current.findIndex(
        (l) => l.questionId === logEntry.questionId
      );
      const nextLogs =
        existingIdx >= 0
          ? roundQuestionLogsRef.current.map((l, idx) => (idx === existingIdx ? logEntry : l))
          : [...roundQuestionLogsRef.current, logEntry];
      roundQuestionLogsRef.current = nextLogs;
      setRoundQuestionLogs(nextLogs);

      return { teams: nextTeams, soloScores: nextSolo };
    },
    []
  );

  const handleRevealAndScore = useCallback(() => {
    if (!isHost) return;
    const cur = stateRef.current;
    if (!cur.activeQuestion || cur.phase !== 'question') return;
    const { teams: nextTeams, soloScores: nextSolo } = scoreAndLogQuestion(cur);

    broadcastState({
      ...cur,
      phase: 'revealed',
      questionEndsAt: null,
      teams: nextTeams,
      soloScores: nextSolo,
    });
  }, [broadcastState, isHost, scoreAndLogQuestion]);

  const finishRoundWithRecap = useCallback(
    (nextBase: TriviaLiveState) => {
      const board = computeTriviaLeaderboard(nextBase, attendees, hostUserId);
      const recap = buildTriviaRoundRecap(nextBase, roundQuestionLogsRef.current, board);
      broadcastState({
        ...nextBase,
        phase: 'round_complete',
        questionEndsAt: null,
        roundRecap: recap,
      });
    },
    [attendees, broadcastState, hostUserId]
  );

  const handleStopRound = useCallback(() => {
    if (!isHost) return;
    const cur = stateRef.current;
    if (cur.phase !== 'question' && cur.phase !== 'revealed') return;

    if (cur.phase === 'question' && cur.activeQuestion && Object.keys(cur.lockedAnswers).length > 0) {
      const { teams: nextTeams, soloScores: nextSolo } = scoreAndLogQuestion(cur);
      finishRoundWithRecap({
        ...cur,
        phase: 'round_complete',
        questionEndsAt: null,
        teams: nextTeams,
        soloScores: nextSolo,
      });
      return;
    }

    finishRoundWithRecap({
      ...cur,
      phase: 'round_complete',
      questionEndsAt: null,
    });
  }, [finishRoundWithRecap, isHost, scoreAndLogQuestion]);

  // Auto-reveal & award points when timer hits 0s (host triggers broadcast once)
  useEffect(() => {
    if (isHost && isTimeUp && state.phase === 'question' && state.activeQuestion) {
      handleRevealAndScore();
    }
  }, [handleRevealAndScore, isHost, isTimeUp, state.activeQuestion, state.phase]);

  // Auto-advance round after 4s reveal banner (until round finishes)
  useEffect(() => {
    if (!isHost || state.phase !== 'revealed') return;
    const timer = setTimeout(() => {
      const cur = stateRef.current;
      if (cur.phase !== 'revealed') return;
      const nextRoundQ = (cur.roundQuestionIndex || 0) + 1;
      const perRound = cur.questionsPerRound || 5;
      if (nextRoundQ >= perRound) {
        finishRoundWithRecap({
          ...cur,
          phase: 'round_complete',
          questionEndsAt: null,
        });
      } else {
        handleStartQuestion(cur.questionIndex + 1, nextRoundQ);
      }
    }, 4000);
    return () => clearTimeout(timer);
  }, [finishRoundWithRecap, handleStartQuestion, isHost, state.phase]);

  const handleNextQuestion = () => {
    const cur = stateRef.current;
    const nextRoundQ = (cur.roundQuestionIndex || 0) + 1;
    const perRound = cur.questionsPerRound || 5;
    if (nextRoundQ >= perRound) {
      finishRoundWithRecap({
        ...cur,
        phase: 'round_complete',
        questionEndsAt: null,
      });
      return;
    }
    handleStartQuestion(cur.questionIndex + 1, nextRoundQ);
  };

  const performResetScores = () => {
    const cur = stateRef.current;
    roundQuestionLogsRef.current = [];
    setRoundQuestionLogs([]);
    broadcastState({
      ...cur,
      phase: 'lobby',
      activeQuestion: null,
      questionIndex: 0,
      roundNumber: 1,
      roundQuestionIndex: 0,
      questionEndsAt: null,
      teams: cur.teams.map((t) => ({ ...t, score: 0 })),
      soloScores: {},
      teamSuggestions: {},
      lockedAnswers: {},
      roundRecap: null,
    });
  };

  const handleResetScores = () => {
    const msg = 'Reset all team & solo Trivia scores back to 0 and return to the lobby?';
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(msg)) {
        performResetScores();
      }
      return;
    }
    Alert.alert('Reset Trivia Scores?', msg, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Reset', style: 'destructive', onPress: performResetScores },
    ]);
  };

  const handleAddCustomQuestion = () => {
    if (!customQ.trim() || customOpts.some((o) => !o.trim())) return;
    const newQ: TriviaQuestion = {
      id: `custom_${Date.now()}`,
      genre: state.genre === 'Random Mix' ? 'General Knowledge' : state.genre,
      question: customQ.trim(),
      options: [customOpts[0].trim(), customOpts[1].trim(), customOpts[2].trim(), customOpts[3].trim()],
      correctIndex: customCorrect,
      points: 100,
      isCustom: true,
    };
    setCustomBank((prev) => [newQ, ...prev]);
    setCustomQ('');
    setCustomOpts(['', '', '', '']);
    setShowCustomForm(false);
  };

  // Player / Captain Answer actions (attendees send granular events to Host arbiter; playing Host applies directly)
  const handleSuggestAnswer = (optionIndex: number) => {
    if (!canParticipate || !currentUserId || state.phase !== 'question' || isTimeUp) return;

    if (state.playMode === 'solo') {
      const payload: TriviaAnswerPayload = {
        mode: 'solo',
        userId: currentUserId,
        displayName: currentDisplayName,
        optionIndex,
        questionId: state.activeQuestion?.id,
      };
      if (isHost) {
        const next = applyAnswerAction(stateRef.current, payload);
        if (next) {
          stateRef.current = next;
          setState(next);
        }
        return;
      }
      setState((prev) => applyAnswerAction(prev, payload) || prev);
      channelRef.current?.send({
        type: 'broadcast',
        event: 'trivia_answer',
        payload,
      });
      return;
    }

    if (!myTeam) return;
    const payload: TriviaAnswerPayload = {
      mode: 'suggest',
      userId: currentUserId,
      displayName: currentDisplayName,
      teamId: myTeam.id,
      optionIndex,
      questionId: state.activeQuestion?.id,
    };
    if (isHost) {
      const next = applyAnswerAction(stateRef.current, payload);
      if (next) broadcastState(next);
      return;
    }
    setState((prev) => applyAnswerAction(prev, payload) || prev);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'trivia_answer',
      payload,
    });
  };

  const handleCaptainLockAnswer = (optionIndex: number) => {
    if (!canParticipate || !myTeam || !isCaptain || state.phase !== 'question' || isTimeUp || !currentUserId) return;
    const payload: TriviaAnswerPayload = {
      mode: 'captain_lock',
      userId: currentUserId,
      displayName: currentDisplayName,
      teamId: myTeam.id,
      optionIndex,
      questionId: state.activeQuestion?.id,
    };
    if (isHost) {
      const next = applyAnswerAction(stateRef.current, payload);
      if (next) broadcastState(next);
      return;
    }
    setState((prev) => applyAnswerAction(prev, payload) || prev);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'trivia_answer',
      payload,
    });
  };

  const leaderboard = useMemo(
    () => computeTriviaLeaderboard(state, attendees, hostUserId),
    [state, attendees, hostUserId]
  );

  const hostRecap = useMemo<HostRoundRecapData | null>(() => {
    if (!isHost || state.phase !== 'round_complete') return null;
    if (state.roundRecap) return state.roundRecap;
    return buildTriviaRoundRecap(state, roundQuestionLogs, leaderboard);
  }, [isHost, leaderboard, roundQuestionLogs, state]);

  useEffect(() => {
    if (!isHost) return;
    onRoundRecapChange?.(state.phase === 'round_complete' ? hostRecap : null);
  }, [hostRecap, isHost, onRoundRecapChange, state.phase]);

  useEffect(() => {
    if (!isHost) return;
    return () => {
      onRoundRecapChange?.(null);
    };
  }, [isHost, onRoundRecapChange]);

  const myTeamSuggestions = myTeam ? Object.values(state.teamSuggestions[myTeam.id] || {}) : [];
  const myTeamLocked = myTeam ? state.lockedAnswers[myTeam.id] : undefined;
  const mySoloLocked = currentUserId ? state.lockedAnswers[currentUserId] : undefined;

  return (
    <View style={s.wrapper}>
      {/* Header */}
      <View style={s.headerCard}>
        <View style={s.headerRow}>
          <Trophy size={20} color={Colors.accent.copper} />
          <Text style={s.headerTitle}>LIVE TRIVIA ARENA</Text>
          <View style={s.modeBadge}>
            <Text style={s.modeBadgeText}>
              {state.playMode === 'teams' ? 'TEAM CAPTAIN MODE' : 'SOLO MODE'}
            </Text>
          </View>
        </View>
        <Text style={s.headerSub}>
          {state.playMode === 'teams'
            ? 'Teammates suggest answers; the Team Captain sees group picks and locks the final answer.'
            : 'Every phone answers independently for live leaderboard points.'}
        </Text>
      </View>

      {/* Host Controls */}
      {isHost ? (
        <View style={s.card}>
          <Text style={s.sectionLabel}>HOST TRIVIA CONTROLS</Text>

          {isRoundActive ? (
            <HostActiveRoundBar
              gameLabel="Trivia"
              statusText={`Round ${state.roundNumber} • Q${(state.roundQuestionIndex || 0) + 1} of ${state.questionsPerRound}${state.phase === 'question' ? ` • ${secondsLeft}s left` : ' • Answer Revealed'}`}
              onStopRound={handleStopRound}
            />
          ) : null}

          {hostRecap ? <HostRoundRecapCard recap={hostRecap} /> : null}

          {state.phase === 'lobby' && state.roundNumber === 1 ? (
            <HostIntroBox
              gameTitle={state.playMode === 'teams' ? 'Trivia — Team Mode' : 'Trivia — Solo Mode'}
              readAloudScript={
                state.playMode === 'teams'
                  ? '“Welcome to Live Trivia! Form a team and pick one Team Captain to create your team in the app. When a question goes live, everyone on your team taps their suggested answer—your Captain will see all your picks and lock in your team’s official final answer!”'
                  : '“Welcome to Live Trivia! Tonight is Solo Mode—every phone plays for itself. When a question hits your screen, tap your answer before I reveal the correct choice and update the live leaderboard!”'
              }
              howToPlay={
                state.playMode === 'teams'
                  ? [
                      'One person per table creates the team and automatically becomes Team Captain.',
                      'Teammates join the team and tap their suggested answer (A/B/C/D) on their own phones.',
                      'The Captain sees the group’s picks and taps Lock Final Answer before the host reveals.',
                    ]
                  : [
                      'Every checked-in attendee answers independently on their own phone.',
                      'Tap A, B, C, or D while the question is live.',
                      'Host reveals the answer and awards +100 points per correct response.',
                    ]
              }
              defaultExpanded={false}
              isRoundActive={isRoundActive}
            />
          ) : null}

          <View style={s.rowGap}>
            <TouchableOpacity
              disabled={state.phase === 'question'}
              style={[
                s.modeBtn,
                state.playMode === 'teams' && s.modeBtnActive,
                state.phase === 'question' && { opacity: 0.5 },
              ]}
              onPress={() => broadcastState({ ...stateRef.current, playMode: 'teams' })}
            >
              <Users size={14} color={state.playMode === 'teams' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.modeBtnText, state.playMode === 'teams' && s.modeBtnTextActive]}>
                Teams (Captain)
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              disabled={state.phase === 'question'}
              style={[
                s.modeBtn,
                state.playMode === 'solo' && s.modeBtnActive,
                state.phase === 'question' && { opacity: 0.5 },
              ]}
              onPress={() => broadcastState({ ...stateRef.current, playMode: 'solo' })}
            >
              <User size={14} color={state.playMode === 'solo' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.modeBtnText, state.playMode === 'solo' && s.modeBtnTextActive]}>
                Solo / Singles
              </Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={s.customizeSummaryRow}
            onPress={() => setShowSettings((prev) => !prev)}
            activeOpacity={0.8}
          >
            <Text style={s.customizeSummaryText} numberOfLines={1}>
              {state.genre} • {state.questionDurationSec}s • {state.questionsPerRound} Qs
            </Text>
            <View style={s.customizeBadge}>
              <Sliders size={12} color={Colors.accent.copper} />
              <Text style={s.customizeBadgeText}>{showSettings ? 'Done' : 'Customize'}</Text>
            </View>
          </TouchableOpacity>

          {showSettings ? (
            <View style={{ gap: 10 }}>
              <Text style={s.subLabel}>Round Topic / Genre ({genreQuestions.length} unused Qs)</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.genreRow}>
                {GENRE_CHOICES.map((g) => {
                  const active = state.genre === g;
                  return (
                    <TouchableOpacity
                      key={g}
                      disabled={state.phase === 'question'}
                      style={[
                        s.genreChip,
                        active && s.genreChipActive,
                        state.phase === 'question' && { opacity: 0.5 },
                      ]}
                      onPress={() => broadcastState({ ...stateRef.current, genre: g, questionIndex: 0 })}
                    >
                      <Text style={[s.genreChipText, active && s.genreChipTextActive]}>{g}</Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <Text style={s.subLabel}>Question Timer</Text>
              <View style={s.rowGap}>
                {[15, 30, 45, 60].map((sec) => {
                  const active = state.questionDurationSec === sec;
                  return (
                    <TouchableOpacity
                      key={sec}
                      disabled={state.phase === 'question'}
                      style={[
                        s.timerChoiceBtn,
                        active && s.timerChoiceBtnActive,
                        state.phase === 'question' && { opacity: 0.5 },
                      ]}
                      onPress={() => broadcastState({ ...stateRef.current, questionDurationSec: sec })}
                    >
                      <Clock size={12} color={active ? '#FFF' : Colors.text.secondary} />
                      <Text style={[s.timerChoiceText, active && s.timerChoiceTextActive]}>
                        {sec}s
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={s.subLabel}>Questions Per Round</Text>
              <View style={s.rowGap}>
                {[3, 5, 10].map((cnt) => {
                  const active = state.questionsPerRound === cnt;
                  return (
                    <TouchableOpacity
                      key={cnt}
                      disabled={state.phase === 'question'}
                      style={[
                        s.timerChoiceBtn,
                        active && s.timerChoiceBtnActive,
                        state.phase === 'question' && { opacity: 0.5 },
                      ]}
                      onPress={() => broadcastState({ ...stateRef.current, questionsPerRound: cnt })}
                    >
                      <Text style={[s.timerChoiceText, active && s.timerChoiceTextActive]}>
                        {cnt} Qs
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <View style={s.hostToggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={s.hostToggleTitle}>Host Joins Game</Text>
                  <Text style={s.hostToggleSub}>
                    Play solo or join a team while running rounds
                  </Text>
                </View>
                <Switch
                  value={effectiveHostJoinsGame}
                  disabled={state.phase === 'question'}
                  onValueChange={setEffectiveHostJoinsGame}
                  trackColor={{
                    false: Colors.border.steelGray,
                    true: Colors.accent.copper,
                  }}
                  thumbColor="#FFFFFF"
                />
              </View>
            </View>
          ) : null}

          <View style={s.rowGap}>
            {state.phase === 'lobby' || state.phase === 'round_complete' ? (
              <TouchableOpacity style={s.primaryBtn} onPress={handleStartNewRound}>
                <Play size={15} color="#FFF" />
                <Text style={s.primaryBtnText}>
                  {state.phase === 'round_complete'
                    ? `Start Round ${(state.roundNumber || 1) + 1} (${state.questionsPerRound} Qs)`
                    : `Start Round ${state.roundNumber || 1} (${state.questionsPerRound} Qs)`}
                </Text>
              </TouchableOpacity>
            ) : state.phase === 'question' ? (
              <TouchableOpacity style={s.revealBtn} onPress={handleRevealAndScore}>
                <Eye size={15} color={Colors.text.onEmerald} />
                <Text style={s.revealBtnText}>Reveal Answer & Score</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={s.primaryBtn} onPress={handleNextQuestion}>
                <Play size={15} color="#FFF" />
                <Text style={s.primaryBtnText}>
                  {(state.roundQuestionIndex || 0) + 1 >= (state.questionsPerRound || 5)
                    ? 'Finish Round'
                    : 'Next Question Now'}
                </Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity style={s.resetBtn} onPress={handleResetScores}>
              <RotateCcw size={15} color={Colors.text.secondary} />
              <Text style={s.resetBtnText}>Reset Scores</Text>
            </TouchableOpacity>
          </View>

          {/* Tier 2 Custom Q&A Builder */}
          {isTier2Pro ? (
            <View style={{ marginTop: 6 }}>
              <TouchableOpacity
                style={s.customToggle}
                onPress={() => setShowCustomForm((prev) => !prev)}
              >
                <PlusCircle size={14} color={Colors.text.copper} />
                <Text style={s.customToggleText}>
                  {showCustomForm ? 'Close Custom Question Builder' : 'Add Custom Question'}
                </Text>
              </TouchableOpacity>

              {showCustomForm ? (
                <View style={s.customForm}>
                  <TextInput
                    style={s.input}
                    value={customQ}
                    onChangeText={setCustomQ}
                    placeholder="Enter custom trivia question..."
                    placeholderTextColor={Colors.text.muted}
                  />
                  {OPTION_LETTERS.map((letter, idx) => (
                    <View key={letter} style={s.customOptRow}>
                      <TouchableOpacity
                        style={[s.correctPick, customCorrect === idx && s.correctPickActive]}
                        onPress={() => setCustomCorrect(idx as 0 | 1 | 2 | 3)}
                      >
                        <Text style={s.correctPickText}>{letter}</Text>
                      </TouchableOpacity>
                      <TextInput
                        style={[s.input, { flex: 1 }]}
                        value={customOpts[idx]}
                        onChangeText={(txt) => {
                          const next = [...customOpts] as [string, string, string, string];
                          next[idx] = txt;
                          setCustomOpts(next);
                        }}
                        placeholder={`Option ${letter}`}
                        placeholderTextColor={Colors.text.muted}
                      />
                    </View>
                  ))}
                  <TouchableOpacity style={s.primaryBtn} onPress={handleAddCustomQuestion}>
                    <Text style={s.primaryBtnText}>Save Custom Question to {state.genre}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Team Setup (attendees + playing host) */}
      {canParticipate && state.playMode === 'teams' ? (
        <View style={s.card}>
          <Text style={s.sectionLabel}>
            {myTeam ? `YOUR TEAM: ${myTeam.name}` : 'JOIN OR CREATE A TEAM'}
          </Text>

          {myTeam ? (
            <View style={s.teamStatusBox}>
              <View style={s.rowGap}>
                <Crown size={15} color={Colors.accent.copper} />
                <Text style={s.teamStatusText}>
                  Captain: {myTeam.captainName} {isCaptain ? '(You)' : ''} • {myTeam.members.length} player(s)
                </Text>
              </View>
              <Text style={s.teamMembersText}>
                Roster: {myTeam.members.map((m) => m.displayName).join(', ')}
              </Text>
            </View>
          ) : null}

          <View style={s.rowGap}>
            <TextInput
              style={[s.input, { flex: 1 }]}
              value={teamNameInput}
              onChangeText={setTeamNameInput}
              placeholder="New team name (you become Captain)"
              placeholderTextColor={Colors.text.muted}
            />
            <TouchableOpacity style={s.joinBtn} onPress={handleCreateTeam}>
              <Text style={s.joinBtnText}>Create</Text>
            </TouchableOpacity>
          </View>

          {state.teams.length > 0 ? (
            <View style={s.teamList}>
              {state.teams.map((t) => {
                const isMine = myTeam?.id === t.id;
                return (
                  <TouchableOpacity
                    key={t.id}
                    style={[s.teamChip, isMine && s.teamChipActive]}
                    onPress={() => !isMine && handleJoinTeam(t.id)}
                  >
                    <Text style={[s.teamChipText, isMine && s.teamChipTextActive]}>
                      {t.name} ({t.members.length})
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Round Complete Banner */}
      {state.phase === 'round_complete' ? (
        <View style={s.roundCompleteCard}>
          <Trophy size={26} color={Colors.accent.emerald} />
          <Text style={s.roundCompleteTitle}>Round {state.roundNumber} Complete!</Text>
          <Text style={s.roundCompleteSub}>
            Check the standings below. {isHost ? 'Pick a genre or tap Start Next Round when ready.' : 'Waiting for host to start the next round.'}
          </Text>
        </View>
      ) : null}

      {!isHost && state.phase === 'round_complete' && state.roundRecap ? (
        <HostRoundRecapCard recap={state.roundRecap} audience="guest" />
      ) : null}

      {/* Active Question Card */}
      {state.activeQuestion && state.phase !== 'round_complete' ? (
        <View style={s.questionCard}>
          <View style={s.topicBannerRow}>
            <View style={s.topicBadge}>
              <Text style={s.topicBadgeText}>
                TOPIC: {state.activeQuestion.genre.toUpperCase()}
              </Text>
            </View>
            <Text style={s.roundProgressText}>
              ROUND {state.roundNumber} • Q {(state.roundQuestionIndex || 0) + 1} OF{' '}
              {state.questionsPerRound}
            </Text>
          </View>
          <View style={s.qHeaderRow}>
            <Text style={s.qMeta}>{state.activeQuestion.points} PTS</Text>
            {state.phase === 'question' ? (
              <View
                style={[
                  s.timerPill,
                  secondsLeft <= 5 && s.timerPillUrgent,
                ]}
              >
                <Clock
                  size={12}
                  color={secondsLeft <= 5 ? Colors.accent.crimson : Colors.text.copper}
                />
                <Text
                  style={[
                    s.timerPillText,
                    secondsLeft <= 5 && s.timerPillTextUrgent,
                  ]}
                >
                  {isTimeUp ? "TIME'S UP!" : `${secondsLeft}s`}
                </Text>
              </View>
            ) : (
              <Text style={s.qStatus}>ANSWER REVEALED</Text>
            )}
          </View>

          <Text style={s.qText}>{state.activeQuestion.question}</Text>

          {state.activeQuestion.options.map((opt, idx) => {
            const showResult = state.phase === 'revealed';
            const isCorrect =
              showResult && state.activeQuestion?.correctIndex === idx;
            const myPick =
              state.playMode === 'solo'
                ? mySoloLocked?.optionIndex === idx
                : myTeamSuggestions.some(
                    (p) => p.userId === currentUserId && p.optionIndex === idx
                  );
            const isTeamLocked = myTeamLocked?.optionIndex === idx;

            return (
              <TouchableOpacity
                key={idx}
                disabled={!canParticipate || state.phase !== 'question' || isTimeUp}
                style={[
                  s.optionBtn,
                  myPick && s.optionBtnSelected,
                  isTeamLocked && s.optionBtnLocked,
                  isCorrect && s.optionBtnCorrect,
                ]}
                onPress={() => handleSuggestAnswer(idx)}
              >
                <View style={s.optionLetterBox}>
                  <Text style={s.optionLetter}>{OPTION_LETTERS[idx]}</Text>
                </View>
                <Text style={s.optionText}>{opt}</Text>
                {isCorrect ? <CheckCircle2 size={18} color={Colors.accent.emerald} /> : null}
              </TouchableOpacity>
            );
          })}

          {isHost && effectiveHostJoinsGame && state.playMode === 'teams' && !myTeam && state.phase === 'question' ? (
            <Text style={s.hostTeamHint}>
              Join or create a team above to submit answers in Team Mode.
            </Text>
          ) : null}

          {state.phase === 'question' && isTimeUp && !isHost ? (
            <View style={s.resultBanner}>
              <Text style={[s.resultBannerTitle, { color: Colors.text.copper }]}>
                Time's up — waiting for host to reveal...
              </Text>
            </View>
          ) : null}

          {/* Result Feedback Banner (Right / Wrong / Host Reveal) */}
          {state.phase === 'revealed' && state.activeQuestion ? (() => {
            const correctIdx = state.activeQuestion.correctIndex;
            const pts = state.activeQuestion.points;
            const correctLetter = OPTION_LETTERS[correctIdx];
            const correctOptText = state.activeQuestion.options[correctIdx];

            if (isHost && !effectiveHostJoinsGame) {
              return (
                <View style={[s.resultBanner, s.resultBannerWin]}>
                  <Text style={[s.resultBannerTitle, { color: Colors.accent.emerald }]}>
                    ANSWER REVEALED: {correctLetter}. {correctOptText}
                  </Text>
                </View>
              );
            }

            const submitted =
              state.playMode === 'teams' ? myTeamLocked : mySoloLocked;
            const gotItRight = Boolean(submitted && submitted.optionIndex === correctIdx);

            return (
              <View
                style={[
                  s.resultBanner,
                  gotItRight ? s.resultBannerWin : s.resultBannerLoss,
                ]}
              >
                <Text
                  style={[
                    s.resultBannerTitle,
                    { color: gotItRight ? Colors.accent.emerald : Colors.accent.crimson },
                  ]}
                >
                  {gotItRight
                    ? `CORRECT! +${pts} pts${state.playMode === 'teams' && myTeam ? ` for ${myTeam.name}` : ''}`
                    : submitted
                    ? `WRONG! (+0 pts)`
                    : `TIME'S UP! No answer locked (+0 pts)`}
                </Text>
                {!gotItRight || isHost ? (
                  <Text style={s.resultBannerSub}>
                    Correct Answer: {correctLetter}. {correctOptText}
                  </Text>
                ) : null}
              </View>
            );
          })() : null}

          {/* Captain Consensus Panel */}
          {state.playMode === 'teams' && myTeam && isCaptain && state.phase === 'question' ? (
            <View style={s.captainPanel}>
              <View style={s.rowGap}>
                <Crown size={15} color={Colors.accent.copper} />
                <Text style={s.captainTitle}>CAPTAIN CONSENSUS PANEL</Text>
              </View>
              {myTeamSuggestions.length === 0 ? (
                <Text style={s.captainSub}>Waiting for teammates to suggest answers...</Text>
              ) : (
                <View style={s.suggestionList}>
                  {myTeamSuggestions.map((p) => (
                    <Text key={p.userId} style={s.suggestionItem}>
                      • {p.displayName} suggested{' '}
                      <Text style={{ fontWeight: '800', color: Colors.text.copper }}>
                        {OPTION_LETTERS[p.optionIndex]}
                      </Text>
                    </Text>
                  ))}
                </View>
              )}

              <Text style={s.captainSub}>Tap below to lock your team’s official final answer:</Text>
              <View style={s.lockRow}>
                {OPTION_LETTERS.map((letter, idx) => {
                  const locked = myTeamLocked?.optionIndex === idx;
                  return (
                    <TouchableOpacity
                      key={letter}
                      disabled={isTimeUp}
                      style={[s.lockBtn, locked && s.lockBtnActive, isTimeUp && { opacity: 0.5 }]}
                      onPress={() => handleCaptainLockAnswer(idx)}
                    >
                      <Text style={[s.lockBtnText, locked && s.lockBtnTextActive]}>
                        Lock {letter}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          ) : null}
        </View>
      ) : state.phase !== 'round_complete' ? (
        <View style={s.waitingCard}>
          <Trophy size={26} color={Colors.text.copper} />
          <Text style={s.waitingTitle}>
            {state.roundNumber > 1
              ? 'Waiting for the Next Round'
              : 'Waiting for Host to Launch Trivia'}
          </Text>
          <Text style={s.waitingSub}>
            {state.roundNumber > 1
              ? 'Hang tight—the host will start the next round shortly.'
              : state.playMode === 'teams'
              ? 'Join or create your team above before Round 1 starts.'
              : 'Get ready—every phone plays for itself once Round 1 goes live!'}
          </Text>
          {state.roundNumber === 1 ? (
            <View style={s.attendeeGuide}>
              <Text style={s.attendeeGuideTitle}>
                HOW TRIVIA WORKS ({state.playMode === 'teams' ? 'TEAM CAPTAIN MODE' : 'SOLO MODE'})
              </Text>
              {(state.playMode === 'teams'
                ? [
                    'Pick one person at your table to create the team (they become the Team Captain).',
                    'Everyone else joins that team and taps their suggested answer on their own phone.',
                    'The Captain sees all teammate picks and locks in the team’s final answer before reveal.',
                  ]
                : [
                    'Wait for the host to push each question live to your phone.',
                    'Tap A, B, C, or D before the host reveals the answer.',
                    'Earn +100 points per correct answer and climb the live leaderboard!',
                  ]
              ).map((step, i) => (
                <Text key={i} style={s.attendeeGuideStep}>
                  {i + 1}. {step}
                </Text>
              ))}
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Live Leaderboard */}
      {leaderboard.length > 0 ? (
        <View style={s.card}>
          <View style={s.rowGap}>
            <Trophy size={16} color={Colors.accent.copper} />
            <Text style={s.sectionLabel}>LIVE TRIVIA LEADERBOARD</Text>
          </View>
          {leaderboard.map((row, idx) => (
            <View key={row.id} style={s.leaderRow}>
              <Text style={s.leaderRank}>#{idx + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.leaderName}>{row.name}</Text>
                <Text style={s.leaderSub}>{row.sub}</Text>
              </View>
              <Text style={s.leaderScore}>{row.score} pts</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrapper: { gap: Spacing.md },
  headerCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 6,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 16, fontWeight: '800', color: Colors.text.primary, flex: 1 },
  modeBadge: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  modeBadgeText: { fontSize: 12, fontWeight: '800', color: Colors.text.copper },
  headerSub: { fontSize: 14, color: Colors.text.secondary, lineHeight: 19 },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: Colors.text.primary, letterSpacing: 0.5 },
  subLabel: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingVertical: 9,
    borderRadius: BorderRadius.sm,
  },
  modeBtnActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  modeBtnText: { fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  modeBtnTextActive: { color: '#FFFFFF' },
  genreRow: { gap: 8, paddingVertical: 2 },
  genreChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  genreChipActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  genreChipText: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  genreChipTextActive: { color: '#FFFFFF' },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    paddingVertical: 11,
    borderRadius: BorderRadius.sm,
  },
  revealBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.emerald,
    paddingVertical: 11,
    borderRadius: BorderRadius.sm,
  },
  primaryBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  revealBtnText: { color: Colors.text.onEmerald, fontWeight: '800', fontSize: 15 },
  resetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  resetBtnText: {
    color: Colors.text.secondary,
    fontWeight: '700',
    fontSize: 14,
  },
  customToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  customizeSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  customizeSummaryText: { flex: 1, fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  customizeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  customizeBadgeText: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  customToggleText: { fontSize: 14, fontWeight: '700', color: Colors.text.copper },
  customForm: { gap: 8, marginTop: 6 },
  customOptRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  correctPick: {
    width: 32,
    height: 36,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  correctPickActive: {
    backgroundColor: Colors.accent.emerald,
    borderColor: Colors.accent.emerald,
  },
  correctPickText: { color: '#FFFFFF', fontWeight: '800', fontSize: 15 },
  input: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    color: Colors.text.primary,
    fontSize: 15,
  },
  joinBtn: {
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
  },
  joinBtnText: { color: '#FFFFFF', fontWeight: '800', fontSize: 14 },
  teamStatusBox: {
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 4,
  },
  teamStatusText: { color: Colors.text.primary, fontWeight: '700', fontSize: 14 },
  teamMembersText: { color: Colors.text.secondary, fontSize: 13 },
  teamList: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  teamChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  teamChipActive: { borderColor: Colors.accent.emerald, backgroundColor: 'rgba(52, 211, 153, 0.14)' },
  teamChipText: { fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  teamChipTextActive: { color: Colors.accent.emerald },
  questionCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  qHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  qMeta: { fontSize: 12, fontWeight: '800', color: Colors.text.copper },
  qStatus: { fontSize: 12, fontWeight: '800', color: Colors.accent.emerald },
  qText: { fontSize: 17, fontWeight: '800', color: Colors.text.primary, lineHeight: 23 },
  optionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    padding: 11,
  },
  optionBtnSelected: { borderColor: Colors.accent.copper, backgroundColor: 'rgba(90, 107, 255, 0.14)' },
  optionBtnLocked: { borderColor: Colors.accent.copper, borderWidth: 2 },
  optionBtnCorrect: { borderColor: Colors.accent.emerald, backgroundColor: 'rgba(52, 211, 153, 0.18)' },
  optionLetterBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.background.inputBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionLetter: { color: Colors.text.primary, fontWeight: '800', fontSize: 14 },
  optionText: { flex: 1, color: Colors.text.primary, fontSize: 16, fontWeight: '600' },
  captainPanel: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 8,
    marginTop: 4,
  },
  captainTitle: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  captainSub: { fontSize: 13, color: Colors.text.secondary },
  suggestionList: { gap: 3 },
  suggestionItem: { fontSize: 14, color: Colors.text.primary },
  lockRow: { flexDirection: 'row', gap: 6 },
  lockBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    alignItems: 'center',
  },
  lockBtnActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  lockBtnText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '800' },
  lockBtnTextActive: { color: '#FFFFFF' },
  waitingCard: {
    alignItems: 'center',
    padding: Spacing.lg,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    gap: 6,
  },
  waitingTitle: { fontSize: 16, fontWeight: '800', color: Colors.text.primary },
  waitingSub: { fontSize: 14, color: Colors.text.secondary, textAlign: 'center' },
  attendeeGuide: {
    width: '100%',
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 5,
    marginTop: 6,
  },
  attendeeGuideTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.text.copper,
    letterSpacing: 0.4,
  },
  attendeeGuideStep: {
    fontSize: 14,
    color: Colors.text.secondary,
    lineHeight: 19,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.card,
    padding: 10,
    borderRadius: BorderRadius.sm,
  },
  leaderRank: { fontSize: 15, fontWeight: '900', color: Colors.text.copper, width: 28 },
  leaderName: { fontSize: 16, fontWeight: '700', color: Colors.text.primary },
  leaderSub: { fontSize: 13, color: Colors.text.muted },
  leaderScore: { fontSize: 16, fontWeight: '800', color: Colors.accent.emerald },
  timerChoiceBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 7,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  timerChoiceBtnActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  timerChoiceText: { fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  timerChoiceTextActive: { color: '#FFFFFF' },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(90, 107, 255, 0.16)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  timerPillUrgent: {
    backgroundColor: 'rgba(255, 92, 122, 0.16)',
    borderColor: Colors.accent.crimson,
  },
  timerPillText: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  timerPillTextUrgent: { color: Colors.accent.crimson },
  resultBanner: {
    borderRadius: BorderRadius.sm,
    padding: 12,
    borderWidth: 1,
    gap: 4,
  },
  resultBannerWin: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: Colors.accent.emerald,
  },
  resultBannerLoss: {
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderColor: Colors.accent.crimson,
  },
  resultBannerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  resultBannerSub: {
    fontSize: 14,
    color: Colors.text.primary,
    fontWeight: '600',
  },
  topicBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  topicBadge: {
    backgroundColor: 'rgba(90, 107, 255, 0.18)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  topicBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.text.copper,
    letterSpacing: 0.4,
  },
  roundProgressText: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.text.secondary,
    letterSpacing: 0.4,
  },
  roundCompleteCard: {
    alignItems: 'center',
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    gap: 6,
  },
  roundCompleteTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.accent.emerald,
  },
  roundCompleteSub: {
    fontSize: 14,
    color: Colors.text.secondary,
    textAlign: 'center',
  },
  hostToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  hostToggleTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  hostToggleSub: {
    fontSize: 12,
    color: Colors.text.secondary,
  },
  hostTeamHint: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.text.copper,
    textAlign: 'center',
  },
});
