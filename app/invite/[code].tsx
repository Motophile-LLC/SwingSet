import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  SafeAreaView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { setPendingInviteCode } from '@/src/lib/inviteLinks';
import { supabase } from '@/src/lib/supabase';
import { EventLookupResult } from '@/src/types/swingset';

export default function InviteRedirectScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ code?: string }>();
  const rawCode = Array.isArray(params.code) ? params.code[0] : params.code;
  const normalizedCode = (rawCode || '').trim().toUpperCase();
  const { refreshProfileFromSupabase } = useUser();

  const [loading, setLoading] = useState(true);
  const [notFoundMsg, setNotFoundMsg] = useState('');

  useEffect(() => {
    let active = true;

    const resolveInvite = async () => {
      if (!normalizedCode) {
        if (active) {
          setNotFoundMsg('No invitation code was provided.');
          setLoading(false);
        }
        return;
      }

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!active) return;

      if (!session?.user) {
        await setPendingInviteCode(normalizedCode);
        router.replace('/(auth)/login' as any);
        return;
      }

      const profileRow = await refreshProfileFromSupabase();
      if (!active) return;

      const isComplete = Boolean(
        profileRow?.onboarding_completed && profileRow?.default_display_name?.trim()
      );
      if (!isComplete) {
        await setPendingInviteCode(normalizedCode);
        router.replace('/(onboarding)/step1-identity' as any);
        return;
      }

      const { data, error } = await supabase.rpc('lookup_event_by_code', {
        p_code: normalizedCode,
      });

      if (!active) return;

      const ev = (data as EventLookupResult | null) ?? null;
      if (error || !ev) {
        setNotFoundMsg('This invitation link is invalid, expired, or no longer active.');
        setLoading(false);
        return;
      }

      if (ev.is_host || ev.already_checked_in) {
        router.replace(`/event/${ev.event_id}` as any);
        return;
      }

      if (ev.is_lifestyle && !profileRow?.swingset_opted_in) {
        router.replace({
          pathname: '/swingset-gate',
          params: {
            eventId: ev.event_id,
            inviteCode: normalizedCode,
            eventTitle: ev.title,
          },
        } as any);
        return;
      }

      router.replace({
        pathname: '/event/[id]/checkin',
        params: {
          id: ev.event_id,
          inviteCode: normalizedCode,
        },
      } as any);
    };

    resolveInvite();

    return () => {
      active = false;
    };
  }, [normalizedCode, refreshProfileFromSupabase, router]);

  if (loading) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
        <Text style={s.loadingText}>Verifying Invitation...</Text>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={s.center}>
      <View style={s.card}>
        <View style={s.iconCircle}>
          <Lock size={24} color={Colors.accent.crimson} />
        </View>
        <Text style={s.title}>Invitation Not Found or Expired</Text>
        <Text style={s.desc}>
          {notFoundMsg || 'Check your invitation link or ask your host for an updated code.'}
        </Text>
        <TouchableOpacity
          style={s.btn}
          onPress={() => router.replace('/(tabs)' as any)}
        >
          <Text style={s.btnText}>Return to Event Hub</Text>
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  center: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.md,
    gap: 12,
  },
  loadingText: {
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 12,
  },
  iconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    color: Colors.text.primary,
    fontSize: 18,
    fontWeight: '800',
    textAlign: 'center',
  },
  desc: {
    color: Colors.text.secondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  btn: {
    width: '100%',
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  btnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
