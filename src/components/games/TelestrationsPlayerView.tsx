import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Eye,
  Palette,
  Pencil,
  Send,
  Trash2,
  Undo2,
  Users,
  Volume2,
  VolumeX,
  X,
  Zap,
  ZoomIn,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';
import {
  BRUSH_PRESETS,
  DRAWING_COLORS,
  NormalizedDrawingCanvas,
} from '@/src/components/games/NormalizedDrawingCanvas';
import { TelestrationsRevealView } from '@/src/components/games/TelestrationsRevealView';
import { PARTY_GAME_SUB_MODES } from '@/src/config/gameCategories';
import {
  getAssignedChainIndex,
  TELESTRATIONS_DECKS,
  TELESTRATIONS_TIMER_PRESETS,
} from '@/src/data/telestrationsBank';
import {
  DrawingStroke,
  TelestrationsAwardType,
  TelestrationsChain,
  TelestrationsDeckId,
  TelestrationsEntry,
  TelestrationsPlayer,
  TelestrationsReaction,
  TelestrationsScoringMode,
  TelestrationsSession,
  TelestrationsTimerPreset,
} from '@/src/types/swingset';

interface TelestrationsPlayerViewProps {
  session: TelestrationsSession | null;
  chains: TelestrationsChain[];
  entries: TelestrationsEntry[];
  reactions: TelestrationsReaction[];
  currentUserId: string | null;
  isHost: boolean;
  lobbySummary: {
    deckId: TelestrationsDeckId;
    timerPreset: TelestrationsTimerPreset;
    scoringMode: TelestrationsScoringMode;
    roster: TelestrationsPlayer[];
  };
  isMuted: boolean;
  clockOffsetMs?: number;
  submitting: boolean;
  errorMsg: string | null;
  onToggleMute: () => void;
  onSubmitDrawing: (chainId: string, strokes: DrawingStroke[]) => void;
  onSubmitGuess: (chainId: string, guessText: string) => void;
  onToggleReaction: (entryId: string, awardType: TelestrationsAwardType) => void;
  onScrollLockChange?: (locked: boolean) => void;
  onNavigateReveal: (chainIndex: number, stepIndex: number) => void;
  onCompleteReveal: () => void;
  onToggleChainMatch: (chainId: string, matched: boolean) => void;
  onBackToLobby: () => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export function TelestrationsPlayerView({
  session,
  chains,
  entries,
  reactions,
  currentUserId,
  isHost,
  lobbySummary,
  isMuted,
  clockOffsetMs = 0,
  submitting,
  errorMsg,
  onToggleMute,
  onSubmitDrawing,
  onSubmitGuess,
  onToggleReaction,
  onScrollLockChange,
  onNavigateReveal,
  onCompleteReveal,
  onToggleChainMatch,
  onBackToLobby,
  onRoundRecapChange,
}: TelestrationsPlayerViewProps) {
  const gameDef = PARTY_GAME_SUB_MODES.PARTY_TELESTRATIONS;

  // Drawing & guessing state
  const [strokes, setStrokes] = useState<DrawingStroke[]>([]);
  const [brushColor, setBrushColor] = useState<string>(DRAWING_COLORS[0]);
  const [brushWidth, setBrushWidth] = useState<number>(BRUSH_PRESETS[1].width);
  const [guessText, setGuessText] = useState<string>('');
  const [zoomModalVisible, setZoomModalVisible] = useState<boolean>(false);

  // Lobby warm-up sketchpad
  const [warmupOpen, setWarmupOpen] = useState<boolean>(false);
  const [warmupStrokes, setWarmupStrokes] = useState<DrawingStroke[]>([]);
  const [warmupColor, setWarmupColor] = useState<string>(DRAWING_COLORS[0]);

  // Live countdown ticker
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const autoSubmittedStepRef = useRef<string | null>(null);

  const strokesRef = useRef(strokes);
  strokesRef.current = strokes;
  const guessTextRef = useRef(guessText);
  guessTextRef.current = guessText;

  // Reset per-step local draft when session or step changes
  useEffect(() => {
    setStrokes([]);
    setGuessText('');
    setZoomModalVisible(false);
    onScrollLockChange?.(false);
  }, [session?.id, session?.current_step, session?.status, onScrollLockChange]);

  // Ensure scroll lock releases if warm-up pad closes
  useEffect(() => {
    if (!warmupOpen) {
      onScrollLockChange?.(false);
    }
  }, [warmupOpen, onScrollLockChange]);

  // Countdown tick during active_step
  useEffect(() => {
    if (!session || session.status !== 'active_step' || !session.step_deadline) {
      return;
    }
    setNowMs(Date.now());
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 250);
    return () => clearInterval(timer);
  }, [session?.id, session?.status, session?.step_deadline]);

