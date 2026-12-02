import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { buildRuntimeAppUrl } from '@/src/lib/runtimeUrls';

const PENDING_INVITE_STORAGE_KEY = 'ludivic_pending_invite_code';

/**
 * Builds a runtime-appropriate invite URL for an event's invite code:
 * - Web: `<origin>/invite/<CODE>`
 * - Expo Go: `exp://<host>/--/invite/<CODE>`
 * - Dev client / standalone: `ludivic://invite/<CODE>`
 */
export function getEventInviteUrl(inviteCode: string): string {
  const cleanCode = encodeURIComponent(inviteCode.trim().toUpperCase());
  return buildRuntimeAppUrl(`invite/${cleanCode}`);
}

/**
 * Stores a pending invite code across the login/onboarding flow so deep links work
 * even when the user must sign in first.
 */
export async function setPendingInviteCode(code: string): Promise<void> {
  const clean = code.trim().toUpperCase();
  if (!clean) return;

  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
      }
      return;
    }
    await AsyncStorage.setItem(PENDING_INVITE_STORAGE_KEY, clean);
  } catch {
    // Ignore storage failures
  }
}

/**
 * Reads and clears any pending invite code stored before login/onboarding.
 */
export async function consumePendingInviteCode(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        const val = window.sessionStorage.getItem(PENDING_INVITE_STORAGE_KEY);
        window.sessionStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
        return val ? val.trim().toUpperCase() : null;
      }
      return null;
    }
    const val = await AsyncStorage.getItem(PENDING_INVITE_STORAGE_KEY);
    if (val !== null) {
      await AsyncStorage.removeItem(PENDING_INVITE_STORAGE_KEY);
    }
    return val ? val.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}
