import React, { useEffect, useRef } from 'react';
import {
  Modal,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { Camera, QrCode, X } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';

interface QrScannerModalProps {
  visible: boolean;
  title?: string;
  subtitle?: string;
  onScanned: (rawValue: string) => void;
  onClose: () => void;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  visible,
  title = 'Scan Event QR Code',
  subtitle = 'Point your camera at the Event Invite QR or Confirmation Door PIN QR.',
  onScanned,
  onClose,
}) => {
  const [permission, requestPermission] = useCameraPermissions();
  const hasScannedRef = useRef(false);

  useEffect(() => {
    if (visible) {
      hasScannedRef.current = false;
      if (Platform.OS !== 'web' && permission && !permission.granted && permission.canAskAgain) {
        void requestPermission();
      }
    }
  }, [permission, requestPermission, visible]);

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (hasScannedRef.current || !data) return;
    hasScannedRef.current = true;
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch {
      // Ignore if haptics unavailable
    }
    onScanned(data);
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <SafeAreaView style={s.safe} edges={['top', 'left', 'right', 'bottom']}>
        <View style={s.header}>
          <View style={s.headerTitleRow}>
            <QrCode size={20} color={Colors.accent.copper} />
            <Text style={s.headerTitle}>{title}</Text>
          </View>
          <TouchableOpacity
            onPress={onClose}
            style={s.closeBtn}
            hitSlop={10}
            accessibilityLabel="Close QR scanner"
          >
            <X size={22} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <Text style={s.subtitle}>{subtitle}</Text>

        {Platform.OS === 'web' ? (
          <View style={s.centerCard}>
            <Camera size={36} color={Colors.text.copper} />
            <Text style={s.permTitle}>Camera QR Scanner</Text>
            <Text style={s.permDesc}>
              In-app QR scanning is available in the iOS and Android app. On web, enter the Invite Code or Door PIN manually, or scan the QR code with your phone camera.
            </Text>
            <TouchableOpacity style={s.primaryBtn} onPress={onClose}>
              <Text style={s.primaryBtnText}>Back</Text>
            </TouchableOpacity>
          </View>
        ) : !permission ? (
          <View style={s.centerCard}>
            <Text style={s.permDesc}>Checking camera permissions...</Text>
          </View>
        ) : !permission.granted ? (
          <View style={s.centerCard}>
            <Camera size={36} color={Colors.text.copper} />
            <Text style={s.permTitle}>Camera Access Needed</Text>
            <Text style={s.permDesc}>
              Allow camera access so Ludivic can scan event invite and confirmation code QR codes.
            </Text>
            <TouchableOpacity
              style={s.primaryBtn}
              onPress={() => {
                void requestPermission();
              }}
            >
              <Text style={s.primaryBtnText}>Allow Camera</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.secondaryBtn} onPress={onClose}>
              <Text style={s.secondaryBtnText}>Enter Code Manually</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={s.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={handleBarcodeScanned}
            />
            <View style={s.overlay}>
              <View style={s.reticle} />
              <Text style={s.overlayHint}>Align the QR code inside the frame</Text>
            </View>
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
};

const s = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Colors.background.black,
    padding: Spacing.md,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  headerTitleRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: Colors.text.secondary,
    lineHeight: 21,
  },
  cameraWrap: {
    flex: 1,
    borderRadius: BorderRadius.lg,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    backgroundColor: '#000',
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
    backgroundColor: 'rgba(10, 10, 16, 0.28)',
  },
  reticle: {
    width: 240,
    height: 240,
    borderRadius: 20,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: 'transparent',
  },
  overlayHint: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
    backgroundColor: 'rgba(10, 10, 16, 0.78)',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    overflow: 'hidden',
  },
  centerCard: {
    flex: 1,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
  },
  permTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text.primary,
    textAlign: 'center',
  },
  permDesc: {
    fontSize: 15,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  primaryBtn: {
    width: '100%',
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  secondaryBtn: {
    width: '100%',
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
});
