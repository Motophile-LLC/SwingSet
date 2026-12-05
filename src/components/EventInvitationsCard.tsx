import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Mail, Share2, ShieldAlert, UserPlus, X } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { supabase } from '@/src/lib/supabase';
import { EventInvitationRecord } from '@/src/types/swingset';

interface EventInvitationsCardProps {
  eventId: string;
  eventTitle: string;
  isLifestyle: boolean;
  inviteCode: string;
  checkinPin: string;
  hostUserId: string | null;
  onShareInvite: () => void;
  embedded?: boolean;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const EventInvitationsCard: React.FC<EventInvitationsCardProps> = ({
  eventId,
  eventTitle,
  isLifestyle,
  inviteCode,
  hostUserId,
  onShareInvite,
  embedded = false,
}) => {
  const [invitations, setInvitations] = useState<EventInvitationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [emailInput, setEmailInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  const loadInvitations = useCallback(async () => {
    if (!eventId) return;
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('event_invitations')
        .select('*')
        .eq('event_id', eventId)
        .order('created_at', { ascending: false });

      if (error) {
        setErrorMsg(error.message);
      } else {
        setInvitations((data as EventInvitationRecord[]) || []);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load invitations.');
    } finally {
      setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    loadInvitations();
  }, [loadInvitations]);

  const handleInviteEmail = async () => {
    const cleanEmail = emailInput.trim().toLowerCase();
    setErrorMsg('');
    setStatusMsg('');

    if (!EMAIL_REGEX.test(cleanEmail)) {
      setErrorMsg('Enter a valid guest email address.');
      return;
    }

    if (!hostUserId) {
      setErrorMsg('Sign in as the event host to send invitations.');
      return;
    }

    const alreadyAccepted = invitations.some(
      (i) => i.invited_email.toLowerCase() === cleanEmail && i.status === 'accepted'
    );
    if (alreadyAccepted) {
      setErrorMsg('That guest has already accepted their invitation.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.from('event_invitations').upsert(
        {
          event_id: eventId,
          invited_email: cleanEmail,
          invited_by: hostUserId,
          status: 'pending',
          accepted_by_user_id: null,
          accepted_at: null,
        },
        { onConflict: 'event_id,invited_email' }
      );

      if (error) {
        setErrorMsg(error.message);
      } else {
        setEmailInput('');
        setStatusMsg(
          `Invitation saved for ${cleanEmail}. It appears in their Play tab when they sign in with that email — or tap Share to send the invite link.`
        );
        await loadInvitations();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to save invitation.');
    } finally {
      setSaving(false);
    }
  };

  const performRevoke = async (invId: string) => {
    setErrorMsg('');
    setStatusMsg('');
    try {
      const { error } = await supabase
        .from('event_invitations')
        .update({ status: 'revoked' })
        .eq('id', invId);

      if (error) {
        setErrorMsg(error.message);
      } else {
        setInvitations((prev) =>
          prev.map((item) => (item.id === invId ? { ...item, status: 'revoked' } : item))
        );
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not revoke invitation.');
    }
  };

  const handleRevoke = (inv: EventInvitationRecord) => {
    if (inv.status === 'accepted') {
      const msg = `Revoke the accepted invitation for ${inv.invited_email}?`;
      if (Platform.OS === 'web') {
        if (typeof window !== 'undefined' && window.confirm(msg)) {
          void performRevoke(inv.id);
        }
        return;
      }
      Alert.alert('Revoke Accepted Invitation?', msg, [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Revoke',
          style: 'destructive',
          onPress: () => {
            void performRevoke(inv.id);
          },
        },
      ]);
      return;
    }
    void performRevoke(inv.id);
  };

  return (
    <View style={[s.card, embedded && s.cardEmbedded, isLifestyle && s.cardLifestyle]}>
      <View style={s.headerRow}>
        {isLifestyle ? (
          <ShieldAlert size={16} color="#FFB4C2" />
        ) : (
          <Mail size={16} color={Colors.accent.copper} />
        )}
        <Text style={[s.headerTitle, isLifestyle && { color: '#FFB4C2' }]}>
          {isLifestyle ? 'INVITE-ONLY SWINGSET GUEST LIST' : 'PRIVATE EVENT INVITATIONS'}
        </Text>
      </View>

      <Text style={s.desc}>
        Add a guest's email to unlock check-in access in their Play tab, or share the Invite Link & Code ({inviteCode}) for "{eventTitle}".
      </Text>

      <View style={s.inputRow}>
        <TextInput
          style={s.input}
          value={emailInput}
          onChangeText={(v) => {
            setEmailInput(v);
            setErrorMsg('');
          }}
          placeholder="guest@example.com"
          placeholderTextColor={Colors.text.muted}
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <TouchableOpacity
          style={[s.inviteBtn, saving && { opacity: 0.6 }]}
          onPress={handleInviteEmail}
          disabled={saving}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <UserPlus size={14} color="#FFFFFF" />
              <Text style={s.inviteBtnText}>Invite</Text>
            </>
          )}
        </TouchableOpacity>
      </View>

      {errorMsg ? <Text style={s.errText}>{errorMsg}</Text> : null}
      {statusMsg ? <Text style={s.okText}>{statusMsg}</Text> : null}

      <TouchableOpacity style={s.shareLinkBtn} onPress={onShareInvite}>
        <Share2 size={14} color={Colors.accent.copper} />
        <Text style={s.shareLinkBtnText}>Share Invite Link & Code</Text>
      </TouchableOpacity>

      {loading ? (
        <ActivityIndicator color={Colors.accent.copper} style={{ marginTop: 6 }} />
      ) : invitations.length > 0 ? (
        <View style={s.list}>
          {invitations.map((inv) => {
            const badgeStyle =
              inv.status === 'accepted'
                ? s.badgeAccepted
                : inv.status === 'revoked'
                ? s.badgeRevoked
                : s.badgePending;
            const badgeTextStyle =
              inv.status === 'accepted'
                ? s.badgeTextAccepted
                : inv.status === 'revoked'
                ? s.badgeTextRevoked
                : s.badgeTextPending;

            return (
              <View key={inv.id} style={s.invRow}>
                <Text style={s.invEmail} numberOfLines={1}>
                  {inv.invited_email}
                </Text>
                <View style={[s.badge, badgeStyle]}>
                  <Text style={[s.badgeText, badgeTextStyle]}>
                    {inv.status.toUpperCase()}
                  </Text>
                </View>
                {inv.status !== 'revoked' ? (
                  <TouchableOpacity
                    style={s.revokeBtn}
                    onPress={() => handleRevoke(inv)}
                  >
                    <X size={13} color={Colors.accent.crimson} />
                  </TouchableOpacity>
                ) : null}
              </View>
            );
          })}
        </View>
      ) : (
        <Text style={s.emptyText}>No email invitations sent yet.</Text>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  card: {
    margin: Spacing.md,
    marginBottom: 0,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  cardEmbedded: {
    margin: 0,
  },
  cardLifestyle: {
    borderColor: 'rgba(255, 92, 122, 0.5)',
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.accent.copper,
    letterSpacing: 0.7,
  },
  desc: { fontSize: 14, color: Colors.text.secondary, lineHeight: 19 },
  inputRow: { flexDirection: 'row', gap: 8 },
  input: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: Colors.text.primary,
    fontSize: 15,
  },
  inviteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 14,
  },
  inviteBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  errText: { color: Colors.accent.crimson, fontSize: 14, fontWeight: '700' },
  okText: { color: Colors.accent.emerald, fontSize: 14, fontWeight: '600', lineHeight: 19 },
  shareLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
  },
  shareLinkBtnText: { color: Colors.accent.copper, fontSize: 14, fontWeight: '800' },
  list: { gap: 6, marginTop: 2 },
  invRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  invEmail: { flex: 1, color: Colors.text.primary, fontSize: 14, fontWeight: '600' },
  badge: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  badgePending: {
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderColor: Colors.accent.copper,
  },
  badgeAccepted: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: Colors.accent.emerald,
  },
  badgeRevoked: {
    backgroundColor: 'rgba(217, 56, 58, 0.12)',
    borderColor: Colors.accent.crimson,
  },
  badgeText: { fontSize: 12, fontWeight: '800' },
  badgeTextPending: { color: Colors.accent.copper },
  badgeTextAccepted: { color: Colors.accent.emerald },
  badgeTextRevoked: { color: Colors.accent.crimson },
  revokeBtn: {
    padding: 4,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(217, 56, 58, 0.12)',
  },
  emptyText: { fontSize: 13, color: Colors.text.muted, fontStyle: 'italic' },
});
