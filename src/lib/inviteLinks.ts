import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { NativeModules, Platform } from 'react-native';

const PENDING_INVITE_STORAGE_KEY = 'ludivic_pending_invite_code';

/**
 * Builds a runtime-appropriate invite URL for an event's invite code:
 * - Web: `<origin>/invite/<CODE>`
 * - Expo Go: `exp://<host>/--/invite/<CODE>`
 * - Dev client / standalone: `ludivic://invite/<CODE>`
 */
export function getEventInviteUrl(inviteCode: string): string {
  const cleanCode = encodeURIComponent(inviteCode.trim().toUpperCase());
  const path = `invite/${cleanCode}`;

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/${path}`;
    }
    return Linking.createURL(path);
  }

  if (!NativeModules.EXDevLauncher) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getBundleOrigin } = require('expo/internal/bundle-origin') as {
        getBundleOrigin: () => string | null;
      };
      const bundleOrigin = getBundleOrigin();
      const match = bundleOrigin?.match(/^(https?):\/\/([^/]+)/i);
      if (match) {
        const scheme = match[1].toLowerCase() === 'https' ? 'exps' : 'exp';
        return `${scheme}://${match[2]}/--/${path}`;
      }
    } catch {
      // fall through
    }

    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { NativeSourceCode } = require('react-native/unstable-internals-do-not-use') as {
        NativeSourceCode?: { getConstants?: () => { scriptURL?: string | null } };
      };
      const nativeScriptUrl = NativeSourceCode?.getConstants?.()?.scriptURL;
      const nativeMatch = nativeScriptUrl?.match(/^(https?):\/\/([^/]+)/i);
      if (nativeMatch) {
        const scheme = nativeMatch[1].toLowerCase() === 'https' ? 'exps' : 'exp';
        return `${scheme}://${nativeMatch[2]}/--/${path}`;
      }
    } catch {
      // fall through
    }

    const scriptUrl: string | undefined =
      NativeModules.SourceCode?.getConstants?.()?.scriptURL ??
      NativeModules.SourceCode?.scriptURL;

    const scriptMatch = scriptUrl?.match(/^(https?):\/\/([^/]+)/i);
    if (scriptMatch) {
      const scheme = scriptMatch[1].toLowerCase() === 'https' ? 'exps' : 'exp';
      return `${scheme}://${scriptMatch[2]}/--/${path}`;
    }

    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants.expoGoConfig as { debuggerHost?: string } | null)?.debuggerHost;
    if (hostUri) {
      const cleanHost = hostUri.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
      return `exp://${cleanHost}/--/${path}`;
    }

    if (Constants.linkingUri && /^exps?:\/\//i.test(Constants.linkingUri)) {
      const base = Constants.linkingUri.replace(/\/+$/, '');
      return base.endsWith('/--') ? `${base}/${path}` : `${base}/--/${path}`;
    }
  }

  return Linking.createURL(path);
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
