import React, { useEffect, useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  NotebookPen,
  Shield,
  Users,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { MysteryPowerWidget } from '@/src/components/games/mystery/MysteryPowerWidget';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import {
  MysteryCastMember,
  MysteryPhase,
  PlayerDossier,
} from '@/src/types/murderMystery';

interface MysteryCastTabProps {
  phase: MysteryPhase;
  dossier: PlayerDossier;
  currentUserId: string | null;
  castRoster: MysteryCastMember[];
  onUsePower: (args: {
    targetUserId?: string;
    targetPin?: string;
    payload?: Record<string, unknown>;
  }) => Promise<any>;
  onSaveNotes: (notes: Record<string, string>) => Promise<void>;
}

export function MysteryCastTab({
  phase,
  dossier,
  currentUserId,
  castRoster,
  onUsePower,
  onSaveNotes,
}: MysteryCastTabProps) {
  const [notes, setNotes] = useState<Record<string, string>>(
    () => dossier.suspect_notes || {}
  );
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setNotes(dossier.suspect_notes || {});
  }, [dossier.session_id]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  const handleNoteChange = (userId: string, text: string) => {
    const next = { ...notes, [userId]: text };
    setNotes(next);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      setSaving(true);
      void onSaveNotes(next).finally(() => setSaving(false));
    }, 650);
  };

  return (
    <View style={s.wrap}>
      <MysteryPowerWidget
        phase={phase}
        dossier={dossier}
        currentUserId={currentUserId}
        castRoster={castRoster}
        onUsePower={onUsePower}
      />

      <View style={s.card}>
        <View style={s.headRow}>
          <Users size={16} color={Colors.text.copper} />
          <Text style={s.sectionTitle}>CAST DIRECTORY & SUSPECT NOTES ({castRoster.length})</Text>
          {saving ? <Text style={s.savingText}>Saving...</Text> : null}
        </View>
        <Text style={s.sub}>
          Tap any guest to jot private alibi & suspicion notes (saved only to your phone).
        </Text>

        <View style={s.list}>
          {castRoster.map((member) => {
            const isMe = member.user_id === currentUserId;
            const expanded = expandedUserId === member.user_id;
            const myNote = notes[member.user_id] || '';
            const isRex = member.character_name.toLowerCase().includes('rex');

            return (
              <View key={member.user_id} style={[s.memberCard, isMe && s.memberCardMe]}>
                <TouchableOpacity
                  style={s.memberTop}
                  onPress={() =>
                    setExpandedUserId(expanded ? null : member.user_id)
                  }
                >
                  <View style={{ flex: 1 }}>
                    <View style={s.nameLine}>
                      <Text style={s.charName}>
                        {member.character_name} {isMe ? '(You)' : ''}
                      </Text>
                      {isRex ? (
                        <View
                          style={[
                            s.dutyPill,
                            {
                              backgroundColor: member.is_off_duty
                                ? NoirColors.emeraldSoft
                                : Colors.background.darkSteel,
                            },
                          ]}
                        >
                          <Shield
                            size={10}
                            color={member.is_off_duty ? NoirColors.emerald : Colors.text.muted}
                          />
                          <Text
                            style={[
                              s.dutyText,
                              {
                                color: member.is_off_duty
                                  ? NoirColors.emerald
                                  : Colors.text.muted,
                              },
                            ]}
                          >
                            {member.is_off_duty ? 'OFF DUTY' : 'ON DUTY'}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={s.playerSub}>
                      {member.display_name} • {member.archetype} • Prop: {member.prop_name}
                    </Text>
                  </View>

                  <View style={s.rightMeta}>
                    {member.lipstick_marks > 0 ? (
                      <View style={s.markPill}>
                        <AlertTriangle size={11} color={NoirColors.crimson} />
                        <Text style={s.markPillText}>{member.lipstick_marks}/3</Text>
                      </View>
                    ) : null}
                    {myNote.trim().length > 0 ? (
                      <NotebookPen size={14} color={NoirColors.gold} />
                    ) : null}
                    {expanded ? (
                      <ChevronUp size={16} color={Colors.text.secondary} />
                    ) : (
                      <ChevronDown size={16} color={Colors.text.secondary} />
                    )}
                  </View>
                </TouchableOpacity>

                {expanded ? (
                  <View style={s.noteWrap}>
                    <TextInput
                      style={s.noteInput}
                      value={myNote}
                      onChangeText={(txt) => handleNoteChange(member.user_id, txt)}
                      placeholder={`Private notes on ${member.character_name}...`}
                      placeholderTextColor={Colors.text.muted}
                      multiline
                    />
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  card: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { flex: 1, color: Colors.text.primary, fontSize: 13, fontWeight: '900', letterSpacing: 0.6 },
  savingText: { color: NoirColors.gold, fontSize: 11, fontWeight: '700' },
  sub: { color: Colors.text.secondary, fontSize: 12 },
  list: { gap: 8 },
  memberCard: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 11,
    gap: 8,
  },
  memberCardMe: { borderColor: Colors.accent.copper },
  memberTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  charName: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
  dutyPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
  },
  dutyText: { fontSize: 10, fontWeight: '900' },
  playerSub: { color: Colors.text.secondary, fontSize: 12, marginTop: 2 },
  rightMeta: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  markPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: NoirColors.crimsonGlow,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
  },
  markPillText: { color: '#FFD6DE', fontSize: 11, fontWeight: '900' },
  noteWrap: { borderTopWidth: 1, borderColor: Colors.border.steelGray, paddingTop: 8 },
  noteInput: {
    backgroundColor: Colors.background.darkSteel,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
    color: Colors.text.primary,
    fontSize: 13,
    minHeight: 64,
    textAlignVertical: 'top',
  },
});