  const myPlayerIndex = useMemo(() => {
    if (!session || !currentUserId) return -1;
    return (session.player_order || []).indexOf(currentUserId);
  }, [session, currentUserId]);

  const assignedChain = useMemo(() => {
    if (!session || session.status !== 'active_step' || myPlayerIndex < 0) {
      return null;
    }
    const chainIdx = getAssignedChainIndex(
      myPlayerIndex,
      session.current_step,
      session.player_order.length,
      session.ring_start_offset
    );
    return chains.find((c) => c.chain_index === chainIdx) || null;
  }, [chains, myPlayerIndex, session]);

  const mySubmittedEntry = useMemo(() => {
    if (!session || !assignedChain) return null;
    return (
      entries.find(
        (e) =>
          e.chain_id === assignedChain.id &&
          e.step_number === session.current_step
      ) || null
    );
  }, [assignedChain, entries, session]);

  const deadlineMs = session?.step_deadline
    ? new Date(session.step_deadline).getTime()
    : null;
  const syncedNowMs = nowMs + clockOffsetMs;
  const secondsLeft =
    deadlineMs !== null
      ? Math.max(0, Math.ceil((deadlineMs - syncedNowMs) / 1000))
      : 0;

  // Auto-submit draft on timer expiry so partial work is never lost
  useEffect(() => {
    if (
      !session ||
      session.status !== 'active_step' ||
      !assignedChain ||
      mySubmittedEntry ||
      submitting ||
      deadlineMs === null
    ) {
      return;
    }
    const stepKey = `${session.id}:${session.current_step}`;
    if (syncedNowMs >= deadlineMs && autoSubmittedStepRef.current !== stepKey) {
      autoSubmittedStepRef.current = stepKey;
      if (session.step_type === 'draw') {
        onSubmitDrawing(assignedChain.id, strokesRef.current);
      } else {
        const cleaned = guessTextRef.current.trim();
        onSubmitGuess(assignedChain.id, cleaned || '(Time Expired)');
      }
    }
  }, [
    assignedChain,
    deadlineMs,
    mySubmittedEntry,
    syncedNowMs,
    onSubmitDrawing,
    onSubmitGuess,
    session,
    submitting,
  ]);

  // ==========================================
  // 1. REVEAL & COMPLETED STATES
  // ==========================================
  if (
    session &&
    (session.status === 'reveal' || session.status === 'completed')
  ) {
    return (
      <TelestrationsRevealView
        session={session}
        chains={chains}
        entries={entries}
        reactions={reactions}
        currentUserId={currentUserId}
        isHost={isHost}
        onNavigateReveal={onNavigateReveal}
        onCompleteReveal={onCompleteReveal}
        onToggleReaction={onToggleReaction}
        onToggleChainMatch={onToggleChainMatch}
        onBackToLobby={onBackToLobby}
        onRoundRecapChange={onRoundRecapChange}
      />
    );
  }

