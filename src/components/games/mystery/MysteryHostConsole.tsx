import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Clock,
  FilePlus2,
  Megaphone,
  Monitor,
  Pause,
  Play,
  Plus,
  Skull,
  Volume2,
  VolumeX,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { MysteryRevealView } from '@/src/components/games/mystery/MysteryRevealView';
import {
  formatMysteryClock,
  MYSTERY_PHASE_META,
  NoirColors,
} from '@/src/data/murderMysteryMeta';
import { buildRuntimeAppUrl } from '@/src/lib/runtimeUrls';
import {
  MysteryHostTelemetry,
  MysteryPhase,
  MysterySession,
  PlayerDossier,
} from '@/src/types/murderMystery';

function notify(title: string, msg: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${msg}`);
    return;
  }
  Alert.alert(title, msg);
}

interface MysteryHostConsoleProps {
  inviteCode: string;
  session: MysterySession;
  telemetry: MysteryHostTelemetry | null;
  dossier: PlayerDossier | null;
  remainingSec: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onAdvancePhase: (nextPhase: MysteryPhase, revealStep?: number) => Promise<void>;
  onTimerAction: (action: 'pause' | 'resume' | 'add_time', deltaSec?: number) => Promise<void>;
  onDropPublicClue: () => Promise<void>;
  onResetToLobby: () => void;
  playerViewNode: React.ReactNode;
}

export function MysteryHostConsole({
  inviteCode,
  session,
  telemetry,
  dossier,
  remainingSec,
  isMuted,
  onToggleMute,
  onAdvancePhase,
  onTimerAction,
  onDropPublicClue,
  onResetToLobby,
  playerViewNode,
}: MysteryHostConsoleProps) {
  const [hostTab, setHostTab] = useState<'console' | 'player'>('console');
  const [busy, setBusy] = useState(false);

  const phaseMeta = MYSTERY_PHASE_META[session.phase];
  const isPaused = session.paused_remaining_sec !== null;
  const showTimer =
    session.phase === 'act1_mingle' || session.phase === 'act2_investigation';
  const tvUrl = inviteCode ? buildRuntimeAppUrl(`tv/${inviteCode}`) : '';

  const runAction = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e: any) {
      notify('Host Action Failed', e?.message || 'Could not update session.');
    } finally {
      setBusy(false);
    }
  };

  const handleShareTv = async () => {
    if (!tvUrl) return;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(tvUrl);
        window.alert(`Big Screen TV URL copied:\n${tvUrl}`);
        return;
      }
      await Share.share({
        message: `Open Murder Mystery Big Screen TV:\n${tvUrl}`,
        url: tvUrl,
      });
    } catch {
      Alert.alert('Big Screen TV URL', tvUrl);
    }
  };

  // Determine Teleprompter script for current phase
  const getPhaseScripts = (): Array<{ title: string; body: string }> => {
    if (!telemetry?.scripts) return [];
    const sc = telemetry.scripts;
    if (session.phase === 'act1_mingle') {
      const list = [];
      if (sc.welcome) list.push({ title: 'ACT 1 WELCOME SCRIPT', body: sc.welcome });
      if (sc.toast) list.push({ title: 'CUE FOR MURDER (THE TOAST)', body: sc.toast });
      return list;
    }
    if (session.phase === 'murder_reveal') {
      return sc.death_announcement
        ? [{ title: 'DEATH ANNOUNCEMENT', body: sc.death_announcement }]
        : [];
    }
    if (session.phase === 'act2_investigation') {
      return sc.death_announcement
        ? [{ title: 'ACT 2 INVESTIGATION BRIEF', body: sc.death_announcement }]
        : [];
    }
    if (session.phase === 'voting') {
      return sc.voting ? [{ title: 'OPENING THE BALLOTS', body: sc.voting }] : [];
    }
    if (session.phase === 'solution_reveal' || session.phase === 'completed') {
      const list = [];
      if (sc.reveal) list.push({ title: 'SOLUTION REVEAL SCRIPT', body: sc.reveal });
      if (sc.awards) list.push({ title: 'AWARDS READOUT', body: sc.awards });
      return list;
    }
    return [];
  };

  const renderPrimaryCta = () => {
    if (session.phase === 'act1_mingle') {
      return (
        <TouchableOpacity
          style={[s.primaryCta, { backgroundColor: NoirColors.crimson }]}
          disabled={busy}
          onPress={() => void runAction(() => onAdvancePhase('murder_reveal'))}
        >
          <Skull size={18} color="#FFFFFF" />
          <Text style={s.primaryCtaText}>TRIGGER MURDER (End Toast)</Text>
        </TouchableOpacity>
      );
    }
    if (session.phase === 'murder_reveal') {
      return (
        <TouchableOpacity
          style={[s.primaryCta, { backgroundColor: NoirColors.gold }]}
          disabled={busy}
          onPress={() => void runAction(() => onAdvancePhase('act2_investigation'))}
        >
          <Play size={18} color="#14111D" fill="#14111D" />
          <Text style={[s.primaryCtaText, { color: '#14111D' }]}>
            Start Act 2 Investigation
          </Text>
        </TouchableOpacity>
      );
    }
    if (session.phase === 'act2_investigation') {
      return (
        <TouchableOpacity
          style={[s.primaryCta, { backgroundColor: Colors.accent.copper }]}
          disabled={busy}
          onPress={() => void runAction(() => onAdvancePhase('voting'))}
        >
          <Text style={s.primaryCtaText}>Open Official Police Report Ballots</Text>
        </TouchableOpacity>
      );
    }
    if (session.phase === 'voting') {
      return (
        <TouchableOpacity
          style={[s.primaryCta, { backgroundColor: NoirColors.crimson }]}
          disabled={busy}
          onPress={() => void runAction(() => onAdvancePhase('solution_reveal', 1))}
        >
          <Text style={s.primaryCtaText}>Close Ballots & Reveal Accused (Beat 1)</Text>
        </TouchableOpacity>
      );
    }
    if (session.phase === 'solution_reveal') {
      const step = Math.max(1, session.reveal_step || 1);
      if (step < 4) {
        const labels: Record<number, string> = {
          1: 'Beat 2: Reveal True Killer & Motive',
          2: 'Beat 3: Killer Confession Script',
          3: 'Beat 4: Show Awards Podium',
        };
        return (
          <TouchableOpacity
            style={[s.primaryCta, { backgroundColor: NoirColors.gold }]}
            disabled={busy}
            onPress={() =>
              void runAction(() => onAdvancePhase('solution_reveal', step + 1))
            }
          >
            <Text style={[s.primaryCtaText, { color: '#14111D' }]}>
              {labels[step] || 'Next Beat'}
            </Text>
          </TouchableOpacity>
        );
      }
      return (
        <TouchableOpacity
          style={[s.primaryCta, { backgroundColor: NoirColors.emerald }]}
          disabled={busy}
          onPress={() => void runAction(() => onAdvancePhase('completed', 4))}
        >
          <Text style={[s.primaryCtaText, { color: '#052E20' }]}>
            Archive Mystery Session
          </Text>
        </TouchableOpacity>
      );
    }
    return (
      <TouchableOpacity
        style={[s.primaryCta, { backgroundColor: Colors.accent.copper }]}
        onPress={onResetToLobby}
      >
        <Text style={s.primaryCtaText}>Start a New Murder Mystery</Text>
      </TouchableOpacity>
    );
  };

  return (
    <View style={s.wrap}>
      {session.phase !== 'completed' ? (
        <HostActiveRoundBar
          gameLabel="Murder Mystery"
          statusText={`${phaseMeta.label}${
            showTimer ? ` • ${formatMysteryClock(remainingSec)}` : ''
          }`}
          stopLabel="End Mystery"
          confirmTitle="End Murder Mystery Early?"
          confirmMessage="This closes voting/acts and archives the current Murder Mystery session."
          onStopRound={() => onAdvancePhase('completed', 4)}
          secondaryActions={
            <View style={s.barTools}>
              <TouchableOpacity style={s.barToolBtn} onPress={onToggleMute}>
                {isMuted ? (
                  <VolumeX size={14} color="#FFFFFF" />
                ) : (
                  <Volume2 size={14} color="#FFFFFF" />
                )}
                <Text style={s.barToolText}>{isMuted ? 'Muted' : 'Audio On'}</Text>
              </TouchableOpacity>
              {tvUrl ? (
                <TouchableOpacity style={s.barToolBtn} onPress={() => void handleShareTv()}>
                  <Monitor size={14} color={NoirColors.gold} />
                  <Text style={s.barToolText}>TV Link</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          }
        />
      ) : null}

      {/* Switch between Host Console and Host's own Dossier if participating */}
      {session.host_participates && dossier ? (
        <View style={s.modeSwitchRow}>
          <Pressable
            style={[s.modeTab, hostTab === 'console' && s.modeTabActive]}
            onPress={() => setHostTab('console')}
          >
            <Text style={[s.modeTabText, hostTab === 'console' && s.modeTabTextActive]}>
              Host Console
            </Text>
          </Pressable>
          <Pressable
            style={[s.modeTab, hostTab === 'player' && s.modeTabActive]}
            onPress={() => setHostTab('player')}
          >
            <Text style={[s.modeTabText, hostTab === 'player' && s.modeTabTextActive]}>
              My Dossier ({dossier.character_name})
            </Text>
          </Pressable>
        </View>
      ) : null}

      {hostTab === 'player' && dossier ? (
        playerViewNode
      ) : (
        <View style={{ gap: 12 }}>
          {/* Phase Stepper & Timer Card */}
          <View style={s.card}>
            <View style={s.headRow}>
              <Text style={s.sectionTitle}>PHASE CONTROLLER</Text>
              <View style={[s.phasePill, { backgroundColor: phaseMeta.accent }]}>
                <Text style={s.phasePillText}>{phaseMeta.shortLabel}</Text>
              </View>
            </View>

            {showTimer ? (
              <View style={s.timerBar}>
                <View style={s.timerLeft}>
                  <Clock size={18} color={NoirColors.gold} />
                  <Text style={s.timerBig}>
                    {formatMysteryClock(remainingSec)}
                    {isPaused ? ' PAUSED' : ''}
                  </Text>
                </View>
                <View style={s.timerBtns}>
                  <TouchableOpacity
                    style={s.smallBtn}
                    disabled={busy}
                    onPress={() =>
                      void runAction(() =>
                        onTimerAction(isPaused ? 'resume' : 'pause')
                      )
                    }
                  >
                    {isPaused ? (
                      <Play size={14} color="#FFFFFF" />
                    ) : (
                      <Pause size={14} color="#FFFFFF" />
                    )}
                    <Text style={s.smallBtnText}>{isPaused ? 'Resume' : 'Pause'}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={s.smallBtn}
                    disabled={busy}
                    onPress={() => void runAction(() => onTimerAction('add_time', 300))}
                  >
                    <Plus size={14} color="#FFFFFF" />
                    <Text style={s.smallBtnText}>5m</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}

            {busy ? <ActivityIndicator size="small" color={NoirColors.gold} /> : null}
            {renderPrimaryCta()}
          </View>

          {/* Live Room Telemetry & Public Clue Drop */}
          {telemetry ? (
            <View style={s.card}>
              <Text style={s.sectionTitle}>LIVE ROOM TELEMETRY</Text>
              <View style={s.statGrid}>
                <View style={s.statBox}>
                  <Text style={s.statVal}>{telemetry.player_count}</Text>
                  <Text style={s.statLbl}>Players</Text>
                </View>
                <View style={s.statBox}>
                  <Text style={s.statVal}>
                    {telemetry.objectives_completed}/{telemetry.objectives_total}
                  </Text>
                  <Text style={s.statLbl}>Objectives</Text>
                </View>
                <View style={s.statBox}>
                  <Text style={s.statVal}>
                    {telemetry.private_clues_unlocked + telemetry.public_clues_count}
                  </Text>
                  <Text style={s.statLbl}>Clues Out</Text>
                </View>
                <View style={s.statBox}>
                  <Text style={s.statVal}>
                    {telemetry.ballots_submitted}/{telemetry.player_count}
                  </Text>
                  <Text style={s.statLbl}>Ballots</Text>
                </View>
              </View>

              {(session.phase === 'act1_mingle' ||
                session.phase === 'act2_investigation') &&
              telemetry.remaining_unused_clues > 0 ? (
                <TouchableOpacity
                  style={s.dropClueBtn}
                  disabled={busy}
                  onPress={() => void runAction(onDropPublicClue)}
                >
                  <FilePlus2 size={15} color={NoirColors.gold} />
                  <Text style={s.dropClueText}>
                    Drop Public Clue to Room & TV ({telemetry.remaining_unused_clues} unused)
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          {/* Context-Aware Host Teleprompter */}
          {getPhaseScripts().map((sc) => (
            <View key={sc.title} style={s.teleprompterCard}>
              <View style={s.headRow}>
                <Megaphone size={15} color={NoirColors.gold} />
                <Text style={s.teleprompterTitle}>{sc.title}</Text>
              </View>
              <Text style={s.teleprompterBody}>{sc.body}</Text>
            </View>
          ))}

          {/* Show Reveal & Awards summary on Host Console during finale */}
          {session.phase === 'solution_reveal' || session.phase === 'completed' ? (
            <MysteryRevealView session={session} dossier={dossier} />
          ) : null}
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  barTools: { flexDirection: 'row', gap: 8 },
  barToolBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  barToolText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  modeSwitchRow: { flexDirection: 'row', gap: 8 },
  modeTab: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  modeTabActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  modeTabText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '800' },
  modeTabTextActive: { color: '#FFFFFF' },
  card: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  sectionTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  phasePill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: BorderRadius.sm },
  phasePillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  timerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  timerLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timerBig: { color: NoirColors.gold, fontSize: 22, fontWeight: '900' },
  timerBtns: { flexDirection: 'row', gap: 6 },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.background.darkSteel,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  smallBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  primaryCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  primaryCtaText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900', textAlign: 'center' },
  statGrid: { flexDirection: 'row', gap: 8 },
  statBox: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
    alignItems: 'center',
  },
  statVal: { color: Colors.text.primary, fontSize: 18, fontWeight: '900' },
  statLbl: { color: Colors.text.muted, fontSize: 11, fontWeight: '700', marginTop: 2 },
  dropClueBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingVertical: 11,
  },
  dropClueText: { color: '#FDE68A', fontSize: 13, fontWeight: '800' },
  teleprompterCard: {
    backgroundColor: Colors.background.card,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  teleprompterTitle: { flex: 1, color: NoirColors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  teleprompterBody: {
    color: Colors.text.primary,
    fontSize: 15,
    lineHeight: 22,
    fontStyle: 'italic',
    fontWeight: '600',
  },
});
