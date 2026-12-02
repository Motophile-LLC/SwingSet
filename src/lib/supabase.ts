import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';
import { Platform } from 'react-native';
import { buildRuntimeAppUrl } from '@/src/lib/runtimeUrls';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

if (!isSupabaseConfigured) {
  console.warn(
    '[Ludivic] Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY. Check your .env / EAS environment config.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      storage: Platform.OS === 'web' ? undefined : AsyncStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  }
);

/**
 * Returns the OAuth redirect URL appropriate for the current runtime:
 * - Expo Go: `exp://<host>/--/auth/callback`
 * - Web: `<origin>/auth/callback`
 * - Dev / Standalone build: `ludivic://auth/callback`
 */
export function getOAuthRedirectUrl(): string {
  return buildRuntimeAppUrl('auth/callback');
}

/** Extracts a query or hash parameter from an OAuth callback URL. */
export function extractAuthParam(url: string, key: string): string | null {
  const regex = new RegExp(`[?&#]${key}=([^&#]+)`);
  const match = url.match(regex);
  return match ? decodeURIComponent(match[1]) : null;
}
