import React, { useState } from 'react';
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
import { useRouter } from 'expo-router';
import {
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  Globe,
  Lock,
  RefreshCw,
  ShieldAlert,
  Trophy,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { supabase } from '@/src/lib/supabase';
import { MAINSTREAM_EVENT_CATEGORIES, EventCategory } from '@/app/(tabs)/locations';

function generateRandomPin6(): string {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

function generateInviteCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let res = '';
  for (let i = 0; i < 6; i++) {
    res += chars[Math.floor(Math.random() * chars.length)];
  }
  return res;
}

export default function HostCreateEventScreen() {
  const router = useRouter();
  const { profile } = useUser();

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<EventCategory>('Social Mixer');
  const [isPublic, setIsPublic] = useState<boolean>(false);
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [description, setDescription] = useState('');
  const [dressCode, setDressCode] = useState('Smart Casual');
  const [doorPin, setDoorPin] = useState(generateRandomPin6);
  const [inviteCode, setInviteCode] = useState(generateInviteCode);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const availableCategories: EventCategory[] = profile.swingsetOptedIn
    ? [...MAINSTREAM_EVENT_CATEGORIES, 'Lifestyle']
    : MAINSTREAM_EVENT_CATEGORIES;

  const isLifestyle = category === 'Lifestyle';
  const effectiveIsPublic = isLifestyle ? false : isPublic;
  const isTrivia = category === 'Trivia Night';
  const isMurderMystery = category === 'Murder Mystery';

  const handleSelectCategory = (cat: EventCategory) => {
    setCategory(cat);
    if (cat === 'Lifestyle') {
      setIsPublic(false);
    }
  };

  const handleCreateEvent = async () => {
    const cleanTitle = title.trim();
    const cleanAddress = venueAddress.trim();
    const cleanPin = doorPin.replace(/\D/g, '');
    const cleanInvite = inviteCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

    if (isLifestyle && !profile.swingsetOptedIn) {
      return setErrorMsg('SwingSet access is required to host Lifestyle events.');
    }
    if (!cleanTitle) return setErrorMsg('Please enter an event title.');
    if (effectiveIsPublic && !cleanAddress) {
      return setErrorMsg('Public events in Nearby require a venue address so guests know where to go.');
    }
    if (!/^\d{6}$/.test(cleanPin)) {
      return setErrorMsg('Door PIN must be exactly 6 digits.');
    }
    if (!/^[A-Z0-9]{4,8}$/.test(cleanInvite)) {
      return setErrorMsg('Invite Code must be 4–8 letters or numbers.');
    }

    setLoading(true);
    setErrorMsg('');

    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const uid = sessionData.session?.user?.id;
      if (!uid) {
        setLoading(false);
        setErrorMsg('Please sign in to host an event.');
        router.replace('/(auth)/login' as any);
        return;
      }

      const fallbackName =
        profile.identity.displayName?.trim() ||
        profile.identity.ssoFullName?.trim() ||
        'Host';

      await supabase.from('profiles').upsert(
        { id: uid, default_display_name: fallbackName, bucket_type: 'single' },
        { onConflict: 'id', ignoreDuplicates: true }
      );

      const startsAt = new Date().toISOString();
      const endsAt = new Date(Date.now() + 4 * 3600 * 1000).toISOString();

      const basePayload = {
        owner_id: uid,
        title: cleanTitle,
        description: description.trim() || `${isLifestyle ? 'SwingSet ' : ''}${category} Event`,
        dress_code: dressCode.trim() || 'Smart Casual',
        is_lifestyle: isLifestyle,
        status: 'active' as const,
        invite_code: cleanInvite,
        checkin_pin_6: cleanPin,
        starts_at: startsAt,
        ends_at: endsAt,
      };

      const extendedPayload = {
        ...basePayload,
        is_public: effectiveIsPublic,
        category,
        venue_name: venueName.trim() || null,
        venue_address: cleanAddress || null,
        host_tier: 'tier_1',
        is_multi_location: false,
        ...(isTrivia ? { active_mode: 'trivia' } : {}),
        ...(isMurderMystery ? { active_mode: 'murder_mystery' } : {}),
      };

      let { data: newEv, error: evErr } = await supabase
        .from('events')
        .insert(extendedPayload)
        .select()
        .single();

      // Graceful fallback if optional columns aren't present on an older schema
      if (evErr && /column .* does not exist/i.test(evErr.message)) {
        const retry = await supabase
          .from('events')
          .insert(basePayload)
          .select()
          .single();
        newEv = retry.data;
        evErr = retry.error;
      }

      if (evErr || !newEv) {
        setLoading(false);
        if (evErr?.code === '23505' || /duplicate key/i.test(evErr?.message || '')) {
          setShowAdvanced(true);
          return setErrorMsg('That Invite Code is already taken — tap Regenerate or pick another.');
        }
        return setErrorMsg(evErr?.message || 'Failed to create event.');
      }

      const defaultBlockTitle = isTrivia
        ? 'Round 1: Live Trivia Kickoff'
        : 'Round 1: Fuse & Spark Scramble';

      const { error: blockErr } = await supabase.from('timeline_blocks').insert([
        {
          event_id: newEv.id,
          sort_order: 1,
          type: 'activity',
          state: 'planned',
          title: defaultBlockTitle,
          target_bucket: 'everyone',
          duration_minutes: 15,
          config: isTrivia
            ? {
                mode: 'trivia',
                team_mode: 'captain_consensus',
                points_enabled: true,
              }
            : {
                skin_id: 'fuse_spark',
                scramble_min_sec: 30,
                scramble_max_sec: 60,
                mingle_duration_sec: 180,
              },
        },
      ]);

      if (blockErr) {
        console.warn('Starter block insert warning:', blockErr.message);
      }

      setLoading(false);
      router.replace(`/event/${newEv.id}` as any);
    } catch (e: any) {
      setLoading(false);
      setErrorMsg(e?.message || 'Error creating event.');
    }
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right', 'bottom']}>
      <ScrollView
        automaticallyAdjustKeyboardInsets={true}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
      >
        <View style={s.headerBox}>
          <CalendarPlus size={20} color={Colors.accent.copper} />
          <View style={{ flex: 1 }}>
            <Text style={s.headerTitle}>CREATE EVENT</Text>
            <Text style={s.headerSub}>Set your title, vibe, and venue to open your room.</Text>
          </View>
        </View>

        {errorMsg ? (
          <View style={s.errBox}>
            <Text style={s.errText}>{errorMsg}</Text>
          </View>
        ) : null}

        {/* 1. TITLE & CATEGORY */}
        <View style={s.card}>
          <Text style={s.label}>Event Title *</Text>
          <TextInput
            style={s.input}
            value={title}
            onChangeText={(v) => {
              setTitle(v);
              setErrorMsg('');
            }}
            placeholder={
              isTrivia
                ? 'e.g. Tuesday 90s Trivia Night'
                : isMurderMystery
                  ? 'e.g. Velvet Lounge Murder Mystery'
                  : 'e.g. Saturday Night Social Mixer'
            }
            placeholderTextColor={Colors.text.muted}
          />

          <Text style={[s.subLabel, { marginTop: 8 }]}>Event Category *</Text>
          <View style={s.pillWrap}>
            {availableCategories.map((cat) => {
              const active = category === cat;
              const isLife = cat === 'Lifestyle';
              return (
                <TouchableOpacity
                  key={cat}
                  style={[
                    s.pill,
                    active && (isLife ? s.pillLifestyleActive : s.pillActive),
                  ]}
                  onPress={() => handleSelectCategory(cat)}
                >
                  <Text style={[s.pillText, active && s.pillTextActive]}>{cat}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {isLifestyle ? (
            <View style={s.badgeInfo}>
              <ShieldAlert size={14} color="#FFB4C2" />
              <Text style={s.badgeInfoText}>
                Private SwingSet event — hidden from Nearby and invite-only.
              </Text>
            </View>
          ) : null}

          {isTrivia ? (
            <View style={s.badgeInfoTrivia}>
              <Trophy size={14} color={Colors.text.copper} />
              <Text style={s.badgeInfoTriviaText}>
                Includes Trivia scoring, Team Captain & Solo modes, and live leaderboards.
              </Text>
            </View>
          ) : null}
        </View>

        {/* 2. VISIBILITY */}
        <View style={s.card}>
          <Text style={s.label}>Visibility *</Text>
          <View style={s.choiceRow}>
            <TouchableOpacity
              style={[
                s.choiceCard,
                effectiveIsPublic && s.choiceCardActive,
                isLifestyle && { opacity: 0.45 },
              ]}
              disabled={isLifestyle}
              onPress={() => setIsPublic(true)}
            >
              <Globe
                size={18}
                color={effectiveIsPublic ? Colors.accent.copper : Colors.text.secondary}
              />
              <Text style={[s.choiceTitle, effectiveIsPublic && s.choiceTitleActive]}>Public</Text>
              <Text style={s.choiceDesc}>
                {isLifestyle
                  ? 'Locked to Private for Lifestyle.'
                  : 'Listed in Nearby with venue address.'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.choiceCard, !effectiveIsPublic && s.choiceCardActive]}
              onPress={() => setIsPublic(false)}
            >
              <Lock
                size={18}
                color={!effectiveIsPublic ? Colors.accent.copper : Colors.text.secondary}
              />
              <Text style={[s.choiceTitle, !effectiveIsPublic && s.choiceTitleActive]}>Private</Text>
              <Text style={s.choiceDesc}>Hidden from Nearby. Join via link, code, or PIN.</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* 3. VENUE */}
        <View style={s.card}>
          <Text style={s.label}>Venue</Text>
          <Text style={s.subLabel}>Venue Name</Text>
          <TextInput
            style={s.input}
            value={venueName}
            onChangeText={setVenueName}
            placeholder="e.g. The Nations Taproom"
            placeholderTextColor={Colors.text.muted}
          />

          <Text style={[s.subLabel, { marginTop: 6 }]}>
            Venue Address {effectiveIsPublic ? '*' : '(Optional for Private)'}
          </Text>
          <TextInput
            style={s.input}
            value={venueAddress}
            onChangeText={(v) => {
              setVenueAddress(v);
              setErrorMsg('');
            }}
            placeholder="e.g. 5108 Centennial Blvd, Nashville, TN"
            placeholderTextColor={Colors.text.muted}
          />
        </View>

        {/* 4. OPTIONAL DETAILS & CODES DISCLOSURE */}
        <View style={s.card}>
          <TouchableOpacity
            style={s.disclosureHeader}
            onPress={() => setShowAdvanced((prev) => !prev)}
            activeOpacity={0.8}
          >
            <View style={{ flex: 1 }}>
              <Text style={s.label}>Optional Details & Codes</Text>
              <Text style={s.disclosureSummary}>
                Invite: {inviteCode || '------'} • Door PIN: {doorPin || '------'}
              </Text>
            </View>
            {showAdvanced ? (
              <ChevronUp size={18} color={Colors.text.secondary} />
            ) : (
              <ChevronDown size={18} color={Colors.text.secondary} />
            )}
          </TouchableOpacity>

          {showAdvanced ? (
            <View style={{ gap: 10, marginTop: 6 }}>
              <View>
                <Text style={s.subLabel}>Description</Text>
                <TextInput
                  style={s.input}
                  value={description}
                  onChangeText={setDescription}
                  placeholder="What should guests expect?"
                  placeholderTextColor={Colors.text.muted}
                />
              </View>

              <View>
                <Text style={s.subLabel}>Dress Code</Text>
                <TextInput
                  style={s.input}
                  value={dressCode}
                  onChangeText={setDressCode}
                  placeholder="e.g. Smart Casual"
                  placeholderTextColor={Colors.text.muted}
                />
              </View>

              <View style={s.rowCards}>
                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.codeHeaderRow}>
                    <Text style={s.subLabel}>Door PIN (6 digits)</Text>
                    <TouchableOpacity onPress={() => setDoorPin(generateRandomPin6())} hitSlop={8}>
                      <RefreshCw size={13} color={Colors.accent.copper} />
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    style={s.pinInput}
                    value={doorPin}
                    onChangeText={(v) => setDoorPin(v.replace(/\D/g, '').slice(0, 6))}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                </View>

                <View style={{ flex: 1, gap: 6 }}>
                  <View style={s.codeHeaderRow}>
                    <Text style={s.subLabel}>Invite Code</Text>
                    <TouchableOpacity onPress={() => setInviteCode(generateInviteCode())} hitSlop={8}>
                      <RefreshCw size={13} color={Colors.accent.copper} />
                    </TouchableOpacity>
                  </View>
                  <TextInput
                    style={s.pinInput}
                    value={inviteCode}
                    onChangeText={(v) =>
                      setInviteCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8))
                    }
                    autoCapitalize="characters"
                    maxLength={8}
                  />
                </View>
              </View>
            </View>
          ) : null}
        </View>

        <TouchableOpacity style={s.submitBtn} onPress={handleCreateEvent} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#FFF" />
          ) : (
            <Text style={s.submitBtnText}>Create Event & Open Room</Text>
          )}
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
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
  headerTitle: { fontSize: 15, fontWeight: '800', color: Colors.accent.copper, letterSpacing: 0.5 },
  headerSub: { fontSize: 14, color: Colors.text.secondary },
  errBox: {
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderColor: Colors.accent.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 10,
  },
  errText: { color: Colors.accent.crimson, fontWeight: '700', fontSize: 15 },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 6,
  },
  rowCards: { flexDirection: 'row', gap: Spacing.md },
  label: { fontSize: 13, fontWeight: '800', color: Colors.text.primary, textTransform: 'uppercase' },
  subLabel: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  choiceRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  choiceCard: {
    flex: 1,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 4,
  },
  choiceCardActive: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  choiceTitle: { fontSize: 16, fontWeight: '800', color: Colors.text.secondary },
  choiceTitleActive: { color: Colors.text.primary },
  choiceDesc: { fontSize: 13, color: Colors.text.muted, lineHeight: 18 },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  pillActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  pillLifestyleActive: {
    backgroundColor: Colors.accent.crimson,
    borderColor: Colors.accent.crimson,
  },
  pillText: { fontSize: 14, fontWeight: '700', color: Colors.text.secondary },
  pillTextActive: { color: '#FFFFFF' },
  badgeInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    padding: 8,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(255, 92, 122, 0.12)',
  },
  badgeInfoText: { fontSize: 13, color: '#FFB4C2', flex: 1, fontWeight: '600' },
  badgeInfoTrivia: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    padding: 8,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  badgeInfoTriviaText: { fontSize: 13, color: Colors.text.copper, flex: 1, fontWeight: '600' },
  disclosureHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  disclosureSummary: { fontSize: 14, color: Colors.text.copper, fontWeight: '700', marginTop: 2 },
  codeHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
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
  pinInput: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 18,
    fontWeight: '800',
    color: Colors.accent.copper,
    textAlign: 'center',
  },
  submitBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  submitBtnText: { color: Colors.text.primary, fontWeight: '800', fontSize: 15 },
});
