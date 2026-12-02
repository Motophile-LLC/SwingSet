import React, { useEffect, useState } from 'react';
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
import { ArrowRight, Check, RefreshCw, User, Users } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing, Typography } from '@/constants/theme';
import { PlayStyleType, useUser } from '@/context/UserContext';
import { AttendeeBucketType, GenderType } from '@/src/types/swingset';

const PLAY_STYLES: PlayStyleType[] = [
  'Play Together as a Unit',
  'Mingle Separately with Check-Ins',
];

const WHO_OPTIONS: { label: string; value: AttendeeBucketType }[] = [
  { label: 'Single', value: 'single' },
  { label: 'Couple', value: 'couple' },
  { label: 'Group', value: 'group' },
];

const GENDER_OPTIONS: { label: string; value: GenderType }[] = [
  { label: 'Man', value: 'man' },
  { label: 'Woman', value: 'woman' },
  { label: 'Non-Binary', value: 'non_binary' },
];

function firstParam(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

export default function Step2PartnerScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    returnEventId?: string | string[];
    inviteCode?: string | string[];
  }>();
  const returnEventId = firstParam(params.returnEventId);
  const inviteCode = firstParam(params.inviteCode);

  const { profile, isLoadingProfile, updateIdentity, updatePartner, generatePartnerCode } =
    useUser();

  const [whoYouAre, setWhoYouAre] = useState<AttendeeBucketType>(
    () => (profile.identity.whoYouAre as AttendeeBucketType) || 'single'
  );
  const [gender, setGender] = useState<GenderType>(
    () => profile.identity.gender || 'man'
  );
  const [enteredCode, setEnteredCode] = useState(() => profile.partner.enteredCode || '');
  const [playStyle, setPlayStyle] = useState<PlayStyleType>(
    () => profile.partner.playStyle || 'Play Together as a Unit'
  );
  const [isLinked, setIsLinked] = useState(() => profile.partner.isLinked || false);
  const [linkMsg, setLinkMsg] = useState('');

  useEffect(() => {
    if (!isLoadingProfile && !profile.swingsetOptedIn) {
      router.replace('/(tabs)' as any);
    }
  }, [isLoadingProfile, profile.swingsetOptedIn, router]);

  useEffect(() => {
    if (profile.identity.whoYouAre) {
      setWhoYouAre(profile.identity.whoYouAre as AttendeeBucketType);
    }
    if (profile.identity.gender) {
      setGender(profile.identity.gender);
    }
  }, [profile.identity.whoYouAre, profile.identity.gender]);

  if (isLoadingProfile || !profile.swingsetOptedIn) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
      </SafeAreaView>
    );
  }

  const isSingle = whoYouAre === 'single';

  const handleSelectWho = (value: AttendeeBucketType) => {
    setWhoYouAre(value);
    if (value === 'single') {
      setIsLinked(false);
      setEnteredCode('');
      setLinkMsg('');
      updatePartner({
        enteredCode: '',
        isLinked: false,
        partnerName: '',
      });
    }
  };

  const handleLink = () => {
    const clean = enteredCode.replace(/\D/g, '');
    if (clean.length < 4) return setLinkMsg('Please enter a valid 4-digit code.');
    setIsLinked(true);
    setEnteredCode(clean);
    setLinkMsg(`Partner code #${clean} saved.`);
    updatePartner({
      enteredCode: clean,
      isLinked: true,
      partnerName: `Partner #${clean}`,
      playStyle,
    });
  };

  const handleUnlink = () => {
    setIsLinked(false);
    setEnteredCode('');
    setLinkMsg('Partner unlinked.');
    updatePartner({
      enteredCode: '',
      isLinked: false,
      partnerName: '',
    });
  };

  const handleNext = () => {
    updateIdentity({ whoYouAre, gender });
    updatePartner(
      isSingle
        ? { enteredCode: '', isLinked: false, partnerName: '', playStyle }
        : { enteredCode, isLinked, playStyle }
    );
    router.push({
      pathname: '/(onboarding)/step3-preferences',
      params: {
        ...(returnEventId ? { returnEventId } : {}),
        ...(inviteCode ? { inviteCode } : {}),
      },
    } as any);
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.badge}>
          <Text style={s.badgeText}>SWINGSET SETUP • STEP 1 OF 2</Text>
        </View>
        <View style={s.barBg}>
          <View style={[s.barFill, { width: '50%' }]} />
        </View>
        <Text style={Typography.header}>SwingSet Profile</Text>
        <Text style={[Typography.subtitle, { marginBottom: Spacing.md }]}>
          {isSingle
            ? 'Set how you attend events and your gender.'
            : 'Set your attending details and optional partner link for duo quests.'}
        </Text>

        {/* Who You Are */}
        <View style={s.group}>
          <Text style={s.label}>How Are You Attending? *</Text>
          <View style={s.chipGrid}>
            {WHO_OPTIONS.map((item) => {
              const sel = whoYouAre === item.value;
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[s.chipCard, sel && s.chipCardSel]}
                  onPress={() => handleSelectWho(item.value)}
                >
                  <User size={14} color={sel ? Colors.accent.copper : Colors.text.secondary} />
                  <Text style={[s.chipText, sel && s.chipTextSel]}>{item.label}</Text>
                  {sel && <Check size={14} color={Colors.accent.copper} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Gender */}
        <View style={s.group}>
          <Text style={s.label}>Your Gender *</Text>
          <View style={s.chipGrid}>
            {GENDER_OPTIONS.map((item) => {
              const sel = gender === item.value;
              return (
                <TouchableOpacity
                  key={item.value}
                  style={[s.chipCard, sel && s.chipCardSel]}
                  onPress={() => setGender(item.value)}
                >
                  <Text style={[s.chipText, sel && s.chipTextSel]}>{item.label}</Text>
                  {sel && <Check size={14} color={Colors.accent.copper} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Partner Link + Play Style only for Couples / Groups */}
        {!isSingle ? (
          <>
            <View style={s.card}>
              <Text style={s.cardTitle}>Your 4-Digit Partner Code</Text>
              <Text style={s.cardSub}>
                Share this code with your partner so you can pair up for events.
              </Text>
              <View style={s.codeRow}>
                <Text style={s.codeText}>{profile.partner.linkCode}</Text>
                <TouchableOpacity style={s.regenBtn} onPress={generatePartnerCode}>
                  <RefreshCw size={14} color={Colors.accent.copper} />
                  <Text style={s.regenText}>Regenerate</Text>
                </TouchableOpacity>
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Enter Partner's 4-Digit Code (Optional)</Text>
              <Text style={s.cardSub}>
                Enter your partner's code to link your profiles together.
              </Text>
              <View style={s.inputRow}>
                <TextInput
                  style={s.codeInput}
                  placeholder="e.g. 7392"
                  placeholderTextColor={Colors.text.muted}
                  keyboardType="number-pad"
                  maxLength={4}
                  value={enteredCode}
                  onChangeText={(text) => {
                    setEnteredCode(text.replace(/\D/g, '').slice(0, 4));
                    setLinkMsg('');
                  }}
                />
                {isLinked ? (
                  <TouchableOpacity style={s.unlinkBtn} onPress={handleUnlink}>
                    <Text style={s.unlinkBtnText}>Unlink</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={s.linkBtn} onPress={handleLink}>
                    <Text style={s.linkBtnText}>Link</Text>
                  </TouchableOpacity>
                )}
              </View>
              {linkMsg ? <Text style={isLinked ? s.msgOk : s.msgErr}>{linkMsg}</Text> : null}
            </View>

            <View style={s.group}>
              <Text style={s.label}>Play Style / Interaction Mode</Text>
              {PLAY_STYLES.map((style) => {
                const sel = playStyle === style;
                return (
                  <TouchableOpacity
                    key={style}
                    style={[s.toggleCard, sel && s.toggleCardSel]}
                    onPress={() => setPlayStyle(style)}
                  >
                    <View style={s.toggleRow}>
                      <Users
                        size={16}
                        color={sel ? Colors.accent.copper : Colors.border.brushedSteel}
                      />
                      <Text style={[s.toggleTitle, sel && { color: Colors.accent.copper }]}>
                        {style}
                      </Text>
                      {sel && (
                        <Check
                          size={14}
                          color={Colors.accent.copper}
                          style={{ marginLeft: 'auto' }}
                        />
                      )}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </>
        ) : null}

        <TouchableOpacity style={s.primaryBtn} onPress={handleNext}>
          <Text style={s.btnText}>Continue to Preferences & Contact Vault</Text>
          <ArrowRight size={18} color="#FFF" style={{ marginLeft: 6 }} />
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
  badgeText: { color: Colors.accent.copper, fontSize: 10, fontWeight: '800' },
  barBg: {
    height: 4,
    backgroundColor: Colors.border.steelGray,
    borderRadius: 2,
    marginBottom: Spacing.md,
  },
  barFill: { height: '100%', backgroundColor: Colors.accent.copper, borderRadius: 2 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipCardSel: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  chipText: { color: Colors.text.secondary, fontSize: 13, fontWeight: '600' },
  chipTextSel: { color: Colors.accent.copper, fontWeight: '700' },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  cardTitle: { fontSize: 13, fontWeight: '700', color: Colors.text.primary, marginBottom: 2 },
  cardSub: { fontSize: 11, color: Colors.text.secondary, marginBottom: 8 },
  codeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  codeText: { fontSize: 22, fontWeight: '800', letterSpacing: 4, color: Colors.accent.copper },
  regenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  regenText: { color: Colors.accent.copper, fontSize: 11, fontWeight: '700' },
  inputRow: { flexDirection: 'row', gap: 8 },
  codeInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text.primary,
  },
  linkBtn: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  linkBtnText: { color: Colors.accent.copper, fontWeight: '800', fontSize: 13 },
  unlinkBtn: {
    backgroundColor: 'rgba(217, 56, 58, 0.15)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  unlinkBtnText: { color: Colors.accent.crimson, fontWeight: '800', fontSize: 13 },
  msgOk: { color: Colors.accent.emerald, fontWeight: '700', fontSize: 12, marginTop: 6 },
  msgErr: { color: Colors.accent.crimson, fontWeight: '700', fontSize: 12, marginTop: 6 },
  group: { marginBottom: Spacing.md },
  label: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.text.primary,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  toggleCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
    marginBottom: 8,
  },
  toggleCardSel: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  toggleTitle: { fontSize: 13, fontWeight: '700', color: Colors.text.primary },
  primaryBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.sm,
  },
  btnText: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
});
