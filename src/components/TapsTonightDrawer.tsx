import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  BookUser,
  Check,
  Clock,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { TapTonightRecord, UnlockedContactPayload } from '../types/swingset';
import { ContactExchangeService } from '../services/contactExchangeService';

interface TapsTonightDrawerProps {
  visible: boolean;
  userId: string;
  eventId?: string;
  exchangeService: ContactExchangeService;
  onClose: () => void;
}

export const TapsTonightDrawer: React.FC<TapsTonightDrawerProps> = ({
  visible,
  userId,
  eventId,
  exchangeService,
  onClose,
}) => {
  const [tab, setTab] = useState<'taps' | 'address_book'>('taps');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [taps, setTaps] = useState<TapTonightRecord[]>([]);
  const [addressBook, setAddressBook] = useState<UnlockedContactPayload[]>([]);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [tapRows, bookRows] = await Promise.all([
        exchangeService.getTapsHistory(userId, eventId),
        exchangeService.getPermanentAddressBook(userId),
      ]);
      setTaps(tapRows);
      setAddressBook(bookRows);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not load connections.');
    } finally {
      setLoading(false);
    }
  }, [eventId, exchangeService, userId]);

  useEffect(() => {
    if (visible) {
      void loadData();
    }
  }, [visible, loadData]);

  const handleRequest = async (item: TapTonightRecord) => {
    if (busyId) return;
    setBusyId(item.tap_id);
    setErrorMsg('');
    try {
      const { error } = await exchangeService.requestContactExchange({
        eventId: item.event_id,
        requesterUserId: userId,
        recipientUserId: item.partner_user_id,
      });
      if (error) {
        setErrorMsg(error);
      } else {
        await loadData();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not send contact request.');
    } finally {
      setBusyId(null);
    }
  };

  const handleRespond = async (exchangeId: string, accept: boolean) => {
    if (busyId) return;
    setBusyId(exchangeId);
    setErrorMsg('');
    try {
      const { error } = await exchangeService.respondToContactExchange({
        exchangeId,
        recipientUserId: userId,
        accept,
      });
      if (error) {
        setErrorMsg(error);
      } else {
        await loadData();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || 'Could not respond to request.');
    } finally {
      setBusyId(null);
    }
  };

  const renderUnlockedDetails = (contact: UnlockedContactPayload) => (
    <View style={styles.unlockedBox}>
      {contact.phone ? (
        <Pressable
          onPress={() => {
            const digits = contact.phone!.replace(/[^\d+]/g, '');
            if (digits) Linking.openURL(`tel:${digits}`).catch(() => {});
          }}
        >
          <Text style={styles.fieldLink} selectable={true}>
            Phone: {contact.phone}
          </Text>
        </Pressable>
      ) : null}
      {contact.email ? (
        <Pressable
          onPress={() => Linking.openURL(`mailto:${contact.email!.trim()}`).catch(() => {})}
        >
          <Text style={styles.fieldLink} selectable={true}>
            Email: {contact.email}
          </Text>
        </Pressable>
      ) : null}
      {contact.instagram ? (
        <Text style={styles.fieldLine} selectable={true}>
          Instagram: {contact.instagram}
        </Text>
      ) : null}
      {contact.club_account ? (
        <Text style={styles.fieldLine} selectable={true}>
          Club Account: {contact.club_account}
        </Text>
      ) : null}
      {contact.sls ? (
        <Text style={styles.fieldLine} selectable={true}>
          SLS: {contact.sls}
        </Text>
      ) : null}
      {contact.custom_fields?.map((cf, i) => (
        <Text key={i} style={styles.fieldLine} selectable={true}>
          {cf.label}: {cf.value}
        </Text>
      ))}
    </View>
  );

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={styles.safeWrap} edges={['top', 'left', 'right', 'bottom']}>
        <View style={styles.container}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Connections</Text>
            <Pressable onPress={onClose} style={styles.closeBtn} hitSlop={8}>
              <X color={Colors.text.primary} size={20} />
            </Pressable>
          </View>

          <View style={styles.tabRow}>
            <Pressable
              style={[styles.tabBtn, tab === 'taps' && styles.tabBtnActive]}
              onPress={() => setTab('taps')}
            >
              <Text style={[styles.tabText, tab === 'taps' && styles.tabTextActive]}>
                Taps Tonight ({taps.length})
              </Text>
            </Pressable>
            <Pressable
              style={[styles.tabBtn, tab === 'address_book' && styles.tabBtnActive]}
              onPress={() => setTab('address_book')}
            >
              <BookUser
                color={tab === 'address_book' ? '#FFFFFF' : Colors.text.secondary}
                size={16}
              />
              <Text style={[styles.tabText, tab === 'address_book' && styles.tabTextActive]}>
                Saved Contacts ({addressBook.length})
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View style={styles.errBanner}>
              <Text style={styles.errText}>{errorMsg}</Text>
            </View>
          ) : null}

          {loading ? (
            <ActivityIndicator color={Colors.accent.copper} style={{ marginTop: 40 }} />
          ) : tab === 'taps' ? (
            <FlatList
              data={taps}
              keyExtractor={(item) => item.tap_id}
              contentContainerStyle={{ gap: 12, paddingBottom: 40 }}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  No verified taps yet. Tap phones during a round to build your private list!
                </Text>
              }
              renderItem={({ item }) => {
                const isBusy =
                  busyId === item.tap_id || (item.exchange_id && busyId === item.exchange_id);
                return (
                  <View style={styles.card}>
                    <View style={styles.cardTop}>
                      {item.partner_photo_url ? (
                        <Image source={{ uri: item.partner_photo_url }} style={styles.avatar} />
                      ) : (
                        <View style={styles.avatarFallback}>
                          <Text style={styles.avatarInitial}>
                            {item.partner_display_name.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}

                      <View style={{ flex: 1 }}>
                        <Text style={styles.partnerName}>{item.partner_display_name}</Text>
                        <Text style={styles.contextText}>{item.interaction_context}</Text>
                      </View>
                    </View>

                    {item.exchange_status === 'accepted' && item.unlocked_contact ? (
                      <>
                        <View style={styles.mutualBadge}>
                          <ShieldCheck color={Colors.accent.emerald} size={16} />
                          <Text style={styles.mutualBadgeText}>Mutual Contact Unlocked</Text>
                        </View>
                        {renderUnlockedDetails(item.unlocked_contact)}
                      </>
                    ) : item.exchange_status === 'incoming_pending' && item.exchange_id ? (
                      <View style={styles.incomingRow}>
                        <Text style={styles.incomingLabel}>Wants to exchange contact info:</Text>
                        <View style={styles.actionBtns}>
                          <Pressable
                            style={[styles.acceptBtn, isBusy && { opacity: 0.6 }]}
                            disabled={Boolean(isBusy)}
                            onPress={() => handleRespond(item.exchange_id!, true)}
                          >
                            <Check color="#FFFFFF" size={16} />
                            <Text style={styles.btnText}>Accept</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.declineBtn, isBusy && { opacity: 0.6 }]}
                            disabled={Boolean(isBusy)}
                            onPress={() => handleRespond(item.exchange_id!, false)}
                          >
                            <Text style={styles.declineText}>Decline</Text>
                          </Pressable>
                        </View>
                      </View>
                    ) : item.exchange_status === 'pending' ? (
                      <View style={styles.statusPill}>
                        <Clock color={Colors.accent.copper} size={15} />
                        <Text style={styles.pendingText}>Request Sent — Awaiting Mutual Accept</Text>
                      </View>
                    ) : item.exchange_status === 'declined' ? (
                      <Text style={styles.declinedText}>Exchange Declined</Text>
                    ) : (
                      <Pressable
                        style={[styles.requestBtn, isBusy && { opacity: 0.6 }]}
                        disabled={Boolean(isBusy)}
                        onPress={() => handleRequest(item)}
                      >
                        <Send color="#FFFFFF" size={16} />
                        <Text style={styles.btnText}>
                          {isBusy ? 'Sending...' : 'Request Contact Exchange'}
                        </Text>
                      </Pressable>
                    )}
                  </View>
                );
              }}
            />
          ) : (
            <FlatList
              data={addressBook}
              keyExtractor={(item, idx) => item.partner_user_id || String(idx)}
              contentContainerStyle={{ gap: 12, paddingBottom: 40 }}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Mutually accepted contacts from all your Ludivic events live here permanently.
                </Text>
              }
              renderItem={({ item }) => (
                <View style={styles.card}>
                  <Text style={styles.partnerName}>{item.display_name}</Text>
                  {renderUnlockedDetails(item)}
                </View>
              )}
            />
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  safeWrap: {
    flex: 1,
    backgroundColor: Colors.background.black,
  },
  container: {
    flex: 1,
    backgroundColor: Colors.background.black,
    padding: Spacing.md,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  headerTitle: {
    color: Colors.text.primary,
    fontSize: 22,
    fontWeight: '800',
  },
  closeBtn: {
    padding: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
  },
  tabRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  tabBtnActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  tabText: {
    color: Colors.text.secondary,
    fontWeight: '700',
    fontSize: 15,
  },
  tabTextActive: {
    color: '#FFFFFF',
  },
  errBanner: {
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    padding: 10,
    marginBottom: 12,
  },
  errText: {
    color: Colors.accent.crimson,
    fontSize: 14,
    fontWeight: '700',
  },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 12,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
  },
  avatarFallback: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(90, 107, 255, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarInitial: {
    color: Colors.accent.copper,
    fontSize: 18,
    fontWeight: '800',
  },
  partnerName: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  contextText: {
    color: Colors.text.secondary,
    fontSize: 14,
  },
  requestBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
  },
  btnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 15,
  },
  incomingRow: {
    gap: 8,
  },
  incomingLabel: {
    color: Colors.text.copper,
    fontSize: 15,
    fontWeight: '700',
  },
  actionBtns: {
    flexDirection: 'row',
    gap: 10,
  },
  acceptBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.emerald,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
  },
  declineBtn: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    paddingVertical: 10,
    borderRadius: BorderRadius.sm,
  },
  declineText: {
    color: Colors.accent.crimson,
    fontWeight: '700',
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    padding: 10,
    borderRadius: BorderRadius.sm,
  },
  pendingText: {
    color: Colors.text.copper,
    fontSize: 14,
    fontWeight: '600',
  },
  declinedText: {
    color: Colors.text.muted,
    fontSize: 14,
    fontStyle: 'italic',
  },
  mutualBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  mutualBadgeText: {
    color: Colors.accent.emerald,
    fontSize: 15,
    fontWeight: '700',
  },
  unlockedBox: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    padding: 12,
    borderRadius: BorderRadius.sm,
    gap: 6,
  },
  fieldLine: {
    color: Colors.text.primary,
    fontSize: 15,
  },
  fieldLink: {
    color: Colors.text.copper,
    fontSize: 15,
    fontWeight: '700',
    textDecorationLine: 'underline',
  },
  emptyText: {
    color: Colors.text.muted,
    textAlign: 'center',
    marginTop: 40,
    lineHeight: 20,
  },
});
