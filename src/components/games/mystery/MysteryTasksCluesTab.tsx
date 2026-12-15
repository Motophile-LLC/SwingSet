import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Platform,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  CheckCircle2,
  FileSearch,
  Lock,
  QrCode,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import {
  MysteryTargetModal,
  MysteryTargetSelection,
} from '@/src/components/games/mystery/MysteryTargetModal';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { supabase } from '@/src/lib/supabase';
import {
  MysteryCastMember,
  MysteryObjective,
  MysteryPhase,
  PlayerDossier,
} from '@/src/types/murderMystery';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToUint8Array(base64Input: string): Uint8Array {
  const clean = base64Input.replace(/^data:[^;]+;base64,/, '').replace(/\s+/g, '');
  if (typeof globalThis.atob === 'function') {
    const bin = globalThis.atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  }
  let bufferLength = (clean.length * 3) / 4;
  if (clean.endsWith('==')) bufferLength -= 2;
  else if (clean.endsWith('=')) bufferLength -= 1;

  const bytes = new Uint8Array(Math.max(0, bufferLength));
  let p = 0;
  for (let i = 0; i < clean.length; i += 4) {
    const enc1 = B64_CHARS.indexOf(clean[i]);
    const enc2 = B64_CHARS.indexOf(clean[i + 1]);
    const enc3 = clean[i + 2] === '=' ? -1 : B64_CHARS.indexOf(clean[i + 2]);
    const enc4 = clean[i + 3] === '=' ? -1 : B64_CHARS.indexOf(clean[i + 3]);
    bytes[p++] = ((enc1 << 2) | (enc2 >> 4)) & 0xff;
    if (enc3 >= 0) bytes[p++] = (((enc2 & 15) << 4) | (enc3 >> 2)) & 0xff;
    if (enc4 >= 0) bytes[p++] = (((enc3 & 3) << 6) | enc4) & 0xff;
  }
  return bytes;
}

