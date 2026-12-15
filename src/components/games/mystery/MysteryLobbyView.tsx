import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Clock,
  Monitor,
  Play,
  Shield,
  Smartphone,
  Sparkles,
  Users,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import {
  ACT1_DURATION_PRESETS,
  ACT2_DURATION_PRESETS,
  NoirColors,
} from '@/src/data/murderMysteryMeta';
import { buildRuntimeAppUrl } from '@/src/lib/runtimeUrls';
import { MysteryPackSummary } from '@/src/types/murderMystery';
import { EventAttendee } from '@/src/types/swingset';

interface MysteryLobbyViewProps {
  eventId: string;
  inviteCode: string;
  isHost: boolean;
  isLifestyleEvent: boolean;
  currentUserId: string | null;
  attendees: EventAttendee[];
  packs: MysteryPackSummary[];
  hostJoinsGame: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onStartMystery: (opts: {
    packId: string;
    hostParticipates: boolean;
    phoneOnlyMode: boolean;
    act1Sec: number;
    act2Sec: number;
    benchedUserIds: string[];
  }) => Promise<void>;
}

export function MysteryLobbyView({
  inviteCode,
  isHost,
  isLifestyleEvent,
  currentUserId,
  attendees,
  packs,
  hostJoinsGame,
  onToggleHostJoinsGame,
  onStartMystery,
}: MysteryLobbyViewProps) {
  const [selectedPackId, setSelectedPackId] = useState<string>(packs[0]?.id || '');
  const [phoneOnlyMode, setPhoneOnlyMode] = useState<boolean>(true);
  const [act1Sec, setAct1Sec] = useState<number>(1800);
  const [act2Sec, setAct2Sec] = useState<number>(2700);
  const [benchedIds, setBenchedIds] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const activePack = packs.find((p) => p.id === selectedPackId) || packs[0] || null;
  const effectivePackId = activePack?.id || '';

  const nonHostAttendees = attendees.filter((a) => !a.is_removed && a.user_id !== currentUserId);
  const activePool = [
    ...nonHostAttendees.filter((a) => !benchedIds.includes(a.user_id)),
    ...(hostJoinsGame && currentUserId && !benchedIds.includes(currentUserId)
      ? [
          attendees.find((a) => a.user_id === currentUserId) || {
            id: 'host',
            event_id: '',
            user_id: currentUserId,
            display_name: 'Host',
            bucket_type: 'single' as const,
            gender: 'man' as const,
            interested_in: ['everyone' as const],
            is_checked_in: true,
            shared_field_keys: [],
            is_removed: false,
          },
        ]
      : []),
  ];

  const playerCount = activePool.length;
  const tvUrl = inviteCode ? buildRuntimeAppUrl(`tv/${inviteCode}`) : '';

  const toggleBench = (uid: string) => {
    setBenchedIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const handleShareTvLink = async () => {
    if (!tvUrl) return;
    const isWebHttp = /^https?:\/\//i.test(tvUrl);
    const shareText = isWebHttp
      ? `Open Ludivic Murder Mystery Big Screen TV in a Smart TV or laptop browser:\n${tvUrl}`
      : `Open /tv/${inviteCode} on your Ludivic web domain in any Smart TV or laptop browser (or open locally):\n${tvUrl}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(tvUrl);
        window.alert(`Big Screen TV URL copied:\n${tvUrl}`);
        return;
      }
      await Share.share({
        message: shareText,
        url: isWebHttp ? tvUrl : undefined,
      });
    } catch {
      Alert.alert('Big Screen TV Route', `/tv/${inviteCode}\n\n${tvUrl}`);
    }
  };

  const handleStart = async () => {
    if (!effectivePackId || starting) return;
    if (playerCount < 2) {
      setErrorMsg('Need at least 2 checked-in players to deal roles (4+ recommended).');
      return;
    }
    setErrorMsg(null);
    setStarting(true);
    try {
      await onStartMystery({
        packId: effectivePackId,
        hostParticipates: hostJoinsGame,
        phoneOnlyMode,
        act1Sec,
        act2Sec,
        benchedUserIds: benchedIds,
      });
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to start Murder Mystery.');
    } finally {
      setStarting(false);
    }
  };

  if (!isHost) {
    return (
      <View style={s.guestCard}>
        <View style={s.badgeRow}>
          <Sparkles size={16} color={NoirColors.crimson} />
          <Text style={s.badgeText}>MURDER MYSTERY LOBBY</Text>
        </View>
        <Text style={s.title}>{activePack?.title || 'The Last Kiss at the Velvet Lounge'}</Text>
        <Text style={s.desc}>
          {activePack
            ? `${activePack.theme} • ${activePack.tone}`
            : 'High-Fashion Noir • Private Social Deduction'}
        </Text>

        <View style={s.infoBlock}>
          <Text style={s.infoHeading}>WHAT HAPPENS NEXT</Text>
          <Text style={s.infoLine}>1. Wait for your host to deal secret Character Dossiers.</Text>
          <Text style={s.infoLine}>2. Guard your screen — your Secret & Clue stay behind a Privacy Shield.</Text>
          <Text style={s.infoLine}>3. Complete 3 Social Objectives (QR/PIN, photos, mingling) to unlock Hard Evidence.</Text>
          <Text style={s.infoLine}>4. When the toast ends in murder, investigate and file your Police Report ballot!</Text>
        </View>

        {isLifestyleEvent ? (
          <View style={s.swingsetNote}>
            <Shield size={14} color={NoirColors.gold} />
            <Text style={s.swingsetNoteText}>
              SwingSet Event: QR & PIN interactions automatically connect you in Taps Tonight for mutual contact exchange.
            </Text>
          </View>
        ) : null}

        <Text style={s.waitingFoot}>
          {attendees.filter((a) => !a.is_removed).length} guests checked in — waiting for Host to deal roles...
        </Text>
      </View>
    );
  }

  return (
    <View style={s.wrap}>
      <View style={s.heroCard}>
        <View style={s.badgeRow}>
          <Sparkles size={16} color={NoirColors.crimson} />
          <Text style={s.badgeText}>MURDER MYSTERY SETUP</Text>
        </View>

        {packs.length > 0 ? (
          <View style={s.packList}>
            {packs.map((pack) => {
              const selected = pack.id === effectivePackId;
              return (
                <Pressable
                  key={pack.id}
                  style={[s.packCard, selected && s.packCardActive]}
                  onPress={() => setSelectedPackId(pack.id)}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[s.packTitle, { flex: 1 }]}>{pack.title}</Text>
                    {pack.is_lifestyle_only ? (
                      <View
                        style={{
                          backgroundColor: NoirColors.crimsonGlow,
                          borderColor: NoirColors.crimson,
                          borderWidth: 1,
                          borderRadius: BorderRadius.full,
                          paddingHorizontal: 8,
                          paddingVertical: 2,
                        }}
                      >
                        <Text style={{ color: '#FFB3C1', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 }}>
                          SWINGSET EXCLUSIVE
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text style={s.packMeta}>
                    {pack.theme} • {pack.min_players}–{pack.max_recommended_players}+ players
                  </Text>
                  <Text style={s.packTone}>Victim: {pack.victim_name} • {pack.tone}</Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <Text style={s.desc}>Loading mystery packs...</Text>
        )}
      </View>

      {/* Venue Mode & Host Participation */}
      <View style={s.card}>
        <Text style={s.sectionTitle}>DISPLAY & HOST MODE</Text>

        <View style={s.modeRow}>
          <Pressable
            style={[s.modeBtn, phoneOnlyMode && s.modeBtnActive]}
            onPress={() => setPhoneOnlyMode(true)}
          >
            <Smartphone size={15} color={phoneOnlyMode ? '#FFF' : Colors.text.secondary} />
            <Text style={[s.modeBtnText, phoneOnlyMode && s.modeBtnTextActive]}>Phone-Only</Text>
          </Pressable>
          <Pressable
            style={[s.modeBtn, !phoneOnlyMode && s.modeBtnActive]}
            onPress={() => setPhoneOnlyMode(false)}
          >
            <Monitor size={15} color={!phoneOnlyMode ? '#FFF' : Colors.text.secondary} />
            <Text style={[s.modeBtnText, !phoneOnlyMode && s.modeBtnTextActive]}>Big Screen TV</Text>
          </Pressable>
        </View>

        {!phoneOnlyMode && tvUrl ? (
          <TouchableOpacity style={s.tvLinkBtn} onPress={handleShareTvLink}>
            <Monitor size={15} color={NoirColors.gold} />
            <Text style={s.tvLinkText} numberOfLines={1}>
              TV Display URL: /tv/{inviteCode} (Tap to Copy/Share)
            </Text>
          </TouchableOpacity>
        ) : null}

        <View style={s.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.switchTitle}>Host Plays Along</Text>
            <Text style={s.switchSub}>
              {hostJoinsGame
                ? 'You receive a non-killer Character Dossier + Host Console.'
                : 'Game Master only — monitor & run Teleprompter without a character.'}
            </Text>
          </View>
          <Switch
            value={hostJoinsGame}
            onValueChange={(val) => onToggleHostJoinsGame?.(val)}
            trackColor={{ false: Colors.border.steelGray, true: NoirColors.crimson }}
            thumbColor="#FFFFFF"
          />
        </View>
      </View>

      {/* Act Timers */}
      <View style={s.card}>
        <View style={s.rowHead}>
          <Clock size={15} color={NoirColors.gold} />
          <Text style={s.sectionTitle}>ACT TIMERS</Text>
        </View>

        <Text style={s.presetLabel}>Act 1 — Cocktail Mingle</Text>
        <View style={s.presetRow}>
          {ACT1_DURATION_PRESETS.map((p) => (
            <Pressable
              key={p.sec}
              style={[s.presetChip, act1Sec === p.sec && s.presetChipActive]}
              onPress={() => setAct1Sec(p.sec)}
            >
              <Text style={[s.presetText, act1Sec === p.sec && s.presetTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={[s.presetLabel, { marginTop: 6 }]}>Act 2 — Investigation</Text>
        <View style={s.presetRow}>
          {ACT2_DURATION_PRESETS.map((p) => (
            <Pressable
              key={p.sec}
              style={[s.presetChip, act2Sec === p.sec && s.presetChipActive]}
              onPress={() => setAct2Sec(p.sec)}
            >
              <Text style={[s.presetText, act2Sec === p.sec && s.presetTextActive]}>{p.label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {/* Roster & Scaling Preview */}
      <View style={s.card}>
        <View style={s.rowHead}>
          <Users size={15} color={Colors.text.copper} />
          <Text style={s.sectionTitle}>ELIGIBLE CAST ({playerCount} ACTIVE)</Text>
        </View>
        <Text style={s.switchSub}>
          {playerCount <= 6
            ? 'Core Suspects (Slots 1–6) will be dealt first, guaranteeing the Killer & full plot.'
            : playerCount <= 12
              ? `6 Core + ${playerCount - 6} Optional Suspects will be dealt.`
              : `12 Named Suspects + ${playerCount - 12} VIP Lounge Detectives will be dealt.`}
        </Text>

        <View style={s.rosterWrap}>
          {nonHostAttendees.map((att) => {
            const benched = benchedIds.includes(att.user_id);
            return (
              <Pressable
                key={att.user_id}
                style={[s.rosterChip, benched && s.rosterChipBenched]}
                onPress={() => toggleBench(att.user_id)}
              >
                <Text style={[s.rosterChipText, benched && s.rosterChipTextBenched]}>
                  {att.display_name} {benched ? '(Benched)' : ''}
                </Text>
              </Pressable>
            );
          })}
          {nonHostAttendees.length === 0 ? (
            <Text style={s.switchSub}>Waiting for guests to check in via QR or Door PIN...</Text>
          ) : null}
        </View>
      </View>

      {errorMsg ? (
        <View style={s.errBox}>
          <Text style={s.errText}>{errorMsg}</Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[s.dealBtn, (starting || !effectivePackId) && { opacity: 0.6 }]}
        onPress={handleStart}
        disabled={starting || !effectivePackId}
      >
        {starting ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <Play size={18} color="#FFFFFF" fill="#FFFFFF" />
        )}
        <Text style={s.dealBtnText}>
          {starting ? 'Dealing Secret Dossiers...' : `Deal Roles & Start Act 1 (${playerCount} Players)`}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  heroCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.crimson,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  guestCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 12,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badgeText: { color: NoirColors.crimson, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  title: { color: Colors.text.primary, fontSize: 21, fontWeight: '800' },
  desc: { color: Colors.text.secondary, fontSize: 14 },
  infoBlock: {
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 6,
  },
  infoHeading: { color: NoirColors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 0.6 },
  infoLine: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19 },
  swingsetNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NoirColors.goldSoft,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  swingsetNoteText: { flex: 1, color: '#FDE68A', fontSize: 12, lineHeight: 17, fontWeight: '600' },
  waitingFoot: { color: Colors.text.muted, fontSize: 13, fontWeight: '700', textAlign: 'center' },
  packList: { gap: 8 },
  packCard: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 3,
  },
  packCardActive: {
    borderColor: NoirColors.gold,
    backgroundColor: 'rgba(245, 158, 11, 0.08)',
  },
  packTitle: { color: Colors.text.primary, fontSize: 16, fontWeight: '800' },
  packMeta: { color: NoirColors.gold, fontSize: 13, fontWeight: '700' },
  packTone: { color: Colors.text.secondary, fontSize: 12 },
  card: {
    backgroundColor: Colors.background.card,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '800', letterSpacing: 0.7 },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  modeBtnActive: {
    backgroundColor: NoirColors.crimson,
    borderColor: NoirColors.crimson,
  },
  modeBtnText: { color: Colors.text.secondary, fontSize: 14, fontWeight: '800' },
  modeBtnTextActive: { color: '#FFFFFF' },
  tvLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NoirColors.goldSoft,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  tvLinkText: { flex: 1, color: '#FDE68A', fontSize: 13, fontWeight: '700' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 4 },
  switchTitle: { color: Colors.text.primary, fontSize: 15, fontWeight: '700' },
  switchSub: { color: Colors.text.secondary, fontSize: 12, lineHeight: 17, marginTop: 2 },
  presetLabel: { color: Colors.text.secondary, fontSize: 13, fontWeight: '700' },
  presetRow: { flexDirection: 'row', gap: 8 },
  presetChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  presetChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  presetText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '800' },
  presetTextActive: { color: '#FFFFFF' },
  rosterWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  rosterChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
  },
  rosterChipBenched: {
    borderColor: Colors.border.steelGray,
    opacity: 0.55,
  },
  rosterChipText: { color: Colors.text.primary, fontSize: 13, fontWeight: '700' },
  rosterChipTextBenched: { color: Colors.text.muted, textDecorationLine: 'line-through' },
  errBox: {
    backgroundColor: NoirColors.crimsonGlow,
    borderColor: NoirColors.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  errText: { color: '#FFD6DE', fontSize: 13, fontWeight: '700' },
  dealBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.md,
    paddingVertical: 15,
    paddingHorizontal: 16,
  },
  dealBtnText: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
});
