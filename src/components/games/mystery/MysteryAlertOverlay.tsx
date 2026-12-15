import React from 'react';
import {
  Modal,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Camera, FlaskConical, Skull, Sparkles, Zap } from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { NoirColors } from '@/src/data/murderMysteryMeta';

export type ActiveMysteryOverlay =
  | {
      kind: 'murder';
      victimName: string;
      causeOfDeath: string;
    }
  | {
      kind: 'paparazzi';
      actorName: string;
      secondsLeft: number;
    }
  | {
      kind: 'power_prompt';
      eventId: string;
      powerCode: string;
      actorCharacter: string;
      prompt: string;
    };

interface MysteryAlertOverlayProps {
  overlay: ActiveMysteryOverlay | null;
  onDismiss: () => void;
  onRespondPower?: (eventId: string, response: string) => Promise<void>;
}

export function MysteryAlertOverlay({
  overlay,
  onDismiss,
  onRespondPower,
}: MysteryAlertOverlayProps) {
  if (!overlay) return null;

  const isMurder = overlay.kind === 'murder';
  const isPaparazzi = overlay.kind === 'paparazzi';
  const isTruthSerum =
    overlay.kind === 'power_prompt' && overlay.powerCode === 'truth_serum';

  return (
    <Modal visible={true} animationType="fade" transparent={true} onRequestClose={onDismiss}>
      <SafeAreaView
        style={[
          s.backdrop,
          isMurder && { backgroundColor: 'rgba(127, 29, 46, 0.96)' },
          isPaparazzi && { backgroundColor: 'rgba(245, 158, 11, 0.94)' },
        ]}
      >
        <View style={[s.card, isPaparazzi && { backgroundColor: '#14111D', borderColor: '#FFFFFF' }]}>
          {isMurder ? (
            <>
              <Skull size={48} color="#FFFFFF" />
              <Text style={s.breakingLabel}>BREAKING NEWS</Text>
              <Text style={s.bigTitle}>{overlay.victimName.toUpperCase()} IS DEAD!</Text>
              <Text style={s.bodyText}>{overlay.causeOfDeath}</Text>
              <TouchableOpacity style={s.whiteBtn} onPress={onDismiss}>
                <Text style={s.whiteBtnText}>Enter Investigation</Text>
              </TouchableOpacity>
            </>
          ) : isPaparazzi ? (
            <>
              <Camera size={44} color={NoirColors.gold} />
              <Text style={s.breakingLabel}>PAPARAZZI FREEZE!</Text>
              <Text style={s.bigTitle}>{overlay.actorName} SNAPPED A PHOTO!</Text>
              <Text style={s.bodyText}>
                Freeze right where you are for {overlay.secondsLeft}s!
              </Text>
            </>
          ) : (
            <>
              {isTruthSerum ? (
                <FlaskConical size={38} color={NoirColors.gold} />
              ) : overlay.powerCode === 'the_spotlight' ? (
                <Zap size={38} color={NoirColors.crimson} />
              ) : (
                <Sparkles size={38} color={NoirColors.gold} />
              )}
              <Text style={s.breakingLabel}>
                {overlay.actorCharacter.toUpperCase()} USED A POWER
              </Text>
              <Text style={s.bodyText}>{overlay.prompt}</Text>

              {isTruthSerum && onRespondPower ? (
                <View style={s.actionRow}>
                  <TouchableOpacity
                    style={[s.choiceBtn, { backgroundColor: NoirColors.emerald }]}
                    onPress={() => void onRespondPower(overlay.eventId, 'accept')}
                  >
                    <Text style={[s.choiceText, { color: '#052E20' }]}>
                      Accept Drink (Honest)
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[s.choiceBtn, { backgroundColor: NoirColors.crimson }]}
                    onPress={() => void onRespondPower(overlay.eventId, 'refuse')}
                  >
                    <Text style={s.choiceText}>Refuse (Uptight)</Text>
                  </TouchableOpacity>
                </View>
              ) : (
                <TouchableOpacity
                  style={s.whiteBtn}
                  onPress={() => {
                    if (onRespondPower) {
                      void onRespondPower(overlay.eventId, 'acknowledged');
                    } else {
                      onDismiss();
                    }
                  }}
                >
                  <Text style={s.whiteBtnText}>Got It</Text>
                </TouchableOpacity>
              )}
            </>
          )}
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(10, 10, 16, 0.9)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 14,
  },
  breakingLabel: {
    color: NoirColors.gold,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  bigTitle: {
    color: '#FFFFFF',
    fontSize: 26,
    fontWeight: '900',
    textAlign: 'center',
  },
  bodyText: {
    color: Colors.text.primary,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    fontWeight: '600',
  },
  whiteBtn: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
    alignItems: 'center',
    marginTop: 4,
  },
  whiteBtnText: { color: '#14111D', fontSize: 15, fontWeight: '900' },
  actionRow: { width: '100%', gap: 10 },
  choiceBtn: {
    width: '100%',
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  choiceText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
