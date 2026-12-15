import React, { useEffect, useState } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Clock, Eye, EyeOff, Volume2, VolumeX } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { MysteryCastTab } from '@/src/components/games/mystery/MysteryCastTab';
import { MysteryDossierTab } from '@/src/components/games/mystery/MysteryDossierTab';
import { MysteryFeedVoteTab } from '@/src/components/games/mystery/MysteryFeedVoteTab';
import { MysteryRevealView } from '@/src/components/games/mystery/MysteryRevealView';
import { MysteryTasksCluesTab } from '@/src/components/games/mystery/MysteryTasksCluesTab';
import {
  formatMysteryClock,
  MYSTERY_PHASE_META,
  NoirColors,
} from '@/src/data/murderMysteryMeta';
import {
  MysteryCastMember,
  MysteryPowerEvent,
  MysterySession,
  PlayerDossier,
} from '@/src/types/murderMystery';

type PlayerTab = 'dossier' | 'tasks' | 'cast' | 'feed';

interface MysteryPlayerViewProps {
  eventId: string;
  session: MysterySession;
  dossier: PlayerDossier;
  castRoster: MysteryCastMember[];
  publicFeed: MysteryPowerEvent[];
  currentUserId: string;
  remainingSec: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onCompleteObjective: (index: number, proof: Record<string, unknown>) => Promise<void>;
  onUsePower: (args: {
    targetUserId?: string;
    targetPin?: string;
    payload?: Record<string, unknown>;
  }) => Promise<any>;
  onSaveNotes: (notes: Record<string, string>) => Promise<void>;
  onSubmitBallot: (ballot: {
    accusedCharacterId: string;
    guessedMotiveKey: string;
    bestActorUserId: string | null;
    bestDressedUserId: string | null;
  }) => Promise<void>;
}

export function MysteryPlayerView({
  eventId,
  session,
  dossier,
  castRoster,
  publicFeed,
  currentUserId,
  remainingSec,
  isMuted,
  onToggleMute,
  onCompleteObjective,
  onUsePower,
  onSaveNotes,
  onSubmitBallot,
}: MysteryPlayerViewProps) {
  const [activeTab, setActiveTab] = useState<PlayerTab>('dossier');
  const [privacyUnlocked, setPrivacyUnlocked] = useState(false);

  // Auto-open Feed & Vote when Voting begins
  useEffect(() => {
    if (session.phase === 'voting') {
      setActiveTab('feed');
    }
  }, [session.phase]);

  const phaseMeta = MYSTERY_PHASE_META[session.phase];
  const isReveal =
    session.phase === 'solution_reveal' || session.phase === 'completed';
  const showTimer =
    session.phase === 'act1_mingle' || session.phase === 'act2_investigation';
  const isPaused = session.paused_remaining_sec !== null;

  return (
    <View style={s.wrap}>
      {/* Sticky Noir HUD Header */}
      <View style={s.hudHeader}>
        <View style={s.hudTop}>
          <View style={{ flex: 1 }}>
            <Text style={s.packLabel} numberOfLines={1}>
              {dossier.pack_title.toUpperCase()}
            </Text>
            <View style={s.phaseRow}>
              <View style={[s.phasePill, { backgroundColor: phaseMeta.accent }]}>
                <Text style={s.phasePillText}>{phaseMeta.shortLabel}</Text>
              </View>
              {showTimer ? (
                <View style={s.timerWrap}>
                  <Clock size={13} color={NoirColors.gold} />
                  <Text style={s.timerText}>
                    {formatMysteryClock(remainingSec)}
                    {isPaused ? ' (PAUSED)' : ''}
                  </Text>
                </View>
              ) : null}
            </View>
          </View>

          <View style={s.hudActions}>
            <View style={s.pinPill}>
              <Text style={s.pinLabel}>PIN</Text>
              <Text style={s.pinVal}>#{dossier.player_pin}</Text>
            </View>
            <TouchableOpacity
              style={s.iconBtn}
              onPress={() => setPrivacyUnlocked((v) => !v)}
              accessibilityLabel="Toggle Privacy Shield"
            >
              {privacyUnlocked ? (
                <EyeOff size={16} color={NoirColors.crimson} />
              ) : (
                <Eye size={16} color={NoirColors.gold} />
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={s.iconBtn}
              onPress={onToggleMute}
              accessibilityLabel="Toggle sound effects"
            >
              {isMuted ? (
                <VolumeX size={16} color={Colors.text.muted} />
              ) : (
                <Volume2 size={16} color={Colors.text.primary} />
              )}
            </TouchableOpacity>
          </View>
        </View>

        {!isReveal ? (
          <View style={s.tabBar}>
            {(
              [
                { id: 'dossier', label: 'Dossier' },
                { id: 'tasks', label: 'Tasks & Clues' },
                { id: 'cast', label: 'Power & Cast' },
                {
                  id: 'feed',
                  label: session.phase === 'voting' ? 'VOTE NOW' : 'Feed / Vote',
                },
              ] as Array<{ id: PlayerTab; label: string }>
            ).map((t) => {
              const active = activeTab === t.id;
              return (
                <Pressable
                  key={t.id}
                  style={[
                    s.tabBtn,
                    active && s.tabBtnActive,
                    t.id === 'feed' && session.phase === 'voting' && !active && s.tabBtnAlert,
                  ]}
                  onPress={() => setActiveTab(t.id)}
                >
                  <Text style={[s.tabText, active && s.tabTextActive]} numberOfLines={1}>
                    {t.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>

      {isReveal ? (
        <MysteryRevealView session={session} dossier={dossier} />
      ) : activeTab === 'dossier' ? (
        <MysteryDossierTab
          dossier={dossier}
          currentUserId={currentUserId}
          privacyUnlocked={privacyUnlocked}
          onTogglePrivacy={() => setPrivacyUnlocked((v) => !v)}
        />
      ) : activeTab === 'tasks' ? (
        <MysteryTasksCluesTab
          eventId={eventId}
          phase={session.phase}
          dossier={dossier}
          currentUserId={currentUserId}
          castRoster={castRoster}
          onCompleteObjective={onCompleteObjective}
        />
      ) : activeTab === 'cast' ? (
        <MysteryCastTab
          phase={session.phase}
          dossier={dossier}
          currentUserId={currentUserId}
          castRoster={castRoster}
          onUsePower={onUsePower}
          onSaveNotes={onSaveNotes}
        />
      ) : (
        <MysteryFeedVoteTab
          phase={session.phase}
          dossier={dossier}
          castRoster={castRoster}
          publicFeed={publicFeed}
          currentUserId={currentUserId}
          onSubmitBallot={onSubmitBallot}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  hudHeader: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 10,
  },
  hudTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  packLabel: { color: Colors.text.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  phaseRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 },
  phasePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  phasePillText: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  timerWrap: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  timerText: { color: NoirColors.gold, fontSize: 15, fontWeight: '900' },
  hudActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pinPill: {
    backgroundColor: Colors.background.inputBg,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    alignItems: 'center',
  },
  pinLabel: { color: Colors.text.muted, fontSize: 9, fontWeight: '800' },
  pinVal: { color: NoirColors.gold, fontSize: 13, fontWeight: '900' },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: { flexDirection: 'row', gap: 6 },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  tabBtnActive: {
    backgroundColor: NoirColors.crimson,
    borderColor: NoirColors.crimson,
  },
  tabBtnAlert: {
    borderColor: NoirColors.gold,
    backgroundColor: NoirColors.goldSoft,
  },
  tabText: { color: Colors.text.secondary, fontSize: 11, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
});
