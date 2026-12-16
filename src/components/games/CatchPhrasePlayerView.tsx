import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle2,
  Flame,
  Hand,
  Radio,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostRoundRecapCard } from '@/src/components/HostRoundRecapCard';
import { PARTY_GAME_SUB_MODES } from '@/src/config/gameCategories';
import { CATCHPHRASE_DECKS } from '@/src/data/catchphraseBank';
import { CatchPhraseLiveState } from '@/src/types/swingset';

interface CatchPhrasePlayerViewProps {
  state: CatchPhraseLiveState;
  currentUserId: string | null;
  bumpAvailable: boolean;
  isMuted: boolean;
  clockOffsetMs?: number;
  codePassError?: string | null;
  onClearCodePassError?: () => void;
  onToggleMute: () => void;
  onArmBump: () => void;
  onCancelBump: () => void;
  onTriggerBumpSignal: (role: 'sender' | 'receiver') => void;
  onSubmitCodePass: (code3: string) => void;
  onSkipWord: () => void;
  onTabooBuzz: () => void;
  onUndoBuzz: (buzzId: string) => void;
}

export function CatchPhrasePlayerView({
  state,
  currentUserId,
  bumpAvailable,
  isMuted,
  clockOffsetMs = 0,
  codePassError,
  onClearCodePassError,
  onToggleMute,
  onArmBump,
  onCancelBump,
  onTriggerBumpSignal,
  onSubmitCodePass,
  onSkipWord,
  onTabooBuzz,
  onUndoBuzz,
}: CatchPhrasePlayerViewProps) {
  const gameDef = PARTY_GAME_SUB_MODES[state.subMode];
  const deckLabel =
    CATCHPHRASE_DECKS.find((d) => d.id === state.deckId)?.label || 'Party Mix';

  const [codeInput, setCodeInput] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setCodeInput('');
  }, [state.activeHolderUserId, state.roundNumber, state.phase]);

  useEffect(() => {
    const needsTick =
      state.phase === 'playing' &&
      (Boolean(state.bumpArmedUntil) || Boolean(state.activeBuzzNotice));
    if (!needsTick) return;

    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 200);
    return () => clearInterval(timer);
  }, [state.phase, state.bumpArmedUntil, state.activeBuzzNotice]);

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
  const isGuessingTeammate = Boolean(
    myPlayer &&
      activeHolder &&
      myPlayer.team === activeHolder.team &&
      !isActiveHolder
  );

  const opposingTeamLabel = activeHolder?.team === 'A' ? 'B' : 'A';
  const opposingTeamCount = activeHolder
    ? state.roster.filter((p) => p.team !== activeHolder.team).length
    : 0;
  const isAntiBounceBackBlocked = Boolean(
    opposingTeamCount >= 2 &&
      currentUserId &&
      currentUserId === state.previousHolderUserId
  );

  const syncedNowMs = nowMs + clockOffsetMs;
  const isBumpArmed = Boolean(
    state.bumpArmedUntil && state.bumpArmedUntil > syncedNowMs
  );
  const bumpArmedLeftSec = isBumpArmed
    ? Math.max(1, Math.ceil((state.bumpArmedUntil! - syncedNowMs) / 1000))
    : 0;

  const canUndoBuzz = Boolean(
    state.activeBuzzNotice && syncedNowMs - state.activeBuzzNotice.buzzedAt <= 6000
  );
  const undoLeftSec = canUndoBuzz
    ? Math.max(
        1,
        Math.ceil((6000 - (syncedNowMs - state.activeBuzzNotice!.buzzedAt)) / 1000)
      )
    : 0;

  const eligibleOpposingTargets = activeHolder
    ? state.roster.filter(
        (p) =>
          p.team !== activeHolder.team &&
          !(opposingTeamCount >= 2 && p.userId === state.previousHolderUserId)
      )
    : [];

  const skipsRemaining = Math.max(
    0,
    state.maxSkipsPerTurn - state.skipsUsedThisTurn
  );

  const renderScoreboard = () => (
    <View style={s.scoreboardCard}>
      <View style={s.scoreTopRow}>
        <View style={s.badgeRow}>
          <Flame size={14} color={Colors.accent.copper} />
          <Text style={s.eyebrow}>
            {gameDef.shortLabel.toUpperCase()} • {deckLabel.toUpperCase()}
          </Text>
        </View>
        <View style={s.scoreRightTools}>
          <View style={s.targetPill}>
            <Text style={s.targetPillText}>
              {state.roundNumber > 0 ? `R${state.roundNumber} • ` : ''}
              TO {state.pointsToWin}
            </Text>
          </View>
          <TouchableOpacity
            style={s.muteBtn}
            onPress={onToggleMute}
            accessibilityLabel={isMuted ? 'Unmute sounds' : 'Mute sounds'}
          >
            {isMuted ? (
              <VolumeX size={16} color={Colors.accent.crimson} />
            ) : (
              <Volume2 size={16} color={Colors.text.primary} />
            )}
          </TouchableOpacity>
        </View>
      </View>

      <View style={s.teamsRow}>
        <View
          style={[
            s.teamScoreBox,
            myPlayer?.team === 'A' && s.teamScoreBoxMine,
          ]}
        >
          <View style={s.teamLabelRow}>
            <Text style={s.teamName}>TEAM A</Text>
            {myPlayer?.team === 'A' ? (
              <View style={s.youTag}>
                <Text style={s.youTagText}>YOU</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.teamPts}>{state.teamAScore}</Text>
        </View>

        <Text style={s.vsText}>VS</Text>

        <View
          style={[
            s.teamScoreBox,
            myPlayer?.team === 'B' && s.teamScoreBoxMine,
          ]}
        >
          <View style={s.teamLabelRow}>
            <Text style={s.teamName}>TEAM B</Text>
            {myPlayer?.team === 'B' ? (
              <View style={s.youTag}>
                <Text style={s.youTagText}>YOU</Text>
              </View>
            ) : null}
          </View>
          <Text style={s.teamPts}>{state.teamBScore}</Text>
        </View>
      </View>

      {state.phase === 'playing' ? (
        <View style={s.paceRow}>
          <View
            style={[
              s.paceDot,
              state.tickIntensity === 'urgent'
                ? s.paceDotUrgent
                : state.tickIntensity === 'medium'
                ? s.paceDotMedium
                : s.paceDotCalm,
            ]}
          />
          <Text style={s.paceText}>
            {state.tickIntensity === 'urgent'
              ? 'TIMER CRITICAL — PASS FAST!'
              : state.tickIntensity === 'medium'
              ? 'TIMER HEATING UP'
              : 'HIDDEN TIMER TICKING'}
          </Text>
          <Text style={s.clearedCounter}>
            {state.wordsClearedThisRound} passed
          </Text>
        </View>
      ) : null}
    </View>
  );

  // 1. LOBBY STATE
  if (state.phase === 'lobby') {
    const teamAPlayers = state.roster.filter((p) => p.team === 'A');
    const teamBPlayers = state.roster.filter((p) => p.team === 'B');

    return (
      <View style={s.wrap}>
        {state.roundNumber > 0 ? renderScoreboard() : null}

        <View style={s.card}>
          {state.roundNumber === 0 ? (
            <View style={s.scoreTopRow}>
              <View style={s.badgeRow}>
                <Flame size={14} color={Colors.accent.copper} />
                <Text style={s.eyebrow}>
                  PARTY MODE • {deckLabel.toUpperCase()}
                </Text>
              </View>
              <View style={s.scoreRightTools}>
                <View style={s.targetPill}>
                  <Text style={s.targetPillText}>TO {state.pointsToWin}</Text>
                </View>
                <TouchableOpacity
                  style={s.muteBtn}
                  onPress={onToggleMute}
                  accessibilityLabel={isMuted ? 'Unmute sounds' : 'Mute sounds'}
                >
                  {isMuted ? (
                    <VolumeX size={16} color={Colors.accent.crimson} />
                  ) : (
                    <Volume2 size={16} color={Colors.text.primary} />
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          <Text style={s.title}>{gameDef.name}</Text>
          <Text style={s.sub}>{gameDef.tagline}</Text>

          {myPlayer ? (
            <View style={s.myTeamBanner}>
              <View style={{ flex: 1 }}>
                <Text style={s.myTeamLabel}>YOUR TEAM ASSIGNMENT</Text>
                <Text style={s.myTeamValue}>
                  TEAM {myPlayer.team} ({myPlayer.displayName})
                </Text>
              </View>
              <View style={s.myCodePill}>
                <Text style={s.myCodeLabel}>PASS CODE</Text>
                <Text style={s.myCodeValue}>{myPlayer.shortCode3}</Text>
              </View>
            </View>
          ) : (
            <View style={s.spectatorBanner}>
              <Users size={16} color={Colors.text.secondary} />
              <Text style={s.spectatorText}>
                You are currently spectating. Ask the host to place you on Team A
                or Team B!
              </Text>
            </View>
          )}

          {/* Prominent Pre-Round Briefing Card */}
          <View style={s.guideCard}>
            <View style={s.badgeRow}>
              <BookOpen size={14} color={Colors.accent.copper} />
              <Text style={s.guideHeader}>HOW CATCH PHRASE / TABOO WORKS</Text>
            </View>
            <Text style={s.guideOverview}>{gameDef.briefOverview}</Text>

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
                  <Text style={s.screenKeyBold}>RED — Watchdog:</Text> Watch
                  the same card & smash BUZZ! on any Taboo word.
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

            <View style={s.rulesBox}>
              {gameDef.hostIntro.howToPlay.map((step, idx) => (
                <Text key={idx} style={s.ruleStep}>
                  {idx + 1}. {step}
                </Text>
              ))}
            </View>
          </View>

          <View style={s.rosterPreviewRow}>
            <View style={s.rosterCol}>
              <Text style={s.rosterColTitle}>
                TEAM A ({teamAPlayers.length})
              </Text>
              {teamAPlayers.map((p) => (
                <Text key={p.userId} style={s.rosterItem} numberOfLines={1}>
                  • {p.displayName}
                </Text>
              ))}
            </View>
            <View style={s.rosterCol}>
              <Text style={s.rosterColTitle}>
                TEAM B ({teamBPlayers.length})
              </Text>
              {teamBPlayers.map((p) => (
                <Text key={p.userId} style={s.rosterItem} numberOfLines={1}>
                  • {p.displayName}
                </Text>
              ))}
            </View>
          </View>

          <View style={s.waitingPill}>
            <Zap size={14} color={Colors.text.copper} />
            <Text style={s.waitingText}>
              Waiting for host to launch Round 1...
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // 2. ROUND OVER STATE
  if (state.phase === 'round_over' && state.roundResult) {
    const isStoppedEarly = Boolean(state.roundResult.stoppedEarly);
    const myTeamWon = !isStoppedEarly && myPlayer?.team === state.roundResult.winningTeam;
    return (
      <View style={s.wrap}>
        {renderScoreboard()}

        <View style={[s.card, s.roundOverCard]}>
          <View style={s.boomBadge}>
            <AlertTriangle size={18} color="#FFFFFF" />
            <Text style={s.boomBadgeText}>
              {isStoppedEarly ? 'ROUND STOPPED BY HOST' : 'BOOM! TIME EXPIRED!'}
            </Text>
          </View>

          <Text style={s.roundOverHeadline}>
            {isStoppedEarly
              ? 'Round stopped early — scores unchanged'
              : `Team ${state.roundResult.winningTeam} scores +1 point!`}
          </Text>
          <Text style={s.roundOverSub}>
            {isStoppedEarly
              ? `${state.roundResult.caughtHolderName} (Team ${state.roundResult.losingTeam}) was holding the phone when the host stopped the round.`
              : `${state.roundResult.caughtHolderName} (Team ${state.roundResult.losingTeam}) was caught holding the hot potato.`}
          </Text>

          {myPlayer && !isStoppedEarly ? (
            <View
              style={[
                s.outcomePill,
                myTeamWon ? s.outcomePillWin : s.outcomePillLose,
              ]}
            >
              <Text style={s.outcomePillText}>
                {myTeamWon
                  ? 'YOUR TEAM WON THE ROUND!'
                  : 'OPPONENTS TOOK THIS ROUND'}
              </Text>
            </View>
          ) : null}

          <View style={s.revealWordBox}>
            <Text style={s.revealWordLabel}>FINAL WORD ON CLOCK</Text>
            <Text style={s.revealWordValue}>{state.roundResult.finalWord}</Text>
            <Text style={s.revealMeta}>
              {state.roundResult.wordsCleared} words cleared during this round
            </Text>
          </View>

          {state.roundRecap ? (
            <HostRoundRecapCard recap={state.roundRecap} audience="guest" />
          ) : null}

          <View style={s.waitingPill}>
            <Sparkles size={14} color={Colors.text.copper} />
            <Text style={s.waitingText}>
              Waiting for host to start the next round...
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // 3. MATCH OVER STATE
  if (state.phase === 'match_over') {
    const myTeamWon = myPlayer?.team === state.winnerTeam;
    return (
      <View style={s.wrap}>
        {renderScoreboard()}

        <View style={[s.card, s.matchOverCard]}>
          <Trophy size={44} color="#FBBF24" />
          <Text style={s.matchWinnerHeadline}>
            TEAM {state.winnerTeam} WINS THE MATCH!
          </Text>
          <Text style={s.roundOverSub}>
            Final Score: Team A {state.teamAScore} — Team B {state.teamBScore}
          </Text>

          {myPlayer ? (
            <View
              style={[
                s.outcomePill,
                myTeamWon ? s.outcomePillWin : s.outcomePillLose,
              ]}
            >
              <Text style={s.outcomePillText}>
                {myTeamWon
                  ? 'VICTORY! GREAT GAME!'
                  : 'GOOD FIGHT — RUN IT BACK!'}
              </Text>
            </View>
          ) : null}

          {state.roundRecap ? (
            <HostRoundRecapCard recap={state.roundRecap} audience="guest" />
          ) : null}

          <View style={s.waitingPill}>
            <Award size={14} color={Colors.text.copper} />
            <Text style={s.waitingText}>
              Waiting for host to launch a new match...
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // 4. ACTIVE PLAYING STATE (4 mutually exclusive branches)

  // BRANCH A: ACTIVE CLUE-GIVER (GREEN)
  if (isActiveHolder && state.currentCard) {
    return (
      <View style={s.wrap}>
        {renderScoreboard()}

        <View style={[s.card, s.holderCard]}>
          <View style={s.roleBannerEmerald}>
            <Flame size={15} color="#FFFFFF" />
            <Text style={s.roleBannerText}>
              YOU HAVE THE HOT POTATO — TEAM {myPlayer?.team}
            </Text>
          </View>

          {state.activeBuzzNotice ? (
            <View style={s.buzzAlertBanner}>
              <AlertTriangle size={14} color="#FFFFFF" />
              <Text style={s.buzzAlertText}>
                TABOO BUZZ by {state.activeBuzzNotice.buzzedByName}! New word
                dealt — keep talking!
              </Text>
            </View>
          ) : null}

          <Text style={s.cardInstruction}>
            Get Team {myPlayer?.team} to shout this word:
          </Text>
          <Text style={s.targetWordBig}>{state.currentCard.targetWord}</Text>

          <Text style={s.tabooSectionLabel}>FORBIDDEN TABOO WORDS:</Text>
          <View style={s.tabooRow}>
            {state.currentCard.tabooWords.map((word, idx) => (
              <View key={idx} style={s.tabooPillOutline}>
                <Text style={s.tabooPillOutlineText}>{word}</Text>
              </View>
            ))}
          </View>

          {/* Primary Action: Free-Roam Phone Bump-to-Pass */}
          <View style={s.handoffSection}>
            {isBumpArmed ? (
              <TouchableOpacity
                style={s.bumpArmedBtn}
                onPress={onCancelBump}
                activeOpacity={0.85}
              >
                <Radio size={20} color="#06281E" />
                <View style={{ flex: 1 }}>
                  <Text style={s.bumpArmedTitle}>
                    BUMP ANY TEAM {opposingTeamLabel} PHONE NOW! (
                    {bumpArmedLeftSec}s)
                  </Text>
                  <Text style={s.bumpArmedSub}>
                    Clink phones physically to pass • Tap here to cancel
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={s.bumpArmBtn}
                onPress={onArmBump}
                activeOpacity={0.85}
              >
                <Hand size={20} color="#FFFFFF" />
                <Text style={s.bumpArmText}>
                  TEAM GUESSED IT! ARM BUMP TO PASS
                </Text>
              </TouchableOpacity>
            )}

            {!bumpAvailable ? (
              <View style={s.sensorFallbackRow}>
                <Text style={s.sensorFallbackNote}>
                  Motion sensor unavailable on this device — use 3-Char Code
                  below.
                </Text>
                {isBumpArmed ? (
                  <TouchableOpacity
                    style={s.simBumpBtn}
                    onPress={() => onTriggerBumpSignal('sender')}
                  >
                    <Text style={s.simBumpText}>Sim Bump</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ) : null}

            {/* 1-Tap Opposing Player Pass Chips */}
            {eligibleOpposingTargets.length > 0 ? (
              <View style={s.quickPassSection}>
                <Text style={s.quickPassLabel}>
                  OR 1-TAP PASS TO TEAM {opposingTeamLabel}:
                </Text>
                <View style={s.quickPassChips}>
                  {eligibleOpposingTargets.map((opp) => (
                    <TouchableOpacity
                      key={opp.userId}
                      style={s.quickPassChip}
                      onPress={() => onSubmitCodePass(opp.shortCode3)}
                    >
                      <Text style={s.quickPassChipText} numberOfLines={1}>
                        → {opp.displayName} ({opp.shortCode3})
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            ) : null}

            {/* Always-available 3-Char Code Pass Fallback */}
            <View style={s.codePassRow}>
              <TextInput
                style={s.codePassInput}
                value={codeInput}
                onChangeText={(txt) => {
                  setCodeInput(txt.toUpperCase());
                  onClearCodePassError?.();
                }}
                placeholder={`Team ${opposingTeamLabel} 3-char code`}
                placeholderTextColor={Colors.text.muted}
                maxLength={3}
                autoCapitalize="characters"
                autoCorrect={false}
                onSubmitEditing={() => onSubmitCodePass(codeInput)}
                returnKeyType="send"
              />
              <TouchableOpacity
                style={[
                  s.codePassBtn,
                  codeInput.trim().length !== 3 && s.btnDisabled,
                ]}
                disabled={codeInput.trim().length !== 3}
                onPress={() => onSubmitCodePass(codeInput)}
              >
                <Text style={s.codePassBtnText}>PASS</Text>
              </TouchableOpacity>
            </View>
            {codePassError ? (
              <Text style={s.codePassErrorText}>{codePassError}</Text>
            ) : null}
          </View>

          {/* Secondary Action: Skip Word */}
          <TouchableOpacity
            style={[s.skipBtn, skipsRemaining <= 0 && s.btnDisabled]}
            disabled={skipsRemaining <= 0}
            onPress={onSkipWord}
          >
            <SkipForward size={16} color={Colors.text.primary} />
            <Text style={s.skipBtnText}>
              Skip Word ({skipsRemaining} left this turn)
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // BRANCH B: OPPOSING TEAM WATCHDOG (RED)
  if (isOpposingWatchdog && activeHolder && state.currentCard) {
    const canCatchBump = isBumpArmed && !isAntiBounceBackBlocked;

    return (
      <View style={s.wrap}>
        {renderScoreboard()}

        <View style={[s.card, s.watchdogCard]}>
          <View style={s.roleBannerCrimson}>
            <AlertTriangle size={15} color="#FFFFFF" />
            <Text style={s.roleBannerText}>
              WATCHDOG MODE — LISTEN CLOSELY
            </Text>
          </View>

          <View style={s.watchdogMetaRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.watchdogHolderLabel}>CLUE-GIVER</Text>
              <Text style={s.watchdogHolderName}>
                {activeHolder.displayName} (Team {activeHolder.team})
              </Text>
            </View>
            <View style={s.myCodePillCrimson}>
              <Text style={s.myCodeLabel}>YOUR CODE</Text>
              <Text style={s.myCodeValue}>{myPlayer?.shortCode3}</Text>
            </View>
          </View>

          {canCatchBump ? (
            <View style={s.catchBanner}>
              <Radio size={18} color="#06281E" />
              <View style={{ flex: 1 }}>
                <Text style={s.catchBannerTitle}>
                  {activeHolder.displayName.toUpperCase()} IS PASSING — BUMP
                  PHONES TO CATCH! ({bumpArmedLeftSec}s)
                </Text>
                <Text style={s.catchBannerSub}>
                  Tap your phones together physically to take the hot potato!
                </Text>
              </View>
              {!bumpAvailable ? (
                <TouchableOpacity
                  style={s.simCatchBtn}
                  onPress={() => onTriggerBumpSignal('receiver')}
                >
                  <Text style={s.simCatchText}>Sim Catch</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : isBumpArmed && isAntiBounceBackBlocked ? (
            <View style={s.bounceBlockedBanner}>
              <Text style={s.bounceBlockedText}>
                You just passed! Let a teammate catch this bump.
              </Text>
            </View>
          ) : null}

          <Text style={s.targetWordWatchdog}>
            {state.currentCard.targetWord}
          </Text>

          <View style={s.tabooRow}>
            {state.currentCard.tabooWords.map((word, idx) => (
              <View key={idx} style={s.tabooPillSolid}>
                <Text style={s.tabooPillSolidText}>{word}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            style={s.buzzBtn}
            onPress={onTabooBuzz}
            activeOpacity={0.8}
          >
            <AlertTriangle size={22} color="#FFFFFF" />
            <Text style={s.buzzBtnText}>BUZZ! (SAID TABOO WORD)</Text>
          </TouchableOpacity>

          {canUndoBuzz && state.activeBuzzNotice ? (
            <TouchableOpacity
              style={s.undoBuzzBtn}
              onPress={() => onUndoBuzz(state.activeBuzzNotice!.id)}
            >
              <RotateCcw size={15} color="#FCA5A5" />
              <Text style={s.undoBuzzText}>
                False Alarm — Undo Buzz ({undoLeftSec}s)
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }

  // BRANCH C: GUESSING TEAMMATES (INDIGO) — NEVER RENDER TARGET OR TABOO WORDS
  if (isGuessingTeammate && activeHolder) {
    return (
      <View style={s.wrap}>
        {renderScoreboard()}

        <View style={[s.card, s.guessingCard]}>
          <View style={s.roleBannerIndigo}>
            <Sparkles size={15} color="#FFFFFF" />
            <Text style={s.roleBannerText}>
              TEAM {myPlayer?.team} IS GUESSING!
            </Text>
          </View>

          {state.activeBuzzNotice ? (
            <View style={s.buzzAlertBanner}>
              <AlertTriangle size={14} color="#FFFFFF" />
              <Text style={s.buzzAlertText}>
                TABOO BUZZ! {activeHolder.displayName} got a new word — keep
                guessing!
              </Text>
            </View>
          ) : null}

          <View style={s.guessingHero}>
            <Zap size={44} color="#A5B4FC" />
            <Text style={s.guessingHeadline}>SHOUT OUT ANSWERS!</Text>
            <Text style={s.guessingSub}>
              Listen to{' '}
              <Text style={{ color: '#FFFFFF', fontWeight: '900' }}>
                {activeHolder.displayName}
              </Text>{' '}
              and yell out guesses before the bomb goes off!
            </Text>
          </View>

          <View style={s.clearedBox}>
            <CheckCircle2 size={18} color="#34D399" />
            <Text style={s.clearedBoxText}>
              {state.wordsClearedThisRound} words passed so far this round
            </Text>
          </View>

          {state.lastPassNotice ? (
            <Text style={s.lastPassText}>
              Last pass: {state.lastPassNotice.fromName} →{' '}
              {state.lastPassNotice.toName}
            </Text>
          ) : null}
        </View>
      </View>
    );
  }

  // BRANCH D: SPECTATOR — NEVER RENDER TARGET OR TABOO WORDS
  return (
    <View style={s.wrap}>
      {renderScoreboard()}

      <View style={s.card}>
        <View style={s.spectatorBanner}>
          <Users size={18} color={Colors.text.copper} />
          <Text style={s.spectatorTitle}>SPECTATOR MODE</Text>
        </View>
        <Text style={s.sub}>
          {activeHolder
            ? `${activeHolder.displayName} (Team ${activeHolder.team}) currently holds the hot potato!`
            : 'Round in progress!'}
        </Text>
        <Text style={s.spectatorHint}>
          Cheer on your favorite team — ask the host to add you to a team
          between rounds.
        </Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  scoreboardCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: 14,
    gap: 10,
  },
  scoreTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  badgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
  },
  eyebrow: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  scoreRightTools: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  targetPill: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.full,
  },
  targetPillText: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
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
  teamsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  teamScoreBox: {
    flex: 1,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  teamScoreBoxMine: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  teamLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  teamName: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '800',
  },
  youTag: {
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: 4,
  },
  youTagText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  teamPts: {
    color: Colors.text.primary,
    fontSize: 24,
    fontWeight: '900',
  },
  vsText: {
    color: Colors.text.muted,
    fontSize: 13,
    fontWeight: '900',
  },
  paceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  paceDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  paceDotCalm: {
    backgroundColor: '#34D399',
  },
  paceDotMedium: {
    backgroundColor: '#F59E0B',
  },
  paceDotUrgent: {
    backgroundColor: '#EF4444',
  },
  paceText: {
    flex: 1,
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  clearedCounter: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: Spacing.md,
    gap: 12,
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
  myTeamBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  myTeamLabel: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  myTeamValue: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '900',
    marginTop: 2,
  },
  myCodePill: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
  },
  myCodePillCrimson: {
    backgroundColor: '#1E080D',
    borderWidth: 1,
    borderColor: '#EF4444',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 6,
    alignItems: 'center',
  },
  myCodeLabel: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '800',
  },
  myCodeValue: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: '900',
    letterSpacing: 2,
  },
  rosterPreviewRow: {
    flexDirection: 'row',
    gap: 10,
  },
  rosterCol: {
    flex: 1,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 10,
    gap: 4,
  },
  rosterColTitle: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 2,
  },
  rosterItem: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  guideCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 10,
  },
  guideHeader: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  guideOverview: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '600',
    lineHeight: 21,
  },
  screenKeyBox: {
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 7,
  },
  screenKeyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  screenKeyDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginTop: 4,
  },
  screenKeyText: {
    flex: 1,
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 19,
  },
  screenKeyBold: {
    color: Colors.text.primary,
    fontWeight: '800',
  },
  rulesBox: {
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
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
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  waitingText: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '700',
  },
  spectatorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  spectatorText: {
    flex: 1,
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 19,
  },
  spectatorTitle: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  spectatorHint: {
    color: Colors.text.muted,
    fontSize: 14,
  },
  // Playing: Active Holder (Emerald)
  holderCard: {
    backgroundColor: '#06281E',
    borderColor: '#059669',
    borderWidth: 2,
  },
  roleBannerEmerald: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#059669',
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  roleBannerCrimson: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  roleBannerIndigo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4F46E5',
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  roleBannerText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  cardInstruction: {
    color: '#A7F3D0',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  targetWordBig: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.8,
    paddingVertical: 4,
  },
  tabooSectionLabel: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.8,
    textAlign: 'center',
  },
  tabooRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  tabooPillOutline: {
    borderWidth: 1.5,
    borderColor: '#F87171',
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  tabooPillOutlineText: {
    color: '#FECACA',
    fontSize: 15,
    fontWeight: '800',
  },
  tabooPillSolid: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: BorderRadius.full,
  },
  tabooPillSolidText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  handoffSection: {
    gap: 10,
    marginTop: 4,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.14)',
  },
  bumpArmBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  bumpArmText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  bumpArmedBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FBBF24',
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  bumpArmedTitle: {
    color: '#06281E',
    fontSize: 15,
    fontWeight: '900',
  },
  bumpArmedSub: {
    color: '#1F2937',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  sensorFallbackRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  sensorFallbackNote: {
    flex: 1,
    color: '#A7F3D0',
    fontSize: 13,
    fontStyle: 'italic',
  },
  simBumpBtn: {
    backgroundColor: '#047857',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: '#34D399',
  },
  simBumpText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  codePassRow: {
    flexDirection: 'row',
    gap: 8,
  },
  codePassInput: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 16, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: 2,
  },
  codePassBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  codePassBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  codePassErrorText: {
    color: '#FCA5A5',
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  quickPassSection: {
    gap: 6,
  },
  quickPassLabel: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  quickPassChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  quickPassChip: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    borderRadius: BorderRadius.full,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  quickPassChipText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  skipBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.22)',
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
  },
  skipBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  btnDisabled: {
    opacity: 0.4,
  },
  // Playing: Watchdog (Crimson)
  watchdogCard: {
    backgroundColor: '#2A0D14',
    borderColor: '#DC2626',
    borderWidth: 2,
  },
  watchdogMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  watchdogHolderLabel: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  watchdogHolderName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  catchBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#34D399',
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  catchBannerTitle: {
    color: '#06281E',
    fontSize: 14,
    fontWeight: '900',
  },
  catchBannerSub: {
    color: '#064E3B',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 2,
  },
  simCatchBtn: {
    backgroundColor: '#064E3B',
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.sm,
  },
  simCatchText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '800',
  },
  bounceBlockedBanner: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: BorderRadius.sm,
    padding: 8,
  },
  bounceBlockedText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  targetWordWatchdog: {
    color: '#FFFFFF',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
    paddingVertical: 4,
  },
  buzzBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    borderWidth: 2,
    borderColor: '#FCA5A5',
    borderRadius: BorderRadius.md,
    paddingVertical: 16,
  },
  buzzBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  undoBuzzBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  undoBuzzText: {
    color: '#FCA5A5',
    fontSize: 14,
    fontWeight: '700',
  },
  buzzAlertBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#B91C1C',
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  buzzAlertText: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  // Playing: Guessing Teammates (Indigo)
  guessingCard: {
    backgroundColor: '#141533',
    borderColor: '#4F46E5',
    borderWidth: 2,
  },
  guessingHero: {
    alignItems: 'center',
    paddingVertical: 18,
    gap: 10,
  },
  guessingHeadline: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
    letterSpacing: 0.6,
  },
  guessingSub: {
    color: '#C7D2FE',
    fontSize: 16,
    textAlign: 'center',
    lineHeight: 22,
    paddingHorizontal: 8,
  },
  clearedBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  clearedBoxText: {
    color: '#A7F3D0',
    fontSize: 15,
    fontWeight: '800',
  },
  lastPassText: {
    color: '#A5B4FC',
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
  },
  // Round & Match Over
  roundOverCard: {
    borderColor: Colors.accent.crimson,
    borderWidth: 1.5,
  },
  matchOverCard: {
    borderColor: '#FBBF24',
    borderWidth: 2,
    alignItems: 'center',
  },
  boomBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#DC2626',
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
  },
  boomBadgeText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  roundOverHeadline: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
    textAlign: 'center',
  },
  matchWinnerHeadline: {
    color: '#FDE68A',
    fontSize: 24,
    fontWeight: '900',
    textAlign: 'center',
  },
  roundOverSub: {
    color: Colors.text.secondary,
    fontSize: 15,
    textAlign: 'center',
    lineHeight: 21,
  },
  outcomePill: {
    borderRadius: BorderRadius.md,
    paddingVertical: 8,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  outcomePillWin: {
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#10B981',
  },
  outcomePillLose: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    borderWidth: 1,
    borderColor: '#EF4444',
  },
  outcomePillText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.5,
  },
  revealWordBox: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  revealWordLabel: {
    color: Colors.text.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  revealWordValue: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
  },
  revealMeta: {
    color: Colors.text.secondary,
    fontSize: 14,
  },
});
