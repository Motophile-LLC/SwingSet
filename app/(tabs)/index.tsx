import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  AlertCircle,
  ArrowRight,
  CalendarPlus,
  Mail,
  QrCode,
  Radio,
  ShieldAlert,
  Trash2,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { QrScannerModal } from '@/src/components/QrScannerModal';
import { parseScannedLudivicQr } from '@/src/lib/qrPayloads';
import { supabase } from '@/src/lib/supabase';
import { EventLookupResult, PendingUserInvitation } from '@/src/types/swingset';

interface HostedEventRow {
  id: string;
  owner_id: string;
  title: string;
  invite_code: string;
  checkin_pin_6: string;
  category?: string | null;
  venue_name?: string | null;
  status: string;
  created_at?: string;
}

interface RoomSummary {
  id: string;
  owner_id?: string;
  title: string;
  invite_code: string;
  checkin_pin_6?: string;
  category?: string | null;
  venue_name?: string | null;
  status: string;
  role: 'Host' | 'Checked In';
}

export default function PlayHubScreen() {
  const router = useRouter();
  const { profile, refreshProfileFromSupabase } = useUser();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [currentUid, setCurrentUid] = useState<string | null>(null);
  const [activeRooms, setActiveRooms] = useState<RoomSummary[]>([]);
  const [otherHostedEvents, setOtherHostedEvents] = useState<RoomSummary[]>([]);
  const [invitations, setInvitations] = useState<PendingUserInvitation[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const [joinError, setJoinError] = useState('');
  const [joining, setJoining] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const loadMyActiveEvents = useCallback(async () => {
    setLoadError('');
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const uid = session?.user?.id || profile.userId;
      setCurrentUid(uid || null);
      if (!uid) {
        setActiveRooms([]);
        setOtherHostedEvents([]);
        setInvitations([]);
        setLoading(false);
        return;
      }

      const [ownedRes, coHostedRes, attendedRes, invRes] = await Promise.all([
        supabase
          .from('events')
          .select('id, owner_id, title, invite_code, checkin_pin_6, category, venue_name, status, created_at')
          .eq('owner_id', uid)
          .order('created_at', { ascending: false }),
        supabase
          .from('event_hosts')
          .select('event_id, events(id, owner_id, title, invite_code, checkin_pin_6, category, venue_name, status, created_at)')
          .eq('user_id', uid)
          .then(
            (res) => res,
            () => ({ data: null, error: null })
          ),
        supabase
          .from('event_attendees')
          .select('event_id, events!inner(id, owner_id, title, invite_code, status, category, venue_name)')
          .eq('user_id', uid)
          .eq('is_removed', false)
          .eq('is_checked_in', true),
        supabase.rpc('get_my_event_invitations').then(
          (res) => res,
          () => ({ data: null, error: null })
        ),
      ]);

      if (ownedRes.error && attendedRes.error) {
        setLoadError('Could not load your events right now. Pull down or tap Retry.');
      }

      const hostedMap = new Map<string, HostedEventRow>();
      (ownedRes.data || []).forEach((ev: any) => {
        if (ev?.id) hostedMap.set(ev.id, ev as HostedEventRow);
      });
      (coHostedRes.data || []).forEach((row: any) => {
        const ev = row?.events;
        if (ev?.id && !hostedMap.has(ev.id)) {
          hostedMap.set(ev.id, ev as HostedEventRow);
        }
      });

      const activeList: RoomSummary[] = [];
      const pastOrScheduledList: RoomSummary[] = [];
      const activeIds = new Set<string>();

      hostedMap.forEach((ev) => {
        const item: RoomSummary = {
          id: ev.id,
          owner_id: ev.owner_id,
          title: ev.title,
          invite_code: ev.invite_code,
          checkin_pin_6: ev.checkin_pin_6,
          category: ev.category,
          venue_name: ev.venue_name,
          status: ev.status,
          role: 'Host',
        };
        if (ev.status === 'active') {
          activeList.push(item);
          activeIds.add(ev.id);
        } else {
          pastOrScheduledList.push(item);
        }
      });

      (attendedRes.data || []).forEach((row: any) => {
        const ev = row.events;
        if (ev && ev.status === 'active' && !activeIds.has(ev.id)) {
          activeIds.add(ev.id);
          activeList.push({
            id: ev.id,
            owner_id: ev.owner_id,
            title: ev.title,
            invite_code: ev.invite_code,
            category: ev.category,
            venue_name: ev.venue_name,
            status: ev.status,
            role: 'Checked In',
          });
        }
      });

      setActiveRooms(activeList);
      setOtherHostedEvents(pastOrScheduledList);

      if (!invRes.error && Array.isArray(invRes.data)) {
        setInvitations(invRes.data as PendingUserInvitation[]);
      } else {
        setInvitations([]);
      }
    } catch {
      setLoadError('Could not load your events right now. Pull down or tap Retry.');
    } finally {
      setLoading(false);
    }
  }, [profile.userId]);

  useFocusEffect(
    useCallback(() => {
      refreshProfileFromSupabase();
      loadMyActiveEvents();
    }, [loadMyActiveEvents, refreshProfileFromSupabase])
  );

  const handleRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshProfileFromSupabase(), loadMyActiveEvents()]);
    setRefreshing(false);
  };

  const performDeleteEvent = async (ev: RoomSummary) => {
    try {
      const { error } = await supabase.from('events').delete().eq('id', ev.id);
      if (error) {
        if (Platform.OS === 'web') {
          window.alert(`Delete Failed: ${error.message}`);
        } else {
          Alert.alert('Delete Failed', error.message);
        }
        return;
      }
      setActiveRooms((prev) => prev.filter((item) => item.id !== ev.id));
      setOtherHostedEvents((prev) => prev.filter((item) => item.id !== ev.id));
    } catch (err: any) {
      const msg = err?.message || 'Could not delete event.';
      if (Platform.OS === 'web') {
        window.alert(msg);
      } else {
        Alert.alert('Delete Failed', msg);
      }
    }
  };

  const handleDeleteHostedEvent = (ev: RoomSummary) => {
    const message = `Permanently delete "${ev.title}"? This removes the event, timeline, and check-ins.`;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(message)) {
        void performDeleteEvent(ev);
      }
      return;
    }
    Alert.alert('Delete Event?', message, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void performDeleteEvent(ev);
        },
      },
    ]);
  };

  const handleOpenInvitation = async (inv: PendingUserInvitation) => {
    const profileRow = await refreshProfileFromSupabase();
    const optedIn = Boolean(profileRow?.swingset_opted_in || profile.swingsetOptedIn);
    if (inv.is_lifestyle && !optedIn) {
      router.push({
        pathname: '/swingset-gate',
        params: {
          eventId: inv.event_id,
          inviteId: inv.invitation_id,
          eventTitle: inv.event_title,
        },
      } as any);
      return;
    }

    router.push(`/event/${inv.event_id}/checkin` as any);
  };

  const handleJoinByCode = async (codeOverride?: string) => {
    const code = (typeof codeOverride === 'string' ? codeOverride : joinCode).trim().toUpperCase();
    if (!code) {
      setJoinError('Enter an Invite Code or 6-digit Door PIN.');
      return;
    }

    setJoinError('');
    setJoining(true);

    try {
      const profileRow = await refreshProfileFromSupabase();
      const { data, error } = await supabase.rpc('lookup_event_by_code', {
        p_code: code,
      });

      setJoining(false);
      const ev = (data as EventLookupResult | null) ?? null;
      if (error || !ev) {
        setJoinError('No active event found for that code or PIN.');
        return;
      }

      if (ev.is_host || ev.already_checked_in) {
        setJoinCode('');
        router.push(`/event/${ev.event_id}` as any);
        return;
      }

      const optedIn = Boolean(profileRow?.swingset_opted_in || profile.swingsetOptedIn);
      if (ev.is_lifestyle && !optedIn) {
        setJoinCode('');
        router.push({
          pathname: '/swingset-gate',
          params: {
            eventId: ev.event_id,
            inviteCode: ev.invite_code || code,
            eventTitle: ev.title,
          },
        } as any);
        return;
      }

      const isSixDigitPin = /^\d{6}$/.test(code);
      if (!ev.is_public && !ev.has_valid_invite && !(isSixDigitPin && !ev.is_lifestyle)) {
        setJoinError('This private event requires an Invite Code or host email invitation.');
        return;
      }

      setJoinCode('');
      router.push({
        pathname: '/event/[id]/checkin',
        params: {
          id: ev.event_id,
          ...(ev.invite_code ? { inviteCode: ev.invite_code } : {}),
          ...(isSixDigitPin ? { doorPin: code } : {}),
        },
      } as any);
    } catch {
      setJoining(false);
      setJoinError('Could not look up that event code right now.');
    }
  };

  const handleQrScanned = (rawValue: string) => {
    setScannerOpen(false);
    const parsed = parseScannedLudivicQr(rawValue);
    if (parsed.kind === 'checkin') {
      setJoinError('');
      router.push({
        pathname: '/event/[id]/checkin',
        params: {
          id: parsed.eventId,
          ...(parsed.inviteCode ? { inviteCode: parsed.inviteCode } : {}),
          ...(parsed.doorPin ? { doorPin: parsed.doorPin } : {}),
        },
      } as any);
      return;
    }
    if (parsed.kind === 'invite' || parsed.kind === 'code') {
      setJoinCode(parsed.code);
      void handleJoinByCode(parsed.code);
      return;
    }
    if (parsed.kind === 'pin') {
      setJoinCode(parsed.pin);
      void handleJoinByCode(parsed.pin);
      return;
    }
    setJoinError("That QR code doesn't look like a Ludivic event or Door PIN.");
  };

  return (
    <SafeAreaView style={s.container} edges={['left', 'right']}>
      <ScrollView
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={Colors.accent.copper}
          />
        }
      >
        {loadError ? (
          <View style={s.errorBanner}>
            <AlertCircle size={16} color={Colors.accent.crimson} />
            <Text style={s.errorBannerText}>{loadError}</Text>
            <TouchableOpacity style={s.retryBtn} onPress={loadMyActiveEvents}>
              <Text style={s.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {loading ? (
          <View style={s.loadingBox}>
            <ActivityIndicator color={Colors.accent.copper} />
          </View>
        ) : (
          <>
            {activeRooms.length > 0 ? (
              <View style={s.section}>
                <Text style={s.sectionLabel}>ACTIVE ROOMS</Text>
                {activeRooms.map((ev) => {
                  const isOwner = Boolean(currentUid && ev.owner_id === currentUid);
                  return (
                    <TouchableOpacity
                      key={ev.id}
                      style={s.activeEventCard}
                      onPress={() => router.push(`/event/${ev.id}` as any)}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <View style={s.roleRow}>
                          <Radio size={13} color={Colors.accent.emerald} />
                          <Text style={s.roleText}>
                            {ev.role.toUpperCase()} • {ev.category || 'EVENT'}
                          </Text>
                        </View>
                        <Text style={s.eventTitle} numberOfLines={1}>
                          {ev.title}
                        </Text>
                        <Text style={s.eventMeta} numberOfLines={1}>
                          {ev.role === 'Host' && ev.checkin_pin_6
                            ? `Invite: ${ev.invite_code} • PIN: ${ev.checkin_pin_6}`
                            : `${ev.venue_name ? `${ev.venue_name} • ` : ''}Code: ${ev.invite_code}`}
                        </Text>
                      </View>
                      <View style={s.cardActions}>
                        <View style={s.enterBadge}>
                          <Text style={s.enterBadgeText}>Enter</Text>
                          <ArrowRight size={14} color="#FFF" />
                        </View>
                        {isOwner ? (
                          <TouchableOpacity
                            style={s.deleteIconBtn}
                            hitSlop={8}
                            onPress={(e) => {
                              e.stopPropagation?.();
                              handleDeleteHostedEvent(ev);
                            }}
                          >
                            <Trash2 size={15} color={Colors.accent.crimson} />
                          </TouchableOpacity>
                        ) : null}
                      </View>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ) : (
              <Text style={s.emptyIntroSub}>
                Join a live event with a code or PIN, or browse Nearby public rooms.
              </Text>
            )}

            {invitations.length > 0 ? (
              <View style={s.section}>
                <Text style={s.sectionLabel}>YOU'RE INVITED</Text>
                {invitations.map((inv) => (
                  <TouchableOpacity
                    key={inv.invitation_id}
                    style={[s.inviteCard, inv.is_lifestyle && s.inviteCardLifestyle]}
                    onPress={() => handleOpenInvitation(inv)}
                  >
                    <View style={{ flex: 1, gap: 4 }}>
                      <View style={s.roleRow}>
                        {inv.is_lifestyle ? (
                          <ShieldAlert size={13} color="#FFB4C2" />
                        ) : (
                          <Mail size={13} color={Colors.accent.copper} />
                        )}
                        <Text
                          style={[
                            s.inviteEyebrow,
                            inv.is_lifestyle && { color: '#FFB4C2' },
                          ]}
                        >
                          {inv.is_lifestyle ? 'SWINGSET INVITE' : 'PRIVATE INVITE'} • {inv.invited_by_name}
                        </Text>
                      </View>
                      <Text style={s.eventTitle} numberOfLines={1}>
                        {inv.event_title}
                      </Text>
                      {inv.venue_name ? (
                        <Text style={s.eventMeta} numberOfLines={1}>
                          {inv.venue_name}
                        </Text>
                      ) : null}
                    </View>
                    <View
                      style={[
                        s.enterBadge,
                        inv.is_lifestyle && { backgroundColor: Colors.accent.crimson },
                      ]}
                    >
                      <Text style={s.enterBadgeText}>Open</Text>
                      <ArrowRight size={14} color="#FFF" />
                    </View>
                  </TouchableOpacity>
                ))}
              </View>
            ) : null}
          </>
        )}

        {/* Join an Event */}
        <View style={s.card}>
          <View style={s.rowGap}>
            <QrCode size={17} color={Colors.accent.copper} />
            <Text style={s.cardTitle}>Join an Event</Text>
          </View>
          <View style={s.joinRow}>
            <TextInput
              style={s.codeInput}
              value={joinCode}
              onChangeText={(v) => {
                setJoinCode(v.toUpperCase());
                setJoinError('');
              }}
              placeholder="Invite code or 6-digit PIN"
              placeholderTextColor={Colors.text.muted}
              autoCapitalize="characters"
              maxLength={8}
              returnKeyType="go"
              onSubmitEditing={() => void handleJoinByCode()}
            />
            <TouchableOpacity
              style={s.joinBtn}
              onPress={() => void handleJoinByCode()}
              disabled={joining}
            >
              {joining ? (
                <ActivityIndicator color="#FFF" size="small" />
              ) : (
                <Text style={s.joinBtnText}>Join</Text>
              )}
            </TouchableOpacity>
          </View>
          <TouchableOpacity
            style={s.scanQrBtn}
            onPress={() => {
              setJoinError('');
              setScannerOpen(true);
            }}
          >
            <QrCode size={17} color={Colors.text.copper} />
            <Text style={s.scanQrBtnText}>Scan Event or Door PIN QR</Text>
          </TouchableOpacity>
          {joinError ? <Text style={s.errText}>{joinError}</Text> : null}
        </View>

        <QrScannerModal
          visible={scannerOpen}
          title="Scan Event QR"
          subtitle="Scan the host's Event Invite QR or Door PIN QR code to jump right in."
          onScanned={handleQrScanned}
          onClose={() => setScannerOpen(false)}
        />

        {/* Host an Event CTA */}
        <TouchableOpacity
          style={s.hostCtaBtn}
          onPress={() => router.push('/host/create' as any)}
        >
          <CalendarPlus size={18} color={Colors.accent.emerald} />
          <Text style={s.hostCtaText}>Host an Event</Text>
          <ArrowRight size={16} color={Colors.accent.emerald} />
        </TouchableOpacity>

        {/* Past / Scheduled Hosted Events */}
        {!loading && otherHostedEvents.length > 0 ? (
          <View style={s.section}>
            <Text style={s.sectionLabel}>PAST & SCHEDULED HOSTED EVENTS</Text>
            {otherHostedEvents.map((ev) => {
              const isOwner = Boolean(currentUid && ev.owner_id === currentUid);
              const statusLabel = ev.status === 'ended' ? 'ENDED' : 'SCHEDULED';
              return (
                <TouchableOpacity
                  key={ev.id}
                  style={s.otherHostedCard}
                  onPress={() => router.push(`/event/${ev.id}` as any)}
                >
                  <View style={{ flex: 1, gap: 3 }}>
                    <View style={s.roleRow}>
                      <View
                        style={[
                          s.statusBadge,
                          ev.status === 'ended' ? s.statusEnded : s.statusScheduled,
                        ]}
                      >
                        <Text
                          style={[
                            s.statusBadgeText,
                            ev.status === 'ended'
                              ? { color: Colors.text.muted }
                              : { color: Colors.text.copper },
                          ]}
                        >
                          {statusLabel}
                        </Text>
                      </View>
                      <Text style={s.eventMeta}>
                        Invite: {ev.invite_code} • PIN: {ev.checkin_pin_6}
                      </Text>
                    </View>
                    <Text style={s.otherEventTitle} numberOfLines={1}>
                      {ev.title}
                    </Text>
                  </View>
                  {isOwner ? (
                    <TouchableOpacity
                      style={s.deleteIconBtn}
                      hitSlop={8}
                      onPress={(e) => {
                        e.stopPropagation?.();
                        handleDeleteHostedEvent(ev);
                      }}
                    >
                      <Trash2 size={15} color={Colors.accent.crimson} />
                    </TouchableOpacity>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
  scroll: { padding: Spacing.md, paddingBottom: Spacing.xl, gap: Spacing.md },
  emptyIntroSub: {
    fontSize: 15,
    color: Colors.text.secondary,
    lineHeight: 21,
  },
  errorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  errorBannerText: { flex: 1, fontSize: 14, color: Colors.accent.crimson, fontWeight: '700' },
  retryBtn: {
    backgroundColor: Colors.accent.crimson,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  retryBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  loadingBox: { paddingVertical: 20, alignItems: 'center' },
  section: { gap: 8 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.text.copper,
    letterSpacing: 0.6,
  },
  activeEventCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  otherHostedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  statusBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  statusScheduled: {
    borderColor: Colors.accent.copper,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
  },
  statusEnded: {
    borderColor: Colors.border.steelGray,
    backgroundColor: Colors.background.card,
  },
  statusBadgeText: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  otherEventTitle: { fontSize: 16, fontWeight: '800', color: Colors.text.primary },
  inviteCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
  },
  inviteCardLifestyle: {
    borderColor: Colors.accent.crimson,
  },
  inviteEyebrow: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.accent.copper,
    letterSpacing: 0.5,
  },
  roleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  roleText: { fontSize: 12, fontWeight: '800', color: Colors.accent.emerald, letterSpacing: 0.5 },
  eventTitle: { fontSize: 16, fontWeight: '800', color: Colors.text.primary },
  eventMeta: { fontSize: 14, color: Colors.text.secondary },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  enterBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.sm,
  },
  enterBadgeText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  deleteIconBtn: {
    padding: 7,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(255, 92, 122, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 92, 122, 0.35)',
  },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '800', color: Colors.text.primary },
  joinRow: { flexDirection: 'row', gap: 8 },
  codeInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '700',
  },
  joinBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 18,
    justifyContent: 'center',
    alignItems: 'center',
  },
  joinBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  scanQrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingVertical: 11,
  },
  scanQrBtnText: { color: Colors.text.copper, fontSize: 15, fontWeight: '800' },
  errText: { color: Colors.accent.crimson, fontSize: 14, fontWeight: '700' },
  hostCtaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.accent.emerald,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    paddingHorizontal: Spacing.md,
  },
  hostCtaText: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.accent.emerald,
    flex: 1,
  },
});
