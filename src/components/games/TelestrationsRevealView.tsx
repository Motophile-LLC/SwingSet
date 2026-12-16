import React, { useEffect, useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as Haptics from 'expo-haptics';
import {
  Award,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  Palette,
  RotateCcw,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { NormalizedDrawingCanvas } from '@/src/components/games/NormalizedDrawingCanvas';
import { normalizeGuessComparison } from '@/src/data/telestrationsBank';
import {
  TelestrationsAwardType,
  TelestrationsChain,
  TelestrationsEntry,
  TelestrationsReaction,
  TelestrationsSession,
} from '@/src/types/swingset';

interface TelestrationsRevealViewProps {
  session: TelestrationsSession;
  chains: TelestrationsChain[];
  entries: TelestrationsEntry[];
  reactions: TelestrationsReaction[];
  currentUserId: string | null;
  isHost: boolean;
  onNavigateReveal: (chainIndex: number, stepIndex: number) => void;
  onCompleteReveal: () => void;
  onToggleReaction: (entryId: string, awardType: TelestrationsAwardType) => void;
  onToggleChainMatch: (chainId: string, matched: boolean) => void;
  onBackToLobby: () => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

const AWARD_META: {
  id: TelestrationsAwardType;
  label: string;
  shortLabel: string;
  accent: string;
}[] = [
  { id: 'best_drawing', label: 'Best Drawing', shortLabel: 'Best Art', accent: '#38BDF8' },
  { id: 'best_guess', label: 'Best Guess', shortLabel: 'Best Guess', accent: '#34D399' },
  { id: 'most_cursed', label: 'Most Cursed', shortLabel: 'Most Cursed', accent: '#F43F5E' },
];

export function TelestrationsRevealView({
  session,
  chains,
  entries,
  reactions,
  currentUserId,
  isHost,
  onNavigateReveal,
  onCompleteReveal,
  onToggleReaction,
  onToggleChainMatch,
  onBackToLobby,
  onRoundRecapChange,
}: TelestrationsRevealViewProps) {
  const [localReplayNonce, setLocalReplayNonce] = useState(0);
  const [selectedGalleryChainIdx, setSelectedGalleryChainIdx] = useState(0);

  const sortedChains = useMemo(
    () => [...chains].sort((a, b) => a.chain_index - b.chain_index),
    [chains]
  );

  const rosterNameMap = useMemo(() => {
    const map = new Map<string, string>();
    (session.player_roster || []).forEach((p) => {
      map.set(p.userId, p.displayName);
    });
    return map;
  }, [session.player_roster]);

  const getPlayerName = (userId: string) =>
    rosterNameMap.get(userId) || 'Player';

  const getChainEntries = (chainId: string) =>
    entries
      .filter((e) => e.chain_id === chainId)
      .sort((a, b) => a.step_number - b.step_number);

  const getFinalGuessText = (chain: TelestrationsChain) => {
    const list = getChainEntries(chain.id);
    const lastGuess = [...list]
      .reverse()
      .find((e) => e.entry_type === 'guess' && e.guess_text);
    return lastGuess?.guess_text || '(No final guess)';
  };

  const getLastDrawingEntry = (chain: TelestrationsChain) => {
    const list = getChainEntries(chain.id);
    return [...list].reverse().find((e) => e.entry_type === 'draw') || null;
  };

  const isChainMatched = (chain: TelestrationsChain) => {
    const explicit = session.chain_matches?.[chain.id];
    if (typeof explicit === 'boolean') return explicit;
    return normalizeGuessComparison(
      chain.seed_prompt,
      getFinalGuessText(chain)
    );
  };

  const handleVotePress = (
    entryId: string,
    awardType: TelestrationsAwardType
  ) => {
    try {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch {
      // Safe no-op without haptics
    }
    onToggleReaction(entryId, awardType);
  };

  // Compute award winners and competitive scores for Completed screen
  const awardSummary = useMemo(() => {
    const countsByEntryAndAward = new Map<string, number>();
    reactions.forEach((r) => {
      const key = `${r.award_type}:${r.entry_id}`;
      countsByEntryAndAward.set(key, (countsByEntryAndAward.get(key) || 0) + 1);
    });

    return AWARD_META.map((meta) => {
      let topCount = 0;
      let winningEntries: TelestrationsEntry[] = [];
      entries.forEach((entry) => {
        if (meta.id === 'best_drawing' && entry.entry_type !== 'draw') return;
        if (meta.id === 'best_guess' && entry.entry_type !== 'guess') return;
        const count =
          countsByEntryAndAward.get(`${meta.id}:${entry.id}`) || 0;
        if (count > topCount) {
          topCount = count;
          winningEntries = [entry];
        } else if (count > 0 && count === topCount) {
          winningEntries.push(entry);
        }
      });

      return {
        meta,
        topCount,
        primaryEntry: winningEntries[0] || null,
        winningEntries,
      };
    });
  }, [entries, reactions]);

  const competitiveLeaderboard = useMemo(() => {
    if (session.scoring_mode !== 'competitive') return [];
    const scores = new Map<string, { userId: string; displayName: string; points: number; reasons: string[] }>();
    (session.player_roster || []).forEach((p) => {
      scores.set(p.userId, {
        userId: p.userId,
        displayName: p.displayName,
        points: 0,
        reasons: [],
      });
    });

    sortedChains.forEach((chain) => {
      if (isChainMatched(chain)) {
        const cur = scores.get(chain.owner_user_id) || {
          userId: chain.owner_user_id,
          displayName: getPlayerName(chain.owner_user_id),
          points: 0,
          reasons: [],
        };
        cur.points += 1;
        cur.reasons.push('Prompt Match');
        scores.set(chain.owner_user_id, cur);
      }
    });

    awardSummary.forEach(({ meta, topCount, winningEntries }) => {
      if (topCount <= 0) return;
      winningEntries.forEach((entry) => {
        const cur = scores.get(entry.author_user_id) || {
          userId: entry.author_user_id,
          displayName: getPlayerName(entry.author_user_id),
          points: 0,
          reasons: [],
        };
        cur.points += 1;
        cur.reasons.push(meta.shortLabel);
        scores.set(entry.author_user_id, cur);
      });
    });

    return Array.from(scores.values()).sort((a, b) => b.points - a.points);
  }, [awardSummary, entries, session.scoring_mode, session.player_roster, session.chain_matches, sortedChains]);

  const hostRecap = useMemo<HostRoundRecapData | null>(() => {
    if (session.status !== 'completed') return null;

    const highlights: HostRecapHighlight[] = [];
    const matchedCount = sortedChains.filter((c) => isChainMatched(c)).length;

    const derailedChains = sortedChains
      .filter((c) => !isChainMatched(c))
      .map((c) => ({
        chain: c,
        finalGuess: getFinalGuessText(c),
        ownerName: getPlayerName(c.owner_user_id),
      }));

    if (derailedChains.length > 0) {
      const wildest = [...derailedChains].sort(
        (a, b) => b.finalGuess.length - a.finalGuess.length
      )[0];
      highlights.push({
        label: 'Wildest Telephone Drift',
        headline: `${wildest.ownerName}'s book: "${wildest.chain.seed_prompt}" → "${wildest.finalGuess}"`,
        detail: `${matchedCount} of ${sortedChains.length} books stayed on target`,
        accent: 'crimson',
      });
    } else if (sortedChains.length > 0) {
      highlights.push({
        label: 'Telepathic Room!',
        headline: `All ${sortedChains.length} of ${sortedChains.length} sketchbooks matched their prompt!`,
        accent: 'emerald',
      });
    }

    const topWinner = competitiveLeaderboard[0];
    if (session.scoring_mode === 'competitive' && topWinner && topWinner.points > 0) {
      highlights.push({
        label: 'Top Scorer',
        headline: `${topWinner.displayName} — ${topWinner.points} pt${topWinner.points === 1 ? '' : 's'}`,
        detail: topWinner.reasons.length > 0 ? topWinner.reasons.join(' • ') : undefined,
        accent: 'gold',
      });
    }

    const votedAwards = awardSummary.filter((a) => a.topCount > 0 && a.primaryEntry);
    if (votedAwards.length > 0) {
      const topAward = [...votedAwards].sort((a, b) => b.topCount - a.topCount)[0];
      const winners = Array.from(
        new Set(topAward.winningEntries.map((e) => getPlayerName(e.author_user_id)))
      ).join(' & ');
      highlights.push({
        label: `Crowd Favorite (${topAward.meta.label})`,
        headline: `${winners} (${topAward.topCount} vote${topAward.topCount === 1 ? '' : 's'})`,
        detail:
          topAward.primaryEntry?.entry_type === 'guess' && topAward.primaryEntry.guess_text
            ? `Winning guess: "${topAward.primaryEntry.guess_text}"`
            : 'Voted best piece on the canvas!',
        accent: 'copper',
      });
    }

    const micOpener =
      derailedChains.length > 0
        ? `"That Telestrations round went completely off the rails — ${derailedChains[0].ownerName}'s book started as '${derailedChains[0].chain.seed_prompt}' and turned into '${derailedChains[0].finalGuess}'!"`
        : `"Telestrations wrap-up! ${matchedCount} out of ${sortedChains.length} sketchbooks survived the telephone chain!"`;

    return {
      gameTitle: 'Telestrations',
      roundLabel: `${sortedChains.length} Sketchbook${sortedChains.length === 1 ? '' : 's'}`,
      micOpener,
      highlights,
    };
  }, [awardSummary, competitiveLeaderboard, session.scoring_mode, session.status, sortedChains]);

  useEffect(() => {
    if (!isHost) return;
    onRoundRecapChange?.(session.status === 'completed' ? hostRecap : null);
  }, [hostRecap, isHost, onRoundRecapChange, session.status]);

  useEffect(() => {
    if (!isHost) return;
    return () => {
      onRoundRecapChange?.(null);
    };
  }, [isHost, onRoundRecapChange]);

  // ==========================================
  // COMPLETED STATE: AWARDS PODIUM + GALLERY
  // ==========================================
  if (session.status === 'completed') {
    const safeGalleryIdx = Math.max(
      0,
      Math.min(sortedChains.length - 1, selectedGalleryChainIdx)
    );
    const activeGalleryChain = sortedChains[safeGalleryIdx] || null;
    const galleryEntries = activeGalleryChain
      ? getChainEntries(activeGalleryChain.id)
      : [];

    return (
      <View style={s.wrap}>
        {hostRecap ? (
          <HostRoundRecapCard
            recap={hostRecap}
            audience={isHost ? 'host' : 'guest'}
          />
        ) : null}

        {/* Awards Podium */}
        <View style={s.card}>
          <View style={s.badgeRow}>
            <Trophy size={16} color="#FBBF24" />
            <Text style={s.eyebrow}>ROOM AWARDS PODIUM</Text>
          </View>
          <Text style={s.title}>Telestrations Wrap-Up</Text>

          <View style={s.awardsStack}>
            {awardSummary.map(({ meta, topCount, winningEntries, primaryEntry }) => (
              <View
                key={meta.id}
                style={[s.awardCard, { borderColor: meta.accent }]}
              >
                <View style={s.awardHeader}>
                  <View style={s.badgeRow}>
                    <Crown size={14} color={meta.accent} />
                    <Text style={[s.awardTitle, { color: meta.accent }]}>
                      {meta.label.toUpperCase()}
                    </Text>
                  </View>
                  <Text style={s.awardVotes}>
                    {topCount > 0 ? `${topCount} vote${topCount === 1 ? '' : 's'}` : 'No votes'}
                  </Text>
                </View>

                {primaryEntry && topCount > 0 ? (
                  <View style={s.awardBody}>
                    <Text style={s.awardWinnerName}>
                      By{' '}
                      {Array.from(
                        new Set(
                          winningEntries.map((e) => getPlayerName(e.author_user_id))
                        )
                      ).join(' & ')}
                    </Text>
                    {primaryEntry.entry_type === 'draw' ? (
                      <NormalizedDrawingCanvas
                        strokes={primaryEntry.drawing_data || []}
                        editable={false}
                        style={s.miniAwardCanvas}
                      />
                    ) : (
                      <View style={s.quoteChip}>
                        <Text style={s.quoteChipText}>
                          “{primaryEntry.guess_text || '(Time Expired)'}”
                        </Text>
                      </View>
                    )}
                  </View>
                ) : (
                  <Text style={s.noVotesText}>
                    Tap reaction pills during the reveal to crown a winner!
                  </Text>
                )}
              </View>
            ))}
          </View>
        </View>

        {/* Competitive Scoreboard */}
        {session.scoring_mode === 'competitive' &&
        competitiveLeaderboard.length > 0 ? (
          <View style={s.card}>
            <View style={s.badgeRow}>
              <Award size={16} color={Colors.accent.emerald} />
              <Text style={s.eyebrow}>COMPETITIVE SCOREBOARD</Text>
            </View>
            {competitiveLeaderboard.map((row, idx) => (
              <View key={row.userId} style={s.leaderRow}>
                <Text style={s.leaderRank}>#{idx + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={s.leaderName}>{row.displayName}</Text>
                  {row.reasons.length > 0 ? (
                    <Text style={s.leaderReasons} numberOfLines={1}>
                      {row.reasons.join(' • ')}
                    </Text>
                  ) : null}
                </View>
                <Text style={s.leaderPts}>{row.points} pt{row.points === 1 ? '' : 's'}</Text>
              </View>
            ))}
          </View>
        ) : null}

        {/* Browse All Sketchbooks Comic Strip */}
        {sortedChains.length > 0 && activeGalleryChain ? (
          <View style={s.card}>
            <View style={s.badgeRow}>
              <BookOpen size={16} color={Colors.accent.copper} />
              <Text style={s.eyebrow}>BROWSE ALL SKETCHBOOKS</Text>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.tabStrip}
            >
              {sortedChains.map((ch, idx) => {
                const active = idx === safeGalleryIdx;
                return (
                  <Pressable
                    key={ch.id}
                    style={[s.bookTab, active && s.bookTabActive]}
                    onPress={() => setSelectedGalleryChainIdx(idx)}
                  >
                    <Text
                      style={[s.bookTabText, active && s.bookTabTextActive]}
                    >
                      {idx + 1}. {getPlayerName(ch.owner_user_id)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <View style={s.comicSeedCard}>
              <Text style={s.comicEyebrow}>
                {getPlayerName(activeGalleryChain.owner_user_id).toUpperCase()}’S
                ORIGINAL PROMPT
              </Text>
              <Text style={s.comicSeedText}>
                {activeGalleryChain.seed_prompt}
              </Text>
            </View>

            <View style={s.comicList}>
              {galleryEntries.map((entry) => (
                <View key={entry.id} style={s.comicStepCard}>
                  <Text style={s.comicStepLabel}>
                    STEP {entry.step_number} •{' '}
                    {entry.entry_type === 'draw' ? 'DRAWN BY' : 'GUESSED BY'}{' '}
                    {getPlayerName(entry.author_user_id).toUpperCase()}
                  </Text>
                  {entry.entry_type === 'draw' ? (
                    <NormalizedDrawingCanvas
                      strokes={entry.drawing_data || []}
                      editable={false}
                    />
                  ) : (
                    <View style={s.guessDisplayBox}>
                      <Text style={s.guessDisplayText}>
                        “{entry.guess_text || '(Time Expired)'}”
                      </Text>
                    </View>
                  )}
                </View>
              ))}
            </View>

            <View style={s.comparisonCard}>
              <View style={s.comparisonCol}>
                <Text style={s.comparisonLabel}>STARTED AS</Text>
                <Text style={s.comparisonText}>
                  {activeGalleryChain.seed_prompt}
                </Text>
              </View>
              <View style={s.comparisonDivider} />
              <View style={s.comparisonCol}>
                <Text style={s.comparisonLabel}>ENDED AS</Text>
                <Text style={s.comparisonText}>
                  {getFinalGuessText(activeGalleryChain)}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {isHost ? (
          <TouchableOpacity style={s.primaryBtn} onPress={onBackToLobby}>
            <RotateCcw size={16} color="#FFFFFF" />
            <Text style={s.primaryBtnText}>Play Again (Back to Lobby)</Text>
          </TouchableOpacity>
        ) : (
          <View style={s.syncBanner}>
            <Sparkles size={14} color={Colors.text.copper} />
            <Text style={s.syncBannerText}>
              Waiting for host to start a new game of Telestrations...
            </Text>
          </View>
        )}
      </View>
    );
  }

  // ==========================================
  // REVEAL STATE: HOST-PACED SYNCHRONIZED SHOWCASE
  // ==========================================
  if (sortedChains.length === 0) {
    return (
      <View style={s.card}>
        <Text style={s.title}>Preparing Reveal...</Text>
      </View>
    );
  }

  const activeChainIdx = Math.max(
    0,
    Math.min(sortedChains.length - 1, session.reveal_chain_index || 0)
  );
  const activeChain = sortedChains[activeChainIdx];
  const maxStepPage = Math.max(1, session.total_steps) + 1;
  const activeStepIdx = Math.max(
    0,
    Math.min(maxStepPage, session.reveal_step_index || 0)
  );

  const ownerName = getPlayerName(activeChain.owner_user_id);
  const activeEntry =
    activeStepIdx >= 1 && activeStepIdx <= session.total_steps
      ? entries.find(
          (e) =>
            e.chain_id === activeChain.id && e.step_number === activeStepIdx
        ) || null
      : null;

  const isFirstPageOverall = activeChainIdx === 0 && activeStepIdx === 0;
  const isLastPageOverall =
    activeChainIdx === sortedChains.length - 1 && activeStepIdx === maxStepPage;

  const handlePrevPage = () => {
    if (isFirstPageOverall) return;
    if (activeStepIdx > 0) {
      onNavigateReveal(activeChainIdx, activeStepIdx - 1);
    } else if (activeChainIdx > 0) {
      onNavigateReveal(activeChainIdx - 1, maxStepPage);
    }
  };

  const handleNextPage = () => {
    if (isLastPageOverall) {
      onCompleteReveal();
      return;
    }
    if (activeStepIdx < maxStepPage) {
      onNavigateReveal(activeChainIdx, activeStepIdx + 1);
    } else if (activeChainIdx < sortedChains.length - 1) {
      onNavigateReveal(activeChainIdx + 1, 0);
    }
  };

  const renderReactionBar = (entry: TelestrationsEntry) => {
    const relevantAwards: TelestrationsAwardType[] =
      entry.entry_type === 'draw'
        ? ['best_drawing', 'most_cursed']
        : ['best_guess', 'most_cursed'];

    return (
      <View style={s.reactionSection}>
        <Text style={s.reactionPrompt}>TAP TO VOTE ON THIS PAGE:</Text>
        <View style={s.reactionRow}>
          {relevantAwards.map((awardId) => {
            const meta = AWARD_META.find((m) => m.id === awardId)!;
            const entryReactions = reactions.filter(
              (r) => r.entry_id === entry.id && r.award_type === awardId
            );
            const count = entryReactions.length;
            const iVoted = Boolean(
              currentUserId &&
                entryReactions.some((r) => r.voter_user_id === currentUserId)
            );
            return (
              <TouchableOpacity
                key={awardId}
                style={[
                  s.reactionPill,
                  iVoted && {
                    backgroundColor: meta.accent,
                    borderColor: meta.accent,
                  },
                ]}
                onPress={() => handleVotePress(entry.id, awardId)}
                activeOpacity={0.8}
              >
                {awardId === 'most_cursed' ? (
                  <Flame size={14} color={iVoted ? '#FFFFFF' : meta.accent} />
                ) : awardId === 'best_drawing' ? (
                  <Palette size={14} color={iVoted ? '#FFFFFF' : meta.accent} />
                ) : (
                  <Sparkles size={14} color={iVoted ? '#FFFFFF' : meta.accent} />
                )}
                <Text
                  style={[s.reactionText, iVoted && { color: '#FFFFFF' }]}
                >
                  {meta.label}
                  {count > 0 ? ` (${count})` : ''}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  const lastDrawing = getLastDrawingEntry(activeChain);
  const finalGuess = getFinalGuessText(activeChain);
  const chainMatched = isChainMatched(activeChain);

  return (
    <View style={s.wrap}>
      <View style={s.card}>
        {/* Header & Step Dots */}
        <View style={s.revealHeader}>
          <View style={{ flex: 1 }}>
            <Text style={s.eyebrow}>
              BOOK {activeChainIdx + 1} OF {sortedChains.length} • LIVE REVEAL
            </Text>
            <Text style={s.title}>{ownerName}’s Sketchbook</Text>
          </View>
          <View style={s.pageCountPill}>
            <Text style={s.pageCountText}>
              {activeStepIdx + 1}/{maxStepPage + 1}
            </Text>
          </View>
        </View>

        <View style={s.dotsRow}>
          {Array.from({ length: maxStepPage + 1 }).map((_, idx) => (
            <View
              key={idx}
              style={[
                s.dot,
                idx === activeStepIdx && s.dotActive,
                idx < activeStepIdx && s.dotDone,
              ]}
            />
          ))}
        </View>

        {/* Page Body */}
        {activeStepIdx === 0 ? (
          <View style={s.seedHeroCard}>
            <Text style={s.seedHeroEyebrow}>STARTED WITH SECRET PROMPT</Text>
            <Text style={s.seedHeroText}>{activeChain.seed_prompt}</Text>
            <Text style={s.attributionText}>
              Sketchbook Owner: {ownerName}
            </Text>
          </View>
        ) : activeStepIdx <= session.total_steps && activeEntry ? (
          <View style={s.entryShowcase}>
            <View style={s.attributionBanner}>
              <Text style={s.attributionBannerText}>
                STEP {activeEntry.step_number} •{' '}
                {activeEntry.entry_type === 'draw'
                  ? `DRAWN BY ${getPlayerName(activeEntry.author_user_id).toUpperCase()}`
                  : `GUESSED BY ${getPlayerName(activeEntry.author_user_id).toUpperCase()}`}
              </Text>
              {activeEntry.entry_type === 'draw' ? (
                <TouchableOpacity
                  style={s.replayChip}
                  onPress={() => setLocalReplayNonce((n) => n + 1)}
                >
                  <RotateCcw size={12} color={Colors.text.primary} />
                  <Text style={s.replayChipText}>Replay</Text>
                </TouchableOpacity>
              ) : null}
            </View>

            {activeEntry.entry_type === 'draw' ? (
              <NormalizedDrawingCanvas
                strokes={activeEntry.drawing_data || []}
                editable={false}
                animatedReplay={true}
                replayKey={`${activeEntry.id}-${localReplayNonce}`}
              />
            ) : (
              <View style={s.guessShowcaseCard}>
                <Text style={s.guessShowcaseQuote}>
                  “{activeEntry.guess_text || '(Time Expired)'}”
                </Text>
              </View>
            )}

            {renderReactionBar(activeEntry)}
          </View>
        ) : activeStepIdx === maxStepPage ? (
          <View style={s.finaleWrap}>
            <Text style={s.finaleHeading}>HOW IT STARTED VS. HOW IT ENDED</Text>

            <View style={s.comparisonCard}>
              <View style={s.comparisonCol}>
                <Text style={s.comparisonLabel}>STARTED AS</Text>
                <Text style={s.comparisonText}>{activeChain.seed_prompt}</Text>
              </View>
              <View style={s.comparisonDivider} />
              <View style={s.comparisonCol}>
                <Text style={s.comparisonLabel}>ENDED AS</Text>
                <Text style={s.comparisonText}>{finalGuess}</Text>
              </View>
            </View>

            {lastDrawing ? (
              <View style={s.finaleThumbWrap}>
                <Text style={s.finaleThumbLabel}>
                  FINAL SKETCH BY {getPlayerName(lastDrawing.author_user_id).toUpperCase()}
                </Text>
                <NormalizedDrawingCanvas
                  strokes={lastDrawing.drawing_data || []}
                  editable={false}
                  style={s.finaleThumbCanvas}
                />
              </View>
            ) : null}

            {session.scoring_mode === 'competitive' ? (
              <View style={s.competitiveMatchBox}>
                <View
                  style={[
                    s.matchBadge,
                    chainMatched ? s.matchBadgeYes : s.matchBadgeNo,
                  ]}
                >
                  {chainMatched ? (
                    <Check size={15} color="#06281E" />
                  ) : (
                    <X size={15} color="#FFFFFF" />
                  )}
                  <Text
                    style={[
                      s.matchBadgeText,
                      chainMatched ? { color: '#06281E' } : { color: '#FFFFFF' },
                    ]}
                  >
                    {chainMatched
                      ? `Match! (+1 pt to ${ownerName})`
                      : 'Totally Derailed! (0 match pts)'}
                  </Text>
                </View>

                {isHost ? (
                  <View style={s.matchToggleRow}>
                    <TouchableOpacity
                      style={[
                        s.matchToggleBtn,
                        chainMatched && s.matchToggleBtnActiveYes,
                      ]}
                      onPress={() => onToggleChainMatch(activeChain.id, true)}
                    >
                      <Check size={14} color="#FFFFFF" />
                      <Text style={s.matchToggleText}>Mark Match (+1)</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[
                        s.matchToggleBtn,
                        !chainMatched && s.matchToggleBtnActiveNo,
                      ]}
                      onPress={() => onToggleChainMatch(activeChain.id, false)}
                    >
                      <X size={14} color="#FFFFFF" />
                      <Text style={s.matchToggleText}>Derailed (0)</Text>
                    </TouchableOpacity>
                  </View>
                ) : null}
              </View>
            ) : null}
          </View>
        ) : (
          <View style={s.guessShowcaseCard}>
            <Text style={s.attributionText}>Loading page...</Text>
          </View>
        )}

        {/* Host Pacing Footer OR Attendee Sync Notice */}
        {isHost ? (
          <View style={s.hostControlsWrap}>
            <View style={s.hostNavRow}>
              <TouchableOpacity
                style={[s.navBtn, isFirstPageOverall && s.btnDisabled]}
                disabled={isFirstPageOverall}
                onPress={handlePrevPage}
              >
                <ChevronLeft size={18} color={Colors.text.primary} />
                <Text style={s.navBtnText}>Prev</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[s.navBtn, s.navBtnPrimary]}
                onPress={handleNextPage}
              >
                <Text style={s.navBtnPrimaryText}>
                  {isLastPageOverall
                    ? 'Show Awards & Gallery'
                    : activeStepIdx === maxStepPage
                    ? 'Next Book'
                    : 'Next Page'}
                </Text>
                <ChevronRight size={18} color="#FFFFFF" />
              </TouchableOpacity>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={s.tabStrip}
            >
              {sortedChains.map((ch, idx) => {
                const active = idx === activeChainIdx;
                return (
                  <Pressable
                    key={ch.id}
                    style={[s.bookTab, active && s.bookTabActive]}
                    onPress={() => onNavigateReveal(idx, 0)}
                  >
                    <Text
                      style={[s.bookTabText, active && s.bookTabTextActive]}
                    >
                      {idx + 1}. {getPlayerName(ch.owner_user_id)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : (
          <View style={s.syncBanner}>
            <Sparkles size={14} color={Colors.text.copper} />
            <Text style={s.syncBannerText}>
              Synced with Host • Watch & vote live on your phone!
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 12,
  },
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
    letterSpacing: 0.7,
  },
  title: {
    color: Colors.text.primary,
    fontSize: 20,
    fontWeight: '900',
  },
  revealHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  pageCountPill: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  pageCountText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 6,
  },
  dot: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border.steelGray,
  },
  dotDone: {
    backgroundColor: 'rgba(90, 107, 255, 0.45)',
  },
  dotActive: {
    backgroundColor: Colors.accent.copper,
  },
  seedHeroCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 10,
  },
  seedHeroEyebrow: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  seedHeroText: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 28,
  },
  attributionText: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
  entryShowcase: {
    gap: 10,
  },
  attributionBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  attributionBannerText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
    letterSpacing: 0.4,
    flex: 1,
  },
  replayChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  replayChipText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  guessShowcaseCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.xl,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 150,
  },
  guessShowcaseQuote: {
    color: Colors.text.primary,
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    lineHeight: 30,
  },
  reactionSection: {
    gap: 8,
    marginTop: 2,
  },
  reactionPrompt: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  reactionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  reactionPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  reactionText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  finaleWrap: {
    gap: 12,
  },
  finaleHeading: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  comparisonCard: {
    flexDirection: 'row',
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 14,
    gap: 12,
  },
  comparisonCol: {
    flex: 1,
    gap: 4,
  },
  comparisonDivider: {
    width: 1,
    backgroundColor: Colors.border.steelGray,
  },
  comparisonLabel: {
    color: Colors.text.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  comparisonText: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
    lineHeight: 20,
  },
  finaleThumbWrap: {
    gap: 6,
    alignItems: 'center',
  },
  finaleThumbLabel: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  finaleThumbCanvas: {
    width: '68%',
    alignSelf: 'center',
  },
  competitiveMatchBox: {
    gap: 8,
  },
  matchBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  matchBadgeYes: {
    backgroundColor: Colors.accent.emerald,
  },
  matchBadgeNo: {
    backgroundColor: Colors.accent.crimson,
  },
  matchBadgeText: {
    fontSize: 15,
    fontWeight: '900',
  },
  matchToggleRow: {
    flexDirection: 'row',
    gap: 8,
  },
  matchToggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  matchToggleBtnActiveYes: {
    backgroundColor: '#059669',
    borderColor: '#34D399',
  },
  matchToggleBtnActiveNo: {
    backgroundColor: '#BE123C',
    borderColor: Colors.accent.crimson,
  },
  matchToggleText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  hostControlsWrap: {
    gap: 10,
    paddingTop: 4,
    borderTopWidth: 1,
    borderTopColor: Colors.border.steelGray,
  },
  hostNavRow: {
    flexDirection: 'row',
    gap: 10,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  navBtnPrimary: {
    flex: 1,
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  navBtnText: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '800',
  },
  navBtnPrimaryText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
  },
  btnDisabled: {
    opacity: 0.4,
  },
  tabStrip: {
    gap: 8,
  },
  bookTab: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  bookTabActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  bookTabText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  bookTabTextActive: {
    color: '#FFFFFF',
  },
  syncBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
    paddingHorizontal: 12,
  },
  syncBannerText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  awardsStack: {
    gap: 10,
  },
  awardCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 8,
  },
  awardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  awardTitle: {
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  awardVotes: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  awardBody: {
    gap: 8,
  },
  awardWinnerName: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  miniAwardCanvas: {
    width: '62%',
    alignSelf: 'center',
  },
  quoteChip: {
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    padding: 12,
    alignItems: 'center',
  },
  quoteChipText: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
  },
  noVotesText: {
    color: Colors.text.muted,
    fontSize: 14,
    fontStyle: 'italic',
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  leaderRank: {
    color: Colors.accent.copper,
    fontSize: 16,
    fontWeight: '900',
    width: 26,
  },
  leaderName: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  leaderReasons: {
    color: Colors.text.secondary,
    fontSize: 13,
  },
  leaderPts: {
    color: Colors.accent.emerald,
    fontSize: 16,
    fontWeight: '900',
  },
  comicSeedCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 4,
  },
  comicEyebrow: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  comicSeedText: {
    color: Colors.text.primary,
    fontSize: 17,
    fontWeight: '900',
  },
  comicList: {
    gap: 10,
  },
  comicStepCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
    gap: 8,
  },
  comicStepLabel: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  guessDisplayBox: {
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    padding: 14,
    alignItems: 'center',
  },
  guessDisplayText: {
    color: Colors.text.primary,
    fontSize: 18,
    fontWeight: '800',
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
    paddingHorizontal: 16,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
});
