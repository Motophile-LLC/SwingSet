import React, { useState } from 'react';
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
import {
  Coins,
  FlaskConical,
  Lock,
  Radio,
  Shield,
  Sparkles,
  Spade,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import {
  MysteryTargetModal,
  MysteryTargetSelection,
} from '@/src/components/games/mystery/MysteryTargetModal';
import { MYSTERY_POWER_KIND, NoirColors } from '@/src/data/murderMysteryMeta';
import {
  MysteryCastMember,
  MysteryPhase,
  PlayerDossier,
} from '@/src/types/murderMystery';

function showAlert(title: string, msg: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${msg}`);
    return;
  }
  Alert.alert(title, msg);
}

interface MysteryPowerWidgetProps {
  phase: MysteryPhase;
  dossier: PlayerDossier;
  currentUserId: string | null;
  castRoster: MysteryCastMember[];
  onUsePower: (args: {
    targetUserId?: string;
    targetPin?: string;
    payload?: Record<string, unknown>;
  }) => Promise<any>;
}

export function MysteryPowerWidget({
  phase,
  dossier,
  currentUserId,
  castRoster,
  onUsePower,
}: MysteryPowerWidgetProps) {
  const [targetModalOpen, setTargetModalOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastOutcome, setLastOutcome] = useState<string | null>(null);
  const [drinkDraft, setDrinkDraft] = useState('');
  const [selectedDrinkTarget, setSelectedDrinkTarget] = useState<string | null>(null);

  const kind =
    MYSTERY_POWER_KIND[dossier.power_code] ||
    (dossier.role_tier === 'bystander' ? 'bystander' : 'target');
  const isActLocked =
    dossier.power_min_phase === 'act2_investigation' &&
    ['lobby', 'act1_mingle', 'murder_reveal'].includes(phase);
  const isPhaseInactive = !['act1_mingle', 'murder_reveal', 'act2_investigation'].includes(phase);
  const outOfUses =
    dossier.power_uses_remaining !== null && dossier.power_uses_remaining <= 0;

  const signatures: string[] = Array.isArray(dossier.power_state?.signatures)
    ? dossier.power_state.signatures
    : [];
  const drinkLog: Record<string, { display_name: string; drink: string }> =
    dossier.power_state?.drink_log || {};
  const draws: Array<{ color: string; card: string; directive: string }> = Array.isArray(
    dossier.power_state?.draws
  )
    ? dossier.power_state.draws
    : [];
  const flips: Array<{ flip: string; directive: string }> = Array.isArray(
    dossier.power_state?.flips
  )
    ? dossier.power_state.flips
    : [];

  const runPower = async (args: {
    targetUserId?: string;
    targetPin?: string;
    payload?: Record<string, unknown>;
  }) => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await onUsePower(args);
      const r = res?.result || {};
      if (dossier.power_code === 'the_mark') {
        setLastOutcome(
          `Lipstick Mark applied! Target now has ${r.lipstick_marks}/3 marks${
            r.disqualified ? ' (DISQUALIFIED from Super Sleuth!)' : ''
          }.`
        );
      } else if (dossier.power_code === 'the_contract') {
        setLastOutcome(
          r.unlocked_clue
            ? `3/3 Signatures! Unlocked Clue #${r.unlocked_clue.clue_number}: ${r.unlocked_clue.clue_text}`
            : `Signature collected (${r.signatures_count}/3).`
        );
      } else if (dossier.power_code === 'the_bribe') {
        setLastOutcome(
          `Bribed ${r.target_character} (${r.target_name}): "${r.secret_snippet}"`
        );
      } else if (dossier.power_code === 'the_paparazzi' || dossier.power_code === 'midnight_flash') {
        setLastOutcome(
          r.inspected_character
            ? `BREAKING NEWS FREEZE sent! ${r.inspected_character}'s prop: ${r.inspected_prop} • Clues unlocked: ${r.inspected_clue_count}`
            : 'BREAKING NEWS FREEZE broadcast to all phones & TV!'
        );
      } else if (dossier.power_code === 'the_charm') {
        setLastOutcome(`Charmed ${r.charmed_target} — they must compliment you before declining!`);
      } else if (dossier.power_code === 'truth_serum') {
        setLastOutcome(`Truth Serum drink offer sent to ${r.target_name}.`);
      } else if (dossier.power_code === 'the_spotlight') {
        setLastOutcome(`Spotlight alert sent to ${r.spotlighted}!`);
      } else if (dossier.power_code === 'the_will') {
        setLastOutcome('Julian’s Will has been unsealed and broadcast to the room & TV!');
      } else if (dossier.power_code === 'lab_notes') {
        setLastOutcome(
          r.public_clue
            ? `Drink logged! Lab Notes complete — Public Clue #${r.public_clue.clue_number} unlocked!`
            : `Drink logged (${r.logged_count} guests recorded).`
        );
      } else if (dossier.power_code === 'on_off_duty') {
        setLastOutcome(
          r.is_off_duty
            ? 'Sunglasses OFF — You are now OFF DUTY (Gossip Open).'
            : 'Sunglasses ON — You are now ON DUTY ("No Comment").'
        );
      } else if (dossier.power_code === 'mask_off') {
        setLastOutcome(
          r.is_off_duty
            ? 'MASK OFF — You are in Unfiltered Truth Mode!'
            : 'MASK ON — Your secrets are veiled behind velvet.'
        );
      } else if (dossier.power_code === 'velvet_whisper') {
        setLastOutcome(
          `Velvet Whisper with ${r.target_character} (${r.target_name}): "${r.clue_hint}"`
        );
      } else if (
        ['hot_potato', 'sugar_rush', 'guilt_trip', 'champagne_toast'].includes(dossier.power_code)
      ) {
        setLastOutcome(r.summary_text || `${dossier.power_name} sent to ${r.target_name || 'guest'}!`);
      } else if (dossier.power_code === 'the_gamble') {
        setLastOutcome(`${r.card} — ${r.directive}`);
      } else if (dossier.power_code === 'fate_coin') {
        setLastOutcome(`${r.directive}`);
      } else {
        setLastOutcome(r.summary_text || `${dossier.power_name} activated!`);
      }
    } catch (e: any) {
      showAlert('Power Blocked', e?.message || 'Could not trigger power.');
    } finally {
      setBusy(false);
    }
  };

  const handleTargetConfirm = (sel: MysteryTargetSelection) => {
    setTargetModalOpen(false);
    void runPower({
      targetUserId: sel.targetUserId,
      targetPin: sel.targetPin,
      payload: { method: sel.method },
    });
  };

  const otherCast = castRoster.filter((c) => c.user_id !== currentUserId);

  return (
    <View style={s.card}>
      <View style={s.headRow}>
        <View style={s.titleWrap}>
          <Zap size={16} color={NoirColors.gold} />
          <Text style={s.powerTitle}>POWER: {dossier.power_name.toUpperCase()}</Text>
        </View>
        {dossier.power_uses_remaining !== null ? (
          <View style={s.usesPill}>
            <Text style={s.usesText}>{dossier.power_uses_remaining} LEFT</Text>
          </View>
        ) : (
          <View style={s.usesPill}>
            <Text style={s.usesText}>UNLIMITED</Text>
          </View>
        )}
      </View>

      <Text style={s.desc}>{dossier.power_description}</Text>

      {lastOutcome ? (
        <View style={s.outcomeBox}>
          <Text style={s.outcomeText}>{lastOutcome}</Text>
        </View>
      ) : null}

      {isPhaseInactive ? (
        <View style={s.lockBox}>
          <Lock size={14} color={Colors.text.muted} />
          <Text style={s.lockText}>Powers are inactive during voting and reveal.</Text>
        </View>
      ) : isActLocked ? (
        <View style={s.lockBox}>
          <Lock size={14} color={NoirColors.gold} />
          <Text style={s.lockText}>
            Locked until Act 2 Investigation begins (after the murder).
          </Text>
        </View>
      ) : kind === 'bystander' ? (
        <View style={s.bystanderBox}>
          <Sparkles size={15} color={NoirColors.gold} />
          <Text style={s.bystanderText}>
            VIP Detective Perk: Complete your 3 Social Objectives to earn Hard Evidence and vote!
          </Text>
        </View>
      ) : kind === 'target' || kind === 'paparazzi' ? (
        <TouchableOpacity
          style={[s.primaryBtn, (outOfUses || busy) && { opacity: 0.5 }]}
          disabled={outOfUses || busy}
          onPress={() => setTargetModalOpen(true)}
        >
          {busy ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={s.primaryBtnText}>
              {outOfUses ? 'No Uses Remaining' : `Activate ${dossier.power_name}`}
            </Text>
          )}
        </TouchableOpacity>
      ) : kind === 'contract' ? (
        <View style={{ gap: 8 }}>
          <Text style={s.progressText}>
            Contract Signatures: {signatures.length} / 3
          </Text>
          <TouchableOpacity
            style={[s.primaryBtn, (signatures.length >= 3 || busy) && { opacity: 0.55 }]}
            disabled={signatures.length >= 3 || busy}
            onPress={() => setTargetModalOpen(true)}
          >
            <Text style={s.primaryBtnText}>
              {signatures.length >= 3 ? 'Contract Complete (3/3)' : 'Collect Signature (QR / PIN)'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : kind === 'toggle' ? (
        <TouchableOpacity
          style={[
            s.primaryBtn,
            { backgroundColor: dossier.is_off_duty ? NoirColors.emerald : Colors.background.darkSteel },
          ]}
          disabled={busy}
          onPress={() => void runPower({})}
        >
          <Shield size={16} color={dossier.is_off_duty ? '#052E20' : '#FFFFFF'} />
          <Text
            style={[
              s.primaryBtnText,
              dossier.is_off_duty ? { color: '#052E20' } : undefined,
            ]}
          >
            {dossier.is_off_duty
              ? 'OFF DUTY: Gossip Open (Tap to Go On Duty)'
              : 'ON DUTY: "No Comment" (Tap to Go Off Duty)'}
          </Text>
        </TouchableOpacity>
      ) : kind === 'will' ? (
        <TouchableOpacity
          style={[s.primaryBtn, (outOfUses || busy) && { opacity: 0.5 }]}
          disabled={outOfUses || busy}
          onPress={() => void runPower({})}
        >
          <Radio size={16} color="#FFFFFF" />
          <Text style={s.primaryBtnText}>
            {outOfUses ? 'The Will Has Been Broadcast' : 'Unseal & Broadcast Will to Room'}
          </Text>
        </TouchableOpacity>
      ) : kind === 'card_draw' ? (
        <View style={{ gap: 8 }}>
          <TouchableOpacity
            style={s.primaryBtn}
            disabled={busy}
            onPress={() => void runPower({})}
          >
            <Spade size={16} color="#FFFFFF" />
            <Text style={s.primaryBtnText}>Draw Card (Red = Truth / Black = Lie)</Text>
          </TouchableOpacity>
          {draws[0] ? (
            <View
              style={[
                s.drawResult,
                { borderColor: draws[0].color === 'red' ? NoirColors.crimson : Colors.border.steelGray },
              ]}
            >
              <Text style={s.drawCard}>{draws[0].card}</Text>
              <Text style={s.drawDir}>{draws[0].directive}</Text>
            </View>
          ) : null}
        </View>
      ) : kind === 'coin_flip' ? (
        <View style={{ gap: 8 }}>
          <TouchableOpacity
            style={s.primaryBtn}
            disabled={busy}
            onPress={() => void runPower({})}
          >
            <Coins size={16} color="#FFFFFF" />
            <Text style={s.primaryBtnText}>Flip Fate Coin</Text>
          </TouchableOpacity>
          {flips[0] ? (
            <View style={s.drawResult}>
              <Text style={s.drawCard}>{flips[0].flip.toUpperCase()}</Text>
              <Text style={s.drawDir}>{flips[0].directive}</Text>
            </View>
          ) : null}
        </View>
      ) : kind === 'lab_notes' ? (
        <View style={{ gap: 8 }}>
          <Text style={s.progressText}>
            Logged Drinks: {Object.keys(drinkLog).length} / {Math.min(4, Math.max(1, otherCast.length))} for Public Clue
          </Text>
          <View style={s.drinkPickRow}>
            {otherCast.map((member) => {
              const logged = Boolean(drinkLog[member.user_id]);
              const selected = selectedDrinkTarget === member.user_id;
              return (
                <TouchableOpacity
                  key={member.user_id}
                  style={[
                    s.drinkChip,
                    selected && s.drinkChipActive,
                    logged && s.drinkChipLogged,
                  ]}
                  onPress={() => setSelectedDrinkTarget(member.user_id)}
                >
                  <Text style={s.drinkChipText}>
                    {member.display_name} {logged ? `(${drinkLog[member.user_id].drink})` : ''}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {selectedDrinkTarget ? (
            <View style={s.drinkInputRow}>
              <TextInput
                style={s.drinkInput}
                value={drinkDraft}
                onChangeText={setDrinkDraft}
                placeholder="e.g. Espresso Martini"
                placeholderTextColor={Colors.text.muted}
              />
              <TouchableOpacity
                style={s.logDrinkBtn}
                disabled={busy || !drinkDraft.trim()}
                onPress={() => {
                  const target = selectedDrinkTarget;
                  const drink = drinkDraft.trim();
                  setDrinkDraft('');
                  setSelectedDrinkTarget(null);
                  void runPower({ targetUserId: target, payload: { drink_name: drink } });
                }}
              >
                <FlaskConical size={15} color="#FFFFFF" />
                <Text style={s.logDrinkText}>Log</Text>
              </TouchableOpacity>
            </View>
          ) : null}
        </View>
      ) : null}

      <MysteryTargetModal
        visible={targetModalOpen}
        title={`Activate ${dossier.power_name}`}
        subtitle={dossier.power_description}
        sessionId={dossier.session_id}
        currentUserId={currentUserId}
        castRoster={castRoster}
        onConfirm={handleTargetConfirm}
        onClose={() => setTargetModalOpen(false)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  titleWrap: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 },
  powerTitle: { color: NoirColors.gold, fontSize: 13, fontWeight: '900', letterSpacing: 0.6 },
  usesPill: {
    backgroundColor: NoirColors.goldSoft,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  usesText: { color: NoirColors.gold, fontSize: 11, fontWeight: '900' },
  desc: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19 },
  outcomeBox: {
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    borderColor: NoirColors.emerald,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  outcomeText: { color: '#D1FAE5', fontSize: 13, fontWeight: '700', lineHeight: 18 },
  lockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  lockText: { flex: 1, color: Colors.text.muted, fontSize: 12 },
  bystanderBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  bystanderText: { flex: 1, color: Colors.text.secondary, fontSize: 12 },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: NoirColors.crimson,
    borderRadius: BorderRadius.sm,
    paddingVertical: 12,
    paddingHorizontal: 14,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800' },
  progressText: { color: Colors.text.primary, fontSize: 13, fontWeight: '800' },
  drawResult: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: NoirColors.gold,
    borderRadius: BorderRadius.sm,
    padding: 10,
    alignItems: 'center',
    gap: 2,
  },
  drawCard: { color: Colors.text.primary, fontSize: 18, fontWeight: '900' },
  drawDir: { color: NoirColors.gold, fontSize: 13, fontWeight: '800' },
  drinkPickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  drinkChip: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  drinkChipActive: { borderColor: NoirColors.gold, backgroundColor: NoirColors.goldSoft },
  drinkChipLogged: { borderColor: NoirColors.emerald },
  drinkChipText: { color: Colors.text.primary, fontSize: 12, fontWeight: '700' },
  drinkInputRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  drinkInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: Colors.text.primary,
    fontSize: 14,
  },
  logDrinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  logDrinkText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
});
