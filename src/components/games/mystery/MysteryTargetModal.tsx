import React, { useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QrCode, Smartphone, Users, X } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { QrScannerModal } from '@/src/components/QrScannerModal';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { parseScannedLudivicQr } from '@/src/lib/qrPayloads';
import { MysteryCastMember } from '@/src/types/murderMystery';

export interface MysteryTargetSelection {
  targetUserId?: string;
  targetPin?: string;
  method: 'nfc' | 'ble_code';
  displayName?: string;
}

interface MysteryTargetModalProps {
  visible: boolean;
  title: string;
  subtitle: string;
  sessionId: string;
  currentUserId: string | null;
  castRoster: MysteryCastMember[];
  allowCastPicker?: boolean;
  onConfirm: (selection: MysteryTargetSelection) => void;
  onClose: () => void;
}

export function MysteryTargetModal({
  visible,
  title,
  subtitle,
  sessionId,
  currentUserId,
  castRoster,
  allowCastPicker = true,
  onConfirm,
  onClose,
}: MysteryTargetModalProps) {
  const [pinInput, setPinInput] = useState('');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const otherCast = castRoster.filter((c) => c.user_id !== currentUserId);

  const handleSubmitPin = () => {
    const clean = pinInput.replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setErr('Enter the 4-digit PIN shown at the top of the guest’s Dossier.');
      return;
    }
    setErr(null);
    setPinInput('');
    onConfirm({ targetPin: clean, method: 'ble_code' });
  };

  const handleQrScanned = (raw: string) => {
    setScannerOpen(false);
    const parsed = parseScannedLudivicQr(raw);
    if (parsed.kind === 'mystery_player') {
      if (parsed.sessionId !== sessionId) {
        setErr('That badge belongs to a different Murder Mystery session.');
        return;
      }
      if (parsed.userId === currentUserId) {
        setErr('You cannot scan your own badge.');
        return;
      }
      setErr(null);
      onConfirm({
        targetUserId: parsed.userId,
        targetPin: parsed.pin,
        method: 'ble_code',
      });
      return;
    }
    if (/^\d{4}$/.test(raw.trim())) {
      setErr(null);
      onConfirm({ targetPin: raw.trim(), method: 'ble_code' });
      return;
    }
    setErr('Not a valid Ludivic Mystery player QR badge.');
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>{title}</Text>
            <Text style={s.sub}>{subtitle}</Text>
          </View>
          <TouchableOpacity style={s.closeBtn} onPress={onClose} hitSlop={8}>
            <X size={20} color={Colors.text.primary} />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={s.body} keyboardShouldPersistTaps="handled">
          {err ? (
            <View style={s.errBox}>
              <Text style={s.errText}>{err}</Text>
            </View>
          ) : null}

          <View style={s.card}>
            <View style={s.rowHead}>
              <Smartphone size={16} color={NoirColors.gold} />
              <Text style={s.cardTitle}>OPTION 1: ENTER 4-DIGIT GUEST PIN</Text>
            </View>
            <Text style={s.cardDesc}>
              Ask the guest for the 4-digit PIN displayed in their Dossier header (e.g. #4821).
            </Text>
            <View style={s.pinRow}>
              <TextInput
                style={s.pinInput}
                value={pinInput}
                onChangeText={(v) => {
                  setPinInput(v.replace(/\D/g, '').slice(0, 4));
                  setErr(null);
                }}
                placeholder="4821"
                placeholderTextColor={Colors.text.muted}
                keyboardType="number-pad"
                maxLength={4}
              />
              <TouchableOpacity style={s.primaryBtn} onPress={handleSubmitPin}>
                <Text style={s.primaryBtnText}>Verify PIN</Text>
              </TouchableOpacity>
            </View>
          </View>

          <View style={s.card}>
            <View style={s.rowHead}>
              <QrCode size={16} color={Colors.text.copper} />
              <Text style={s.cardTitle}>OPTION 2: SCAN GUEST QR BADGE</Text>
            </View>
            <Text style={s.cardDesc}>
              Have the guest tap “My Badge QR” on their Dossier tab, then scan it.
            </Text>
            <TouchableOpacity style={s.secondaryBtn} onPress={() => setScannerOpen(true)}>
              <QrCode size={16} color="#FFFFFF" />
              <Text style={s.secondaryBtnText}>Open Camera QR Scanner</Text>
            </TouchableOpacity>
          </View>

          {allowCastPicker ? (
            <View style={s.card}>
              <View style={s.rowHead}>
                <Users size={16} color={NoirColors.crimson} />
                <Text style={s.cardTitle}>OPTION 3: SELECT FROM CAST</Text>
              </View>
              <Text style={s.cardDesc}>
                Tap a character below when selecting in person across the room.
              </Text>
              <View style={s.castList}>
                {otherCast.map((member) => (
                  <TouchableOpacity
                    key={member.user_id}
                    style={s.castRow}
                    onPress={() => {
                      setErr(null);
                      onConfirm({
                        targetUserId: member.user_id,
                        method: 'ble_code',
                        displayName: member.display_name,
                      });
                    }}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={s.castChar}>{member.character_name}</Text>
                      <Text style={s.castPlayer}>{member.display_name} • {member.archetype}</Text>
                    </View>
                    <Text style={s.selectPill}>Select</Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        <QrScannerModal
          visible={scannerOpen}
          title="Scan Guest Badge QR"
          subtitle="Point your camera at the QR code on your partner’s Dossier."
          onScanned={handleQrScanned}
          onClose={() => setScannerOpen(false)}
        />
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: Colors.background.black },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: Spacing.md,
    borderBottomWidth: 1,
    borderColor: Colors.border.steelGray,
    backgroundColor: Colors.background.darkSteel,
  },
  title: { color: Colors.text.primary, fontSize: 18, fontWeight: '800' },
  sub: { color: Colors.text.secondary, fontSize: 13, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.background.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { padding: Spacing.md, gap: 14, paddingBottom: 40 },
  errBox: {
    backgroundColor: 'rgba(220, 53, 83, 0.16)',
    borderColor: NoirColors.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  errText: { color: '#FFD6DE', fontSize: 14, fontWeight: '700' },
  card: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cardTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '800', letterSpacing: 0.6 },
  cardDesc: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19 },
  pinRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  pinInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: Colors.text.primary,
    fontSize: 20,
    fontWeight: '800',
    letterSpacing: 6,
    textAlign: 'center',
  },
  primaryBtn: {
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 18,
    paddingVertical: 13,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingVertical: 12,
  },
  secondaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  castList: { gap: 8 },
  castRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
  },
  castChar: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
  castPlayer: { color: Colors.text.secondary, fontSize: 13, marginTop: 2 },
  selectPill: {
    color: NoirColors.gold,
    fontSize: 13,
    fontWeight: '800',
    backgroundColor: NoirColors.goldSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: BorderRadius.sm,
  },
});
