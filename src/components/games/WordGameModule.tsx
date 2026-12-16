import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Clock,
  Play,
  RotateCcw,
  Trophy,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { WordGamePlayerView } from '@/src/components/games/WordGamePlayerView';
import {
  WORD_GAME_SUB_MODE_LIST,
  WORD_GAME_SUB_MODES,
} from '@/src/config/gameCategories';
import {
  ANAGRAM_BLITZ_STARTER_ROUNDS,
  VOWEL_REVEAL_STARTER_ROUNDS,
} from '@/src/data/wordGamesBank';
import { supabase } from '@/src/lib/supabase';
import {
  WordGameLiveState,
  WordGamePlayerScore,
  WordGameSubModeId,
} from '@/src/types/swingset';

interface WordGameModuleProps {
  eventId: string;
  isHost: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onRoundActiveChange?: (isActive: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

function buildWordGameRecap(
  curState: WordGameLiveState,
  wrongGuessesList: { userId: string; displayName: string; guess: string }[]
): HostRoundRecapData {
  const sortedLeaderboard = Object.values(curState.scores).sort((a, b) => b.score - a.score);
  const subModeDef = WORD_GAME_SUB_MODES[curState.subMode];
  const highlights: HostRecapHighlight[] = [];
  const leader = sortedLeaderboard[0];

  if (leader && leader.score > 0) {
    highlights.push({
      label: 'Top Scorer',
      headline: `${leader.displayName} — ${leader.score} pts`,
      detail:
        curState.subMode === 'WORD_ANAGRAM_BLITZ' && leader.wordsFound
          ? `Found ${leader.wordsFound.length} valid words`
          : leader.solvedAtMs
          ? `Solved in ${(leader.solvedAtMs / 1000).toFixed(1)}s`
          : undefined,
      accent: 'gold',
    });
  }

  if (curState.subMode === 'WORD_ANAGRAM_BLITZ' && curState.anagramPrompt) {
    const bonus = curState.anagramPrompt.bonusWord.toUpperCase();
    const wordCounts = new Map<string, { count: number; finders: string[] }>();
    let longestWord = '';
    let longestFinder = '';

    sortedLeaderboard.forEach((entry) => {
      (entry.wordsFound || []).forEach((w) => {
        const clean = w.toUpperCase();
        const prev = wordCounts.get(clean) || { count: 0, finders: [] };
        prev.count += 1;
        prev.finders.push(entry.displayName);
        wordCounts.set(clean, prev);
        if (clean.length > longestWord.length) {
          longestWord = clean;
          longestFinder = entry.displayName;
        }
      });
    });

    const byFreq = Array.from(wordCounts.entries()).sort((a, b) => b[1].count - a[1].count);
    const mostCommon = byFreq[0];
    if (mostCommon) {
      highlights.push({
        label: 'Most Common Word',
        headline: `"${mostCommon[0]}" (found by ${mostCommon[1].count} player${mostCommon[1].count === 1 ? '' : 's'})`,
        accent: 'copper',
      });
    }

    const uniqueLongest = Array.from(wordCounts.entries())
      .filter(([, meta]) => meta.count === 1)
      .sort((a, b) => b[0].length - a[0].length)[0];
    if (uniqueLongest) {
      highlights.push({
        label: 'Oddest / Unique Find',
        headline: `${uniqueLongest[1].finders[0]} was the ONLY one to spot "${uniqueLongest[0]}"`,
        accent: 'emerald',
      });
    }

    const bonusFinders = wordCounts.get(bonus)?.finders || [];
    highlights.push({
      label: 'Bonus 7-Letter Word',
      headline:
        bonusFinders.length > 0
          ? `${bonusFinders.join(', ')} cracked "${bonus}"!`
          : `Nobody cracked the full word "${bonus}"!`,
      detail: longestWord && bonusFinders.length === 0 ? `Longest word found: "${longestWord}" (${longestFinder})` : undefined,
      accent: bonusFinders.length > 0 ? 'emerald' : 'crimson',
    });
  } else if (curState.subMode === 'WORD_VOWEL_REVEAL' && curState.vowelPrompt) {
    const solvers = sortedLeaderboard
      .filter((e) => typeof e.solvedAtMs === 'number')
      .sort((a, b) => (a.solvedAtMs || 0) - (b.solvedAtMs || 0));

    if (solvers.length > 0) {
      const fastest = solvers[0];
      const slowest = solvers[solvers.length - 1];
      highlights.push({
        label: 'Fastest Solve',
        headline: `${fastest.displayName} got "${curState.vowelPrompt.phrase}" in ${((fastest.solvedAtMs || 0) / 1000).toFixed(1)}s`,
        accent: 'emerald',
      });
      if (solvers.length > 1) {
        highlights.push({
          label: 'Clutch Last-Second Solve',
          headline: `${slowest.displayName} squeaked in at ${((slowest.solvedAtMs || 0) / 1000).toFixed(1)}s`,
          detail: `${solvers.length} player${solvers.length === 1 ? '' : 's'} solved it total`,
          accent: 'copper',
        });
      }
    } else {
      highlights.push({
        label: 'Stumper Alert',
        headline: `Nobody guessed "${curState.vowelPrompt.phrase}"!`,
        detail: `Category: ${curState.vowelPrompt.category}`,
        accent: 'crimson',
      });
    }
  }

  if (wrongGuessesList.length > 0) {
    const wildest = [...wrongGuessesList].sort((a, b) => b.guess.length - a.guess.length)[0];
    highlights.push({
      label: 'Wildest Guess',
      headline: `${wildest.displayName} tried "${wildest.guess}"`,
      detail: `${wrongGuessesList.length} funny miss${wrongGuessesList.length === 1 ? '' : 'es'} this round`,
      accent: 'crimson',
    });
  }

  const micOpener =
    leader && leader.score > 0
      ? `"${subModeDef.shortLabel} Round ${curState.roundNumber} wrapped! ${leader.displayName} takes the round with ${leader.score} points!"`
      : `"Round ${curState.roundNumber} of ${subModeDef.shortLabel} is done — let's check the board!"`;

  return {
    gameTitle: subModeDef.name,
    roundLabel: `Round ${curState.roundNumber}`,
    micOpener,
    highlights,
  };
}

export function WordGameModule({
  eventId,
  isHost,
  currentUserId,
  currentDisplayName,
  resyncNonce = 0,
  hostJoinsGame,
  onToggleHostJoinsGame: _onToggleHostJoinsGame,
  onRoundActiveChange,
  onRoundRecapChange,
}: WordGameModuleProps) {
  const effectiveHostJoinsGame = hostJoinsGame !== undefined ? hostJoinsGame : true;
  const [state, setState] = useState<WordGameLiveState>({
    subMode: 'WORD_ANAGRAM_BLITZ',
    phase: 'lobby',
    roundNumber: 0,
    durationSec: WORD_GAME_SUB_MODES.WORD_ANAGRAM_BLITZ.durationSec,
    roundStartedAt: null,
    roundEndsAt: null,
    anagramPrompt: ANAGRAM_BLITZ_STARTER_ROUNDS[0],
    vowelPrompt: null,
    scores: {},
    roundRecap: null,
  });

  const [usedAnagramIds, setUsedAnagramIds] = useState<string[]>([]);
  const [usedVowelIds, setUsedVowelIds] = useState<string[]>([]);
  const [secondsLeft, setSecondsLeft] = useState<number>(60);
  const [clockOffsetMs, setClockOffsetMs] = useState<number>(0);
  const [wrongGuesses, setWrongGuesses] = useState<
    { userId: string; displayName: string; guess: string }[]
  >([]);
  const wrongGuessesRef = useRef<{ userId: string; displayName: string; guess: string }[]>([]);
  wrongGuessesRef.current = wrongGuesses;

  const channelRef = useRef<any>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const clockOffsetMsRef = useRef(0);
  const scoreBroadcastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingScoreBroadcastRef = useRef<WordGamePlayerScore | null>(null);
  const wrongGuessSentCountRef = useRef(0);

  const isRoundActive = state.phase === 'playing';

  useEffect(() => {
    onRoundActiveChange?.(isRoundActive);
  }, [isRoundActive, onRoundActiveChange]);

  useEffect(() => {
    return () => {
      if (scoreBroadcastTimerRef.current) {
        clearTimeout(scoreBroadcastTimerRef.current);
        scoreBroadcastTimerRef.current = null;
      }
      onRoundActiveChange?.(false);
    };
  }, [onRoundActiveChange]);

  useEffect(() => {
    wrongGuessSentCountRef.current = 0;
    pendingScoreBroadcastRef.current = null;
    if (scoreBroadcastTimerRef.current) {
      clearTimeout(scoreBroadcastTimerRef.current);
      scoreBroadcastTimerRef.current = null;
    }
  }, [state.roundNumber, state.subMode]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    if (isHost) {
      broadcastStateRef.current(stateRef.current);
      return;
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'word_game_request_sync',
      payload: { requesterId: currentUserId },
    });
  }, [currentUserId, isHost, resyncNonce]);

