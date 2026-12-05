import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ShieldCheck, Check, Sparkles, Phone, Crown } from 'lucide-react-native';
import { Colors, Typography, Spacing, BorderRadius } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { supabase } from '@/src/lib/supabase';
import { AttendeeBucketType, GenderType, InterestedInType } from '@/src/types/swingset';

const INTERESTED_IN_OPTIONS: { label: string; value: InterestedInType }[] = [
  { label: 'Couples', value: 'couples' },
  { label: 'Women', value: 'women' },
  { label: 'Men', value: 'men' },
  { label: 'Everyone / Socializing', value: 'everyone' },
];

const BOUNDARY_OPTIONS = [
  'Social / Vibe Check Only',
  'Same Room',
  'Soft Swap',
  'Full Swap',
];

function firstParam(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

export default function Step3PreferencesScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    returnEventId?: string | string[];
    inviteCode?: string | string[];
  }>();
  const returnEventId = firstParam(params.returnEventId);
  const inviteCode = firstParam(params.inviteCode);

  const {
    profile,
    isLoadingProfile,
    updateIdentity,
    updatePreferences,
    updateContactVault,
    completeOnboarding,
  } = useUser();

  const [interestedIn, setInterestedIn] = useState<InterestedInType[]>(() =>
    profile.identity.interestedIn?.length > 0 ? profile.identity.interestedIn : ['everyone']
  );
  const [boundaries, setBoundaries] = useState<string[]>(
    () => profile.preferences.playBoundaries || []
  );
  const [phone, setPhone] = useState(() => profile.contactVault.phone || '');
  const [instagram, setInstagram] = useState(() => profile.contactVault.instagram || '');
  const [sls, setSls] = useState(() => profile.contactVault.sls || '');
  const [clubAccount, setClubAccount] = useState(
    () => profile.contactVault.clubAccount || ''
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const hydratedRef = useRef(false);

  useEffect(() => {
    if (!isLoadingProfile && !profile.swingsetOptedIn) {
      router.replace('/(tabs)' as any);
    }
  }, [isLoadingProfile, profile.swingsetOptedIn, router]);

  useEffect(() => {
    if (!isLoadingProfile && profile.swingsetOptedIn && !hydratedRef.current) {
      hydratedRef.current = true;
      setInterestedIn(
        profile.identity.interestedIn?.length > 0
          ? profile.identity.interestedIn
          : ['everyone']
      );
      setBoundaries(profile.preferences.playBoundaries || []);
      setPhone(profile.contactVault.phone || '');
      setInstagram(profile.contactVault.instagram || '');
      setSls(profile.contactVault.sls || '');
      setClubAccount(profile.contactVault.clubAccount || '');
    }
  }, [
    isLoadingProfile,
    profile.swingsetOptedIn,
    profile.identity.interestedIn,
    profile.preferences.playBoundaries,
    profile.contactVault.phone,
    profile.contactVault.instagram,
    profile.contactVault.sls,
    profile.contactVault.clubAccount,
  ]);

  if (isLoadingProfile || !profile.swingsetOptedIn) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
      </SafeAreaView>
    );
  }

  const toggleInterestedIn = (item: InterestedInType) => {
    if (interestedIn.includes(item)) {
      const next = interestedIn.filter((i) => i !== item);
      setInterestedIn(next.length > 0 ? next : ['everyone']);
    } else {
      setInterestedIn([...interestedIn, item]);
    }
  };

  const toggleBoundary = (item: string) => {
    if (boundaries.includes(item)) {
      setBoundaries(boundaries.filter((i) => i !== item));
    } else {
      setBoundaries([...boundaries, item]);
    }
  };

  const handleFinish = async () => {
    setSaving(true);
    setErrorMsg('');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const userId = sessionData.session?.user?.id;
      if (!userId) {
        setSaving(false);
        setErrorMsg('No active session found. Please sign in first.');
        return;
      }

      const displayName = profile.identity.displayName.trim() || 'Guest';
      const bucketType: AttendeeBucketType =
        profile.identity.whoYouAre === 'couple' || profile.identity.whoYouAre === 'group'
          ? profile.identity.whoYouAre
          : 'single';
      const gender: GenderType = profile.identity.gender || 'man';
      const interestedInValues: InterestedInType[] =
        interestedIn.length > 0 ? interestedIn : ['everyone'];

      const bioTagline = profile.identity.bioTagline?.trim() || null;

      // Max 4 items enforced by DB constraint max_four_custom_fields
      const customFields = [
        { label: 'boundaries', value: boundaries.join(', ') },
        { label: 'play_style', value: profile.partner.playStyle },
        ...(profile.partner.enteredCode
          ? [{ label: 'partner_code', value: profile.partner.enteredCode }]
          : []),
      ].slice(0, 4);

      const cleanPhone = phone.trim();
      const cleanInstagram = instagram.trim();
      const cleanSls = sls.trim();
      const cleanClub = clubAccount.trim();

      const { error } = await supabase.from('profiles').upsert(
        {
          id: userId,
          default_display_name: displayName,
          bucket_type: bucketType,
          gender,
          interested_in: interestedInValues,
          bio_tagline: bioTagline,
          play_style: profile.partner.playStyle,
          play_boundaries: boundaries,
          partner_link_code: profile.partner.linkCode,
          linked_partner_code: profile.partner.enteredCode || null,
          contact_phone: cleanPhone || null,
          contact_instagram: cleanInstagram || null,
          contact_sls: cleanSls || null,
          contact_club_account: cleanClub || null,
          contact_custom_fields: customFields,
          onboarding_completed: true,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );

      if (error) {
        setSaving(false);
        setErrorMsg(error.message || 'Failed to save SwingSet profile.');
        return;
      }

      updateIdentity({
        interestedIn: interestedInValues,
        bioTagline: bioTagline || '',
      });
      updatePreferences({
        lookingFor: interestedInValues,
        playBoundaries: boundaries,
      });
      updateContactVault({
        phone: cleanPhone,
        instagram: cleanInstagram,
        sls: cleanSls,
        clubAccount: cleanClub,
      });
      completeOnboarding();
      setSaving(false);

      if (returnEventId) {
        router.replace({
          pathname: '/event/[id]/checkin',
          params: {
            id: returnEventId,
            ...(inviteCode ? { inviteCode } : {}),
          },
        } as any);
      } else {
        router.replace('/(tabs)/profile' as any);
      }
    } catch (err: any) {
      setSaving(false);
      setErrorMsg(err?.message || 'Unexpected error saving profile.');
    }
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.badge}>
          <Text style={s.badgeText}>SWINGSET SETUP • STEP 2 OF 2</Text>
        </View>
        <View style={s.barBg}>
          <View style={[s.barFill, { width: '100%' }]} />
        </View>

        <Text style={Typography.header}>Boundaries & Private Contact Vault</Text>
        <Text style={[Typography.subtitle, { marginBottom: Spacing.md }]}>
          Set your matchmaking preferences, comfort levels, and private contact handles.
        </Text>

        {errorMsg ? (
          <View style={s.errBox}>
            <Text style={s.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* Private Reassuring Banner */}
        <View style={s.banner}>
          <View style={s.bannerHeader}>
            <ShieldCheck size={20} color={Colors.accent.copper} />
            <Text style={s.bannerTitle}>100% PRIVATE & CONFIDENTIAL</Text>
          </View>
          <Text style={s.bannerBody}>
            These selections are strictly confidential and used solely inside SwingSet. They are NEVER displayed on a public directory.
          </Text>
        </View>

        {/* Interested In Chips */}
        <View style={s.group}>
          <Text style={s.label}>Open to Matching With (Interested In)</Text>
          <View style={s.chipGrid}>
            {INTERESTED_IN_OPTIONS.map((item) => {
              const sel = interestedIn.includes(item.value);
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[s.chip, sel && s.chipSel]}
                  onPress={() => toggleInterestedIn(item.value)}
                >
                  <Text style={[s.chipText, sel && s.chipTextSel]}>{item.label}</Text>
                  {sel && (
                    <Check size={14} color={Colors.accent.copper} style={{ marginLeft: 6 }} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Comfort & Play Boundaries Chips */}
        <View style={s.group}>
          <Text style={s.label}>Comfort & Play Boundaries</Text>
          <View style={s.chipGrid}>
            {BOUNDARY_OPTIONS.map((item) => {
              const sel = boundaries.includes(item);
              return (
                <TouchableOpacity
                  key={item}
                  style={[s.chip, sel && s.chipSel]}
                  onPress={() => toggleBoundary(item)}
                >
                  <Text style={[s.chipText, sel && s.chipTextSel]}>{item}</Text>
                  {sel && (
                    <Check size={14} color={Colors.accent.copper} style={{ marginLeft: 6 }} />
                  )}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Private Contact Vault (Optional) */}
        <View style={s.vaultCard}>
          <Text style={s.label}>Private Contact Vault (Optional)</Text>
          <Text style={s.vaultSub}>
            Only revealed to people you mutually accept in your Little Black Book after tapping at an event.
          </Text>

          <View style={s.vaultRow}>
            <Phone size={15} color={Colors.accent.copper} />
            <TextInput
              style={s.vaultInput}
              placeholder="Phone Number (optional)"
              placeholderTextColor={Colors.text.muted}
              value={phone}
              onChangeText={setPhone}
              keyboardType="phone-pad"
            />
          </View>

          <View style={s.vaultRow}>
            <Sparkles size={15} color={Colors.accent.copper} />
            <TextInput
              style={s.vaultInput}
              placeholder="Instagram Handle (optional)"
              placeholderTextColor={Colors.text.muted}
              value={instagram}
              onChangeText={setInstagram}
              autoCapitalize="none"
            />
          </View>

          <View style={s.vaultRow}>
            <ShieldCheck size={15} color={Colors.accent.copper} />
            <TextInput
              style={s.vaultInput}
              placeholder="SLS / Lifestyle Handle (optional)"
              placeholderTextColor={Colors.text.muted}
              value={sls}
              onChangeText={setSls}
              autoCapitalize="none"
            />
          </View>

          <View style={s.vaultRow}>
            <Crown size={15} color={Colors.accent.copper} />
            <TextInput
              style={s.vaultInput}
              placeholder="Club / Venue Membership Handle (optional)"
              placeholderTextColor={Colors.text.muted}
              value={clubAccount}
              onChangeText={setClubAccount}
              autoCapitalize="none"
            />
          </View>
        </View>

        <TouchableOpacity style={s.finishBtn} onPress={handleFinish} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <>
              <Sparkles size={18} color="#FFF" style={{ marginRight: 8 }} />
              <Text style={s.finishBtnText}>
                {returnEventId
                  ? 'Save SwingSet Profile & Continue to Event'
                  : 'Save SwingSet Profile'}
              </Text>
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
  },
  scroll: { padding: Spacing.md, paddingBottom: 140 },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginBottom: 6,
  },
  badgeText: { color: Colors.accent.copper, fontSize: 12, fontWeight: '800' },
  barBg: {
    height: 4,
    backgroundColor: Colors.border.steelGray,
    borderRadius: 2,
    marginBottom: Spacing.md,
  },
  barFill: { height: '100%', backgroundColor: Colors.accent.copper, borderRadius: 2 },
  errBox: {
    backgroundColor: 'rgba(217, 56, 58, 0.15)',
    borderColor: Colors.accent.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 10,
    marginBottom: Spacing.md,
  },
  errText: { color: Colors.accent.crimson, fontWeight: '600', fontSize: 15 },
  banner: {
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.lg,
  },
  bannerHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  bannerTitle: { color: Colors.accent.copper, fontWeight: '800', fontSize: 14, letterSpacing: 0.5 },
  bannerBody: { color: Colors.text.secondary, fontSize: 14, lineHeight: 19 },
  group: { marginBottom: Spacing.lg },
  label: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.text.primary,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
  },
  chipSel: { borderColor: Colors.accent.copper, backgroundColor: 'rgba(90, 107, 255, 0.14)' },
  chipText: { color: Colors.text.secondary, fontSize: 15, fontWeight: '600' },
  chipTextSel: { color: Colors.accent.copper, fontWeight: '700' },
  vaultCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
    gap: 8,
  },
  vaultSub: {
    color: Colors.text.secondary,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 4,
  },
  vaultRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  vaultInput: { flex: 1, color: Colors.text.primary, fontSize: 15, fontWeight: '600' },
  finishBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  finishBtnText: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
});
