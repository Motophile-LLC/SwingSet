import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  Award,
  Camera,
  Clock,
  Crown,
  FileText,
  Gavel,
  Shield,
  Skull,
  Sparkles,
  Users,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { QrCodeSvg } from '@/src/components/QrCodeSvg';
import {
  formatMysteryClock,
  MYSTERY_PHASE_META,
  NoirColors,
} from '@/src/data/murderMysteryMeta';
import { getEventInviteQrValue } from '@/src/lib/qrPayloads';
import { supabase } from '@/src/lib/supabase';
import { MysteryTvState } from '@/src/types/murderMystery';

export default function MysteryBigScreenTvRoute() {
  const params = useLocalSearchParams<{ inviteCode: string }>();
  const inviteCode = decodeURIComponent(String(params.inviteCode || '')).trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [tvState, setTvState] = useState<MysteryTvState | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [freezeAlert, setFreezeAlert] = useState<string | null>(null);
  const freezeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchState = useCallback(async () => {
    if (!inviteCode) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_mystery_tv_state', {
        p_invite_code: inviteCode,
      });
      if (!error) {
        setTvState((data as MysteryTvState | null) || null);
      }
    } finally {
      setLoading(false);
    }
  }, [inviteCode]);

  useEffect(() => {
    void fetchState();
    const poll = setInterval(() => void fetchState(), 6000);
    return () => clearInterval(poll);
  }, [fetchState]);

  // Countdown clock
  useEffect(() => {
    const sess = tvState?.session;
    const compute = () => {
      if (!sess) return 0;
      if (sess.paused_remaining_sec !== null && sess.paused_remaining_sec !== undefined) {
        return Math.max(0, sess.paused_remaining_sec);
      }
      if (!sess.phase_ends_at) return 0;
      return Math.max(0, Math.floor((new Date(sess.phase_ends_at).getTime() - Date.now()) / 1000));
    };
    setRemainingSec(compute());
    if (!sess?.phase_ends_at || sess.paused_remaining_sec !== null) return;
    const t = setInterval(() => setRemainingSec(compute()), 1000);
    return () => clearInterval(t);
  }, [tvState?.session?.phase_ends_at, tvState?.session?.paused_remaining_sec, tvState?.session?.phase]);

  // Subscribe to Realtime broadcasts on room:{sessionId}
  useEffect(() => {
    const sid = tvState?.session?.id;
    if (!sid) return;

    const ch = supabase
      .channel(`room:${sid}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'MURDER_TRIGGERED' }, () => {
        void fetchState();
      })
      .on('broadcast', { event: 'BREAKING_NEWS_FREEZE' }, ({ payload }: { payload: any }) => {
        setFreezeAlert(payload?.actor_name || 'Trixie Labelle');
        if (freezeTimerRef.current) clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = setTimeout(() => setFreezeAlert(null), 5000);
        void fetchState();
      })
      .on('broadcast', { event: 'THE_WILL_OPENED' }, () => {
        void fetchState();
      })
      .on('broadcast', { event: 'BALLOT_PROGRESS' }, () => {
        void fetchState();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
      if (freezeTimerRef.current) clearTimeout(freezeTimerRef.current);
    };
  }, [fetchState, tvState?.session?.id]);

  if (loading) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator size="large" color={NoirColors.crimson} />
        <Text style={s.loadingText}>Connecting Ludivic Big Screen...</Text>
      </SafeAreaView>
    );
  }

  if (!tvState) {
    return (
      <SafeAreaView style={s.center}>
        <Text style={s.heroTitle}>Event Not Found</Text>
        <Text style={s.subText}>
          No active Ludivic event matched invite code “{inviteCode || '---'}”.
        </Text>
      </SafeAreaView>
    );
  }

  const sess = tvState.session;
  const phase = sess?.phase || 'lobby';
  const phaseMeta = MYSTERY_PHASE_META[phase];
  const progress = tvState.progress;
  const roster = tvState.cast_roster || [];
  const publicClues = tvState.public_clues || [];
  const publicFeed = tvState.public_feed || [];
  const results = sess?.results_summary;
  const revealStep = phase === 'completed' ? 4 : Math.max(1, sess?.reveal_step || 1);

  return (
    <SafeAreaView style={s.screen}>
      {/* Paparazzi Full-Screen Freeze Takeover */}
      {freezeAlert ? (
        <View style={s.freezeBanner}>
          <Camera size={48} color="#14111D" />
          <Text style={s.freezeTitle}>BREAKING NEWS: PAPARAZZI FREEZE!</Text>
          <Text style={s.freezeSub}>{freezeAlert} snapped a candid photo — FREEZE!</Text>
        </View>
      ) : null}

      {/* Top TV Header */}
      <View style={s.topBar}>
        <View style={{ flex: 1 }}>
          <Text style={s.brandTag}>LUDIVIC • {tvState.event_title.toUpperCase()}</Text>
          <Text style={s.packTitle}>
            {tvState.pack_title || 'Murder Mystery Night'}
          </Text>
        </View>

        <View style={s.topRight}>
          {(phase === 'act1_mingle' || phase === 'act2_investigation') ? (
            <View style={s.clockBox}>
              <Clock size={22} color={NoirColors.gold} />
              <Text style={s.clockText}>
                {formatMysteryClock(remainingSec)}
                {sess?.paused_remaining_sec !== null ? ' PAUSED' : ''}
              </Text>
            </View>
          ) : null}
          <View style={[s.phaseBadge, { backgroundColor: phaseMeta.accent }]}>
            <Text style={s.phaseBadgeText}>{phaseMeta.label.toUpperCase()}</Text>
          </View>
        </View>
      </View>

      <ScrollView contentContainerStyle={s.main}>
        {/* LOBBY */}
        {phase === 'lobby' ? (
          <View style={s.splitRow}>
            <View style={s.qrPanel}>
              <Text style={s.panelTitle}>JOIN THE MYSTERY</Text>
              <QrCodeSvg value={getEventInviteQrValue(tvState.invite_code)} size={240} quietZone={16} />
              <Text style={s.codeBig}>{tvState.invite_code}</Text>
              <Text style={s.subText}>Scan with your camera or enter code in Ludivic</Text>
            </View>
            <View style={s.rosterPanel}>
              <View style={s.panelHead}>
                <Users size={22} color={NoirColors.gold} />
                <Text style={s.panelTitle}>
                  CHECKED-IN GUESTS ({tvState.lobby_guests.length})
                </Text>
              </View>
              <View style={s.guestGrid}>
                {tvState.lobby_guests.map((g) => (
                  <View key={g.user_id} style={s.guestChip}>
                    <Text style={s.guestChipText}>{g.display_name}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        ) : null}

        {/* ACT 1 MINGLE */}
        {phase === 'act1_mingle' ? (
          <View style={s.act1Box}>
            <Sparkles size={40} color={NoirColors.gold} />
            <Text style={s.heroTitle}>
              WELCOME TO {(tvState.pack_title || 'THE VELVET LOUNGE').toUpperCase()}
            </Text>
            <Text style={s.subText}>
              Celebrating the launch of {tvState.victim_name || 'Julian Vane'}’s newest masterpiece.
              Mingle, use your phone Dossier, and complete your 3 Social Objectives!
            </Text>
            {progress ? (
              <View style={s.progressBox}>
                <Text style={s.progressText}>
                  ROOM OBJECTIVES COMPLETED: {progress.objectives_completed} / {progress.objectives_total}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* MURDER REVEAL */}
        {phase === 'murder_reveal' ? (
          <View style={s.murderBox}>
            <Skull size={72} color="#FFFFFF" />
            <Text style={s.murderTag}>BREAKING NEWS</Text>
            <Text style={s.murderHeadline}>
              {(tvState.victim_name || 'JULIAN VANE').toUpperCase()} IS DEAD!
            </Text>
            <Text style={s.murderSub}>
              {tvState.victim_cause_of_death || 'Foul play confirmed at the Velvet Lounge.'}
            </Text>
          </View>
        ) : null}

        {/* ACT 2 INVESTIGATION */}
        {phase === 'act2_investigation' ? (
          <View style={s.splitRow}>
            <View style={s.rosterPanel}>
              <Text style={s.panelTitle}>SUSPECT MUGSHOT BOARD ({roster.length})</Text>
              <View style={s.suspectGrid}>
                {roster.map((m) => (
                  <View key={m.user_id} style={s.suspectCard}>
                    <Text style={s.suspectChar}>{m.character_name}</Text>
                    <Text style={s.suspectPlayer}>{m.display_name}</Text>
                    <Text style={s.suspectMeta}>{m.archetype}</Text>
                    <View style={s.badgeLine}>
                      {m.character_name.toLowerCase().includes('rex') ? (
                        <View style={s.tinyBadge}>
                          <Shield size={11} color={m.is_off_duty ? NoirColors.emerald : Colors.text.muted} />
                          <Text style={s.tinyBadgeText}>
                            {m.is_off_duty ? 'OFF DUTY' : 'ON DUTY'}
                          </Text>
                        </View>
                      ) : null}
                      {m.lipstick_marks > 0 ? (
                        <View style={[s.tinyBadge, { backgroundColor: NoirColors.crimsonGlow }]}>
                          <Text style={s.tinyBadgeText}>💋 {m.lipstick_marks}/3</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                ))}
              </View>
            </View>

            <View style={s.evidencePanel}>
              <View style={s.panelHead}>
                <FileText size={20} color={NoirColors.gold} />
                <Text style={s.panelTitle}>FORENSIC EVIDENCE BOARD</Text>
              </View>

              {publicClues.length === 0 && publicFeed.length === 0 ? (
                <Text style={s.subText}>
                  Public forensic clues, Morgan’s Will, and breaking room alerts will appear here.
                </Text>
              ) : (
                <View style={{ gap: 10 }}>
                  {publicClues.map((c) => (
                    <View key={c.id} style={s.clueRow}>
                      <Text style={s.clueBadge}>CLUE #{c.clue_number}</Text>
                      <Text style={s.clueBody}>{c.clue_text}</Text>
                    </View>
                  ))}
                  {publicFeed.map((f) => (
                    <View key={f.id} style={s.feedRow}>
                      <Text style={s.feedBody}>
                        {f.payload?.summary_text || f.power_code}
                      </Text>
                    </View>
                  ))}
                </View>
              )}
            </View>
          </View>
        ) : null}

        {/* VOTING */}
        {phase === 'voting' ? (
          <View style={s.votingBox}>
            <Gavel size={56} color={NoirColors.gold} />
            <Text style={s.heroTitle}>POLICE HAVE ARRIVED — SUBMIT YOUR BALLOT</Text>
            <Text style={s.subText}>
              Open your phone’s Official Police Report tab to accuse the killer and select the motive.
            </Text>
            {progress ? (
              <View style={s.progressBox}>
                <Text style={s.progressText}>
                  BALLOTS SUBMITTED: {progress.ballots_submitted} / {progress.total_voters}
                </Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* SOLUTION REVEAL & COMPLETED */}
        {(phase === 'solution_reveal' || phase === 'completed') && results ? (
          <View style={{ gap: 20 }}>
            <View style={s.revealRow}>
              <View style={s.evidencePanel}>
                <Text style={s.panelTitle}>BEAT 1 • ACCUSATION TALLY</Text>
                {results.accused_tally.map((t) => (
                  <View key={t.character_id} style={s.tallyRow}>
                    <Text style={s.tallyName}>{t.character_name}</Text>
                    <Text style={s.tallyVotes}>{t.votes} votes</Text>
                  </View>
                ))}
              </View>

              {revealStep >= 2 ? (
                <View style={s.killerRevealBox}>
                  <Skull size={42} color="#FFFFFF" />
                  <Text style={s.murderTag}>THE TRUE KILLER</Text>
                  <Text style={s.murderHeadline}>{results.killer_character_name}</Text>
                  <Text style={s.killerActor}>Played by {results.killer_display_name}</Text>
                  <Text style={s.motiveTv}>{results.true_motive_label}</Text>
                </View>
              ) : null}
            </View>

            {revealStep >= 4 ? (
              <View style={s.podiumBox}>
                <View style={s.panelHead}>
                  <Crown size={24} color={NoirColors.gold} />
                  <Text style={s.panelTitle}>AWARDS PODIUM</Text>
                </View>
                <View style={s.podiumGrid}>
                  <View style={s.podiumCard}>
                    <Award size={22} color={NoirColors.emerald} />
                    <Text style={s.podiumLabel}>SUPER SLEUTH</Text>
                    <Text style={s.podiumVal}>
                      {results.super_sleuths.length > 0
                        ? results.super_sleuths.map((w) => w.display_name).join(', ')
                        : 'None'}
                    </Text>
                  </View>
                  <View style={s.podiumCard}>
                    <Award size={22} color={NoirColors.gold} />
                    <Text style={s.podiumLabel}>BEST ACTOR</Text>
                    <Text style={s.podiumVal}>
                      {results.best_actor_winners.length > 0
                        ? results.best_actor_winners.map((w) => w.display_name).join(', ')
                        : 'No votes'}
                    </Text>
                  </View>
                  <View style={s.podiumCard}>
                    <Award size={22} color={Colors.text.copper} />
                    <Text style={s.podiumLabel}>BEST DRESSED</Text>
                    <Text style={s.podiumVal}>
                      {results.best_dressed_winners.length > 0
                        ? results.best_dressed_winners.map((w) => w.display_name).join(', ')
                        : 'No votes'}
                    </Text>
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.black },
  center: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    gap: 12,
  },
  loadingText: { color: Colors.text.secondary, fontSize: 18, fontWeight: '700' },
  freezeBanner: {
    backgroundColor: NoirColors.gold,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  freezeTitle: { color: '#14111D', fontSize: 28, fontWeight: '900' },
  freezeSub: { color: '#14111D', fontSize: 18, fontWeight: '800' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    backgroundColor: NoirColors.velvet,
    borderBottomWidth: 1,
    borderColor: NoirColors.velvetBorder,
    gap: 16,
  },
  brandTag: { color: NoirColors.gold, fontSize: 13, fontWeight: '900', letterSpacing: 1.5 },
  packTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  clockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  clockText: { color: NoirColors.gold, fontSize: 24, fontWeight: '900' },
  phaseBadge: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: BorderRadius.md },
  phaseBadgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  main: { padding: Spacing.xl, gap: 20 },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  qrPanel: {
    minWidth: 300,
    flex: 1,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 14,
  },
  rosterPanel: {
    minWidth: 340,
    flex: 2,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 14,
  },
  evidencePanel: {
    minWidth: 320,
    flex: 1.4,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 12,
  },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  panelTitle: { color: NoirColors.gold, fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  codeBig: { color: '#FFFFFF', fontSize: 36, fontWeight: '900', letterSpacing: 4 },
  subText: { color: Colors.text.secondary, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  guestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  guestChip: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.accent.copper,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  guestChipText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  act1Box: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: 40,
    alignItems: 'center',
    gap: 16,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 32, fontWeight: '900', textAlign: 'center' },
  progressBox: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 24,
    paddingVertical: 14,
  },
  progressText: { color: NoirColors.gold, fontSize: 20, fontWeight: '900' },
  murderBox: {
    backgroundColor: NoirColors.crimsonDeep,
    borderColor: NoirColors.crimson,
    borderWidth: 3,
    borderRadius: BorderRadius.lg,
    padding: 48,
    alignItems: 'center',
    gap: 14,
  },
  murderTag: { color: '#FFD6DE', fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  murderHeadline: { color: '#FFFFFF', fontSize: 44, fontWeight: '900', textAlign: 'center' },
  murderSub: { color: '#FEE2E2', fontSize: 20, textAlign: 'center', maxWidth: 760, lineHeight: 28 },
  suspectGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  suspectCard: {
    minWidth: 190,
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 14,
    gap: 4,
  },
  suspectChar: { color: '#FFFFFF', fontSize: 17, fontWeight: '900' },
  suspectPlayer: { color: NoirColors.gold, fontSize: 14, fontWeight: '700' },
  suspectMeta: { color: Colors.text.muted, fontSize: 12 },
  badgeLine: { flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  tinyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.background.darkSteel,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  tinyBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  clueRow: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 4,
  },
  clueBadge: { color: NoirColors.gold, fontSize: 12, fontWeight: '900' },
  clueBody: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  feedRow: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
  },
  feedBody: { color: Colors.text.primary, fontSize: 15 },
  votingBox: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.lg,
    padding: 44,
    alignItems: 'center',
    gap: 16,
  },
  revealRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  tallyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Colors.background.inputBg,
    padding: 12,
    borderRadius: BorderRadius.sm,
  },
  tallyName: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  tallyVotes: { color: NoirColors.gold, fontSize: 17, fontWeight: '900' },
  killerRevealBox: {
    minWidth: 320,
    flex: 1.5,
    backgroundColor: NoirColors.crimsonDeep,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 10,
  },
  killerActor: { color: NoirColors.gold, fontSize: 20, fontWeight: '800' },
  motiveTv: { color: '#FFFFFF', fontSize: 18, textAlign: 'center', lineHeight: 26, marginTop: 6 },
  podiumBox: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 16,
  },
  podiumGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  podiumCard: {
    minWidth: 220,
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.md,
    padding: 16,
    alignItems: 'center',
    gap: 6,
  },
  podiumLabel: { color: Colors.text.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  podiumVal: { color: '#FFFFFF', fontSize: 18, fontWeight: '900', textAlign: 'center' },
});
