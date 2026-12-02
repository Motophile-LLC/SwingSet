import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

/**
 * Builds a runtime-appropriate URL for OAuth redirects and invite links:
 * - Web: `<origin>/<path>`
 * - Expo Go (StoreClient): `exp://<host>/--/<path>`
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

  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) {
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
