import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import { NativeModules, Platform } from 'react-native';

function toExpoDevUrl(candidateUrl: string | null | undefined, cleanPath: string): string | null {
  const match = candidateUrl?.match(/^(https?):\/\/([^/]+)/i);
  if (!match) return null;
  const scheme = match[1].toLowerCase() === 'https' ? 'exps' : 'exp';
  return `${scheme}://${match[2]}/--/${cleanPath}`;
}

/**
 * Builds a runtime-appropriate URL for OAuth redirects and invite links:
 * - Web: `<origin>/<path>`
 * - Expo Go (StoreClient or SDK 58 bare-reported dev bundle without EXDevLauncher): `exp://<host>/--/<path>`
 * - Standalone / dev-client builds: `ludivic://<path>`
 */
export function buildRuntimeAppUrl(path: string): string {
  const cleanPath = path.replace(/^\/+/, '');

  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return `${window.location.origin}/${cleanPath}`;
    }
    return Linking.createURL(cleanPath);
  }

  const isExpoGoRuntime =
    Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
    (Constants as { appOwnership?: string | null }).appOwnership === 'expo' ||
    (__DEV__ && !NativeModules.EXDevLauncher);

  if (isExpoGoRuntime && !NativeModules.EXDevLauncher) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getBundleOrigin } = require('expo/internal/bundle-origin') as {
        getBundleOrigin: () => string | null;
      };
      const devUrl = toExpoDevUrl(getBundleOrigin(), cleanPath);
      if (devUrl) return devUrl;
    } catch {
      // fall through
    }

    const scriptUrl: string | undefined =
      NativeModules.SourceCode?.getConstants?.()?.scriptURL ??
      NativeModules.SourceCode?.scriptURL;
    const scriptDevUrl = toExpoDevUrl(scriptUrl, cleanPath);
    if (scriptDevUrl) return scriptDevUrl;

    const hostUri =
      Constants.expoConfig?.hostUri ||
      (Constants.expoGoConfig as { debuggerHost?: string } | null)?.debuggerHost;
    if (hostUri) {
      const cleanHost = hostUri.replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
      return `exp://${cleanHost}/--/${cleanPath}`;
    }

    if (Constants.linkingUri && /^exps?:\/\//i.test(Constants.linkingUri)) {
      const base = Constants.linkingUri.replace(/\/+$/, '');
      return base.endsWith('/--') ? `${base}/${cleanPath}` : `${base}/--/${cleanPath}`;
    }
  }

  return Linking.createURL(cleanPath);
}

/**
 * Returns the public HTTPS web URL for features meant for external browsers
 * (Smart TVs, Samsung DeX, laptop casting) where a custom scheme like
 * `ludivic://` cannot be opened.
 */
export function getPublicWebUrl(path: string): string {
  const cleanPath = path.replace(/^\/+/, '');
  const configured = (process.env.EXPO_PUBLIC_WEB_URL || '').trim().replace(/\/+$/, '');
  const origin =
    configured ||
    (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://www.ludivic.com');
  return `${origin}/${cleanPath}`;
}
