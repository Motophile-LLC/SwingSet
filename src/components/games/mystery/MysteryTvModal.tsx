import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { ExternalLink, Monitor, Share2, Tv, X } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { getPublicWebUrl } from '@/src/lib/runtimeUrls';

interface MysteryTvModalProps {
  visible: boolean;
  inviteCode: string;
  onClose: () => void;
}

/**
 * 1-tap Big Screen TV launcher modal for hosts. Gives every venue/location a live
 * `https://www.ludivic.com/tv/<CODE>` URL plus Samsung DeX, Vizio Cast, and local TV options.
 */
export function MysteryTvModal({ visible, inviteCode, onClose }: MysteryTvModalProps) {
  const router = useRouter();
  const [feedback, setFeedback] = useState<string | null>(null);
  const cleanCode = inviteCode.trim().toUpperCase();
  const tvDirectUrl = getPublicWebUrl(`tv/${cleanCode}`);

  const handleOpenInBrowser = async () => {
    setFeedback(null);
    try {
      await Linking.openURL(tvDirectUrl);
    } catch {
      Alert.alert('Open on TV or Browser', `Visit ludivic.com/tv and enter code: ${cleanCode}`);
    }
  };

  const handleShareLink = async () => {
    setFeedback(null);
    const shareText = `Ludivic Murder Mystery Big Screen TV\nOpen: ${tvDirectUrl}\nOr go to ludivic.com/tv and enter room code: ${cleanCode}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(tvDirectUrl);
        setFeedback('Live TV link copied to clipboard!');
        return;
      }
      await Share.share({
        message: shareText,
        url: tvDirectUrl,
      });
    } catch {
      Alert.alert('Big Screen TV Link', shareText);
    }
  };

  const handleOpenOnThisDevice = () => {
    onClose();
    router.push(`/tv/${encodeURIComponent(cleanCode)}` as any);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.card}>
          <View style={s.head}>
            <View style={s.headLeft}>
              <Monitor size={18} color={NoirColors.gold} />
              <Text style={s.title}>BIG SCREEN TV SETUP</Text>
            </View>
            <Pressable style={s.closeBtn} onPress={onClose} accessibilityLabel="Close TV setup">
              <X size={18} color={Colors.text.secondary} />
            </Pressable>
          </View>

          {/* Giant Jackbox-style Room Code Banner */}
          <View style={s.codeCard}>
            <Text style={s.stepLabel}>STEP 1 • GO TO LUDIVIC.COM/TV</Text>
            <Text style={s.codeText}>{cleanCode}</Text>
            <Text style={s.urlText} selectable>
              {tvDirectUrl}
            </Text>
          </View>

          {feedback ? (
            <View style={s.feedbackBanner}>
              <Text style={s.feedbackText}>{feedback}</Text>
            </View>
          ) : null}

          {/* 3 Simple 1-Tap Actions */}
          <View style={s.btnStack}>
            <TouchableOpacity style={s.primaryBtn} onPress={() => void handleOpenInBrowser()}>
              <ExternalLink size={16} color="#FFFFFF" />
              <Text style={s.primaryBtnText}>Open TV Page in Browser</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.secondaryBtn} onPress={() => void handleShareLink()}>
              <Share2 size={16} color={NoirColors.gold} />
              <Text style={s.secondaryBtnText}>Share Link & Room Code</Text>
            </TouchableOpacity>

            <TouchableOpacity style={s.secondaryBtn} onPress={handleOpenOnThisDevice}>
              <Tv size={16} color={Colors.text.primary} />
              <Text style={s.secondaryBtnText}>Use This Device as Big Screen</Text>
            </TouchableOpacity>
          </View>

          {/* Vizio / Roku / Samsung DeX Quick Guide */}
          <View style={s.guideBox}>
            <Text style={s.guideTitle}>VIZIO, ROKU &amp; SAMSUNG QUICK GUIDE</Text>
            <Text style={s.guideLine}>
              • <Text style={s.bold}>Galaxy S24 &rarr; Vizio / Roku:</Text> Open Quick Settings &rarr;{' '}
              <Text style={s.bold}>DeX (Wireless)</Text> &rarr; pick your TV &rarr; tap{' '}
              <Text style={s.bold}>Open TV Page in Browser</Text> on the TV while hosting privately on your phone.
            </Text>
            <Text style={s.guideLine}>
              • <Text style={s.bold}>Vizio (Chromecast) + Laptop:</Text> Open{' '}
              <Text style={s.bold}>ludivic.com/tv</Text> in Chrome &rarr; Cast tab &rarr; select your Vizio.
            </Text>
            <Text style={s.guideLine}>
              • <Text style={s.bold}>Multiple Locations:</Text> Each room uses its own code ({cleanCode}), so different venues stay 100% separate.
            </Text>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 5, 10, 0.84)',
    justifyContent: 'center',
    padding: Spacing.md,
  },
  card: {
    backgroundColor: Colors.background.card,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    gap: Spacing.md,
    maxWidth: 460,
    width: '100%',
    alignSelf: 'center',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    color: NoirColors.gold,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  closeBtn: {
    padding: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.inputBg,
  },
  codeCard: {
    backgroundColor: Colors.background.black,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  stepLabel: {
    color: Colors.text.secondary,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  codeText: {
    color: '#FFFFFF',
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 6,
  },
  urlText: {
    color: '#FDE68A',
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  feedbackBanner: {
    backgroundColor: NoirColors.emeraldSoft,
    borderRadius: BorderRadius.sm,
    padding: 8,
    alignItems: 'center',
  },
  feedbackText: {
    color: '#A7F3D0',
    fontSize: 13,
    fontWeight: '800',
  },
  btnStack: {
    gap: 8,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
    paddingHorizontal: 14,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '900',
  },
  secondaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  guideBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 6,
  },
  guideTitle: {
    color: NoirColors.gold,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  guideLine: {
    color: Colors.text.secondary,
    fontSize: 12,
    lineHeight: 17,
  },
  bold: {
    color: Colors.text.primary,
    fontWeight: '800',
  },
});
