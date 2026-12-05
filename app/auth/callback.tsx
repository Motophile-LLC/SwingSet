import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Colors } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { exchangeAuthUrlOnce, resolvePostAuthDestination } from '@/src/lib/authRouting';
import { supabase } from '@/src/lib/supabase';

WebBrowser.maybeCompleteAuthSession();

export default function AuthCallbackScreen() {
  const router = useRouter();
  const url = Linking.useURL();
  const { unlockSession, refreshProfileFromSupabase, getProfileError } = useUser();

  useEffect(() => {
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const finishRouting = async () => {
      unlockSession();
      const dest = await resolvePostAuthDestination(refreshProfileFromSupabase, getProfileError);
      if (!active) return;
      if (dest.error || !dest.route) {
        router.replace({
          pathname: '/(auth)/login',
          params: { error: dest.error || 'Could not load your profile.' },
        } as any);
        return;
      }
      router.replace(dest.route as any);
    };

    const handleCallback = async () => {
      try {
        if (Platform.OS === 'ios') {
          try {
            WebBrowser.dismissBrowser();
          } catch {}
        }

        const targetUrl =
          url ||
          (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : '') ||
          (await Linking.getInitialURL()) ||
          '';

        if (targetUrl) {
          const result = await exchangeAuthUrlOnce(targetUrl);
          if (!active) return;
          if (result.error) {
            router.replace({
              pathname: '/(auth)/login',
              params: { error: result.error },
            } as any);
            return;
          }
          if (result.userId) {
            await finishRouting();
            return;
          }
        }

        const {
          data: { session },
        } = await supabase.auth.getSession();

        if (!active) return;

        if (session?.user) {
          await finishRouting();
        } else {
          retryTimer = setTimeout(async () => {
            if (!active) return;
            const {
              data: { session: retrySession },
            } = await supabase.auth.getSession();
            if (!active) return;
            if (retrySession?.user) {
              await finishRouting();
            } else {
              router.replace('/(auth)/login' as any);
            }
          }, 800);
        }
      } catch (err: any) {
        if (active) {
          router.replace({
            pathname: '/(auth)/login',
            params: { error: err?.message || 'Sign-in could not be completed.' },
          } as any);
        }
      }
    };

    void handleCallback();

    return () => {
      active = false;
      if (retryTimer) {
        clearTimeout(retryTimer);
      }
    };
  }, [getProfileError, refreshProfileFromSupabase, router, unlockSession, url]);

  return (
    <View style={s.container}>
      <ActivityIndicator size="large" color={Colors.accent.copper} />
      <Text style={s.text}>Completing Sign-In...</Text>
    </View>
  );
}

const s = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 12,
  },
  text: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
});
