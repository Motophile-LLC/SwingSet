import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Square } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';

export interface HostActiveRoundBarProps {
  gameLabel: string;
  statusText?: string;
  stopLabel?: string;
  confirmTitle?: string;
  confirmMessage?: string;
  requireConfirm?: boolean;
  onStopRound: () => void | Promise<void>;
  secondaryActions?: React.ReactNode;
}

export const HostActiveRoundBar: React.FC<HostActiveRoundBarProps> = ({
  gameLabel,
  statusText,
  stopLabel = 'Stop Round',
  confirmTitle = 'Stop Current Round?',
  confirmMessage = "Stop this round now? Scores so far will be kept and you'll see the Host Mic Recap.",
  requireConfirm = true,
  onStopRound,
  secondaryActions,
}) => {
  const [stopping, setStopping] = useState(false);

  const executeStop = async () => {
    if (stopping) return;
    setStopping(true);
    try {
      await onStopRound();
    } finally {
      setStopping(false);
    }
  };

  const handleStopPress = () => {
    if (stopping) return;
    if (!requireConfirm) {
      void executeStop();
      return;
    }

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(`${confirmTitle}\n\n${confirmMessage}`)) {
        void executeStop();
      }
      return;
    }

    Alert.alert(confirmTitle, confirmMessage, [
      { text: 'Keep Playing', style: 'cancel' },
      {
        text: stopLabel,
        style: 'destructive',
        onPress: () => {
          void executeStop();
        },
      },
    ]);
  };

  return (
    <View style={s.bar}>
      <View style={s.topRow}>
        <View style={s.statusWrap}>
          <View style={s.livePill}>
            <View style={s.liveDot} />
            <Text style={s.liveLabel}>{gameLabel.toUpperCase()} LIVE</Text>
          </View>
          {statusText ? <Text style={s.statusText}>{statusText}</Text> : null}
        </View>

        <Pressable
          style={({ pressed }) => [
            s.stopBtn,
            pressed && s.stopBtnPressed,
            stopping && s.stopBtnDisabled,
          ]}
          onPress={handleStopPress}
          disabled={stopping}
          accessibilityRole="button"
          accessibilityLabel={stopLabel}
        >
          {stopping ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Square size={16} color="#FFFFFF" fill="#FFFFFF" />
          )}
          <Text style={s.stopBtnText}>{stopping ? 'Stopping...' : stopLabel}</Text>
        </Pressable>
      </View>

      {secondaryActions ? <View style={s.secondaryRow}>{secondaryActions}</View> : null}
    </View>
  );
};

const s = StyleSheet.create({
  bar: {
    backgroundColor: 'rgba(220, 53, 83, 0.16)',
    borderColor: Colors.accent.crimson,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
    marginBottom: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    flexWrap: 'wrap',
  },
  statusWrap: {
    flex: 1,
    minWidth: 150,
    gap: 4,
  },
  livePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  liveDot: {
    width: 9,
    height: 9,
    borderRadius: 999,
    backgroundColor: '#FF4D6D',
  },
  liveLabel: {
    fontSize: 13,
    fontWeight: '900',
    color: '#FFD6DE',
    letterSpacing: 0.7,
  },
  statusText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.text.primary,
    lineHeight: 20,
  },
  stopBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.crimson,
    borderRadius: BorderRadius.sm,
    paddingVertical: 11,
    paddingHorizontal: 16,
    minHeight: 44,
  },
  stopBtnPressed: {
    opacity: 0.85,
  },
  stopBtnDisabled: {
    opacity: 0.65,
  },
  stopBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
  secondaryRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingTop: 2,
  },
});
