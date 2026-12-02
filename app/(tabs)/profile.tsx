import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  Check,
  Crown,
  Edit2,
  LogOut,
  Mail,
  Phone,
  Save,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { supabase } from '@/src/lib/supabase';

export default function ProfileTabScreen() {
  const router = useRouter();
  const {
    profile,
    updateIdentity,
    updateContactVault,
    refreshProfileFromSupabase,
    logout,
  } = useUser();

  const [isEditingName, setIsEditingName] = useState(false);
  const [editName, setEditName] = useState(() => profile.identity.displayName || '');
  const [syncing, setSyncing] = useState(false);
  const [nameError, setNameError] = useState('');

  // Contact Vault local state synced with profile.contactVault
  const [phone, setPhone] = useState(() => profile.contactVault.phone || '');
  const [email, setEmail] = useState(() => profile.contactVault.email || '');
  const [instagram, setInstagram] = useState(() => profile.contactVault.instagram || '');
  const [sls, setSls] = useState(() => profile.contactVault.sls || '');
  const [clubAccount, setClubAccount] = useState(() => profile.contactVault.clubAccount || '');
  const [vaultMsg, setVaultMsg] = useState<{ text: string; isError: boolean } | null>(null);
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    refreshProfileFromSupabase();
  }, [refreshProfileFromSupabase]);

  useEffect(() => {
    setEditName(profile.identity.displayName || '');
    setPhone(profile.contactVault.phone || '');
    setEmail(profile.contactVault.email || '');
    setInstagram(profile.contactVault.instagram || '');
    setSls(profile.contactVault.sls || '');
    setClubAccount(profile.contactVault.clubAccount || '');
  }, [
    profile.identity.displayName,
    profile.contactVault.phone,
    profile.contactVault.email,
    profile.contactVault.instagram,
    profile.contactVault.sls,
    profile.contactVault.clubAccount,
  ]);

  const handleSaveName = async () => {
    const trimmed = editName.trim();
    if (!trimmed) {
      setIsEditingName(false);
      setNameError('');
      return;
    }
    setSyncing(true);
    setNameError('');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (session?.user) {
        const { error } = await supabase
          .from('profiles')
          .update({
            default_display_name: trimmed,
            updated_at: new Date().toISOString(),
          })
          .eq('id', session.user.id);
        if (error) {
          setNameError(error.message || 'Could not update display name.');
          return;
        }
      }
      updateIdentity({ displayName: trimmed });
      setIsEditingName(false);
    } catch (err: any) {
      setNameError(err?.message || 'Could not update display name.');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveContactVault = async () => {
    setSyncing(true);
    setVaultMsg(null);
    const cleanPhone = phone.trim();
    const cleanEmail = email.trim();
    const cleanInstagram = instagram.trim();
    const cleanSls = sls.trim();
    const cleanClub = clubAccount.trim();

    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user) {
        setVaultMsg({ text: 'Please sign in to save your Contact Vault.', isError: true });
        return;
      }

      const { error } = await supabase
        .from('profiles')
        .update({
          contact_phone: cleanPhone || null,
          contact_email: cleanEmail || null,
          contact_instagram: cleanInstagram || null,
          contact_sls: cleanSls || null,
          contact_club_account: cleanClub || null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', session.user.id);

      if (error) {
        setVaultMsg({ text: error.message || 'Could not save Contact Vault.', isError: true });
        return;
      }

      updateContactVault({
        phone: cleanPhone,
        email: cleanEmail,
        instagram: cleanInstagram,
        sls: cleanSls,
        clubAccount: cleanClub,
      });
      setVaultMsg({ text: 'Contact Vault saved!', isError: false });
    } catch (err: any) {
      setVaultMsg({ text: err?.message || 'Could not save Contact Vault.', isError: true });
    } finally {
      setSyncing(false);
    }
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await logout();
    } finally {
      setSigningOut(false);
      router.replace('/(auth)/login' as any);
    }
  };

  const showTierBadge = Boolean(
    profile.membership.tier && profile.membership.tier !== 'free'
  );

  return (
    <SafeAreaView style={s.container} edges={['left', 'right']}>
      <ScrollView automaticallyAdjustKeyboardInsets={true} contentContainerStyle={s.scroll}>
        {/* Header Profile Card */}
        <View style={s.welcomeCard}>
          <View style={s.avatarBadge}>
            <User size={24} color={Colors.accent.copper} />
          </View>
          <View style={{ flex: 1 }}>
            {isEditingName ? (
              <View style={s.inlineEditRow}>
                <TextInput
                  style={s.nameInput}
                  value={editName}
                  onChangeText={(v) => {
                    setEditName(v);
                    setNameError('');
                  }}
                  autoFocus
                />
                <TouchableOpacity style={s.saveIconBtn} onPress={handleSaveName} disabled={syncing}>
                  {syncing ? (
                    <ActivityIndicator size="small" color={Colors.accent.emerald} />
                  ) : (
                    <Check size={16} color={Colors.accent.emerald} />
                  )}
                </TouchableOpacity>
              </View>
            ) : (
              <View style={s.inlineNameRow}>
                <Text style={s.welcomeTitle}>{profile.identity.displayName || 'Guest'}</Text>
                <TouchableOpacity onPress={() => setIsEditingName(true)} hitSlop={8}>
                  <Edit2 size={16} color={Colors.text.secondary} />
                </TouchableOpacity>
              </View>
            )}
            {nameError ? <Text style={s.msgErr}>{nameError}</Text> : null}
            {profile.identity.ssoFullName ? (
              <Text style={s.ssoSubText}>
                {profile.identity.ssoFullName}
                {profile.contactVault.email ? ` • ${profile.contactVault.email}` : ''}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {profile.swingsetOptedIn ? (
                <>
                  <View style={s.badgeTag}>
                    <Text style={s.badgeTagText}>
                      {(profile.identity.whoYouAre || 'single').toUpperCase()}
                    </Text>
                  </View>
                  <View style={s.badgeTag}>
                    <Text style={s.badgeTagText}>
                      {(profile.identity.gender || 'man').toUpperCase()}
                    </Text>
                  </View>
                </>
              ) : null}
              {profile.identity.homeCity ? (
                <View style={s.badgeTag}>
                  <Text style={s.badgeTagText}>{profile.identity.homeCity.toUpperCase()}</Text>
                </View>
              ) : null}
              {showTierBadge ? (
                <View style={[s.badgeTag, s.tierBadgeTag]}>
                  <Crown size={11} color={Colors.accent.emerald} />
                  <Text style={s.tierBadgeText}>{profile.membership.tier.toUpperCase()}</Text>
                </View>
              ) : null}
            </View>
          </View>
        </View>

        {/* My Contact Vault (SwingSet Invited Access Only) */}
        {profile.swingsetOptedIn ? (
          <View style={s.card}>
            <View style={s.rowGap}>
              <ShieldCheck size={16} color={Colors.accent.copper} />
              <Text style={s.cardHeader}>PRIVATE CONTACT VAULT (LITTLE BLACK BOOK)</Text>
            </View>
            <Text style={s.vaultDesc}>
              Strictly private — only shared with people you tap in a game when you both mutually accept.
            </Text>

            <View style={s.vaultFieldRow}>
              <Phone size={15} color={Colors.accent.copper} />
              <TextInput
                style={s.vaultInput}
                placeholder="Phone Number (e.g. 615-555-0199)"
                placeholderTextColor={Colors.text.muted}
                value={phone}
                onChangeText={setPhone}
                keyboardType="phone-pad"
              />
            </View>

            <View style={s.vaultFieldRow}>
              <Mail size={15} color={Colors.accent.copper} />
              <TextInput
                style={s.vaultInput}
                placeholder="Email Address"
                placeholderTextColor={Colors.text.muted}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={s.vaultFieldRow}>
              <Sparkles size={15} color={Colors.accent.copper} />
              <TextInput
                style={s.vaultInput}
                placeholder="Instagram Handle (e.g. @handle)"
                placeholderTextColor={Colors.text.muted}
                value={instagram}
                onChangeText={setInstagram}
                autoCapitalize="none"
              />
            </View>

            <View style={s.vaultFieldRow}>
              <ShieldCheck size={15} color={Colors.accent.copper} />
              <TextInput
                style={s.vaultInput}
                placeholder="SLS / Lifestyle Handle"
                placeholderTextColor={Colors.text.muted}
                value={sls}
                onChangeText={setSls}
                autoCapitalize="none"
              />
            </View>

            <View style={s.vaultFieldRow}>
              <Crown size={15} color={Colors.accent.copper} />
              <TextInput
                style={s.vaultInput}
                placeholder="Club / Venue Membership Handle"
                placeholderTextColor={Colors.text.muted}
                value={clubAccount}
                onChangeText={setClubAccount}
                autoCapitalize="none"
              />
            </View>

            <TouchableOpacity
              style={s.saveVaultBtn}
              onPress={handleSaveContactVault}
              disabled={syncing}
            >
              <Save size={15} color="#FFF" />
              <Text style={s.saveVaultBtnText}>
                {syncing ? 'Saving...' : 'Save Contact Vault'}
              </Text>
            </TouchableOpacity>
            {vaultMsg ? (
              <Text style={vaultMsg.isError ? s.msgErr : s.msgOk}>{vaultMsg.text}</Text>
            ) : null}
          </View>
        ) : null}

        {/* SwingSet Preferences Summary (Invited Users Only) */}
        {profile.swingsetOptedIn ? (
          <View style={s.card}>
            <View style={s.rowGap}>
              <ShieldCheck size={16} color={Colors.accent.copper} />
              <Text style={s.cardHeader}>SWINGSET PREFERENCES</Text>
            </View>

            <View style={s.prefMetaRow}>
              <Text style={s.sectionLabel}>Attending as:</Text>
              <Text style={s.prefMetaVal}>
                {(profile.identity.whoYouAre || 'single').toUpperCase()} •{' '}
                {(profile.identity.gender || 'man').toUpperCase()}
              </Text>
            </View>

            <Text style={s.sectionLabel}>Interested In:</Text>
            <View style={s.chipWrap}>
              {profile.identity.interestedIn?.length > 0 ? (
                profile.identity.interestedIn.map((item) => (
                  <View key={item} style={s.chip}>
                    <Text style={s.chipText}>{item}</Text>
                  </View>
                ))
              ) : (
                <Text style={s.emptyText}>No preference selected</Text>
              )}
            </View>

            <Text style={[s.sectionLabel, { marginTop: 8 }]}>Comfort Boundaries:</Text>
            <View style={s.chipWrap}>
              {profile.preferences.playBoundaries.length > 0 ? (
                profile.preferences.playBoundaries.map((item) => (
                  <View key={item} style={s.chip}>
                    <Text style={s.chipText}>{item}</Text>
                  </View>
                ))
              ) : (
                <Text style={s.emptyText}>No boundaries selected</Text>
              )}
            </View>

            <TouchableOpacity
              style={[s.saveVaultBtn, { marginTop: 10 }]}
              onPress={() => router.push('/(onboarding)/step2-partner' as any)}
            >
              <Sparkles size={15} color="#FFF" />
              <Text style={s.saveVaultBtnText}>Edit SwingSet Preferences</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {/* Account Actions */}
        <View style={s.actionsGroup}>
          <TouchableOpacity
            style={s.primaryBtn}
            onPress={() => router.push('/(onboarding)/step1-identity' as any)}
          >
            <Sparkles size={17} color="#FFF" style={{ marginRight: 6 }} />
            <Text style={s.btnText}>Edit Name & City</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={s.lockBannerBtn}
            onPress={handleSignOut}
            disabled={signingOut}
          >
            <LogOut size={18} color={Colors.accent.crimson} />
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={s.lockBannerTitle}>
                {signingOut ? 'Signing Out...' : 'Sign Out'}
              </Text>
              <Text style={s.lockBannerSub}>
                {profile.swingsetOptedIn
                  ? 'Your profile and Little Black Book remain saved to your account.'
                  : 'Your profile remains saved to your account.'}
              </Text>
            </View>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
  scroll: { padding: Spacing.md, paddingBottom: 120 },
  welcomeCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: Spacing.md,
  },
  avatarBadge: {
    width: 48,
    height: 48,
    borderRadius: BorderRadius.full,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    justifyContent: 'center',
    alignItems: 'center',
  },
  welcomeTitle: { fontSize: 18, fontWeight: '800', color: Colors.text.primary, marginRight: 8 },
  ssoSubText: { fontSize: 11, color: Colors.text.secondary, marginBottom: 2 },
  inlineNameRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 2 },
  inlineEditRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  nameInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 4,
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  saveIconBtn: { backgroundColor: 'rgba(46, 175, 125, 0.2)', borderRadius: BorderRadius.sm, padding: 6 },
  badgeTag: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  badgeTagText: { color: Colors.accent.copper, fontSize: 11, fontWeight: '700' },
  tierBadgeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderColor: Colors.accent.emerald,
    backgroundColor: 'rgba(46, 175, 125, 0.15)',
  },
  tierBadgeText: { color: Colors.accent.emerald, fontSize: 11, fontWeight: '800' },
  lockBannerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(217, 56, 58, 0.12)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  lockBannerTitle: { fontSize: 14, fontWeight: '800', color: Colors.accent.crimson },
  lockBannerSub: { fontSize: 11, color: Colors.text.secondary, marginTop: 2 },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  cardHeader: { fontSize: 11, fontWeight: '800', color: Colors.accent.copper, letterSpacing: 1 },
  vaultDesc: { fontSize: 12, color: Colors.text.secondary, marginTop: 4, marginBottom: 10, lineHeight: 16 },
  vaultFieldRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 8,
  },
  vaultInput: { flex: 1, color: Colors.text.primary, fontSize: 13, fontWeight: '600' },
  saveVaultBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  saveVaultBtnText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  prefMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 8 },
  prefMetaVal: { fontSize: 12, fontWeight: '700', color: Colors.text.copper, marginTop: 4 },
  msgOk: { color: Colors.accent.emerald, fontSize: 12, fontWeight: '700', marginTop: 6 },
  msgErr: { color: Colors.accent.crimson, fontSize: 12, fontWeight: '700', marginTop: 6 },
  sectionLabel: { fontSize: 12, fontWeight: '700', color: Colors.text.primary, marginTop: 8, marginBottom: 4 },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 4 },
  chip: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: { fontSize: 12, color: Colors.text.primary, fontWeight: '600' },
  emptyText: { fontSize: 12, color: Colors.text.muted, fontStyle: 'italic' },
  actionsGroup: { marginTop: Spacing.xs, gap: 10 },
  primaryBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
});
