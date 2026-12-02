import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { resolvePostAuthDestination } from '@/src/lib/authRouting';
import { isSupabaseConfigured, supabase } from '@/src/lib/supabase';

export default function Index() {
  const router = useRouter();
  const { isSessionLocked, refreshProfileFromSupabase, getProfileError } = useUser();
  const [startupError, setStartupError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const checkAuthAndProfile = useCallback(async () => {
    setStartupError(null);

    if (!isSupabaseConfigured) {
      setStartupError('App configuration is incomplete (missing server credentials).');
      return;
    }

    if (isSessionLocked) {
      router.replace('/(auth)/login' as any);
      return;
    }

    try {
      const {
        data: { session },
        error: sessionErr,
      } = await supabase.auth.getSession();

      if (sessionErr) {
        setStartupError(sessionErr.message || 'Unable to verify session.');
        return;
      }

      if (!session?.user) {
        router.replace('/(auth)/login' as any);
        return;
      }

      const dest = await resolvePostAuthDestination(refreshProfileFromSupabase, getProfileError);
      if (dest.error || !dest.route) {
        setStartupError(dest.error || 'Could not load your profile. Please try again.');
        return;
      }

      router.replace(dest.route as any);
    } catch (err: any) {
      setStartupError(err?.message || 'Unable to connect right now. Please try again.');
    }
  }, [getProfileError, isSessionLocked, refreshProfileFromSupabase, router]);

  useEffect(() => {
    let active = true;
    const run = async () => {
      if (!active) return;
      await checkAuthAndProfile();
    };
    void run();
    return () => {
      active = false;
    };
  }, [attempt, checkAuthAndProfile]);

  return (
    <SafeAreaView style={s.container}>
      <Image
        source={require('@/assets/ludivic-logo.png')}
        style={s.logo}
        resizeMode="cover"
      />
      {startupError ? (
        <View style={s.errorBox}>
          <Text style={s.errorText}>{startupError}</Text>
          <TouchableOpacity style={s.retryBtn} onPress={() => setAttempt((n) => n + 1)}>
            <Text style={s.retryText}>Retry</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={s.loginBtn}
            onPress={() => router.replace('/(auth)/login' as any)}
          >
            <Text style={s.loginText}>Go to Sign In</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ActivityIndicator size="large" color={Colors.accent.copper} />
      )}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
    gap: 20,
  },
  logo: {
    width: 96,
    height: 96,
    borderRadius: 24,
  },
  errorBox: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    color: Colors.text.secondary,
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryBtn: {
    width: '100%',
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  retryText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
  loginBtn: {
    paddingVertical: 8,
  },
  loginText: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '700',
  },
});
