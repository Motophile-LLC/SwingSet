import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from '@/src/lib/supabase';
import {
  AttendeeBucketType,
  CustomContactField,
  GenderType,
  InterestedInType,
  SubscriptionStatus,
  SubscriptionTier,
} from '@/src/types/swingset';

export type WhoYouAreType = AttendeeBucketType; // 'single' | 'couple' | 'group'
export type PlayStyleType = 'Play Together as a Unit' | 'Mingle Separately with Check-Ins';

export interface UserIdentity {
  displayName: string;
  ssoFullName: string;
  avatarUrl: string;
  homeCity: string;
  whoYouAre: WhoYouAreType | '';
  gender: GenderType;
  interestedIn: InterestedInType[];
  bioTagline: string;
  karaokeSong: string;
  favoriteTravelSpot: string;
  hiddenSkill: string;
}

export interface PartnerInfo {
  linkCode: string;
  enteredCode: string;
  isLinked: boolean;
  partnerName: string;
  playStyle: PlayStyleType;
}

export interface PreferencesInfo {
  lookingFor: string[];
  playBoundaries: string[];
}

export interface ContactVaultInfo {
  phone: string;
  email: string;
  instagram: string;
  clubAccount: string;
  sls: string;
  customFields: CustomContactField[];
}

export interface MembershipInfo {
  tier: SubscriptionTier;
  status: SubscriptionStatus;
  canHostEvents: boolean;
}

export interface UserProfileState {
  userId: string | null;
  identity: UserIdentity;
  partner: PartnerInfo;
  preferences: PreferencesInfo;
  contactVault: ContactVaultInfo;
  membership: MembershipInfo;
  isOnboardingCompleted: boolean;
  swingsetOptedIn: boolean;
}

export interface SupabaseProfileRow {
  id: string;
  default_display_name?: string | null;
  sso_full_name?: string | null;
  avatar_url?: string | null;
  bucket_type?: AttendeeBucketType | null;
  gender?: GenderType | null;
  interested_in?: string[] | null;
  bio_tagline?: string | null;
  karaoke_song?: string | null;
  favorite_travel_spot?: string | null;
  hidden_skill?: string | null;
  play_style?: string | null;
  play_boundaries?: string[] | null;
  partner_link_code?: string | null;
  linked_partner_code?: string | null;
  onboarding_completed?: boolean | null;
  home_city?: string | null;
  swingset_opted_in?: boolean | null;
  swingset_accepted_at?: string | null;
  subscription_tier?: SubscriptionTier | null;
  subscription_status?: SubscriptionStatus | null;
  can_host_events?: boolean | null;
  contact_phone?: string | null;
  contact_email?: string | null;
  contact_instagram?: string | null;
  contact_club_account?: string | null;
  contact_sls?: string | null;
  contact_custom_fields?: CustomContactField[] | null;
}

export const generateRandomPartnerCode = (): string => {
  return Math.floor(1000 + Math.random() * 9000).toString();
};

interface UserContextType {
  profile: UserProfileState;
  isSessionLocked: boolean;
  isLoadingProfile: boolean;
  updateIdentity: (data: Partial<UserIdentity>) => void;
  updatePartner: (data: Partial<PartnerInfo>) => void;
  updatePreferences: (data: Partial<PreferencesInfo>) => void;
  updateContactVault: (data: Partial<ContactVaultInfo>) => void;
  updateMembership: (data: Partial<MembershipInfo>) => void;
  hydrateFromSupabaseProfile: (row: SupabaseProfileRow, isComplete?: boolean) => void;
  refreshProfileFromSupabase: () => Promise<SupabaseProfileRow | null>;
  getProfileError: () => string | null;
  generatePartnerCode: () => string;
  completeOnboarding: () => void;
  acceptSwingSetGate: (params: {
    eventId: string;
    inviteCode?: string | null;
  }) => Promise<{ ok: boolean; error?: string }>;
  resetOnboarding: () => void;
  lockSession: () => void;
  unlockSession: () => void;
  logout: () => Promise<void>;
}

