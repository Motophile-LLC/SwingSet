import React, { useState } from 'react';
import {
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ChevronDown,
  ChevronUp,
  Pause,
  Play,
  PlusCircle,
  SkipForward,
  Square,
  ThumbsDown,
  ThumbsUp,
  UserX,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { GAME_SKINS } from '../config/gameSkins';
import { HostIntroBox } from './HostIntroBox';
import {
  BlockState,
  EventAttendee,
  GameSkinId,
  LiveRoundBroadcast,
  TimelineBlock,
} from '../types/swingset';

interface HostLiveDashboardProps {
  eventTitle: string;
  blocks: TimelineBlock[];
  attendees: EventAttendee[];
  liveRound: LiveRoundBroadcast | null;
  onTransitionBlock: (block: TimelineBlock, nextState: BlockState) => Promise<void>;
  onExtendMingle: (seconds: number) => Promise<void>;
  onTogglePause: (paused: boolean) => Promise<void>;
  onRateBlock: (blockId: string, rating: 1 | 2 | 3) => Promise<void>;
  onRemoveAttendeeConfirmed: (attendeeId: string) => Promise<void>;
}

export const HostLiveDashboard: React.FC<HostLiveDashboardProps> = ({
  eventTitle,
  blocks,
  attendees,
  liveRound,
  onTransitionBlock,
  onExtendMingle,
  onTogglePause,
  onRateBlock,
  onRemoveAttendeeConfirmed,
}) => {
  const [confirmRemoveStep1Id, setConfirmRemoveStep1Id] = useState<string | null>(null);
  const [rosterExpandedOverride, setRosterExpandedOverride] = useState<boolean | null>(null);

  const activeAttendees = attendees.filter((a) => !a.is_removed && a.is_checked_in);
  const isRosterExpanded =
    rosterExpandedOverride !== null ? rosterExpandedOverride : activeAttendees.length <= 6;

  // Two-step confirmation guard for emergency attendee removal
  const handleEmergencyRemovePress = (attendee: EventAttendee) => {
    if (confirmRemoveStep1Id !== attendee.id) {
      setConfirmRemoveStep1Id(attendee.id);
      return;
    }

    const msg = `Remove ${attendee.display_name} from ${eventTitle}? This action cannot be undone.`;
    if (Platform.OS === 'web') {
      setConfirmRemoveStep1Id(null);
      if (typeof window !== 'undefined' && window.confirm(msg)) {
        void onRemoveAttendeeConfirmed(attendee.id);
      }
      return;
    }

    Alert.alert('Confirm Permanent Removal', msg, [
      {
        text: 'Cancel',
        style: 'cancel',
        onPress: () => setConfirmRemoveStep1Id(null),
      },
      {
        text: 'Remove Attendee',
        style: 'destructive',
        onPress: async () => {
          setConfirmRemoveStep1Id(null);
          await onRemoveAttendeeConfirmed(attendee.id);
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Live Round Quick Controls */}
      {liveRound ? (
        <View style={styles.liveCard}>
          <Text style={styles.liveBadge}>
            LIVE: {liveRound.phase.toUpperCase()} ({liveRound.skin_id})
          </Text>
          <View style={styles.rowBtns}>
            <Pressable
              style={styles.ctrlBtn}
              onPress={() => onTogglePause(!liveRound.is_paused)}
            >
              {liveRound.is_paused ? (
                <Play color={Colors.accent.emerald} size={17} />
              ) : (
                <Pause color={Colors.accent.copper} size={17} />
              )}
              <Text style={styles.ctrlText}>{liveRound.is_paused ? 'Resume' : 'Pause'}</Text>
            </Pressable>

            {liveRound.phase === 'mingle' ? (
              <Pressable style={styles.ctrlBtn} onPress={() => onExtendMingle(60)}>
                <PlusCircle color={Colors.text.copper} size={17} />
                <Text style={styles.ctrlText}>+1 Min Mingle</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      ) : null}

      {/* Linear Event Timeline Blocks */}
      <Text style={styles.sectionTitle}>EVENT TIMELINE</Text>
      {blocks.map((block) => {
        const isBlockActive = block.state === 'active' || block.state === 'paused';
        const skinId = block.config?.skin_id as GameSkinId | undefined;
        const skin = skinId && GAME_SKINS[skinId] ? GAME_SKINS[skinId] : null;
        const showIntro =
          skin &&
          block.state !== 'ended' &&
          block.state !== 'ended_early' &&
          block.state !== 'skipped';

        return (
          <View key={block.id} style={styles.blockCard}>
            <View style={styles.blockTop}>
              <View style={{ flex: 1 }}>
                <Text style={styles.blockState}>{block.state.toUpperCase()}</Text>
                <Text style={styles.blockTitle}>{block.title}</Text>
                <Text style={styles.blockMeta}>
                  Target: {block.target_bucket} • {block.duration_minutes}m
                </Text>
              </View>
            </View>

            {showIntro ? (
              <HostIntroBox
                gameTitle={skin.name}
                readAloudScript={skin.hostIntro.readAloudScript}
                howToPlay={skin.hostIntro.howToPlay}
                defaultExpanded={false}
                isRoundActive={isBlockActive}
              />
            ) : null}

            <View style={styles.rowBtns}>
              {(block.state === 'planned' || block.state === 'announced') && (
                <>
                  <Pressable
                    style={[styles.ctrlBtn, styles.primaryBtn]}
                    onPress={() => onTransitionBlock(block, 'active')}
                  >
                    <Play color="#FFFFFF" size={16} />
                    <Text style={styles.primaryBtnText}>Launch Now</Text>
                  </Pressable>
                  <Pressable
                    style={styles.ctrlBtn}
                    onPress={() => onTransitionBlock(block, 'skipped')}
                  >
                    <SkipForward color={Colors.text.secondary} size={16} />
                    <Text style={styles.ctrlText}>Skip</Text>
                  </Pressable>
                </>
              )}

              {isBlockActive && (
                <Pressable
                  style={[styles.ctrlBtn, styles.dangerBtn]}
                  onPress={() => onTransitionBlock(block, 'ended_early')}
                >
                  <Square color="#FFFFFF" size={16} />
                  <Text style={styles.primaryBtnText}>End Early</Text>
                </Pressable>
              )}
            </View>

            {/* Post-Round Host Learning Loop Rating */}
            {(block.state === 'ended' || block.state === 'ended_early') && (
              <View style={styles.ratingRow}>
                <Text style={styles.ratingLabel}>Rate Round:</Text>
                <Pressable
                  style={[styles.rateBtn, block.host_rating === 3 && styles.rateBtnActive]}
                  onPress={() => onRateBlock(block.id, 3)}
                >
                  <ThumbsUp color={Colors.accent.emerald} size={15} />
                  <Text style={styles.rateText}>Worked Great</Text>
                </Pressable>
                <Pressable
                  style={[styles.rateBtn, block.host_rating === 1 && styles.rateBtnActive]}
                  onPress={() => onRateBlock(block.id, 1)}
                >
                  <ThumbsDown color={Colors.accent.crimson} size={15} />
                  <Text style={styles.rateText}>Skip Next Time</Text>
                </Pressable>
              </View>
            )}
          </View>
        );
      })}

      {/* Attendee Roster & 2-Step Emergency Moderation */}
      <Pressable
        style={styles.rosterSectionHeader}
        onPress={() => setRosterExpandedOverride(!isRosterExpanded)}
      >
        <View style={{ flex: 1 }}>
          <Text style={styles.sectionTitle}>
            CHECKED-IN ROSTER ({activeAttendees.length})
          </Text>
        </View>
        {isRosterExpanded ? (
          <ChevronUp size={18} color={Colors.text.secondary} />
        ) : (
          <ChevronDown size={18} color={Colors.text.secondary} />
        )}
      </Pressable>

      {isRosterExpanded ? (
        activeAttendees.length === 0 ? (
          <Text style={styles.emptyRosterText}>No guests checked in yet.</Text>
        ) : (
          activeAttendees.map((att) => {
            const armed = confirmRemoveStep1Id === att.id;
            return (
              <View key={att.id} style={styles.rosterRow}>
                <View>
                  <Text style={styles.rosterName}>{att.display_name}</Text>
                  <Text style={styles.rosterSub}>{att.bucket_type.toUpperCase()}</Text>
                </View>
                <Pressable
                  style={[styles.removeBtn, armed && styles.removeBtnArmed]}
                  onPress={() => handleEmergencyRemovePress(att)}
                >
                  <UserX color={armed ? '#FFFFFF' : Colors.accent.crimson} size={16} />
                  <Text style={[styles.removeText, armed && { color: '#FFFFFF' }]}>
                    {armed ? 'Tap Again to Confirm' : 'Remove'}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: Spacing.md,
    gap: 14,
  },
  liveCard: {
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderColor: Colors.accent.copper,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  liveBadge: {
    color: Colors.text.copper,
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 0.7,
  },
  sectionTitle: {
    color: Colors.text.copper,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: 4,
  },
  rosterSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 4,
  },
  emptyRosterText: {
    color: Colors.text.muted,
    fontSize: 12,
    fontStyle: 'italic',
  },
  blockCard: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  blockTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  blockState: {
    color: Colors.accent.emerald,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  blockTitle: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
    marginTop: 2,
  },
  blockMeta: {
    color: Colors.text.secondary,
    fontSize: 12,
  },
  rowBtns: {
    flexDirection: 'row',
    gap: 10,
    flexWrap: 'wrap',
  },
  ctrlBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: BorderRadius.sm,
  },
  primaryBtn: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  dangerBtn: {
    backgroundColor: Colors.accent.crimson,
    borderColor: Colors.accent.crimson,
  },
  ctrlText: {
    color: Colors.text.primary,
    fontWeight: '700',
    fontSize: 13,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 13,
  },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.border.steelGray,
  },
  ratingLabel: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '700',
  },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.card,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  rateBtnActive: {
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  rateText: {
    color: Colors.text.primary,
    fontSize: 12,
    fontWeight: '600',
  },
  rosterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: Colors.background.darkSteel,
    padding: 12,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  rosterName: {
    color: Colors.text.primary,
    fontWeight: '700',
    fontSize: 14,
  },
  rosterSub: {
    color: Colors.text.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  removeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 92, 122, 0.12)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
    borderColor: 'rgba(255, 92, 122, 0.45)',
  },
  removeBtnArmed: {
    backgroundColor: Colors.accent.crimson,
    borderColor: Colors.accent.crimson,
  },
  removeText: {
    color: Colors.accent.crimson,
    fontWeight: '700',
    fontSize: 12,
  },
});
