import { consumePendingInviteCode } from '@/src/lib/inviteLinks';
import { extractAuthParam, supabase } from '@/src/lib/supabase';

export interface MinimalProfileRow {
  onboarding_completed?: boolean | null;
  default_display_name?: string | null;
}

type AuthExchangeResult = { userId: string | null; error: string | null };

const inFlightByCode = new Map<string, Promise<AuthExchangeResult>>();
const consumedCodes = new Set<string>();
let inFlightTokenExchange: Promise<AuthExchangeResult> | null = null;

/**
 * Single-flight PKCE / token exchange so login.tsx and auth/callback.tsx never
 * race to exchange the same single-use OAuth code.
 */
export async function exchangeAuthUrlOnce(url: string): Promise<AuthExchangeResult> {
  const errorDescription =
    extractAuthParam(url, 'error_description') || extractAuthParam(url, 'error');
  if (errorDescription) {
    return { userId: null, error: errorDescription.replace(/\+/g, ' ') };
  }

  const {
    data: { session: existingSession },
  } = await supabase.auth.getSession();
  if (existingSession?.user) {
    return { userId: existingSession.user.id, error: null };
  }

  const code = extractAuthParam(url, 'code');
  if (code) {
    if (consumedCodes.has(code)) {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      return { userId: session?.user?.id || null, error: null };
    }

    const existingPromise = inFlightByCode.get(code);
    if (existingPromise) {
      return existingPromise;
    }

    const exchangePromise: Promise<AuthExchangeResult> = (async () => {
      try {
        const { data, error } = await supabase.auth.exchangeCodeForSession(code);
        consumedCodes.add(code);
        if (error) {
          // Another listener may have completed exchange right before this resolved
          const {
            data: { session: fallbackSession },
          } = await supabase.auth.getSession();
          if (fallbackSession?.user) {
            return { userId: fallbackSession.user.id, error: null };
          }
          return { userId: null, error: error.message };
        }
        return { userId: data.session?.user?.id || null, error: null };
      } catch (err: any) {
        return { userId: null, error: err?.message || 'Sign-in exchange failed.' };
      } finally {
        inFlightByCode.delete(code);
      }
    })();

    inFlightByCode.set(code, exchangePromise);
    return exchangePromise;
  }

  const accessToken = extractAuthParam(url, 'access_token');
  const refreshToken = extractAuthParam(url, 'refresh_token');
  if (accessToken && refreshToken) {
    if (inFlightTokenExchange) {
      return inFlightTokenExchange;
    }
    inFlightTokenExchange = (async () => {
      try {
        const { data, error } = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
        if (error) {
          return { userId: null, error: error.message };
        }
        return { userId: data.session?.user?.id || null, error: null };
      } catch (err: any) {
        return { userId: null, error: err?.message || 'Could not establish session.' };
      } finally {
        inFlightTokenExchange = null;
      }
    })();
    return inFlightTokenExchange;
  }

  return { userId: null, error: null };
}

/**
 * Resolves the post-auth destination safely. Distinguishes transient server/network
 * errors from incomplete onboarding so returning users are never bounced back to setup.
 */
export async function resolvePostAuthDestination<T extends MinimalProfileRow>(
  refreshProfile: () => Promise<T | null>,
  getProfileError?: () => string | null
): Promise<{ route: string; error?: string }> {
  const row = await refreshProfile();
  const profileErr = getProfileError?.();

  if (!row) {
    if (profileErr) {
      return {
        route: '',
        error: 'Could not reach server to load your profile. Please try again.',
      };
    }
    return { route: '/(onboarding)/step1-identity' };
  }

  const isComplete = Boolean(row.onboarding_completed && row.default_display_name?.trim());
  if (!isComplete) {
    return { route: '/(onboarding)/step1-identity' };
  }

  const pendingCode = await consumePendingInviteCode();
  if (pendingCode) {
    return { route: `/invite/${encodeURIComponent(pendingCode)}` };
  }

  return { route: '/(tabs)' };
}