  const broadcastState = useCallback((next: WordGameLiveState) => {
    stateRef.current = next;
    setState(next);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'word_game_state',
      payload: { state: next, sentAtMs: Date.now() },
    });
  }, []);

  const broadcastStateRef = useRef(broadcastState);
  broadcastStateRef.current = broadcastState;

  // Subscribe to Realtime broadcast channel for this event's Word Games
  useEffect(() => {
    if (!eventId) return;
    const ch = supabase.channel(`word_game:${eventId}`, {
      config: { broadcast: { self: false } },
    });

    ch.on(
      'broadcast',
      { event: 'word_game_state' },
      ({
        payload,
      }: {
        payload:
          | WordGameLiveState
          | { state: WordGameLiveState; sentAtMs?: number };
      }) => {
        if (!payload) return;
        const incomingState =
          'state' in payload && payload.state ? payload.state : (payload as WordGameLiveState);
        if (!isHost && 'sentAtMs' in payload && typeof payload.sentAtMs === 'number') {
          const offset = payload.sentAtMs - Date.now();
          clockOffsetMsRef.current = offset;
          setClockOffsetMs(offset);
        }
        stateRef.current = incomingState;
        setState(incomingState);
      }
    )
      .on(
        'broadcast',
        { event: 'word_game_score' },
        ({ payload }: { payload: WordGamePlayerScore }) => {
          if (!payload?.userId) return;
          setState((prev) => {
            const nextScores = {
              ...prev.scores,
              [payload.userId]: payload,
            };
            const next = { ...prev, scores: nextScores };
            stateRef.current = next;
            return next;
          });
        }
      )
      .on('broadcast', { event: 'word_game_request_sync' }, () => {
        if (!isHost) return;
        broadcastStateRef.current(stateRef.current);
      })
      .on(
        'broadcast',
        { event: 'word_wrong_guess' },
        ({ payload }: { payload: { userId: string; displayName: string; guess: string } }) => {
          if (!isHost || !payload?.guess) return;
          setWrongGuesses((prev) => {
            if (prev.length >= 40) return prev;
            const next = [...prev, payload];
            wrongGuessesRef.current = next;
            return next;
          });
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'word_game_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [currentUserId, eventId, isHost]);

  // Synced countdown ticker (200ms interval keeps progressive vowel reveal smooth)
  useEffect(() => {
    if (state.phase !== 'playing' || !state.roundEndsAt) {
      setSecondsLeft(state.durationSec || 60);
      return;
    }
    const tick = () => {
      const syncedNow = isHost ? Date.now() : Date.now() + clockOffsetMsRef.current;
      const rem = Math.max(0, Math.ceil((state.roundEndsAt! - syncedNow) / 1000));
      setSecondsLeft(rem);
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [isHost, state.phase, state.roundEndsAt, state.durationSec]);

  // Host auto-completes round when timer reaches 0
  useEffect(() => {
    if (isHost && state.phase === 'playing' && state.roundEndsAt && secondsLeft <= 0) {
      if (scoreBroadcastTimerRef.current) {
        clearTimeout(scoreBroadcastTimerRef.current);
        scoreBroadcastTimerRef.current = null;
      }
      pendingScoreBroadcastRef.current = null;
      const nextBase: WordGameLiveState = {
        ...stateRef.current,
        phase: 'round_complete',
      };
      const recap = buildWordGameRecap(nextBase, wrongGuessesRef.current);
      broadcastState({
        ...nextBase,
        roundRecap: recap,
      });
    }
  }, [isHost, state.phase, state.roundEndsAt, secondsLeft, broadcastState]);

  const pickRandomRound = <T extends { id: string }>(
    list: T[],
    usedIds: string[],
    currentId?: string | null
  ): { chosen: T; nextUsedIds: string[] } => {
    const unused = list.filter((item) => !usedIds.includes(item.id) && item.id !== currentId);
    const pool =
      unused.length > 0
        ? unused
        : list.filter((item) => item.id !== currentId);
    const finalPool = pool.length > 0 ? pool : list;
    const chosen = finalPool[Math.floor(Math.random() * finalPool.length)];
    const nextUsedIds = unused.length > 0 ? [...usedIds, chosen.id] : [chosen.id];
    return { chosen, nextUsedIds };
  };

  const handleHostSelectSubMode = (subMode: WordGameSubModeId) => {
    if (!isHost || state.phase === 'playing') return;
    wrongGuessesRef.current = [];
    setWrongGuesses([]);
    const def = WORD_GAME_SUB_MODES[subMode];
    broadcastState({
      ...state,
      subMode,
      phase: 'lobby',
      durationSec: def.durationSec,
      roundStartedAt: null,
      roundEndsAt: null,
      anagramPrompt:
        subMode === 'WORD_ANAGRAM_BLITZ'
          ? pickRandomRound(ANAGRAM_BLITZ_STARTER_ROUNDS, usedAnagramIds).chosen
          : null,
      vowelPrompt:
        subMode === 'WORD_VOWEL_REVEAL'
          ? pickRandomRound(VOWEL_REVEAL_STARTER_ROUNDS, usedVowelIds).chosen
          : null,
      scores: {},
      roundRecap: null,
    });
  };

  const handleHostStartRound = (subModeOverride?: WordGameSubModeId) => {
    if (!isHost) return;
    wrongGuessesRef.current = [];
    setWrongGuesses([]);
    const targetSubMode = subModeOverride || state.subMode;
    const def = WORD_GAME_SUB_MODES[targetSubMode];
    const now = Date.now();
    const nextRoundNum = state.roundNumber + 1;

    let nextAnagram = null;
    let nextVowel = null;

    if (targetSubMode === 'WORD_ANAGRAM_BLITZ') {
      const { chosen, nextUsedIds } = pickRandomRound(
        ANAGRAM_BLITZ_STARTER_ROUNDS,
        usedAnagramIds,
        state.anagramPrompt?.id
      );
      nextAnagram = chosen;
      setUsedAnagramIds(nextUsedIds);
    } else {
      const { chosen, nextUsedIds } = pickRandomRound(
        VOWEL_REVEAL_STARTER_ROUNDS,
        usedVowelIds,
        state.vowelPrompt?.id
      );
      nextVowel = chosen;
      setUsedVowelIds(nextUsedIds);
    }

    broadcastState({
      subMode: targetSubMode,
      phase: 'playing',
      roundNumber: nextRoundNum,
      durationSec: def.durationSec,
      roundStartedAt: now,
      roundEndsAt: now + def.durationSec * 1000,
      anagramPrompt: nextAnagram,
      vowelPrompt: nextVowel,
      scores: {},
      roundRecap: null,
    });
  };

  const handleHostEndRound = () => {
    if (!isHost) return;
    if (scoreBroadcastTimerRef.current) {
      clearTimeout(scoreBroadcastTimerRef.current);
      scoreBroadcastTimerRef.current = null;
    }
    pendingScoreBroadcastRef.current = null;
    const nextBase: WordGameLiveState = {
      ...stateRef.current,
      phase: 'round_complete',
    };
    const recap = buildWordGameRecap(nextBase, wrongGuessesRef.current);
    broadcastState({
      ...nextBase,
      roundRecap: recap,
    });
  };

  const handleHostResetLobby = () => {
    if (!isHost) return;
    wrongGuessesRef.current = [];
    setWrongGuesses([]);
    const def = WORD_GAME_SUB_MODES[stateRef.current.subMode];
    broadcastState({
      ...stateRef.current,
      phase: 'lobby',
      durationSec: def.durationSec,
      roundStartedAt: null,
      roundEndsAt: null,
      scores: {},
      roundRecap: null,
    });
  };

  const handleAnagramWordFound = (word: string, points: number) => {
    if (!currentUserId) return;
    const curScores = stateRef.current.scores;
    const prevEntry = curScores[currentUserId] || {
      userId: currentUserId,
      displayName: currentDisplayName,
      score: 0,
      wordsFound: [],
    };
    const existingWords = prevEntry.wordsFound || [];
    if (existingWords.includes(word)) return;

    const updatedEntry: WordGamePlayerScore = {
      ...prevEntry,
      displayName: currentDisplayName,
      score: prevEntry.score + points,
      wordsFound: [...existingWords, word],
    };

    const nextState: WordGameLiveState = {
      ...stateRef.current,
      scores: {
        ...curScores,
        [currentUserId]: updatedEntry,
      },
    };
    stateRef.current = nextState;
    setState(nextState);

    pendingScoreBroadcastRef.current = updatedEntry;
    if (!scoreBroadcastTimerRef.current) {
      scoreBroadcastTimerRef.current = setTimeout(() => {
        scoreBroadcastTimerRef.current = null;
        const latest = pendingScoreBroadcastRef.current;
        if (latest) {
          pendingScoreBroadcastRef.current = null;
          channelRef.current?.send({
            type: 'broadcast',
            event: 'word_game_score',
            payload: latest,
          });
        }
      }, 1000);
    }
  };

  const handleVowelPhraseSolved = (points: number, elapsedMs: number) => {
    if (!currentUserId) return;
    const updatedEntry: WordGamePlayerScore = {
      userId: currentUserId,
      displayName: currentDisplayName,
      score: points,
      solvedAtMs: elapsedMs,
    };

    const nextState: WordGameLiveState = {
      ...stateRef.current,
      scores: {
        ...stateRef.current.scores,
        [currentUserId]: updatedEntry,
      },
    };
    stateRef.current = nextState;
    setState(nextState);

    channelRef.current?.send({
      type: 'broadcast',
      event: 'word_game_score',
      payload: updatedEntry,
    });
  };

  const handleWrongGuess = useCallback(
    (guess: string) => {
      if (!currentUserId || !guess.trim()) return;
      if (wrongGuessSentCountRef.current >= 3) return;
      wrongGuessSentCountRef.current += 1;
      const payload = {
        userId: currentUserId,
        displayName: currentDisplayName,
        guess: guess.trim().toUpperCase(),
      };
      if (isHost) {
        setWrongGuesses((prev) => {
          if (prev.length >= 40) return prev;
          const next = [...prev, payload];
          wrongGuessesRef.current = next;
          return next;
        });
        return;
      }
      channelRef.current?.send({
        type: 'broadcast',
        event: 'word_wrong_guess',
        payload,
      });
    },
    [currentDisplayName, currentUserId, isHost]
  );

  const sortedLeaderboard = useMemo(
    () => Object.values(state.scores).sort((a, b) => b.score - a.score),
    [state.scores]
  );

  const hostRecap = useMemo<HostRoundRecapData | null>(() => {
    if (!isHost || state.phase !== 'round_complete') return null;
    return state.roundRecap || buildWordGameRecap(state, wrongGuesses);
  }, [isHost, state, wrongGuesses]);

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

  if (!isHost) {
    return (
      <WordGamePlayerView
        state={state}
        currentUserId={currentUserId}
        secondsLeft={secondsLeft}
        clockOffsetMs={clockOffsetMs}
        onAnagramWordFound={handleAnagramWordFound}
        onVowelPhraseSolved={handleVowelPhraseSolved}
        onWrongGuess={handleWrongGuess}
      />
    );
  }

  const subModeDef = WORD_GAME_SUB_MODES[state.subMode];

  if (isHost && effectiveHostJoinsGame && state.phase === 'playing') {
    return (
      <View style={s.hostWrap}>
        <HostActiveRoundBar
          gameLabel={subModeDef.shortLabel}
          statusText={`Round ${state.roundNumber} • ${secondsLeft}s left`}
          onStopRound={handleHostEndRound}
        />

        <WordGamePlayerView
          state={state}
          currentUserId={currentUserId}
          secondsLeft={secondsLeft}
          clockOffsetMs={0}
          onAnagramWordFound={handleAnagramWordFound}
          onVowelPhraseSolved={handleVowelPhraseSolved}
          onWrongGuess={handleWrongGuess}
        />

        <View style={s.hostCard}>
          <View style={s.badgeRow}>
            <Trophy size={15} color={Colors.accent.copper} />
            <Text style={s.eyebrow}>LIVE WORD GAME SCOREBOARD</Text>
          </View>
          {sortedLeaderboard.length === 0 ? (
            <Text style={s.emptyText}>No player submissions yet...</Text>
          ) : (
            sortedLeaderboard.slice(0, 15).map((entry, idx) => (
              <View key={entry.userId} style={s.scoreRow}>
                <Text style={s.scoreRank}>#{idx + 1}</Text>
                <Text style={s.scoreName} numberOfLines={1}>
                  {entry.displayName}
                </Text>
                <Text style={s.scoreMeta}>
                  {entry.wordsFound
                    ? `${entry.wordsFound.length} words`
                    : entry.solvedAtMs
                    ? `${(entry.solvedAtMs / 1000).toFixed(1)}s`
                    : ''}
                </Text>
                <Text style={s.scorePts}>{entry.score} pts</Text>
              </View>
            ))
          )}
        </View>
      </View>
    );
  }

  const hostAnswerText =
    state.subMode === 'WORD_ANAGRAM_BLITZ'
      ? state.anagramPrompt?.bonusWord
      : state.vowelPrompt?.phrase;
  const hostScoreEntry = currentUserId ? state.scores[currentUserId] : undefined;

  return (
    <View style={s.hostWrap}>
      <View style={s.hostCard}>
        <View style={s.hostHeaderRow}>
          <View style={s.badgeRow}>
            <Zap size={16} color={Colors.accent.copper} />
            <Text style={s.eyebrow}>WORD GAMES DECK</Text>
          </View>
          {state.phase === 'playing' ? (
            <View style={[s.timerPill, secondsLeft <= 10 && s.timerPillUrgent]}>
              <Clock size={13} color="#FFF" />
              <Text style={s.timerText}>{secondsLeft}s</Text>
            </View>
          ) : null}
        </View>

        <Text style={s.hostTitle}>{subModeDef.name}</Text>
        <Text style={s.hostSub}>{subModeDef.tagline}</Text>

        {/* Sub-mode Picker */}
        <View style={s.subModeRow}>
          {WORD_GAME_SUB_MODE_LIST.map((id) => {
            const def = WORD_GAME_SUB_MODES[id];
            const active = state.subMode === id;
            return (
              <Pressable
                key={id}
                onPress={() => handleHostSelectSubMode(id)}
                disabled={state.phase === 'playing'}
                style={[
                  s.subModeChip,
                  active && s.subModeChipActive,
                  state.phase === 'playing' && !active && { opacity: 0.45 },
                ]}
              >
                <Text style={[s.subModeChipText, active && s.subModeChipTextActive]}>
                  {def.shortLabel} ({def.durationSec}s)
                </Text>
              </Pressable>
            );
          })}
        </View>

        <HostIntroBox
          gameTitle={subModeDef.name}
          readAloudScript={subModeDef.hostIntro.readAloudScript}
          howToPlay={subModeDef.hostIntro.howToPlay}
          defaultExpanded={false}
          isRoundActive={state.phase === 'playing'}
        />

        {/* Host Action Controls */}
        {state.phase === 'playing' ? (
          <HostActiveRoundBar
            gameLabel={subModeDef.shortLabel}
            statusText={`Round ${state.roundNumber} • ${secondsLeft}s left`}
            onStopRound={handleHostEndRound}
          />
        ) : null}

        {hostRecap ? <HostRoundRecapCard recap={hostRecap} /> : null}

        {state.phase === 'round_complete' && effectiveHostJoinsGame ? (
          <View style={s.hostAnswerWrap}>
            {hostAnswerText ? (
              <View style={s.hostAnswerBox}>
                <Text style={s.hostAnswerLabel}>
                  {state.subMode === 'WORD_ANAGRAM_BLITZ'
                    ? 'MASTER BONUS WORD'
                    : 'THE PHRASE WAS'}
                </Text>
                <Text style={s.hostAnswerValue}>{hostAnswerText}</Text>
              </View>
            ) : null}
            <View style={s.hostMyScoreRow}>
              <Text style={s.hostMyScoreLabel}>YOUR SCORE</Text>
              <Text style={s.hostMyScoreVal}>{hostScoreEntry?.score || 0} pts</Text>
            </View>
          </View>
        ) : null}

        {state.phase === 'lobby' ? (
          <TouchableOpacity
            style={s.primaryBtn}
            onPress={() => handleHostStartRound()}
          >
            <Play size={16} color="#FFF" />
            <Text style={s.primaryBtnText}>
              Launch {subModeDef.shortLabel} Round
            </Text>
          </TouchableOpacity>
        ) : state.phase === 'playing' ? (
          <View style={s.liveInfoBox}>
            <Text style={s.livePromptLabel}>
              {state.subMode === 'WORD_ANAGRAM_BLITZ'
                ? `LIVE WORD: ${state.anagramPrompt?.bonusWord || ''}`
                : `LIVE PHRASE: ${state.vowelPrompt?.phrase || ''}`}
            </Text>
          </View>
        ) : (
          <View style={s.completeActions}>
            <TouchableOpacity
              style={[s.primaryBtn, { flex: 1 }]}
              onPress={() => handleHostStartRound()}
            >
              <Play size={16} color="#FFF" />
              <Text style={s.primaryBtnText}>Next Round</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.resetBtn} onPress={handleHostResetLobby}>
              <RotateCcw size={15} color={Colors.text.primary} />
              <Text style={s.resetBtnText}>Reset to Lobby</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      {/* Live Room Scoreboard for Host */}
      {state.phase !== 'lobby' ? (
        <View style={s.hostCard}>
          <View style={s.badgeRow}>
            <Trophy size={15} color={Colors.accent.copper} />
            <Text style={s.eyebrow}>LIVE WORD GAME SCOREBOARD</Text>
          </View>
          {sortedLeaderboard.length === 0 ? (
            <Text style={s.emptyText}>No player submissions yet...</Text>
          ) : (
            sortedLeaderboard.slice(0, 15).map((entry, idx) => (
              <View key={entry.userId} style={s.scoreRow}>
                <Text style={s.scoreRank}>#{idx + 1}</Text>
                <Text style={s.scoreName} numberOfLines={1}>
                  {entry.displayName}
                </Text>
                <Text style={s.scoreMeta}>
                  {entry.wordsFound
                    ? `${entry.wordsFound.length} words`
                    : entry.solvedAtMs
                    ? `${(entry.solvedAtMs / 1000).toFixed(1)}s`
                    : ''}
                </Text>
                <Text style={s.scorePts}>{entry.score} pts</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  hostWrap: {
    gap: 12,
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
  hostTitle: {
    color: Colors.text.primary,
    fontSize: 20,
    fontWeight: '900',
  },
  hostSub: {
    color: Colors.text.secondary,
    fontSize: 15,
    lineHeight: 20,
  },
  subModeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  subModeChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  subModeChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  subModeChipText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  subModeChipTextActive: {
    color: '#FFFFFF',
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.full,
  },
  timerPillUrgent: {
    backgroundColor: Colors.accent.crimson,
  },
  timerText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  primaryBtn: {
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
  liveInfoBox: {
    gap: 10,
  },
  livePromptLabel: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
    backgroundColor: Colors.background.darkSteel,
    padding: 10,
    borderRadius: BorderRadius.md,
    textAlign: 'center',
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
  },
  completeActions: {
    flexDirection: 'row',
    gap: 8,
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
  emptyText: {
    color: Colors.text.muted,
    fontSize: 14,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  scoreRank: {
    color: Colors.text.copper,
    fontSize: 15,
    fontWeight: '900',
    width: 28,
  },
  scoreName: {
    flex: 1,
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  scoreMeta: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '600',
  },
  scorePts: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
  },
  hostAnswerWrap: {
    gap: 8,
  },
  hostAnswerBox: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    alignItems: 'center',
    gap: 4,
  },
  hostAnswerLabel: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  hostAnswerValue: {
    color: Colors.text.primary,
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 1,
  },
  hostMyScoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  hostMyScoreLabel: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  hostMyScoreVal: {
    color: Colors.accent.emerald,
    fontSize: 17,
    fontWeight: '900',
  },
});
