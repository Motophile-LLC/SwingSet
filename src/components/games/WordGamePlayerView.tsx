import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  CheckCircle2,
  Clock,
  Delete,
  RotateCcw,
  Shuffle,
  Sparkles,
  Trophy,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostRoundRecapCard } from '@/src/components/HostRoundRecapCard';
import { WORD_GAME_SUB_MODES } from '@/src/config/gameCategories';
import {
  buildProgressiveVowelDisplay,
  canBuildWordFromLetters,
  scoreAnagramWord,
} from '@/src/data/wordGamesBank';
import { WordGameLiveState } from '@/src/types/swingset';

const WRONG_GUESS_COOLDOWN_SEC = 3;

interface WordGamePlayerViewProps {
  state: WordGameLiveState;
  currentUserId: string | null;
  secondsLeft: number;
  clockOffsetMs?: number;
  onAnagramWordFound: (word: string, points: number) => void;
  onVowelPhraseSolved: (points: number, elapsedMs: number) => void;
  onWrongGuess?: (guess: string) => void;
}

export function WordGamePlayerView({
  state,
  currentUserId,
  secondsLeft,
  clockOffsetMs = 0,
  onAnagramWordFound,
  onVowelPhraseSolved,
  onWrongGuess,
}: WordGamePlayerViewProps) {
  const subModeDef = WORD_GAME_SUB_MODES[state.subMode];
  const myScoreEntry = currentUserId ? state.scores[currentUserId] : undefined;
  const myWordsFound = myScoreEntry?.wordsFound || [];
  const hasSolvedVowel = Boolean(myScoreEntry?.solvedAtMs);

  // Anagram Blitz local tile state
  const [tileOrder, setTileOrder] = useState<string[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [anagramFeedback, setAnagramFeedback] = useState<{
    text: string;
    tone: 'good' | 'warn';
  } | null>(null);

  // Vowel Reveal local input & wrong-guess cooldown state
  const [guessInput, setGuessInput] = useState('');
  const [cooldownUntilMs, setCooldownUntilMs] = useState<number>(0);
  const [cooldownLeftSec, setCooldownLeftSec] = useState<number>(0);
  const [vowelFeedback, setVowelFeedback] = useState<string | null>(null);

  // Reset local round inputs whenever a new round starts
  useEffect(() => {
    if (state.anagramPrompt?.shuffledLetters) {
      setTileOrder([...state.anagramPrompt.shuffledLetters]);
    } else {
      setTileOrder([]);
    }
    setSelectedIndices([]);
    setAnagramFeedback(null);
    setGuessInput('');
    setCooldownUntilMs(0);
    setCooldownLeftSec(0);
    setVowelFeedback(null);
  }, [state.roundNumber, state.subMode, state.anagramPrompt?.id, state.vowelPrompt?.id]);

  // Cooldown countdown ticker for wrong Vowel Reveal guesses
  useEffect(() => {
    if (!cooldownUntilMs || cooldownUntilMs <= Date.now()) {
      setCooldownLeftSec(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((cooldownUntilMs - Date.now()) / 1000));
      setCooldownLeftSec(rem);
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [cooldownUntilMs]);

  const isCooldownActive = cooldownLeftSec > 0;

  const currentAnagramWord = useMemo(
    () => selectedIndices.map((idx) => tileOrder[idx] || '').join(''),
    [selectedIndices, tileOrder]
  );

  const handleTapPoolTile = (idx: number) => {
    if (state.phase !== 'playing' || secondsLeft <= 0) return;
    if (selectedIndices.includes(idx)) return;
    setSelectedIndices((prev) => [...prev, idx]);
    setAnagramFeedback(null);
  };

  const handleRemoveTrayTile = (trayPos: number) => {
    if (state.phase !== 'playing' || secondsLeft <= 0) return;
    setSelectedIndices((prev) => prev.filter((_, i) => i !== trayPos));
  };

  const handleShufflePool = () => {
    if (state.phase !== 'playing') return;
    setSelectedIndices([]);
    setTileOrder((prev) => {
      const copy = [...prev];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      return copy;
    });
  };

  const handleSubmitAnagram = () => {
    if (state.phase !== 'playing' || !state.anagramPrompt || secondsLeft <= 0) return;
    const candidate = currentAnagramWord.trim().toUpperCase();
    if (candidate.length < 3) {
      setAnagramFeedback({ text: 'Words must be at least 3 letters.', tone: 'warn' });
      return;
    }
    if (myWordsFound.includes(candidate)) {
      setAnagramFeedback({ text: `Already found ${candidate}!`, tone: 'warn' });
      setSelectedIndices([]);
      return;
    }
    const isAllowed =
      canBuildWordFromLetters(candidate, state.anagramPrompt.shuffledLetters) &&
      (state.anagramPrompt.validWords.includes(candidate) ||
        candidate === state.anagramPrompt.bonusWord.toUpperCase());

    if (!isAllowed) {
      onWrongGuess?.(candidate);
      setAnagramFeedback({ text: `${candidate} is not in the word list.`, tone: 'warn' });
      setSelectedIndices([]);
      return;
    }

    const pts = scoreAnagramWord(candidate, state.anagramPrompt.bonusWord);
    onAnagramWordFound(candidate, pts);
    setAnagramFeedback({
      text:
        candidate === state.anagramPrompt.bonusWord.toUpperCase()
          ? `BONUS WORD! +${pts} pts (${candidate})`
          : `+${pts} pts • ${candidate}`,
      tone: 'good',
    });
    setSelectedIndices([]);
  };

  const handleSubmitVowelGuess = () => {
    if (
      state.phase !== 'playing' ||
      !state.vowelPrompt ||
      secondsLeft <= 0 ||
      isCooldownActive ||
      hasSolvedVowel
    ) {
      return;
    }
    const normalizedGuess = guessInput.trim().replace(/\s+/g, ' ').toUpperCase();
    if (!normalizedGuess) return;

    const target = state.vowelPrompt.phrase.trim().replace(/\s+/g, ' ').toUpperCase();
    if (normalizedGuess === target) {
      const elapsedMs = state.roundStartedAt
        ? Math.max(0, Date.now() + clockOffsetMs - state.roundStartedAt)
        : 0;
      const speedBonus = Math.round((secondsLeft / Math.max(1, state.durationSec)) * 150);
      const pts = 100 + speedBonus;
      onVowelPhraseSolved(pts, elapsedMs);
      setGuessInput('');
      setVowelFeedback(null);
    } else {
      onWrongGuess?.(normalizedGuess);
      setCooldownUntilMs(Date.now() + WRONG_GUESS_COOLDOWN_SEC * 1000);
      setVowelFeedback(
        `Not quite! ${WRONG_GUESS_COOLDOWN_SEC}s cooldown before your next guess.`
      );
    }
  };

  const sortedLeaderboard = useMemo(
    () => Object.values(state.scores).sort((a, b) => b.score - a.score),
    [state.scores]
  );

  // Lobby state
  if (state.phase === 'lobby') {
    return (
      <View style={s.card}>
        <View style={s.badgeRow}>
          <Zap size={16} color={Colors.accent.copper} />
          <Text style={s.eyebrow}>WORD GAMES • {subModeDef.name.toUpperCase()}</Text>
        </View>
        <Text style={s.title}>{subModeDef.name}</Text>
        <Text style={s.sub}>{subModeDef.tagline}</Text>
        <View style={s.rulesBox}>
          {subModeDef.hostIntro.howToPlay.map((step, i) => (
            <Text key={i} style={s.ruleStep}>
              {i + 1}. {step}
            </Text>
          ))}
        </View>
        <View style={s.waitingPill}>
          <Clock size={14} color={Colors.text.copper} />
          <Text style={s.waitingText}>Waiting for host to launch the round...</Text>
        </View>
      </View>
    );
  }

  // Round complete state
  if (state.phase === 'round_complete') {
    const answerText =
      state.subMode === 'WORD_ANAGRAM_BLITZ'
        ? state.anagramPrompt?.bonusWord
        : state.vowelPrompt?.phrase;

    return (
      <View style={s.card}>
        <View style={s.badgeRow}>
          <Trophy size={16} color={Colors.accent.copper} />
          <Text style={s.eyebrow}>ROUND {state.roundNumber} COMPLETE</Text>
        </View>
        {answerText ? (
          <View style={s.answerRevealBox}>
            <Text style={s.answerRevealLabel}>
              {state.subMode === 'WORD_ANAGRAM_BLITZ' ? 'MASTER BONUS WORD' : 'THE PHRASE WAS'}
            </Text>
            <Text style={s.answerRevealText}>{answerText}</Text>
          </View>
        ) : null}

        <View style={s.myScoreSummary}>
          <Text style={s.myScoreLabel}>YOUR SCORE</Text>
          <Text style={s.myScoreValue}>{myScoreEntry?.score || 0} pts</Text>
        </View>

        {state.roundRecap ? (
          <HostRoundRecapCard recap={state.roundRecap} audience="guest" />
        ) : null}

        <View style={s.leaderList}>
          <Text style={s.leaderHeader}>ROOM LEADERBOARD</Text>
          {sortedLeaderboard.length === 0 ? (
            <Text style={s.emptyLeader}>No points scored this round.</Text>
          ) : (
            sortedLeaderboard.slice(0, 15).map((entry, idx) => (
              <View key={entry.userId} style={s.leaderRow}>
                <Text style={s.leaderRank}>#{idx + 1}</Text>
                <Text style={s.leaderName} numberOfLines={1}>
                  {entry.displayName}
                </Text>
                <Text style={s.leaderScore}>{entry.score} pts</Text>
              </View>
            ))
          )}
        </View>
      </View>
    );
  }

  // Active Playing State
  const timerProgressPct =
    state.durationSec > 0
      ? Math.max(0, Math.min(100, (secondsLeft / state.durationSec) * 100))
      : 0;

  if (state.subMode === 'WORD_ANAGRAM_BLITZ' && state.anagramPrompt) {
    return (
      <View style={s.card}>
        <View style={s.timerHeader}>
          <View style={s.badgeRow}>
            <Sparkles size={15} color={Colors.accent.copper} />
            <Text style={s.eyebrow}>ANAGRAM BLITZ • ROUND {state.roundNumber}</Text>
          </View>
          <View style={[s.timerPill, secondsLeft <= 10 && s.timerPillUrgent]}>
            <Clock size={13} color="#FFF" />
            <Text style={s.timerText}>{secondsLeft}s</Text>
          </View>
        </View>

        <View style={s.progressTrack}>
          <View style={[s.progressFill, { width: `${timerProgressPct}%` }]} />
        </View>

        <Text style={s.hintText}>Hint: {state.anagramPrompt.hint}</Text>

        {/* Word Builder Tray */}
        <View style={s.trayBox}>
          {selectedIndices.length === 0 ? (
            <Text style={s.trayPlaceholder}>Tap letters below to build a word</Text>
          ) : (
            <View style={s.trayTilesRow}>
              {selectedIndices.map((poolIdx, trayPos) => (
                <Pressable
                  key={`${poolIdx}-${trayPos}`}
                  onPress={() => handleRemoveTrayTile(trayPos)}
                  style={s.trayTile}
                >
                  <Text style={s.trayTileText}>{tileOrder[poolIdx]}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {anagramFeedback ? (
          <Text
            style={[
              s.feedbackText,
              anagramFeedback.tone === 'good' ? s.feedbackGood : s.feedbackWarn,
            ]}
          >
            {anagramFeedback.text}
          </Text>
        ) : null}

        {/* Tappable Letter Tiles */}
        <View style={s.poolGrid}>
          {tileOrder.map((letter, idx) => {
            const used = selectedIndices.includes(idx);
            return (
              <Pressable
                key={`${idx}-${letter}`}
                onPress={() => handleTapPoolTile(idx)}
                disabled={used || secondsLeft <= 0}
                style={[s.poolTile, used && s.poolTileUsed]}
              >
                <Text style={[s.poolTileText, used && s.poolTileTextUsed]}>
                  {used ? '' : letter}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Action Controls */}
        <View style={s.actionRow}>
          <TouchableOpacity style={s.secondaryBtn} onPress={handleShufflePool}>
            <Shuffle size={15} color={Colors.text.primary} />
            <Text style={s.secondaryBtnText}>Shuffle</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.secondaryBtn, selectedIndices.length === 0 && { opacity: 0.45 }]}
            disabled={selectedIndices.length === 0}
            onPress={() => setSelectedIndices((prev) => prev.slice(0, -1))}
          >
            <Delete size={15} color={Colors.text.primary} />
            <Text style={s.secondaryBtnText}>Back</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={s.secondaryBtn}
            onPress={() => setSelectedIndices([])}
          >
            <RotateCcw size={15} color={Colors.text.primary} />
            <Text style={s.secondaryBtnText}>Clear</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[s.submitBtn, currentAnagramWord.length < 3 && s.submitBtnDisabled]}
            onPress={handleSubmitAnagram}
            disabled={currentAnagramWord.length < 3 || secondsLeft <= 0}
          >
            <Text style={s.submitBtnText}>Submit</Text>
          </TouchableOpacity>
        </View>

        {/* Found Words & Score */}
        <View style={s.foundBox}>
          <View style={s.foundHeader}>
            <Text style={s.foundTitle}>WORDS FOUND ({myWordsFound.length})</Text>
            <Text style={s.foundScore}>{myScoreEntry?.score || 0} pts</Text>
          </View>
          {myWordsFound.length === 0 ? (
            <Text style={s.foundEmpty}>No words submitted yet — race the clock!</Text>
          ) : (
            <View style={s.foundChips}>
              {myWordsFound.map((w) => (
                <View key={w} style={s.foundChip}>
                  <Text style={s.foundChipText}>{w}</Text>
                </View>
              ))}
            </View>
          )}
        </View>
      </View>
    );
  }

  // Vowel Reveal Playing State
  if (state.subMode === 'WORD_VOWEL_REVEAL' && state.vowelPrompt) {
    const durationMs = (state.durationSec || 30) * 1000;
    const elapsedMs = state.roundStartedAt
      ? Math.max(0, Date.now() + clockOffsetMs - state.roundStartedAt)
      : 0;
    const displayChars = buildProgressiveVowelDisplay(
      state.vowelPrompt.phrase,
      elapsedMs,
      durationMs
    );

    // Group characters by space-separated words so words don't wrap mid-word
    const wordGroups: { char: string; isVowel: boolean; revealed: boolean }[][] = [];
    let currentWord: { char: string; isVowel: boolean; revealed: boolean }[] = [];
    for (const item of displayChars) {
      if (item.char === ' ') {
        if (currentWord.length > 0) {
          wordGroups.push(currentWord);
          currentWord = [];
        }
      } else {
        currentWord.push(item);
      }
    }
    if (currentWord.length > 0) wordGroups.push(currentWord);

    return (
      <View style={s.card}>
        <View style={s.timerHeader}>
          <View style={s.badgeRow}>
            <Zap size={15} color={Colors.accent.copper} />
            <Text style={s.eyebrow}>VOWEL REVEAL • {state.vowelPrompt.category.toUpperCase()}</Text>
          </View>
          <View style={[s.timerPill, secondsLeft <= 8 && s.timerPillUrgent]}>
            <Clock size={13} color="#FFF" />
            <Text style={s.timerText}>{secondsLeft}s</Text>
          </View>
        </View>

        <View style={s.progressTrack}>
          <View style={[s.progressFill, { width: `${timerProgressPct}%` }]} />
        </View>

        <Text style={s.hintText}>Hint: {state.vowelPrompt.hint}</Text>

        {/* Progressive Vowel Skeleton */}
        <View style={s.phraseBoard}>
          {wordGroups.map((word, wIdx) => (
            <View key={wIdx} style={s.phraseWordRow}>
              {word.map((cell, cIdx) => (
                <View
                  key={cIdx}
                  style={[
                    s.charCell,
                    cell.isVowel && !cell.revealed && s.charCellHiddenVowel,
                    cell.isVowel && cell.revealed && s.charCellRevealedVowel,
                  ]}
                >
                  <Text
                    style={[
                      s.charCellText,
                      cell.isVowel && !cell.revealed && s.charCellTextHidden,
                      cell.isVowel && cell.revealed && s.charCellTextRevealed,
                    ]}
                  >
                    {cell.char}
                  </Text>
                </View>
              ))}
            </View>
          ))}
        </View>

        {hasSolvedVowel ? (
          <View style={s.solvedCard}>
            <CheckCircle2 size={22} color="#10B981" />
            <View style={{ flex: 1 }}>
              <Text style={s.solvedTitle}>Solved! +{myScoreEntry?.score || 0} pts</Text>
              <Text style={s.solvedSub}>
                Waiting for the remaining {secondsLeft}s on the room clock.
              </Text>
            </View>
          </View>
        ) : (
          <View style={s.guessBox}>
            <TextInput
              style={s.guessInput}
              value={guessInput}
              onChangeText={setGuessInput}
              placeholder={
                isCooldownActive
                  ? `Wait ${cooldownLeftSec}s to submit...`
                  : 'Type the full phrase...'
              }
              placeholderTextColor={Colors.text.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              editable={secondsLeft > 0}
              onSubmitEditing={handleSubmitVowelGuess}
              returnKeyType="send"
            />
            <TouchableOpacity
              style={[
                s.guessBtn,
                (isCooldownActive || !guessInput.trim() || secondsLeft <= 0) &&
                  s.submitBtnDisabled,
              ]}
              onPress={handleSubmitVowelGuess}
              disabled={isCooldownActive || !guessInput.trim() || secondsLeft <= 0}
            >
              <Text style={s.submitBtnText}>
                {isCooldownActive ? `Wait ${cooldownLeftSec}s` : 'Guess'}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {vowelFeedback && !hasSolvedVowel ? (
          <Text style={[s.feedbackText, s.feedbackWarn]}>{vowelFeedback}</Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={s.card}>
      <Text style={s.sub}>Loading round...</Text>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: 12,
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
  title: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
  },
  sub: {
    color: Colors.text.secondary,
    fontSize: 15,
    lineHeight: 21,
  },
  rulesBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 6,
  },
  ruleStep: {
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 20,
  },
  waitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 10,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(200, 109, 81, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  waitingText: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '700',
  },
  timerHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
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
  progressTrack: {
    height: 6,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: 999,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: Colors.accent.copper,
  },
  hintText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontStyle: 'italic',
  },
  trayBox: {
    minHeight: 58,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 8,
  },
  trayPlaceholder: {
    color: Colors.text.muted,
    fontSize: 15,
  },
  trayTilesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  trayTile: {
    width: 36,
    height: 40,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.accent.copper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trayTileText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
  },
  poolGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  poolTile: {
    width: 42,
    height: 46,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1.5,
    borderColor: Colors.border.brushedSteel,
    alignItems: 'center',
    justifyContent: 'center',
  },
  poolTileUsed: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderColor: Colors.border.steelGray,
    opacity: 0.35,
  },
  poolTileText: {
    color: Colors.text.primary,
    fontSize: 20,
    fontWeight: '900',
  },
  poolTileTextUsed: {
    color: 'transparent',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  secondaryBtnText: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  submitBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.accent.copper,
  },
  submitBtnDisabled: {
    opacity: 0.45,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  feedbackText: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  feedbackGood: {
    color: '#10B981',
  },
  feedbackWarn: {
    color: Colors.accent.crimson,
  },
  foundBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 8,
  },
  foundHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  foundTitle: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  foundScore: {
    color: Colors.text.copper,
    fontSize: 16,
    fontWeight: '900',
  },
  foundEmpty: {
    color: Colors.text.muted,
    fontSize: 14,
  },
  foundChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  foundChip: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  foundChipText: {
    color: '#10B981',
    fontSize: 13,
    fontWeight: '800',
  },
  phraseBoard: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 14,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 16,
  },
  phraseWordRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    gap: 4,
  },
  charCell: {
    minWidth: 22,
    height: 32,
    borderRadius: 6,
    backgroundColor: 'rgba(255,255,255,0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  charCellHiddenVowel: {
    backgroundColor: 'rgba(200, 109, 81, 0.16)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  charCellRevealedVowel: {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  charCellText: {
    color: Colors.text.primary,
    fontSize: 17,
    fontWeight: '900',
  },
  charCellTextHidden: {
    color: Colors.text.copper,
  },
  charCellTextRevealed: {
    color: '#10B981',
  },
  guessBox: {
    flexDirection: 'row',
    gap: 8,
  },
  guessInput: {
    flex: 1,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  guessInputDisabled: {
    opacity: 0.5,
  },
  guessBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  solvedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderWidth: 1,
    borderColor: '#10B981',
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  solvedTitle: {
    color: '#10B981',
    fontSize: 15,
    fontWeight: '900',
  },
  solvedSub: {
    color: Colors.text.secondary,
    fontSize: 14,
  },
  answerRevealBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 14,
    alignItems: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  answerRevealLabel: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1,
  },
  answerRevealText: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  myScoreSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  myScoreLabel: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  myScoreValue: {
    color: Colors.text.copper,
    fontSize: 18,
    fontWeight: '900',
  },
  leaderList: {
    gap: 6,
  },
  leaderHeader: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  emptyLeader: {
    color: Colors.text.muted,
    fontSize: 14,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  leaderRank: {
    color: Colors.text.copper,
    fontSize: 15,
    fontWeight: '900',
    width: 28,
  },
  leaderName: {
    flex: 1,
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
  },
  leaderScore: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
  },
});
