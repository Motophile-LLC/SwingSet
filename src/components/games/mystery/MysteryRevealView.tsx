import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Award, Crown, ShieldAlert, Skull, Sparkles } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { MysterySession, PlayerDossier } from '@/src/types/murderMystery';

interface MysteryRevealViewProps {
  session: MysterySession;
  dossier: PlayerDossier | null;
}

export function MysteryRevealView({ session, dossier }: MysteryRevealViewProps) {
  const res = session.results_summary;
  const step = session.phase === 'completed' ? 4 : Math.max(1, session.reveal_step || 1);

  if (!res) {
    return (
      <View style={s.card}>
        <Text style={s.title}>Tallying Official Ballots...</Text>
        <Text style={s.sub}>Waiting for the Host to reveal the truth.</Text>
      </View>
    );
  }

  const maxVotes = Math.max(1, ...(res.accused_tally || []).map((t) => t.votes));

  return (
    <View style={s.wrap}>
      {/* Beat 1+: Top Accused Tally */}
      <View style={s.card}>
        <View style={s.headRow}>
          <ShieldAlert size={16} color={NoirColors.gold} />
          <Text style={s.badge}>BEAT 1 • THE ROOM’S ACCUSATIONS ({res.total_ballots} BALLOTS)</Text>
        </View>

        {res.accused_tally.length === 0 ? (
          <Text style={s.sub}>No ballots were cast before voting closed.</Text>
        ) : (
          <View style={s.barList}>
            {res.accused_tally.map((row) => {
              const pct = Math.round((row.votes / maxVotes) * 100);
              return (
                <View key={row.character_id} style={s.barRow}>
                  <View style={s.barTop}>
                    <Text style={s.barName}>{row.character_name}</Text>
                    <Text style={s.barVotes}>{row.votes} vote{row.votes === 1 ? '' : 's'}</Text>
                  </View>
                  <View style={s.barTrack}>
                    <View style={[s.barFill, { width: `${pct}%` }]} />
                  </View>
                </View>
              );
            })}
          </View>
        )}
      </View>

      {/* Beat 2+: True Killer & Motive */}
      {step >= 2 ? (
        <View style={s.killerCard}>
          <View style={s.headRow}>
            <Skull size={18} color="#FFFFFF" />
            <Text style={s.killerBadge}>BEAT 2 • THE TRUE KILLER</Text>
          </View>
          <Text style={s.killerName}>{res.killer_character_name}</Text>
          <Text style={s.killerPlayer}>Played by {res.killer_display_name}</Text>
          <View style={s.motiveBox}>
            <Text style={s.motiveLabel}>TRUE MOTIVE</Text>
            <Text style={s.motiveVal}>{res.true_motive_label}</Text>
          </View>
        </View>
      ) : null}

      {/* Beat 3+: Killer Confession Script */}
      {step >= 3 ? (
        <View style={s.card}>
          <View style={s.headRow}>
            <Sparkles size={16} color={NoirColors.crimson} />
            <Text style={s.badge}>BEAT 3 • KILLER CONFESSION</Text>
          </View>
          {dossier?.is_killer && dossier.confession_script ? (
            <View style={s.teleprompterBox}>
              <Text style={s.teleprompterLabel}>READ ALOUD TO THE ROOM (YOUR CONFESSION):</Text>
              <Text style={s.teleprompterText}>“{dossier.confession_script}”</Text>
            </View>
          ) : (
            <Text style={s.sub}>
              Listen as {res.killer_character_name} ({res.killer_display_name}) delivers their final confession!
            </Text>
          )}
        </View>
      ) : null}

      {/* Beat 4: Awards Podium */}
      {step >= 4 ? (
        <View style={s.awardsCard}>
          <View style={s.headRow}>
            <Crown size={18} color={NoirColors.gold} />
            <Text style={s.awardsTitle}>BEAT 4 • OFFICIAL AWARDS PODIUM</Text>
          </View>

          <View style={s.awardRow}>
            <Award size={16} color={NoirColors.emerald} />
            <View style={{ flex: 1 }}>
              <Text style={s.awardLabel}>SUPER SLEUTH (Killer + Motive, &lt;3 Marks)</Text>
              <Text style={s.awardWinners}>
                {res.super_sleuths.length > 0
                  ? res.super_sleuths.map((w) => `${w.display_name} (${w.character_name})`).join(', ')
                  : 'No unblemished detectives solved both killer & motive!'}
              </Text>
              {res.disqualified_sleuths.length > 0 ? (
                <Text style={s.dqNote}>
                  Disqualified by 3+ Lipstick Marks:{' '}
                  {res.disqualified_sleuths.map((d) => d.display_name).join(', ')}
                </Text>
              ) : null}
            </View>
          </View>

          <View style={s.awardRow}>
            <Award size={16} color={NoirColors.gold} />
            <View style={{ flex: 1 }}>
              <Text style={s.awardLabel}>BEST ACTOR</Text>
              <Text style={s.awardWinners}>
                {res.best_actor_winners.length > 0
                  ? res.best_actor_winners
                      .map((w) => `${w.display_name} (${w.character_name}) • ${w.votes}v`)
                      .join(', ')
                  : 'No votes cast'}
              </Text>
            </View>
          </View>

          <View style={s.awardRow}>
            <Award size={16} color={Colors.text.copper} />
            <View style={{ flex: 1 }}>
              <Text style={s.awardLabel}>BEST DRESSED</Text>
              <Text style={s.awardWinners}>
                {res.best_dressed_winners.length > 0
                  ? res.best_dressed_winners
                      .map((w) => `${w.display_name} (${w.character_name}) • ${w.votes}v`)
                      .join(', ')
                  : 'No votes cast'}
              </Text>
            </View>
          </View>

          {res.most_suspicious ? (
            <View style={s.awardRow}>
              <Award size={16} color={NoirColors.crimson} />
              <View style={{ flex: 1 }}>
                <Text style={s.awardLabel}>MOST SUSPICIOUS</Text>
                <Text style={s.awardWinners}>
                  {res.most_suspicious.character_name} ({res.most_suspicious.votes} accusations)
                </Text>
              </View>
            </View>
          ) : null}
        </View>
      ) : null}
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
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { color: NoirColors.gold, fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  title: { color: Colors.text.primary, fontSize: 18, fontWeight: '800' },
  sub: { color: Colors.text.secondary, fontSize: 14, lineHeight: 20 },
  barList: { gap: 8 },
  barRow: { gap: 4 },
  barTop: { flexDirection: 'row', justifyContent: 'space-between' },
  barName: { color: Colors.text.primary, fontSize: 14, fontWeight: '700' },
  barVotes: { color: NoirColors.gold, fontSize: 13, fontWeight: '800' },
  barTrack: {
    height: 10,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  barFill: { height: '100%', backgroundColor: NoirColors.crimson, borderRadius: BorderRadius.full },
  killerCard: {
    backgroundColor: NoirColors.crimsonDeep,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  killerBadge: { color: '#FFD6DE', fontSize: 12, fontWeight: '900', letterSpacing: 0.8 },
  killerName: { color: '#FFFFFF', fontSize: 26, fontWeight: '900' },
  killerPlayer: { color: '#FDE68A', fontSize: 15, fontWeight: '800' },
  motiveBox: {
    backgroundColor: 'rgba(10, 10, 16, 0.45)',
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 3,
  },
  motiveLabel: { color: '#FFD6DE', fontSize: 11, fontWeight: '800', letterSpacing: 0.7 },
  motiveVal: { color: '#FFFFFF', fontSize: 14, fontWeight: '700', lineHeight: 20 },
  teleprompterBox: {
    backgroundColor: NoirColors.crimsonGlow,
    borderLeftWidth: 3,
    borderLeftColor: NoirColors.crimson,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 6,
  },
  teleprompterLabel: { color: '#FFD6DE', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  teleprompterText: { color: '#FFFFFF', fontSize: 16, lineHeight: 23, fontStyle: 'italic', fontWeight: '700' },
  awardsCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 12,
  },
  awardsTitle: { color: NoirColors.gold, fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  awardRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  awardLabel: { color: Colors.text.muted, fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  awardWinners: { color: Colors.text.primary, fontSize: 14, fontWeight: '800', marginTop: 2 },
  dqNote: { color: NoirColors.crimson, fontSize: 12, fontWeight: '700', marginTop: 4 },
});