  // ==========================================
  // 2. LOBBY STATE
  // ==========================================
  if (!session || session.status === 'lobby') {
    const deckLabel =
      TELESTRATIONS_DECKS.find((d) => d.id === lobbySummary.deckId)?.label ||
      'Party Mix';
    const timerDef =
      TELESTRATIONS_TIMER_PRESETS.find(
        (t) => t.id === lobbySummary.timerPreset
      ) || TELESTRATIONS_TIMER_PRESETS[1];
    const inRing = Boolean(
      currentUserId &&
        lobbySummary.roster.some((p) => p.userId === currentUserId)
    );

    return (
      <View style={s.wrap}>
        <View style={s.card}>
          <View style={s.topRow}>
            <View style={s.badgeRow}>
              <Palette size={15} color={Colors.accent.copper} />
              <Text style={s.eyebrow}>
                PARTY MODE • {deckLabel.toUpperCase()}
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

          <Text style={s.title}>{gameDef.name}</Text>
          <Text style={s.sub}>{gameDef.tagline}</Text>

          <View style={s.metaChipsRow}>
            <View style={s.metaChip}>
              <Clock size={12} color={Colors.text.copper} />
              <Text style={s.metaChipText}>
                Draw {timerDef.drawSec}s • Guess {timerDef.guessSec}s
              </Text>
            </View>
            <View style={s.metaChip}>
              <Text style={s.metaChipText}>
                {lobbySummary.scoringMode === 'competitive'
                  ? 'Competitive Mode'
                  : 'Casual Mode'}
              </Text>
            </View>
          </View>

          {inRing ? (
            <View style={s.inRingBanner}>
              <CheckCircle2 size={16} color={Colors.accent.emerald} />
              <Text style={s.inRingText}>
                You’re in the sketchbook ring! ({lobbySummary.roster.length}{' '}
                players ready)
              </Text>
            </View>
          ) : (
            <View style={s.spectatorBanner}>
              <Users size={16} color={Colors.text.secondary} />
              <Text style={s.spectatorText}>
                You’re currently watching as a spectator — ask the host to tap
                you into the ring!
              </Text>
            </View>
          )}

          {/* How to Play Guide */}
          <View style={s.guideCard}>
            <View style={s.badgeRow}>
              <BookOpen size={14} color={Colors.accent.copper} />
              <Text style={s.guideHeader}>HOW TELESTRATIONS WORKS</Text>
            </View>
            <Text style={s.guideOverview}>{gameDef.briefOverview}</Text>
            <View style={s.rulesBox}>
              {gameDef.hostIntro.howToPlay.map((step, idx) => (
                <Text key={idx} style={s.ruleStep}>
                  {idx + 1}. {step}
                </Text>
              ))}
            </View>
          </View>

          {/* Roster Pills */}
          {lobbySummary.roster.length > 0 ? (
            <View style={s.rosterBox}>
              <Text style={s.sectionLabel}>
                PLAYER RING ({lobbySummary.roster.length})
              </Text>
              <View style={s.chipWrap}>
                {lobbySummary.roster.map((p, idx) => (
                  <View
                    key={p.userId}
                    style={[
                      s.rosterPill,
                      p.userId === currentUserId && s.rosterPillMine,
                    ]}
                  >
                    <Text style={s.rosterPillText}>
                      {idx + 1}. {p.displayName}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {/* Collapsible Warm-Up Sketchpad */}
          <TouchableOpacity
            style={s.warmupToggle}
            onPress={() => setWarmupOpen((prev) => !prev)}
          >
            <Pencil size={14} color={Colors.text.copper} />
            <Text style={s.warmupToggleText}>
              {warmupOpen ? 'Hide Warm-Up Sketchpad' : 'Try Warm-Up Sketchpad'}
            </Text>
          </TouchableOpacity>

          {warmupOpen ? (
            <View style={s.warmupBox}>
              <NormalizedDrawingCanvas
                strokes={warmupStrokes}
                onStrokesChange={setWarmupStrokes}
                color={warmupColor}
                strokeWidth={6}
                editable={true}
                onDrawingActiveChange={onScrollLockChange}
              />
              <View style={s.warmupToolsRow}>
                <View style={s.swatchesInline}>
                  {DRAWING_COLORS.slice(0, 6).map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setWarmupColor(c)}
                      style={[
                        s.swatchSmall,
                        { backgroundColor: c },
                        c === '#FFFFFF' && s.swatchWhiteBorder,
                        warmupColor === c && s.swatchSelected,
                      ]}
                    />
                  ))}
                </View>
                <TouchableOpacity
                  style={s.smallGhostBtn}
                  onPress={() => setWarmupStrokes([])}
                >
                  <Trash2 size={13} color={Colors.text.secondary} />
                  <Text style={s.smallGhostText}>Clear</Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          <View style={s.waitingPill}>
            <Zap size={14} color={Colors.text.copper} />
            <Text style={s.waitingText}>
              Waiting for host to start Telestrations...
            </Text>
          </View>
        </View>
      </View>
    );
  }

  // ==========================================
  // 3. ACTIVE STEP STATE
  // ==========================================
  const stepEntries = entries.filter(
    (e) => e.step_number === session.current_step
  );
  const totalPlayers = session.player_order.length;
  const submittedUserIds = new Set(stepEntries.map((e) => e.author_user_id));
  const submittedCount = submittedUserIds.size;

  const stepTotalSec =
    session.step_type === 'draw'
      ? session.draw_duration_sec
      : session.guess_duration_sec;
  const progressRatio = Math.max(
    0,
    Math.min(1, secondsLeft / Math.max(1, stepTotalSec))
  );
  const timerUrgent = secondsLeft <= 7;
  const timerWarn = secondsLeft > 7 && secondsLeft <= 15;
  const timerColor = timerUrgent
    ? Colors.accent.crimson
    : timerWarn
    ? '#FBBF24'
    : Colors.accent.emerald;

  // 3A. SPECTATOR VIEW
  if (myPlayerIndex < 0 || !assignedChain) {
    return (
      <View style={s.wrap}>
        <View style={s.card}>
          <View style={s.topRow}>
            <View style={s.badgeRow}>
              <Eye size={15} color={Colors.text.copper} />
              <Text style={s.eyebrow}>
                SPECTATOR • STEP {session.current_step} OF {session.total_steps}
              </Text>
            </View>
            <View style={[s.timerBadge, { borderColor: timerColor }]}>
              <Clock size={13} color={timerColor} />
              <Text style={[s.timerBadgeText, { color: timerColor }]}>
                {formatClock(secondsLeft)}
              </Text>
            </View>
          </View>

          <Text style={s.title}>
            {session.step_type === 'draw'
              ? 'Players Are Sketching...'
              : 'Players Are Guessing...'}
          </Text>
          <Text style={s.sub}>
            {submittedCount} of {totalPlayers} players locked in. You’ll jump
            into the live reveal showcase on your phone once the round wraps!
          </Text>

          <View style={s.readyGrid}>
            {(session.player_roster || []).map((p) => {
              const done = submittedUserIds.has(p.userId);
              return (
                <View
                  key={p.userId}
                  style={[s.readyChip, done && s.readyChipDone]}
                >
                  <Text style={s.readyChipText}>
                    {done ? '✓' : '•••'} {p.displayName}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    );
  }

  // 3B. INTERSTITIAL WAITING SCREEN (SUBMITTED FOR THIS STEP)
  if (mySubmittedEntry) {
    return (
      <View style={s.wrap}>
        <View style={s.card}>
          <View style={s.topRow}>
            <Text style={s.eyebrow}>
              STEP {session.current_step} OF {session.total_steps}
            </Text>
            <View style={[s.timerBadge, { borderColor: timerColor }]}>
              <Clock size={13} color={timerColor} />
              <Text style={[s.timerBadgeText, { color: timerColor }]}>
                {formatClock(secondsLeft)}
              </Text>
            </View>
          </View>

          <View style={s.lockedInHero}>
            <CheckCircle2 size={44} color={Colors.accent.emerald} />
            <Text style={s.lockedInTitle}>Locked In!</Text>
            <Text style={s.lockedInSub}>
              {submittedCount} / {totalPlayers} Players Ready
            </Text>
          </View>

          <View style={s.readyGrid}>
            {(session.player_roster || []).map((p) => {
              const done = submittedUserIds.has(p.userId);
              return (
                <View
                  key={p.userId}
                  style={[s.readyChip, done && s.readyChipDone]}
                >
                  <Text style={s.readyChipText}>
                    {done ? '✓' : '•••'} {p.displayName}
                  </Text>
                </View>
              );
            })}
          </View>
        </View>
      </View>
    );
  }

  // 3C. DRAW PHASE
  if (session.step_type === 'draw') {
    const prevEntry =
      session.current_step > 1
        ? entries.find(
            (e) =>
              e.chain_id === assignedChain.id &&
              e.step_number === session.current_step - 1
          )
        : null;
    const promptToDraw =
      session.current_step === 1
        ? assignedChain.seed_prompt
        : prevEntry?.guess_text || '(No guess submitted)';

    return (
      <View style={s.wrap}>
        <View style={s.card}>
          {/* Header + Timer */}
          <View style={s.topRow}>
            <Text style={s.eyebrow}>
              STEP {session.current_step} OF {session.total_steps} • DRAW
            </Text>
            <View style={s.topRightTools}>
              <View style={[s.timerBadge, { borderColor: timerColor }]}>
                <Clock size={13} color={timerColor} />
                <Text style={[s.timerBadgeText, { color: timerColor }]}>
                  {formatClock(secondsLeft)}
                </Text>
              </View>
              <TouchableOpacity style={s.muteBtn} onPress={onToggleMute}>
                {isMuted ? (
                  <VolumeX size={15} color={Colors.accent.crimson} />
                ) : (
                  <Volume2 size={15} color={Colors.text.primary} />
                )}
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.progressTrack}>
            <View
              style={[
                s.progressFill,
                {
                  width: `${Math.round(progressRatio * 100)}%`,
                  backgroundColor: timerColor,
                },
              ]}
            />
          </View>

          {/* Prompt Banner */}
          <View style={s.promptBox}>
            <Text style={s.promptLabel}>SKETCH THIS:</Text>
            <Text style={s.promptText}>{promptToDraw}</Text>
          </View>

          {/* Touch Vector Canvas */}
          <NormalizedDrawingCanvas
            strokes={strokes}
            onStrokesChange={setStrokes}
            color={brushColor}
            strokeWidth={brushWidth}
            editable={!submitting}
            onDrawingActiveChange={onScrollLockChange}
          />

          {/* Brush Thickness & Undo / Clear Toolbar */}
          <View style={s.toolsRow}>
            <View style={s.brushRow}>
              {BRUSH_PRESETS.map((preset) => {
                const active = brushWidth === preset.width;
                return (
                  <Pressable
                    key={preset.label}
                    style={[s.brushChip, active && s.brushChipActive]}
                    onPress={() => setBrushWidth(preset.width)}
                  >
                    <View
                      style={[
                        s.brushDot,
                        {
                          width: Math.max(4, Math.min(14, preset.width)),
                          height: Math.max(4, Math.min(14, preset.width)),
                          borderRadius: 99,
                          backgroundColor: active
                            ? '#FFFFFF'
                            : Colors.text.secondary,
                        },
                      ]}
                    />
                    <Text
                      style={[s.brushLabel, active && s.brushLabelActive]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={s.utilityRow}>
              <TouchableOpacity
                style={[s.utilityBtn, strokes.length === 0 && s.btnDisabled]}
                disabled={strokes.length === 0 || submitting}
                onPress={() => setStrokes((prev) => prev.slice(0, -1))}
              >
                <Undo2 size={14} color={Colors.text.primary} />
                <Text style={s.utilityText}>Undo</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[s.utilityBtn, strokes.length === 0 && s.btnDisabled]}
                disabled={strokes.length === 0 || submitting}
                onPress={() => setStrokes([])}
              >
                <Trash2 size={14} color={Colors.accent.crimson} />
                <Text style={[s.utilityText, { color: Colors.accent.crimson }]}>
                  Clear
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* 8-Color Swatch Bar */}
          <View style={s.swatchRow}>
            {DRAWING_COLORS.map((hex) => {
              const selected = brushColor === hex;
              const isWhite = hex === '#FFFFFF';
              return (
                <Pressable
                  key={hex}
                  onPress={() => setBrushColor(hex)}
                  style={[
                    s.swatch,
                    { backgroundColor: hex },
                    isWhite && s.swatchWhiteBorder,
                    selected && s.swatchSelected,
                  ]}
                  accessibilityLabel={isWhite ? 'White eraser' : `Color ${hex}`}
                >
                  {isWhite ? (
                    <Text style={s.whiteSwatchTag}>W</Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {errorMsg ? <Text style={s.errorText}>{errorMsg}</Text> : null}

          <TouchableOpacity
            style={[s.submitBtn, submitting && s.btnDisabled]}
            disabled={submitting}
            onPress={() => onSubmitDrawing(assignedChain.id, strokes)}
          >
            <Send size={16} color="#FFFFFF" />
            <Text style={s.submitBtnText}>
              {submitting ? 'Submitting...' : 'Submit Drawing'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  // 3D. GUESS PHASE
  const prevDrawEntry = entries.find(
    (e) =>
      e.chain_id === assignedChain.id &&
      e.step_number === session.current_step - 1
  );
  const sketchStrokes = prevDrawEntry?.drawing_data || [];
  const cleanedGuess = guessText.trim();

  return (
    <View style={s.wrap}>
      <View style={s.card}>
        <View style={s.topRow}>
          <Text style={s.eyebrow}>
            STEP {session.current_step} OF {session.total_steps} • GUESS
          </Text>
          <View style={s.topRightTools}>
            <View style={[s.timerBadge, { borderColor: timerColor }]}>
              <Clock size={13} color={timerColor} />
              <Text style={[s.timerBadgeText, { color: timerColor }]}>
                {formatClock(secondsLeft)}
              </Text>
            </View>
            <TouchableOpacity style={s.muteBtn} onPress={onToggleMute}>
              {isMuted ? (
                <VolumeX size={15} color={Colors.accent.crimson} />
              ) : (
                <Volume2 size={15} color={Colors.text.primary} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={s.progressTrack}>
          <View
            style={[
              s.progressFill,
              {
                width: `${Math.round(progressRatio * 100)}%`,
                backgroundColor: timerColor,
              },
            ]}
          />
        </View>

        <View style={s.guessCanvasHeader}>
          <Text style={s.guessCanvasHint}>WHAT DID THEY DRAW?</Text>
          <TouchableOpacity
            style={s.zoomBtn}
            onPress={() => setZoomModalVisible(true)}
          >
            <ZoomIn size={14} color={Colors.text.primary} />
            <Text style={s.zoomBtnText}>Zoom</Text>
          </TouchableOpacity>
        </View>

        <NormalizedDrawingCanvas strokes={sketchStrokes} editable={false} />

        <View style={s.guessInputWrap}>
          <TextInput
            style={s.guessInput}
            value={guessText}
            onChangeText={(txt) => setGuessText(txt.replace(/[\r\n]+/g, ' '))}
            placeholder="What is this drawing?"
            placeholderTextColor={Colors.text.muted}
            maxLength={50}
            returnKeyType="send"
            onSubmitEditing={() => {
              if (cleanedGuess && !submitting) {
                onSubmitGuess(assignedChain.id, cleanedGuess);
              }
            }}
          />
          <Text style={s.charCounter}>{guessText.length}/50</Text>
        </View>

        {errorMsg ? <Text style={s.errorText}>{errorMsg}</Text> : null}

        <TouchableOpacity
          style={[
            s.submitBtn,
            (!cleanedGuess || submitting) && s.btnDisabled,
          ]}
          disabled={!cleanedGuess || submitting}
          onPress={() => onSubmitGuess(assignedChain.id, cleanedGuess)}
        >
          <Send size={16} color="#FFFFFF" />
          <Text style={s.submitBtnText}>
            {submitting ? 'Submitting...' : 'Submit Guess'}
          </Text>
        </TouchableOpacity>
      </View>

      {/* Fullscreen Sketch Zoom Modal */}
      <Modal
        visible={zoomModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setZoomModalVisible(false)}
      >
        <SafeAreaView style={s.zoomBackdrop} edges={['top', 'left', 'right', 'bottom']}>
          <View style={s.zoomModalCard}>
            <View style={s.zoomModalHeader}>
              <Text style={s.zoomModalTitle}>CLOSE-UP SKETCH VIEW</Text>
              <TouchableOpacity
                style={s.zoomCloseBtn}
                onPress={() => setZoomModalVisible(false)}
              >
                <X size={20} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            <NormalizedDrawingCanvas strokes={sketchStrokes} editable={false} />
          </View>
        </SafeAreaView>
      </Modal>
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
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  topRightTools: {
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
  metaChipsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '700',
  },
  inRingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  inRingText: {
    color: '#A7F3D0',
    fontSize: 14,
    fontWeight: '700',
    flex: 1,
  },
  spectatorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  spectatorText: {
    color: Colors.text.secondary,
    fontSize: 14,
    flex: 1,
    lineHeight: 19,
  },
  guideCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 8,
  },
  guideHeader: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  guideOverview: {
    color: Colors.text.primary,
    fontSize: 15,
    lineHeight: 20,
  },
  rulesBox: {
    gap: 5,
  },
  ruleStep: {
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 19,
  },
  rosterBox: {
    gap: 6,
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
    gap: 6,
  },
  rosterPill: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  rosterPillMine: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.16)',
  },
  rosterPillText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  warmupToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
  },
  warmupToggleText: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '800',
  },
  warmupBox: {
    gap: 8,
  },
  warmupToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  swatchesInline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  swatchSmall: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  smallGhostBtn: {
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
  smallGhostText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  waitingPill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
  },
  waitingText: {
    color: Colors.text.secondary,
    fontSize: 14,
    fontWeight: '700',
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  timerBadgeText: {
    fontSize: 15,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    height: 5,
    borderRadius: 3,
    backgroundColor: Colors.background.darkSteel,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3,
  },
  promptBox: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 4,
    alignItems: 'center',
  },
  promptLabel: {
    color: Colors.text.copper,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.7,
  },
  promptText: {
    color: Colors.text.primary,
    fontSize: 18,
    fontWeight: '900',
    textAlign: 'center',
  },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  brushRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brushChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  brushChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  brushDot: {},
  brushLabel: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  brushLabelActive: {
    color: '#FFFFFF',
  },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  utilityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  utilityText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  swatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  swatch: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchWhiteBorder: {
    borderWidth: 1.5,
    borderColor: '#64748B',
  },
  swatchSelected: {
    borderWidth: 3,
    borderColor: Colors.accent.copper,
    transform: [{ scale: 1.08 }],
  },
  whiteSwatchTag: {
    color: '#334155',
    fontSize: 12,
    fontWeight: '900',
  },
  submitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
  },
  submitBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  btnDisabled: {
    opacity: 0.45,
  },
  errorText: {
    color: Colors.accent.crimson,
    fontSize: 14,
    fontWeight: '700',
    textAlign: 'center',
  },
  lockedInHero: {
    alignItems: 'center',
    paddingVertical: 16,
    gap: 8,
  },
  lockedInTitle: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '900',
  },
  lockedInSub: {
    color: Colors.text.copper,
    fontSize: 16,
    fontWeight: '800',
  },
  readyGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  readyChip: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  readyChipDone: {
    borderColor: Colors.accent.emerald,
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
  },
  readyChipText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '700',
  },
  guessCanvasHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  guessCanvasHint: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  zoomBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  zoomBtnText: {
    color: Colors.text.primary,
    fontSize: 13,
    fontWeight: '800',
  },
  guessInputWrap: {
    gap: 4,
  },
  guessInput: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  charCounter: {
    color: Colors.text.muted,
    fontSize: 13,
    textAlign: 'right',
    fontWeight: '700',
  },
  zoomBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.88)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  zoomModalCard: {
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    padding: Spacing.md,
    gap: 12,
  },
  zoomModalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  zoomModalTitle: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 0.6,
  },
  zoomCloseBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.background.darkSteel,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
