import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, FileText, Gavel, Radio } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import {
  MysteryCastMember,
  MysteryPhase,
  MysteryPowerEvent,
  PlayerDossier,
} from '@/src/types/murderMystery';

function showAlert(title: string, msg: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${msg}`);
    return;
  }
  Alert.alert(title, msg);
}

interface MysteryFeedVoteTabProps {
  phase: MysteryPhase;
  dossier: PlayerDossier;
  castRoster: MysteryCastMember[];
  publicFeed: MysteryPowerEvent[];
  currentUserId: string | null;
  onSubmitBallot: (ballot: {
    accusedCharacterId: string;
    guessedMotiveKey: string;
    bestActorUserId: string | null;
    bestDressedUserId: string | null;
  }) => Promise<void>;
}

export function MysteryFeedVoteTab({
  phase,
  dossier,
  castRoster,
  publicFeed,
  currentUserId,
  onSubmitBallot,
}: MysteryFeedVoteTabProps) {
  const [accusedCharId, setAccusedCharId] = useState<string>(
    dossier.my_ballot?.accused_character_id || ''
  );
  const [motiveKey, setMotiveKey] = useState<string>(
    dossier.my_ballot?.guessed_motive_key || ''
  );
  const [bestActorId, setBestActorId] = useState<string | null>(
    dossier.my_ballot?.best_actor_user_id || null
  );
  const [bestDressedId, setBestDressedId] = useState<string | null>(
    dossier.my_ballot?.best_dressed_user_id || null
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (dossier.my_ballot) {
      setAccusedCharId(dossier.my_ballot.accused_character_id);
      setMotiveKey(dossier.my_ballot.guessed_motive_key);
      setBestActorId(dossier.my_ballot.best_actor_user_id);
      setBestDressedId(dossier.my_ballot.best_dressed_user_id);
    }
  }, [dossier.my_ballot]);

  const suspectCharacters = castRoster.filter((c) => Boolean(c.character_id));
  const publicClues = dossier.unlocked_clues.filter((c) => c.is_public);
  const isVoting = phase === 'voting';

  const handleVote = async () => {
    if (!accusedCharId) {
      showAlert('Select Suspect', 'Choose who you believe killed the victim.');
      return;
    }
    if (!motiveKey) {
      showAlert('Select Motive', 'Choose the killer’s true motive.');
      return;
    }
    setSubmitting(true);
    try {
      await onSubmitBallot({
        accusedCharacterId: accusedCharId,
        guessedMotiveKey: motiveKey,
        bestActorUserId: bestActorId,
        bestDressedUserId: bestDressedId,
      });
    } catch (e: any) {
      showAlert('Vote Error', e?.message || 'Could not submit ballot.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <View style={s.wrap}>
      {isVoting ? (
        <View style={s.ballotCard}>
          <View style={s.headRow}>
            <Gavel size={18} color={NoirColors.crimson} />
            <Text style={s.ballotTitle}>OFFICIAL POLICE REPORT BALLOT</Text>
          </View>
          <Text style={s.ballotSub}>
            Lock in your final accusation, motive, and room awards before the Host closes voting.
          </Text>

          {dossier.my_ballot ? (
            <View style={s.submittedBanner}>
              <CheckCircle2 size={16} color={NoirColors.emerald} />
              <Text style={s.submittedText}>
                Ballot locked in! You can update your picks until voting closes.
              </Text>
            </View>
          ) : null}

          <Text style={s.fieldLabel}>1. SUSPECTED KILLER *</Text>
          <View style={s.optionGrid}>
            {suspectCharacters.map((c) => {
              const cid = c.character_id as string;
              const active = accusedCharId === cid;
              return (
                <Pressable
                  key={c.user_id}
                  style={[s.optionChip, active && s.optionChipActive]}
                  onPress={() => setAccusedCharId(cid)}
                >
                  <Text style={[s.optionMain, active && s.optionMainActive]}>
                    {c.character_name}
                  </Text>
                  <Text style={s.optionSub}>{c.display_name}</Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={s.fieldLabel}>2. KILLER MOTIVE *</Text>
          <View style={s.motiveList}>
            {dossier.motive_options.map((m) => {
              const active = motiveKey === m.key;
              return (
                <Pressable
                  key={m.key}
                  style={[s.motiveRow, active && s.motiveRowActive]}
                  onPress={() => setMotiveKey(m.key)}
                >
                  <Text style={[s.motiveText, active && s.motiveTextActive]}>
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={s.fieldLabel}>3. BEST ACTOR (OPTIONAL)</Text>
          <View style={s.pillWrap}>
            {castRoster
              .filter((c) => c.user_id !== currentUserId)
              .map((c) => {
                const active = bestActorId === c.user_id;
                return (
                  <Pressable
                    key={`actor_${c.user_id}`}
                    style={[s.awardChip, active && s.awardChipActive]}
                    onPress={() => setBestActorId(active ? null : c.user_id)}
                  >
                    <Text style={[s.awardText, active && s.awardTextActive]}>
                      {c.display_name}
                    </Text>
                  </Pressable>
                );
              })}
          </View>

          <Text style={s.fieldLabel}>4. BEST DRESSED (OPTIONAL)</Text>
          <View style={s.pillWrap}>
            {castRoster
              .filter((c) => c.user_id !== currentUserId)
              .map((c) => {
                const active = bestDressedId === c.user_id;
                return (
                  <Pressable
                    key={`dress_${c.user_id}`}
                    style={[s.awardChip, active && s.awardChipActive]}
                    onPress={() => setBestDressedId(active ? null : c.user_id)}
                  >
                    <Text style={[s.awardText, active && s.awardTextActive]}>
                      {c.display_name}
                    </Text>
                  </Pressable>
                );
              })}
          </View>

          <TouchableOpacity
            style={[s.submitBtn, submitting && { opacity: 0.6 }]}
            disabled={submitting}
            onPress={() => void handleVote()}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <Text style={s.submitBtnText}>
                {dossier.my_ballot ? 'Update Official Ballot' : 'Submit Official Ballot'}
              </Text>
            )}
          </TouchableOpacity>
        </View>
      ) : null}

      {/* Public Evidence & Room Feed */}
      <View style={s.feedCard}>
        <View style={s.headRow}>
          <Radio size={16} color={NoirColors.gold} />
          <Text style={s.feedTitle}>ROOM EVIDENCE & BREAKING FEED</Text>
        </View>

        {dossier.victim_cause_of_death ? (
          <View style={s.deathSummary}>
            <Text style={s.deathHead}>AUTOPSY REPORT: {dossier.victim_name.toUpperCase()}</Text>
            <Text style={s.deathBody}>{dossier.victim_cause_of_death}</Text>
          </View>
        ) : null}

        {publicClues.length > 0 ? (
          <View style={{ gap: 8 }}>
            {publicClues.map((clue) => (
              <View key={clue.id} style={s.publicClueRow}>
                <FileText size={14} color={NoirColors.gold} />
                <Text style={s.publicClueText}>
                  Clue #{clue.clue_number}: {clue.clue_text}
                </Text>
              </View>
            ))}
          </View>
        ) : null}

        {publicFeed.length === 0 && publicClues.length === 0 ? (
          <Text style={s.emptyText}>
            No public bulletins yet. Morgan’s Will, Scarlett’s Marks, Trixie’s Breaking News, and Host Clue Drops appear here live.
          </Text>
        ) : (
          <View style={{ gap: 8 }}>
            {publicFeed.map((evt) => (
              <View key={evt.id} style={s.feedItem}>
                <Text style={s.feedItemText}>
                  {evt.payload?.summary_text || `${evt.power_code} triggered`}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  ballotCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.crimson,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ballotTitle: { color: NoirColors.crimson, fontSize: 14, fontWeight: '900', letterSpacing: 0.7 },
  ballotSub: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19 },
  submittedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NoirColors.emeraldSoft,
    borderColor: NoirColors.emerald,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  submittedText: { flex: 1, color: '#D1FAE5', fontSize: 12, fontWeight: '700' },
  fieldLabel: { color: NoirColors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 0.6, marginTop: 4 },
  optionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  optionChip: {
    width: '48%',
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 2,
  },
  optionChipActive: { borderColor: NoirColors.crimson, backgroundColor: NoirColors.crimsonGlow },
  optionMain: { color: Colors.text.primary, fontSize: 14, fontWeight: '800' },
  optionMainActive: { color: '#FFFFFF' },
  optionSub: { color: Colors.text.muted, fontSize: 11 },
  motiveList: { gap: 8 },
  motiveRow: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 11,
  },
  motiveRowActive: { borderColor: NoirColors.gold, backgroundColor: NoirColors.goldSoft },
  motiveText: { color: Colors.text.secondary, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  motiveTextActive: { color: '#FFFFFF', fontWeight: '800' },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  awardChip: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  awardChipActive: { borderColor: Colors.accent.copper, backgroundColor: Colors.accent.copper },
  awardText: { color: Colors.text.secondary, fontSize: 12, fontWeight: '700' },
  awardTextActive: { color: '#FFFFFF' },
  submitBtn: {
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  submitBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  feedCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  feedTitle: { color: NoirColors.gold, fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  deathSummary: {
    backgroundColor: NoirColors.crimsonGlow,
    borderColor: NoirColors.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 4,
  },
  deathHead: { color: '#FFD6DE', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  deathBody: { color: '#FFFFFF', fontSize: 13, lineHeight: 19, fontWeight: '600' },
  publicClueRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: NoirColors.goldSoft,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  publicClueText: { flex: 1, color: '#FEF3C7', fontSize: 13, lineHeight: 19, fontWeight: '700' },
  emptyText: { color: Colors.text.muted, fontSize: 13, lineHeight: 19 },
  feedItem: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  feedItemText: { color: Colors.text.primary, fontSize: 13, lineHeight: 18 },
});
