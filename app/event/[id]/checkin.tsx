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
import { Check, KeyRound, Lock, QrCode } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { QrScannerModal } from '@/src/components/QrScannerModal';
import { setPendingInviteCode } from '@/src/lib/inviteLinks';
import { parseScannedLudivicQr } from '@/src/lib/qrPayloads';
import { supabase } from '@/src/lib/supabase';
import { EventCheckinInfo, GenderType, InterestedInType } from '@/src/types/swingset';

const GENDER_OPTIONS: { label: string; value: GenderType }[] = [
  { label: 'Man', value: 'man' },
  { label: 'Woman', value: 'woman' },
  { label: 'Non-Binary', value: 'non_binary' },
];

const MATCH_OPTIONS: { label: string; value: InterestedInType }[] = [
  { label: 'Women', value: 'women' },
  { label: 'Men', value: 'men' },
  { label: 'Couples', value: 'couples' },
  { label: 'Everyone', value: 'everyone' },
];

function firstParam(val?: string | string[]): string | undefined {
  if (!val) return undefined;
  return Array.isArray(val) ? val[0] : val;
}

export default function EventCheckinScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{
    id?: string | string[];
    inviteCode?: string | string[];
    doorPin?: string | string[];
  }>();
  const eventId = firstParam(params.id);
  const inviteCode = firstParam(params.inviteCode);
  const initialDoorPin = (firstParam(params.doorPin) || '').replace(/\D/g, '').slice(0, 6);
  const { profile, refreshProfileFromSupabase } = useUser();

  const [checkingAccess, setCheckingAccess] = useState(true);
  const [eventInfo, setEventInfo] = useState<EventCheckinInfo | null>(null);
  const [doorPin, setDoorPin] = useState(initialDoorPin);
  const [displayName, setDisplayName] = useState(() => profile.identity.displayName || '');
  const [gender, setGender] = useState<GenderType>(() => profile.identity.gender || 'man');
  const [interestedIn, setInterestedIn] = useState<InterestedInType[]>(
    () => profile.identity.interestedIn || ['everyone']
  );
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);

  useEffect(() => {
    if (initialDoorPin) {
      setDoorPin((prev) => prev || initialDoorPin);
    }
  }, [initialDoorPin]);

  useEffect(() => {
    if (!displayName && (profile.identity.displayName || profile.identity.ssoFullName)) {
      setDisplayName(profile.identity.displayName || profile.identity.ssoFullName);
    }
  }, [displayName, profile.identity.displayName, profile.identity.ssoFullName]);

  useEffect(() => {
    let active = true;

    const loadEventInfo = async () => {
      setCheckingAccess(true);
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!active) return;

      if (!session?.user) {
        if (inviteCode || initialDoorPin) {
          await setPendingInviteCode(inviteCode || initialDoorPin);
        }
        router.replace('/(auth)/login' as any);
        return;
      }

      const profileRow = await refreshProfileFromSupabase();
      if (!active) return;

      if (!eventId) {
        setEventInfo(null);
        setCheckingAccess(false);
        return;
      }

      if (profileRow?.default_display_name) {
        setDisplayName((prev) => prev || profileRow.default_display_name || '');
      }
      if (profileRow?.gender) {
        setGender(profileRow.gender);
      }
      if (Array.isArray(profileRow?.interested_in) && profileRow.interested_in.length > 0) {
        setInterestedIn(profileRow.interested_in as InterestedInType[]);
      }

      const { data, error } = await supabase.rpc('get_event_checkin_info', {
        p_event_id: eventId,
        p_invite_code: inviteCode || null,
      });

      if (!active) return;

      if (error || !data) {
        setEventInfo(null);
        setCheckingAccess(false);
        return;
      }

      const info = data as EventCheckinInfo;
      if (info.is_host || info.is_checked_in) {
        router.replace(`/event/${eventId}` as any);
        return;
      }

      const optedIn = Boolean(profileRow?.swingset_opted_in || info.swingset_opted_in);
      if (info.is_lifestyle && !info.is_host && !optedIn) {
        if (info.has_valid_invite) {
          router.replace({
            pathname: '/swingset-gate',
            params: {
              eventId,
              ...(inviteCode ? { inviteCode } : {}),
              eventTitle: info.title,
            },
          } as any);
          return;
        }
        setEventInfo(info);
        setCheckingAccess(false);
        return;
      }

      setEventInfo(info);
      setCheckingAccess(false);
    };

    loadEventInfo();

    return () => {
      active = false;
    };
  }, [eventId, initialDoorPin, inviteCode, refreshProfileFromSupabase, router]);

  const toggleInterestedIn = (item: InterestedInType) => {
    if (item === 'everyone') {
      setInterestedIn(['everyone']);
      return;
    }
    const filtered = interestedIn.filter((i) => i !== 'everyone');
    if (filtered.includes(item)) {
      const next = filtered.filter((i) => i !== item);
      setInterestedIn(next.length === 0 ? ['everyone'] : next);
    } else {
      setInterestedIn([...filtered, item]);
    }
  };

  const handleCheckIn = async () => {
    if (!eventId || !eventInfo) return;
    const cleanPin = doorPin.replace(/\D/g, '');
    const cleanName = displayName.trim();
    if (!cleanName) return setErrorMsg('Please enter your display name.');
    if (!/^\d{6}$/.test(cleanPin)) return setErrorMsg('Please enter the 6-digit door PIN.');

    setLoading(true);
    setErrorMsg('');

    try {
      const { error } = await supabase.rpc('checkin_to_event', {
        p_event_id: eventId,
        p_door_pin: cleanPin,
        p_display_name: cleanName,
        p_bucket_type: profile.identity.whoYouAre || 'single',
        p_gender: gender,
        p_interested_in: interestedIn,
        p_invite_code: inviteCode || null,
      });

      setLoading(false);

      if (error) {
        if (error.message.includes('SWINGSET_GATE_REQUIRED')) {
          router.replace({
            pathname: '/swingset-gate',
            params: {
              eventId,
              ...(inviteCode ? { inviteCode } : {}),
              eventTitle: eventInfo.title,
            },
          } as any);
          return;
        }
        setErrorMsg(error.message || 'Check-in failed.');
        return;
      }

      router.replace(`/event/${eventId}` as any);
    } catch (e: any) {
      setLoading(false);
      setErrorMsg(e?.message || 'Check-in error.');
    }
  };

  if (checkingAccess) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
      </SafeAreaView>
    );
  }

  if (!eventInfo) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <View style={s.lockedCard}>
          <Lock size={26} color={Colors.accent.crimson} />
          <Text style={s.lockedTitle}>Event Not Found or Invitation Required</Text>
          <Text style={s.lockedDesc}>
            This event may be private or no longer active. Enter a valid Invite Code or open an invitation from your Play tab.
          </Text>
          <TouchableOpacity
            style={s.submitBtn}
            onPress={() => router.replace('/(tabs)' as any)}
          >
            <Text style={s.submitBtnText}>Return to Play Hub</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  if (
    eventInfo.is_lifestyle &&
    !eventInfo.is_host &&
    !eventInfo.swingset_opted_in &&
    !eventInfo.has_valid_invite
  ) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <View style={s.lockedCard}>
          <Lock size={26} color={Colors.accent.crimson} />
          <Text style={s.lockedTitle}>Invitation Required</Text>
          <Text style={s.lockedDesc}>
            This event is invitation-only. Open the event with a valid invite link, invite code, or host email invitation.
          </Text>
          <TouchableOpacity
            style={s.submitBtn}
            onPress={() => router.replace('/(tabs)' as any)}
          >
            <Text style={s.submitBtnText}>Return to Play Hub</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const handleQrScanned = (rawValue: string) => {
    setScannerOpen(false);
    const parsed = parseScannedLudivicQr(rawValue);
    if (parsed.kind === 'checkin') {
      if (parsed.eventId === eventId) {
        if (parsed.doorPin) {
          setDoorPin(parsed.doorPin);
          setErrorMsg('');
        } else {
          setErrorMsg('That check-in QR did not include a 6-digit Door PIN.');
        }
      } else {
        router.replace({
          pathname: '/event/[id]/checkin',
          params: {
            id: parsed.eventId,
            ...(parsed.inviteCode ? { inviteCode: parsed.inviteCode } : {}),
            ...(parsed.doorPin ? { doorPin: parsed.doorPin } : {}),
          },
        } as any);
      }
      return;
    }
    if (parsed.kind === 'pin') {
      setDoorPin(parsed.pin);
      setErrorMsg('');
      return;
    }
    if (parsed.kind === 'code' && /^\d{6}$/.test(parsed.code)) {
      setDoorPin(parsed.code);
      setErrorMsg('');
      return;
    }
    setErrorMsg('Scan the Confirmation / Door PIN QR from the host to auto-fill the 6-digit PIN.');
  };

  const showMatchPrefs = eventInfo.is_lifestyle || eventInfo.category === 'Singles';

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.headerBox}>
          <KeyRound size={22} color={Colors.accent.copper} />
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle}>
              {eventInfo.is_lifestyle ? 'SWINGSET EVENT CHECK-IN' : 'EVENT CHECK-IN'}
            </Text>
            <Text style={s.headerSub}>{eventInfo.title}</Text>
          </View>
        </View>

        {errorMsg ? (
          <View style={s.errBox}>
            <Text style={s.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        <View style={s.card}>
          <Text style={s.cardTitle}>Event Door PIN *</Text>
          <TextInput
            style={s.pinInput}
            value={doorPin}
            onChangeText={(v) => {
              setDoorPin(v.replace(/\D/g, '').slice(0, 6));
              setErrorMsg('');
            }}
            placeholder="6-digit PIN"
            placeholderTextColor={Colors.text.muted}
            keyboardType="number-pad"
            maxLength={6}
          />
          <TouchableOpacity
            style={s.scanPinBtn}
            onPress={() => {
              setErrorMsg('');
              setScannerOpen(true);
            }}
          >
            <QrCode size={16} color={Colors.text.copper} />
            <Text style={s.scanPinBtnText}>Scan Confirmation / Door PIN QR</Text>
          </TouchableOpacity>
        </View>

        <QrScannerModal
          visible={scannerOpen}
          title="Scan Confirmation / Door PIN QR"
          subtitle="Scan the host's Door PIN QR code to fill your 6-digit confirmation PIN automatically."
          onScanned={handleQrScanned}
          onClose={() => setScannerOpen(false)}
        />

        <View style={s.card}>
          <Text style={s.cardTitle}>Display Name *</Text>
          <TextInput
            style={s.input}
            value={displayName}
            onChangeText={(v) => {
              setDisplayName(v);
              setErrorMsg('');
            }}
            placeholder="e.g. Alex"
            placeholderTextColor={Colors.text.muted}
          />
        </View>

        {showMatchPrefs ? (
          <>
            <View style={s.card}>
              <Text style={s.cardTitle}>Your Individual Gender *</Text>
              <View style={s.chipGrid}>
                {GENDER_OPTIONS.map((item) => {
                  const sel = gender === item.value;
                  return (
                    <TouchableOpacity
                      key={item.value}
                      style={[s.chipCard, sel && s.chipCardSel]}
                      onPress={() => setGender(item.value)}
                    >
                      <Text style={[s.chipCardText, sel && s.chipCardTextSel]}>
                        {item.label}
                      </Text>
                      {sel && <Check size={14} color={Colors.accent.copper} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>

            <View style={s.card}>
              <Text style={s.cardTitle}>Open to Matching With *</Text>
              <View style={s.chipGrid}>
                {MATCH_OPTIONS.map((item) => {
                  const sel = interestedIn.includes(item.value);
                  return (
                    <TouchableOpacity
                      key={item.value}
                      style={[s.chipCard, sel && s.chipCardSel]}
                      onPress={() => toggleInterestedIn(item.value)}
                    >
                      <Text style={[s.chipCardText, sel && s.chipCardTextSel]}>
                        {item.label}
                      </Text>
                      {sel && <Check size={14} color={Colors.accent.copper} />}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </>
        ) : null}

        <TouchableOpacity style={s.submitBtn} onPress={handleCheckIn} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={s.submitBtnText}>Check In & Enter Room</Text>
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
    padding: Spacing.md,
  },
  lockedCard: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 12,
  },
  lockedTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: Colors.text.primary,
    textAlign: 'center',
  },
  lockedDesc: {
    fontSize: 15,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 21,
  },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  headerBox: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  headerTitle: { fontSize: 15, fontWeight: '800', color: Colors.accent.copper },
  headerSub: { fontSize: 15, color: Colors.text.primary, fontWeight: '700', marginTop: 2 },
  errBox: {
    backgroundColor: 'rgba(217, 56, 58, 0.15)',
    borderColor: Colors.accent.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  errText: { color: Colors.accent.crimson, fontWeight: '600', fontSize: 15 },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.text.primary,
    textTransform: 'uppercase',
  },
  pinInput: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.accent.copper,
    textAlign: 'center',
  },
  scanPinBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 10,
    marginTop: 4,
  },
  scanPinBtnText: { color: Colors.text.copper, fontSize: 15, fontWeight: '800' },
  input: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text.primary,
    fontSize: 16,
  },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chipCard: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipCardSel: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  chipCardText: { color: Colors.text.secondary, fontSize: 15, fontWeight: '600' },
  chipCardTextSel: { color: Colors.accent.copper, fontWeight: '700' },
  submitBtn: {
    width: '100%',
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  submitBtnText: { color: Colors.text.primary, fontWeight: '800', fontSize: 15 },
});
