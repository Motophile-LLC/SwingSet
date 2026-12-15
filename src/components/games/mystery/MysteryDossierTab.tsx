import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  QrCode,
  Shirt,
  Sparkles,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { QrCodeSvg } from '@/src/components/QrCodeSvg';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { getMysteryPlayerQrValue } from '@/src/lib/qrPayloads';
import { PlayerDossier } from '@/src/types/murderMystery';

interface MysteryDossierTabProps {
  dossier: PlayerDossier;
  currentUserId: string;
  privacyUnlocked: boolean;
  onTogglePrivacy: () => void;
}

export function MysteryDossierTab({
  dossier,
  currentUserId,
  privacyUnlocked,
  onTogglePrivacy,
}: MysteryDossierTabProps) {
  const [badgeModalOpen, setBadgeModalOpen] = useState(false);
  const qrValue = getMysteryPlayerQrValue(
    dossier.session_id,
    currentUserId,
    dossier.player_pin
  );

  return (
    <View style={s.wrap}>
      {/* Character Header Card */}
      <View style={s.heroCard}>
        <View style={s.tierRow}>
          <Text style={s.tierBadge}>
            {dossier.role_tier === 'bystander'
              ? 'VIP DETECTIVE'
              : dossier.role_tier.toUpperCase() + ' SUSPECT'}
          </Text>
          <TouchableOpacity
            style={s.qrBtn}
            onPress={() => setBadgeModalOpen(true)}
          >
            <QrCode size={14} color="#FFFFFF" />
            <Text style={s.qrBtnText}>My Badge QR • #{dossier.player_pin}</Text>
          </TouchableOpacity>
        </View>

        <Text style={s.charName}>{dossier.character_name}</Text>
        <Text style={s.archetype}>{dossier.archetype}</Text>
        <Text style={s.personality}>{dossier.personality}</Text>

        {dossier.lipstick_marks > 0 ? (
          <View style={s.markWarning}>
            <AlertTriangle size={14} color={NoirColors.crimson} />
            <Text style={s.markText}>
              Lipstick Marks: {dossier.lipstick_marks} / 3
              {dossier.disqualified_from_innocent
                ? ' — DISQUALIFIED from Super Sleuth award!'
                : ' (3 marks disqualifies you from Super Sleuth)'}
            </Text>
          </View>
        ) : null}

        <View style={s.cueGrid}>
          <View style={s.cueBox}>
            <View style={s.cueHead}>
              <Shirt size={14} color={NoirColors.gold} />
              <Text style={s.cueLabel}>WARDROBE CUE</Text>
            </View>
            <Text style={s.cueValue}>{dossier.wardrobe}</Text>
          </View>
          <View style={s.cueBox}>
            <View style={s.cueHead}>
              <Sparkles size={14} color={Colors.text.copper} />
              <Text style={s.cueLabel}>PROP & POWER</Text>
            </View>
            <Text style={s.cueValue}>
              {dossier.prop_name} — {dossier.power_name}
            </Text>
          </View>
        </View>

        <View style={s.storyBox}>
          <Text style={s.storyLabel}>BACKSTORY</Text>
          <Text style={s.storyText}>{dossier.backstory}</Text>
        </View>
      </View>

      {/* Privacy Shield for Confidential Secret & Starting Clue */}
      <View style={[s.shieldCard, privacyUnlocked && s.shieldCardOpen]}>
        <View style={s.shieldHeader}>
          <View style={s.shieldTitleRow}>
            <Lock size={15} color={privacyUnlocked ? NoirColors.crimson : NoirColors.gold} />
            <Text style={s.shieldTitle}>CONFIDENTIAL SECRET & STARTING CLUE</Text>
          </View>
          <Pressable style={s.shieldToggle} onPress={onTogglePrivacy}>
            {privacyUnlocked ? (
              <EyeOff size={16} color="#FFFFFF" />
            ) : (
              <Eye size={16} color={NoirColors.gold} />
            )}
            <Text style={s.shieldToggleText}>
              {privacyUnlocked ? 'Hide' : 'Reveal'}
            </Text>
          </Pressable>
        </View>

        {!privacyUnlocked ? (
          <Pressable style={s.redactedCover} onPress={onTogglePrivacy}>
            <Eye size={22} color={NoirColors.gold} />
            <Text style={s.redactedTitle}>PRIVACY SHIELD ACTIVE</Text>
            <Text style={s.redactedSub}>
              Tap to reveal your Secret & Starting Clue when nobody is looking over your shoulder.
            </Text>
          </Pressable>
        ) : (
          <View style={s.secretContent}>
            {dossier.is_killer ? (
              <View style={s.killerBanner}>
                <Text style={s.killerBannerText}>
                  YOU ARE THE KILLER — Blend in, deflect suspicion, and keep your cool!
                </Text>
              </View>
            ) : null}

            <View style={s.secretBlock}>
              <Text style={s.secretLabel}>CONFIDENTIAL SECRET</Text>
              <Text style={s.secretBody}>{dossier.secret}</Text>
            </View>

            <View style={s.secretBlock}>
              <Text style={s.secretLabel}>STARTING INTEL / CLUE</Text>
              <Text style={s.secretBody}>{dossier.starting_clue}</Text>
            </View>
          </View>
        )}
      </View>

      {/* Personal QR Badge Modal */}
      <Modal
        visible={badgeModalOpen}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setBadgeModalOpen(false)}
      >
        <SafeAreaView style={s.modalBackdrop}>
          <View style={s.modalCard}>
            <View style={s.modalHead}>
              <Text style={s.modalTitle}>{dossier.character_name}</Text>
              <TouchableOpacity onPress={() => setBadgeModalOpen(false)} hitSlop={10}>
                <X size={20} color={Colors.text.primary} />
              </TouchableOpacity>
            </View>
            <QrCodeSvg value={qrValue} size={210} quietZone={14} />
            <Text style={s.modalPin}>PIN #{dossier.player_pin}</Text>
            <Text style={s.modalSub}>
              Other guests can scan this QR or enter #{dossier.player_pin} to verify Objectives or trigger Powers.
            </Text>
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  heroCard: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  tierRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    flexWrap: 'wrap',
  },
  tierBadge: {
    color: NoirColors.gold,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.9,
    backgroundColor: NoirColors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  qrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  qrBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  charName: { color: Colors.text.primary, fontSize: 24, fontWeight: '900' },
  archetype: { color: NoirColors.crimson, fontSize: 15, fontWeight: '800', marginTop: -6 },
  personality: { color: Colors.text.secondary, fontSize: 13, fontStyle: 'italic' },
  markWarning: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: NoirColors.crimsonGlow,
    borderColor: NoirColors.crimson,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 9,
  },
  markText: { flex: 1, color: '#FFD6DE', fontSize: 12, fontWeight: '700' },
  cueGrid: { gap: 8 },
  cueBox: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 4,
  },
  cueHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cueLabel: { color: Colors.text.muted, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  cueValue: { color: Colors.text.primary, fontSize: 13, lineHeight: 19 },
  storyBox: {
    backgroundColor: Colors.background.inputBg,
    borderLeftWidth: 3,
    borderLeftColor: NoirColors.gold,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 4,
  },
  storyLabel: { color: NoirColors.gold, fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  storyText: { color: Colors.text.secondary, fontSize: 14, lineHeight: 20 },
  shieldCard: {
    backgroundColor: Colors.background.card,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  shieldCardOpen: {
    borderColor: NoirColors.crimson,
  },
  shieldHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  shieldTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  shieldTitle: { color: Colors.text.primary, fontSize: 12, fontWeight: '900', letterSpacing: 0.6 },
  shieldToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  shieldToggleText: { color: Colors.text.primary, fontSize: 12, fontWeight: '800' },
  redactedCover: {
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    paddingVertical: 22,
    paddingHorizontal: 16,
    alignItems: 'center',
    gap: 6,
  },
  redactedTitle: { color: NoirColors.gold, fontSize: 14, fontWeight: '900', letterSpacing: 0.8 },
  redactedSub: { color: Colors.text.secondary, fontSize: 13, textAlign: 'center', lineHeight: 18 },
  secretContent: { gap: 10 },
  killerBanner: {
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  killerBannerText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', textAlign: 'center' },
  secretBlock: {
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 4,
  },
  secretLabel: { color: NoirColors.crimson, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  secretBody: { color: Colors.text.primary, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 16, 0.88)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  modalCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 12,
  },
  modalHead: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: { color: Colors.text.primary, fontSize: 18, fontWeight: '800' },
  modalPin: { color: NoirColors.gold, fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  modalSub: { color: Colors.text.secondary, fontSize: 13, textAlign: 'center', lineHeight: 18 },
});