const initialIdentity: UserIdentity = {
  displayName: '',
  ssoFullName: '',
  avatarUrl: '',
  homeCity: '',
  whoYouAre: 'single',
  gender: 'man',
  interestedIn: ['everyone'],
  bioTagline: '',
  karaokeSong: '',
  favoriteTravelSpot: '',
  hiddenSkill: '',
};

const createInitialPartner = (): PartnerInfo => ({
  linkCode: generateRandomPartnerCode(),
  enteredCode: '',
  isLinked: false,
  partnerName: '',
  playStyle: 'Play Together as a Unit',
});

const initialPreferences: PreferencesInfo = {
  lookingFor: ['everyone'],
  playBoundaries: [],
};

const initialContactVault: ContactVaultInfo = {
  phone: '',
  email: '',
  instagram: '',
  clubAccount: '',
  sls: '',
  customFields: [],
};

const initialMembership: MembershipInfo = {
  tier: 'free',
  status: 'none',
  canHostEvents: true,
};

const createInitialProfile = (): UserProfileState => ({
  userId: null,
  identity: initialIdentity,
  partner: createInitialPartner(),
  preferences: initialPreferences,
  contactVault: initialContactVault,
  membership: initialMembership,
  isOnboardingCompleted: false,
  swingsetOptedIn: false,
});

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [profile, setProfile] = useState<UserProfileState>(createInitialProfile);
  const [isSessionLocked, setIsSessionLocked] = useState<boolean>(false);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);

  const inFlightRefreshRef = useRef<Promise<SupabaseProfileRow | null> | null>(null);
  const lastProfileErrorRef = useRef<string | null>(null);

  const getProfileError = useCallback(() => lastProfileErrorRef.current, []);

  const updateIdentity = useCallback((data: Partial<UserIdentity>) => {
    setProfile((prev) => ({
      ...prev,
      identity: { ...prev.identity, ...data },
    }));
  }, []);

  const updatePartner = useCallback((data: Partial<PartnerInfo>) => {
    setProfile((prev) => ({
      ...prev,
      partner: { ...prev.partner, ...data },
    }));
  }, []);

  const updatePreferences = useCallback((data: Partial<PreferencesInfo>) => {
    setProfile((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, ...data },
    }));
  }, []);

  const updateContactVault = useCallback((data: Partial<ContactVaultInfo>) => {
    setProfile((prev) => ({
      ...prev,
      contactVault: { ...prev.contactVault, ...data },
    }));
  }, []);

  const updateMembership = useCallback((data: Partial<MembershipInfo>) => {
    setProfile((prev) => ({
      ...prev,
      membership: { ...prev.membership, ...data },
    }));
  }, []);

  const hydrateFromSupabaseProfile = useCallback(
    (row: SupabaseProfileRow, isCompleteOverride?: boolean) => {
      const customFields = Array.isArray(row.contact_custom_fields)
        ? row.contact_custom_fields
        : [];
      const findField = (lbl: string) =>
        customFields.find((f) => f?.label === lbl)?.value || '';

      const boundariesFromCol =
        Array.isArray(row.play_boundaries) && row.play_boundaries.length > 0
          ? row.play_boundaries
          : [];
      const boundariesRaw = findField('boundaries');
      const parsedBoundaries =
        boundariesFromCol.length > 0
          ? boundariesFromCol
          : boundariesRaw
          ? boundariesRaw
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean)
          : [];

      const playStyleVal =
        (row.play_style as PlayStyleType) ||
        (findField('play_style') as PlayStyleType) ||
        'Play Together as a Unit';
      const myLinkCode = row.partner_link_code || generateRandomPartnerCode();
      const fieldPartnerCode = findField('partner_code');
      const partnerCodeVal =
        row.linked_partner_code ||
        (fieldPartnerCode && fieldPartnerCode !== myLinkCode ? fieldPartnerCode : '') ||
        '';

      const interestedArr =
        Array.isArray(row.interested_in) && row.interested_in.length > 0
          ? (row.interested_in as InterestedInType[])
          : (['everyone'] as InterestedInType[]);

      const tagline = row.bio_tagline || '';
      const karaokeSong = row.karaoke_song || '';
      const favoriteTravelSpot = row.favorite_travel_spot || '';
      const hiddenSkill = row.hidden_skill || '';

      const isComplete =
        typeof isCompleteOverride === 'boolean'
          ? isCompleteOverride
          : Boolean(row.onboarding_completed);

      setProfile({
        userId: row.id,
        identity: {
          displayName: row.default_display_name || row.sso_full_name || '',
          ssoFullName: row.sso_full_name || '',
          avatarUrl: row.avatar_url || '',
          homeCity: row.home_city || '',
          whoYouAre: (row.bucket_type as WhoYouAreType) || 'single',
          gender: (row.gender as GenderType) || 'man',
          interestedIn: interestedArr,
          bioTagline: tagline,
          karaokeSong,
          favoriteTravelSpot,
          hiddenSkill,
        },
        partner: {
          linkCode: myLinkCode,
          playStyle: playStyleVal,
          enteredCode: partnerCodeVal,
          isLinked: Boolean(partnerCodeVal),
          partnerName: partnerCodeVal ? `Partner #${partnerCodeVal}` : '',
        },
        preferences: {
          lookingFor: interestedArr,
          playBoundaries: parsedBoundaries,
        },
        contactVault: {
          phone: row.contact_phone || '',
          email: row.contact_email || '',
          instagram: row.contact_instagram || '',
          clubAccount: row.contact_club_account || '',
          sls: row.contact_sls || '',
          customFields,
        },
        membership: {
          tier: (row.subscription_tier as SubscriptionTier) || 'free',
          status: (row.subscription_status as SubscriptionStatus) || 'none',
          canHostEvents: row.can_host_events ?? true,
        },
        isOnboardingCompleted: isComplete,
        swingsetOptedIn: Boolean(row.swingset_opted_in),
      });
      setIsSessionLocked(false);
    },
    []
  );

  const refreshProfileFromSupabase = useCallback(async (): Promise<SupabaseProfileRow | null> => {
    if (inFlightRefreshRef.current) {
      return inFlightRefreshRef.current;
    }

    const promise = (async (): Promise<SupabaseProfileRow | null> => {
      lastProfileErrorRef.current = null;
      try {
        const {
          data: { session },
          error: sessionErr,
        } = await supabase.auth.getSession();

        if (sessionErr) {
          lastProfileErrorRef.current = sessionErr.message;
          setIsLoadingProfile(false);
          return null;
        }

        if (!session?.user) {
          setIsLoadingProfile(false);
          return null;
        }

        const user = session.user;
        const ssoName =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          (user.email ? user.email.split('@')[0] : '');
        const ssoAvatar =
          user.user_metadata?.avatar_url || user.user_metadata?.picture || '';
        const ssoEmail = user.email || '';

        const { data: existingRow, error: selectErr } = await supabase
          .from('profiles')
          .select('*')
          .eq('id', user.id)
          .maybeSingle();

        if (selectErr) {
          lastProfileErrorRef.current = selectErr.message;
          setIsLoadingProfile(false);
          return null;
        }

        let row = existingRow as SupabaseProfileRow | null;

        if (!row) {
          const { data: created, error: createErr } = await supabase
            .from('profiles')
            .upsert(
              {
                id: user.id,
                default_display_name: ssoName || 'Guest',
                sso_full_name: ssoName || null,
                contact_email: ssoEmail || null,
                avatar_url: ssoAvatar || null,
                onboarding_completed: false,
              },
              { onConflict: 'id' }
            )
            .select('*')
            .maybeSingle();

          if (createErr) {
            lastProfileErrorRef.current = createErr.message;
            setIsLoadingProfile(false);
            return null;
          }
          row = created as SupabaseProfileRow | null;
        } else if (
          (!row.sso_full_name && ssoName) ||
          (!row.contact_email && ssoEmail) ||
          (!row.avatar_url && ssoAvatar) ||
          row.default_display_name === 'Host User'
        ) {
          const { data: updated, error: updateErr } = await supabase
            .from('profiles')
            .update({
              default_display_name:
                row.default_display_name === 'Host User' || !row.default_display_name
                  ? ssoName || 'Guest'
                  : row.default_display_name,
              sso_full_name: row.sso_full_name || ssoName || null,
              contact_email: row.contact_email || ssoEmail || null,
              avatar_url: row.avatar_url || ssoAvatar || null,
            })
            .eq('id', user.id)
            .select('*')
            .maybeSingle();

          if (!updateErr && updated) {
            row = updated as SupabaseProfileRow;
          }
        }

        if (row) {
          hydrateFromSupabaseProfile(row);
        }
        setIsLoadingProfile(false);
        return row;
      } catch (err: any) {
        lastProfileErrorRef.current = err?.message || 'Could not load profile.';
        setIsLoadingProfile(false);
        return null;
      } finally {
        inFlightRefreshRef.current = null;
      }
    })();

    inFlightRefreshRef.current = promise;
    return promise;
  }, [hydrateFromSupabaseProfile]);

  // Hydrate profile via Supabase Auth state lifecycle (avoids duplicate cold-start calls and GoTrue auth-lock deadlocks)
  useEffect(() => {
    let active = true;
    let deferredTimer: ReturnType<typeof setTimeout> | null = null;

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user) {
        if (
          event === 'INITIAL_SESSION' ||
          event === 'SIGNED_IN' ||
          event === 'USER_UPDATED'
        ) {
          if (deferredTimer) {
            clearTimeout(deferredTimer);
          }
          deferredTimer = setTimeout(() => {
            deferredTimer = null;
            if (active) {
              void refreshProfileFromSupabase();
            }
          }, 0);
        }
      } else {
        if (deferredTimer) {
          clearTimeout(deferredTimer);
          deferredTimer = null;
        }
        setProfile(createInitialProfile());
        setIsLoadingProfile(false);
      }
    });

    return () => {
      active = false;
      if (deferredTimer) {
        clearTimeout(deferredTimer);
      }
      authListener.subscription.unsubscribe();
    };
  }, [refreshProfileFromSupabase]);

  const generatePartnerCode = useCallback(() => {
    const code = generateRandomPartnerCode();
    setProfile((prev) => ({
      ...prev,
      partner: { ...prev.partner, linkCode: code },
    }));
    return code;
  }, []);

  const completeOnboarding = useCallback(() => {
    setProfile((prev) => ({
      ...prev,
      isOnboardingCompleted: true,
    }));
    setIsSessionLocked(false);
  }, []);

  const acceptSwingSetGate = useCallback(
    async (params: {
      eventId: string;
      inviteCode?: string | null;
    }): Promise<{ ok: boolean; error?: string }> => {
      try {
        const { error } = await supabase.rpc('accept_swingset_gate', {
          p_event_id: params.eventId,
          p_invite_code: params.inviteCode || null,
        });
        if (error) {
          return { ok: false, error: error.message };
        }
        setProfile((prev) => ({
          ...prev,
          swingsetOptedIn: true,
        }));
        return { ok: true };
      } catch (err: any) {
        return {
          ok: false,
          error: err?.message || 'Could not verify your SwingSet invitation.',
        };
      }
    },
    []
  );

  const resetOnboarding = useCallback(() => {
    setProfile(createInitialProfile());
    setIsSessionLocked(false);
  }, []);

  const lockSession = useCallback(() => {
    setIsSessionLocked(true);
  }, []);

  const unlockSession = useCallback(() => {
    setIsSessionLocked(false);
  }, []);

  const logout = useCallback(async () => {
    try {
      await supabase.auth.signOut();
    } catch {
      // Ignore signOut errors and clear local session state
    }
    setProfile(createInitialProfile());
    setIsSessionLocked(true);
  }, []);

  return (
    <UserContext.Provider
      value={{
        profile,
        isSessionLocked,
        isLoadingProfile,
        updateIdentity,
        updatePartner,
        updatePreferences,
        updateContactVault,
        updateMembership,
        hydrateFromSupabaseProfile,
        refreshProfileFromSupabase,
        getProfileError,
        generatePartnerCode,
        completeOnboarding,
        acceptSwingSetGate,
        resetOnboarding,
        lockSession,
        unlockSession,
        logout,
      }}
    >
      {children}
    </UserContext.Provider>
  );
};

export const useUser = (): UserContextType => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error('useUser must be used within a UserProvider');
  }
  return context;
};
