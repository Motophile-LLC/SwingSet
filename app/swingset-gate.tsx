import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  CheckSquare,
  HeartHandshake,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { supabase } from '@/src/lib/supabase';
import { EventCheckinInfo } from '@/src/types/swingset';

const CODE_OF_CONDUCT = [
  {
    title: '1. Body Positivity & Respect',
    desc: 'Every body type, background, gender, and identity is welcomed without judgment or unsolicited comments.',
  },
  {
    title: '2. Consent First, Always',
    desc: 'Every conversation, game tap, and contact exchange is strictly mutual. “No” or silence is always respected.',
  },
  {
    title: '3. Acceptance of All',
    desc: 'Zero tolerance for harassment, shaming, or discrimination. SwingSet is an intentional, welcoming social space.',
  },
  {
    title: '4. Discretion & Privacy',
    desc: 'Lifestyle profiles, partner links, and contact details stay isolated inside SwingSet and are never shown to general users.',
  },
];

function firstParam(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

export default function SwingSetGateScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    eventId?: string | string[];
    inviteCode?: string | string[];
    inviteId?: string | string[];
    eventTitle?: string | string[];
  }>();

  const eventId = firstParam(params.eventId);
  const inviteCode = firstParam(params.inviteCode);
  const eventTitleParam = firstParam(params.eventTitle);

  const { acceptSwingSetGate, refreshProfileFromSupabase } = useUser();

  const [verifying, setVerifying] = useState(true);
  const [eventInfo, setEventInfo] = useState<EventCheckinInfo | null>(null);
  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let active = true;

    const verifyInvitation = async () => {
      setVerifying(true);
      setErrorMsg('');

      const profileRow = await refreshProfileFromSupabase();
      if (!active) return;

      if (!eventId) {
        setEventInfo(null);
        setVerifying(false);
        return;
      }

      const { data, error } = await supabase.rpc('get_event_checkin_info', {
        p_event_id: eventId,
        p_invite_code: inviteCode || null,
      });

      if (!active) return;

      if (error || !data) {
        setEventInfo(null);
        setVerifying(false);
        return;
      }

      const info = data as EventCheckinInfo;
      if (Boolean(profileRow?.swingset_opted_in || info.swingset_opted_in) && info.event_id) {
        router.replace({
          pathname: '/event/[id]/checkin',
          params: {
            id: info.event_id,
            ...(inviteCode ? { inviteCode } : {}),
          },
        } as any);
        return;
      }

      setEventInfo(info);
      setVerifying(false);
    };

    verifyInvitation();

    return () => {
      active = false;
    };
  }, [eventId, inviteCode, refreshProfileFromSupabase, router]);

  const handleEnterSwingSet = async () => {
    if (!agreed || !eventInfo || submitting) return;
    setSubmitting(true);
    setErrorMsg('');

    const res = await acceptSwingSetGate({
      eventId: eventInfo.event_id,
      inviteCode: inviteCode || null,
    });

    setSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error || 'Could not verify your Lifestyle event invitation.');
      return;
    }

    router.replace({
      pathname: '/(onboarding)/step2-partner',
      params: {
        returnEventId: eventInfo.event_id,
        ...(inviteCode ? { inviteCode } : {}),
      },
    } as any);
  };

  if (verifying) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
        <Text style={s.loadingText}>Verifying Lifestyle Event Invitation...</Text>
      </SafeAreaView>
    );
  }

  const hasValidLifestyleInvite = Boolean(
    eventInfo && eventInfo.is_lifestyle && eventInfo.has_valid_invite
  );

  if (!hasValidLifestyleInvite) {
    return (
      <SafeAreaView style={s.container}>
        <View style={s.lockedWrap}>
          <View style={s.lockedCard}>
            <View style={s.lockedIconCircle}>
              <Lock size={26} color={Colors.accent.crimson} />
            </View>
            <Text style={s.lockedTitle}>SwingSet Is Invitation Only</Text>
            <Text style={s.lockedDesc}>
              Access to the SwingSet Lifestyle space requires a valid invitation to a private Lifestyle event (via an event invite code, invite link, or host email invitation).
            </Text>
            <TouchableOpacity
              style={s.returnBtn}
              onPress={() => router.replace('/(tabs)' as any)}
            >
              <Text style={s.returnBtnText}>Return to Event Hub</Text>
            </TouchableOpacity>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.container}>
      <ScrollView contentContainerStyle={s.scroll}>
        <TouchableOpacity style={s.backBtn} onPress={() => router.back()}>
          <ArrowLeft size={16} color={Colors.text.secondary} />
          <Text style={s.backText}>Back</Text>
        </TouchableOpacity>

        <View style={s.inviteBadge}>
          <Sparkles size={15} color={Colors.accent.emerald} />
          <Text style={s.inviteBadgeText}>
            INVITED TO: {eventInfo?.title || eventTitleParam || 'Lifestyle Event'}
          </Text>
        </View>

        <View style={s.heroBox}>
          <ShieldAlert size={26} color={Colors.accent.crimson} />
          <Text style={Typography.header}>SwingSet Lifestyle Gate</Text>
          <Text style={s.heroSub}>
            SwingSet is the dedicated, invitation-only Lifestyle space inside Ludivic—kept completely separate from mainstream neighborhood games, Trivia, and local events.
          </Text>
        </View>

        <View style={s.privacyCard}>
          <ShieldCheck size={20} color={Colors.accent.copper} />
          <Text style={s.privacyText}>
            Private static profile • Non-searchable • Only people you tap in a SwingSet game can exchange contact info.
          </Text>
        </View>

        {errorMsg ? (
          <View style={s.errBox}>
            <Text style={s.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={s.card}>
          <View style={s.rowGap}>
            <HeartHandshake size={18} color={Colors.accent.copper} />
            <Text style={s.cardTitle}>SWINGSET CODE OF CONDUCT</Text>
          </View>
          <Text style={s.cardIntro}>
            To keep Lifestyle events safe, inclusive, and fun, everyone entering SwingSet must read and accept these rules:
          </Text>

          {CODE_OF_CONDUCT.map((rule) => (
            <View key={rule.title} style={s.ruleItem}>
              <Text style={s.ruleTitle}>{rule.title}</Text>
              <Text style={s.ruleDesc}>{rule.desc}</Text>
            </View>
          ))}
        </View>

        <TouchableOpacity
          style={[s.agreeRow, agreed && s.agreeRowActive]}
          onPress={() => setAgreed((prev) => !prev)}
          activeOpacity={0.8}
        >
          {agreed ? (
            <CheckSquare size={22} color={Colors.accent.emerald} />
          ) : (
            <Square size={22} color={Colors.text.muted} />
          )}
          <Text style={s.agreeText}>
            I understand what Lifestyle events are and I agree to uphold the SwingSet Code of Conduct (body positivity, consent, and acceptance of all).
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[s.enterBtn, (!agreed || submitting) && s.enterBtnDisabled]}
          disabled={!agreed || submitting}
          onPress={handleEnterSwingSet}
        >
          {submitting ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <ShieldCheck size={18} color="#FFFFFF" />
              <Text style={s.enterBtnText}>Accept & Continue to SwingSet Setup</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
  center: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
    padding: Spacing.md,
  },
  loadingText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '700' },
  lockedWrap: { flex: 1, justifyContent: 'center', padding: Spacing.md },
  lockedCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 12,
  },
  lockedIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockedTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.text.primary,
    textAlign: 'center',
  },
  lockedDesc: {
    fontSize: 13,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 19,
  },
  returnBtn: {
    width: '100%',
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  returnBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' },
  backText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '700' },
  inviteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  inviteBadgeText: {
    flex: 1,
    color: Colors.accent.emerald,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heroBox: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  heroSub: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19 },
  privacyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(200, 109, 81, 0.12)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  privacyText: { flex: 1, color: Colors.text.primary, fontSize: 12, lineHeight: 17 },
  errBox: {
    backgroundColor: 'rgba(217, 56, 58, 0.15)',
    borderColor: Colors.accent.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  errText: { color: Colors.accent.crimson, fontWeight: '700', fontSize: 13 },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: Colors.text.copper, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  cardIntro: { color: Colors.text.secondary, fontSize: 12, lineHeight: 17 },
  ruleItem: {
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 3,
  },
  ruleTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '800' },
  ruleDesc: { color: Colors.text.secondary, fontSize: 12, lineHeight: 17 },
  agreeRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  agreeRowActive: {
    borderColor: Colors.accent.emerald,
    backgroundColor: 'rgba(52, 211, 153, 0.1)',
  },
  agreeText: { flex: 1, color: Colors.text.primary, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  enterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 15,
  },
  enterBtnDisabled: { opacity: 0.45 },
  enterBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
});