function notify(title: string, msg: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${msg}`);
    return;
  }
  Alert.alert(title, msg);
}

interface MysteryTasksCluesTabProps {
  eventId: string;
  phase: MysteryPhase;
  dossier: PlayerDossier;
  currentUserId: string | null;
  castRoster: MysteryCastMember[];
  onCompleteObjective: (index: number, proof: Record<string, unknown>) => Promise<void>;
}

export function MysteryTasksCluesTab({
  eventId,
  phase,
  dossier,
  currentUserId,
  castRoster,
  onCompleteObjective,
}: MysteryTasksCluesTabProps) {
  const [busyIndex, setBusyIndex] = useState<number | null>(null);
  const [targetObjIndex, setTargetObjIndex] = useState<number | null>(null);

  const canComplete = phase === 'act1_mingle' || phase === 'act2_investigation';
  const completedCount = dossier.objectives_state.filter((s) => s?.done).length;

  const handlePhotoObjective = async (obj: MysteryObjective, useCamera: boolean) => {
    if (!currentUserId || !canComplete || busyIndex !== null) return;
    setBusyIndex(obj.index);
    try {
      const perm = useCamera
        ? await ImagePicker.requestCameraPermissionsAsync()
        : await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!perm.granted) {
        notify('Permission Needed', 'Allow camera or photo library access to submit photo proof.');
        return;
      }

      const result = useCamera
        ? await ImagePicker.launchCameraAsync({
            quality: 0.45,
            base64: true,
            allowsEditing: true,
            aspect: [4, 3],
          })
        : await ImagePicker.launchImageLibraryAsync({
            quality: 0.45,
            base64: true,
            allowsEditing: true,
            aspect: [4, 3],
          });

      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const base64Data =
        asset.base64 ||
        (asset.uri?.startsWith('data:') && asset.uri.includes(';base64,')
          ? asset.uri.split(';base64,')[1]
          : '');

      let imageUrl: string | null = null;
      if (base64Data) {
        const storagePath = `${eventId}/${currentUserId}/mystery_${dossier.session_id}_obj${obj.index}_${Date.now()}.jpg`;
        try {
          const bytes = base64ToUint8Array(base64Data);
          const { error: uploadErr } = await supabase.storage
            .from('event-photos')
            .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: true });
          if (!uploadErr) {
            const { data: pub } = supabase.storage
              .from('event-photos')
              .getPublicUrl(storagePath);
            if (pub?.publicUrl) imageUrl = pub.publicUrl;
          }
        } catch {
          // Fallback evaluated below
        }
      }

      if (!imageUrl) {
        if (base64Data && base64Data.length <= 350_000) {
          imageUrl = `data:image/jpeg;base64,${base64Data}`;
        } else if (asset.uri && /^https?:\/\//i.test(asset.uri)) {
          imageUrl = asset.uri;
        } else {
          notify('Upload Failed', 'Could not upload photo proof. Try taking a smaller photo.');
          return;
        }
      }

      await onCompleteObjective(obj.index, {
        type: 'photo',
        photo_url: imageUrl,
      });
    } catch (e: any) {
      notify('Objective Error', e?.message || 'Could not submit photo proof.');
    } finally {
      setBusyIndex(null);
    }
  };

  const handleHonorOrPeerConfirm = async (obj: MysteryObjective) => {
    if (!canComplete || busyIndex !== null) return;
    setBusyIndex(obj.index);
    try {
      await onCompleteObjective(obj.index, { type: obj.type, confirmed: true });
    } catch (e: any) {
      notify('Objective Error', e?.message || 'Could not complete objective.');
    } finally {
      setBusyIndex(null);
    }
  };

  const handleTargetSelected = async (selection: MysteryTargetSelection) => {
    if (targetObjIndex === null) return;
    const idx = targetObjIndex;
    setTargetObjIndex(null);
    setBusyIndex(idx);
    try {
      await onCompleteObjective(idx, {
        type: 'nfc_tap',
        method: selection.method,
        ...(selection.targetUserId ? { target_user_id: selection.targetUserId } : {}),
        ...(selection.targetPin ? { target_pin: selection.targetPin } : {}),
      });
    } catch (e: any) {
      notify('Verification Failed', e?.message || 'Could not verify guest.');
    } finally {
      setBusyIndex(null);
    }
  };

  return (
    <View style={s.wrap}>
      {/* Social Objectives Card */}
      <View style={s.card}>
        <View style={s.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.sectionTitle}>SOCIAL OBJECTIVES ({completedCount} / 3)</Text>
            <Text style={s.sectionSub}>
              Complete all 3 objectives to automatically unlock 1 Hard Evidence Clue.
            </Text>
          </View>
          {completedCount === 3 ? (
            <View style={s.doneBadge}>
              <ShieldCheck size={14} color="#052E20" />
              <Text style={s.doneBadgeText}>CLUE EARNED</Text>
            </View>
          ) : null}
        </View>

        {!canComplete ? (
          <View style={s.lockedNotice}>
            <Lock size={14} color={Colors.text.muted} />
            <Text style={s.lockedText}>
              Objectives are active during Act 1 Mingle and Act 2 Investigation.
            </Text>
          </View>
        ) : null}

        <View style={s.objList}>
          {dossier.social_objectives.map((obj, i) => {
            const state = dossier.objectives_state[i];
            const isDone = Boolean(state?.done);
            const isBusy = busyIndex === i;
            const photoUrl =
              typeof state?.proof?.photo_url === 'string'
                ? state.proof.photo_url
                : null;

            return (
              <View key={i} style={[s.objCard, isDone && s.objCardDone]}>
                <View style={s.objTop}>
                  <CheckCircle2
                    size={18}
                    color={isDone ? NoirColors.emerald : Colors.text.muted}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={[s.objTitle, isDone && s.objTitleDone]}>
                      {i + 1}. {obj.title}
                    </Text>
                    <Text style={s.objPrompt}>{obj.prompt}</Text>
                  </View>
                </View>

                {photoUrl ? (
                  <Image source={{ uri: photoUrl }} style={s.proofThumb} resizeMode="cover" />
                ) : null}

                {!isDone && canComplete ? (
                  <View style={s.actionRow}>
                    {isBusy ? (
                      <ActivityIndicator size="small" color={NoirColors.gold} />
                    ) : obj.type === 'photo' ? (
                      <>
                        <TouchableOpacity
                          style={s.actionBtnPrimary}
                          onPress={() => void handlePhotoObjective(obj, true)}
                        >
                          <Camera size={14} color="#FFFFFF" />
                          <Text style={s.actionBtnText}>Snap Photo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={s.actionBtnSecondary}
                          onPress={() => void handlePhotoObjective(obj, false)}
                        >
                          <Text style={s.actionBtnSecondaryText}>Library</Text>
                        </TouchableOpacity>
                      </>
                    ) : obj.type === 'nfc_tap' ? (
                      <TouchableOpacity
                        style={s.actionBtnPrimary}
                        onPress={() => setTargetObjIndex(i)}
                      >
                        <QrCode size={14} color="#FFFFFF" />
                        <Text style={s.actionBtnText}>Verify Guest (PIN / QR)</Text>
                      </TouchableOpacity>
                    ) : obj.type === 'peer_confirm' ? (
                      <>
                        <TouchableOpacity
                          style={s.actionBtnPrimary}
                          onPress={() => void handleHonorOrPeerConfirm(obj)}
                        >
                          <Users size={14} color="#FFFFFF" />
                          <Text style={s.actionBtnText}>Confirm Completed</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={s.actionBtnSecondary}
                          onPress={() => setTargetObjIndex(i)}
                        >
                          <QrCode size={13} color={Colors.text.copper} />
                          <Text style={s.actionBtnSecondaryText}>Log Tap</Text>
                        </TouchableOpacity>
                      </>
                    ) : (
                      <TouchableOpacity
                        style={s.actionBtnPrimary}
                        onPress={() => void handleHonorOrPeerConfirm(obj)}
                      >
                        <Sparkles size={14} color="#FFFFFF" />
                        <Text style={s.actionBtnText}>Mark Complete</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>
      </View>

      {/* Personal & Public Evidence Locker */}
      <View style={s.card}>
        <View style={s.headerRow}>
          <FileSearch size={16} color={NoirColors.gold} />
          <Text style={s.sectionTitle}>
            FORENSIC EVIDENCE LOCKER ({dossier.unlocked_clues.length})
          </Text>
        </View>

        {dossier.unlocked_clues.length === 0 ? (
          <Text style={s.emptyClues}>
            No Hard Evidence unlocked yet. Finish all 3 Social Objectives or watch for Host Evidence Drops!
          </Text>
        ) : (
          <View style={s.clueList}>
            {dossier.unlocked_clues.map((clue) => (
              <View
                key={clue.id}
                style={[s.clueCard, clue.is_public && s.clueCardPublic]}
              >
                <View style={s.clueMetaRow}>
                  <Text style={s.clueNum}>CLUE #{clue.clue_number}</Text>
                  <Text style={s.clueBadge}>
                    {clue.is_public ? 'PUBLIC ROOM CLUE' : 'PRIVATE INTEL'}
                  </Text>
                </View>
                <Text style={s.clueText}>{clue.clue_text}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <MysteryTargetModal
        visible={targetObjIndex !== null}
        title="Verify Guest Connection"
        subtitle="Scan your partner’s Dossier QR, enter their 4-digit PIN, or pick them from the Cast."
        sessionId={dossier.session_id}
        currentUserId={currentUserId}
        castRoster={castRoster}
        onConfirm={(sel) => void handleTargetSelected(sel)}
        onClose={() => setTargetObjIndex(null)}
      />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 12 },
  card: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '900', letterSpacing: 0.7 },
  sectionSub: { color: Colors.text.secondary, fontSize: 12, marginTop: 2 },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: NoirColors.emerald,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
  },
  doneBadgeText: { color: '#052E20', fontSize: 11, fontWeight: '900' },
  lockedNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 8,
  },
  lockedText: { color: Colors.text.muted, fontSize: 12 },
  objList: { gap: 10 },
  objCard: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 10,
  },
  objCardDone: {
    borderColor: NoirColors.emerald,
    backgroundColor: 'rgba(52, 211, 153, 0.06)',
  },
  objTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  objTitle: { color: Colors.text.primary, fontSize: 15, fontWeight: '800' },
  objTitleDone: { color: NoirColors.emerald },
  objPrompt: { color: Colors.text.secondary, fontSize: 13, lineHeight: 19, marginTop: 2 },
  proofThumb: { width: '100%', height: 140, borderRadius: BorderRadius.sm },
  actionRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  actionBtnPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  actionBtnText: { color: '#FFFFFF', fontSize: 13, fontWeight: '800' },
  actionBtnSecondary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    backgroundColor: Colors.background.darkSteel,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  actionBtnSecondaryText: { color: Colors.text.copper, fontSize: 13, fontWeight: '800' },
  emptyClues: { color: Colors.text.muted, fontSize: 13, lineHeight: 19 },
  clueList: { gap: 8 },
  clueCard: {
    backgroundColor: Colors.background.inputBg,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 5,
  },
  clueCardPublic: {
    borderColor: NoirColors.crimson,
  },
  clueMetaRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  clueNum: { color: NoirColors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  clueBadge: { color: Colors.text.muted, fontSize: 10, fontWeight: '800' },
  clueText: { color: Colors.text.primary, fontSize: 14, lineHeight: 20, fontWeight: '700' },
});
