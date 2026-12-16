import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import {
  Camera,
  Check,
  Film,
  Image as ImageIcon,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { HostActiveRoundBar } from '@/src/components/HostActiveRoundBar';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { PHOTO_MADLIB_STORIES, PhotoMadLibSlot } from '@/src/data/photoMadLibs';
import { supabase } from '@/src/lib/supabase';

export interface PhotoSubmission {
  id: string;
  userId: string;
  displayName: string;
  storyId: string;
  slotIndex: number;
  slotPrompt: string;
  storyCaption: string;
  imageDataUrl: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

interface PhotoConfigPayload {
  storyId: string;
  autoApprove: boolean;
  screensaverActive: boolean;
  showRecap?: boolean;
  recap?: HostRoundRecapData | null;
}

interface PhotoLiveState extends PhotoConfigPayload {
  submissions: PhotoSubmission[];
}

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

    const c1 = (enc1 << 2) | (enc2 >> 4);
    bytes[p++] = c1 & 0xff;
    if (enc3 >= 0) {
      const c2 = ((enc2 & 15) << 4) | (enc3 >> 2);
      bytes[p++] = c2 & 0xff;
    }
    if (enc4 >= 0) {
      const c3 = ((enc3 & 3) << 6) | enc4;
      bytes[p++] = c3 & 0xff;
    }
  }
  return bytes;
}

function showNotice(title: string, message: string) {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.alert(`${title}: ${message}`);
    return;
  }
  Alert.alert(title, message);
}

interface PhotoMadLibModuleProps {
  eventId: string;
  isHost: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onReelStart?: () => void;
  onRoundActiveChange?: (isActive: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

export function PhotoMadLibModule({
  eventId,
  isHost,
  currentUserId,
  currentDisplayName,
  resyncNonce = 0,
  hostJoinsGame,
  onReelStart,
  onRoundActiveChange,
  onRoundRecapChange,
}: PhotoMadLibModuleProps) {
  const [state, setState] = useState<PhotoLiveState>({
    storyId: PHOTO_MADLIB_STORIES[0].id,
    autoApprove: false,
    screensaverActive: false,
    showRecap: false,
    recap: null,
    submissions: [],
  });
  const [reelIndex, setReelIndex] = useState(0);
  const [localReelPlaying, setLocalReelPlaying] = useState(false);
  const [storyScope, setStoryScope] = useState<'mine' | 'room'>(isHost ? 'room' : 'mine');
  const [capturingSlot, setCapturingSlot] = useState<number | null>(null);
  const [showHostCapture, setShowHostCapture] = useState(Boolean(hostJoinsGame ?? false));
  const [attendeeTab, setAttendeeTab] = useState<'prompts' | 'reel'>('prompts');

  useEffect(() => {
    if (isHost && hostJoinsGame !== undefined) {
      setShowHostCapture(hostJoinsGame);
    }
  }, [hostJoinsGame, isHost]);
  const [showRecap, setShowRecap] = useState(false);
  const channelRef = useRef<any>(null);
  const photoReloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onRoundActiveChange?.(state.screensaverActive);
  }, [onRoundActiveChange, state.screensaverActive]);

  useEffect(() => {
    return () => {
      onRoundActiveChange?.(false);
    };
  }, [onRoundActiveChange]);
  const configRef = useRef<PhotoConfigPayload>({
    storyId: state.storyId,
    autoApprove: state.autoApprove,
    screensaverActive: state.screensaverActive,
    showRecap: state.showRecap,
    recap: state.recap,
  });
  configRef.current = {
    storyId: state.storyId,
    autoApprove: state.autoApprove,
    screensaverActive: state.screensaverActive,
    showRecap: state.showRecap,
    recap: state.recap,
  };

  const activeStory = useMemo(
    () =>
      PHOTO_MADLIB_STORIES.find((st) => st.id === state.storyId) ||
      PHOTO_MADLIB_STORIES[0],
    [state.storyId]
  );

  const broadcastConfig = useCallback(
    (nextConfig: PhotoConfigPayload) => {
      if (!isHost) return;
      configRef.current = nextConfig;
      setState((prev) => ({
        ...prev,
        storyId: nextConfig.storyId,
        autoApprove: nextConfig.autoApprove,
        screensaverActive: nextConfig.screensaverActive,
        showRecap: nextConfig.showRecap ?? prev.showRecap,
        recap: nextConfig.recap !== undefined ? nextConfig.recap : prev.recap,
      }));
      channelRef.current?.send({
        type: 'broadcast',
        event: 'photo_config',
        payload: nextConfig,
      });
    },
    [isHost]
  );

  const loadSavedPhotos = useCallback(async () => {
    if (!eventId) return;
    try {
      const { data, error } = await supabase
        .from('event_photo_submissions')
        .select('*')
        .eq('event_id', eventId)
        .order('created_at', { ascending: true });
      if (!error && data) {
        const mapped: PhotoSubmission[] = data.map((r: any) => ({
          id: r.id,
          userId: r.user_id,
          displayName: r.display_name,
          storyId: r.story_id,
          slotIndex: r.slot_index,
          slotPrompt: r.slot_prompt,
          storyCaption: r.story_caption,
          imageDataUrl: r.image_data_url,
          status: r.status,
          createdAt: r.created_at,
        }));
        setState((prev) => ({ ...prev, submissions: mapped }));
      }
    } catch {
      // Ignore if migration 008 not applied yet
    }
  }, [eventId]);

  useEffect(() => {
    if (!eventId) return;
    void loadSavedPhotos();

    const ch = supabase.channel(`photos:${eventId}`, {
      config: { broadcast: { self: false } },
    });
    ch.on('broadcast', { event: 'photo_config' }, ({ payload }: { payload: PhotoConfigPayload }) => {
      if (isHost || !payload) return;
      configRef.current = payload;
      setState((prev) => ({
        ...prev,
        storyId: payload.storyId || prev.storyId,
        autoApprove: Boolean(payload.autoApprove),
        screensaverActive: Boolean(payload.screensaverActive),
        showRecap: Boolean(payload.showRecap),
        recap: payload.recap !== undefined ? payload.recap : prev.recap,
      }));
    })
      .on('broadcast', { event: 'photo_request_sync' }, () => {
        if (!isHost) return;
        ch.send({
          type: 'broadcast',
          event: 'photo_config',
          payload: configRef.current,
        });
      })
      .on('broadcast', { event: 'photo_refresh' }, () => {
        void loadSavedPhotos();
      })
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'event_photo_submissions',
          filter: `event_id=eq.${eventId}`,
        },
        () => {
          if (photoReloadTimerRef.current) {
            clearTimeout(photoReloadTimerRef.current);
          }
          photoReloadTimerRef.current = setTimeout(() => {
            photoReloadTimerRef.current = null;
            void loadSavedPhotos();
          }, 400);
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'photo_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;
    return () => {
      if (photoReloadTimerRef.current) {
        clearTimeout(photoReloadTimerRef.current);
        photoReloadTimerRef.current = null;
      }
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [currentUserId, eventId, isHost, loadSavedPhotos]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    void loadSavedPhotos();
    if (isHost) {
      broadcastConfig(configRef.current);
      return;
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'photo_request_sync',
      payload: { requesterId: currentUserId },
    });
  }, [broadcastConfig, currentUserId, isHost, loadSavedPhotos, resyncNonce]);

  const approvedForStory = useMemo(
    () =>
      state.submissions
        .filter((sub) => sub.storyId === activeStory.id && sub.status === 'approved')
        .sort((a, b) => a.slotIndex - b.slotIndex),
    [state.submissions, activeStory.id]
  );

  const visibleStoryFrames = useMemo(
    () =>
      storyScope === 'mine' && currentUserId
        ? approvedForStory.filter((sub) => sub.userId === currentUserId)
        : approvedForStory,
    [approvedForStory, storyScope, currentUserId]
  );

  const pendingSubmissions = useMemo(
    () =>
      state.submissions.filter(
        (sub) => sub.storyId === activeStory.id && sub.status === 'pending'
      ),
    [state.submissions, activeStory.id]
  );

  const isReelActive = state.screensaverActive || localReelPlaying;
  const reelFrames = localReelPlaying ? visibleStoryFrames : approvedForStory;

  // Auto-cycle live downtime / personal story reel every 4 seconds
  useEffect(() => {
    if (!isReelActive || reelFrames.length <= 1) return;
    const timer = setInterval(() => {
      setReelIndex((prev) => (prev + 1) % reelFrames.length);
    }, 4000);
    return () => clearInterval(timer);
  }, [isReelActive, reelFrames.length]);

  const handleCapturePhoto = async (slot: PhotoMadLibSlot, useCamera: boolean) => {
    if (!currentUserId) return;
    setCapturingSlot(slot.slotIndex);

    try {
      if (useCamera) {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) {
          showNotice('Camera Permission', 'Please allow camera access to snap challenge photos.');
          return;
        }
      } else {
        const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          showNotice('Photo Library Permission', 'Please allow photo library access.');
          return;
        }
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

      if (result.canceled || !result.assets?.[0]) {
        return;
      }

      const asset = result.assets[0];
      const base64Data =
        asset.base64 ||
        (asset.uri?.startsWith('data:') && asset.uri.includes(';base64,')
          ? asset.uri.split(';base64,')[1]
          : '');

      let imageUrl: string | null = null;

      if (base64Data) {
        const storagePath = `${eventId}/${currentUserId}/${activeStory.id}_${slot.slotIndex}_${Date.now()}.jpg`;
        try {
          const bytes = base64ToUint8Array(base64Data);
          const { error: uploadErr } = await supabase.storage
            .from('event-photos')
            .upload(storagePath, bytes, {
              contentType: 'image/jpeg',
              upsert: true,
            });
          if (!uploadErr) {
            const { data: pub } = supabase.storage
              .from('event-photos')
              .getPublicUrl(storagePath);
            if (pub?.publicUrl) {
              imageUrl = pub.publicUrl;
            }
          }
        } catch {
          // Storage upload failed; evaluate bounded base64 fallback below
        }
      }

      if (!imageUrl) {
        if (base64Data && base64Data.length <= 350_000) {
          imageUrl = `data:image/jpeg;base64,${base64Data}`;
        } else if (asset.uri && /^https?:\/\//i.test(asset.uri)) {
          imageUrl = asset.uri;
        } else {
          showNotice(
            'Upload Failed',
            'Could not upload photo to storage and image is too large for fallback. Please try again.'
          );
          return;
        }
      }

      const caption = slot.storyTemplate.replace('{name}', currentDisplayName || 'A guest');
      const initialStatus: 'approved' | 'pending' =
        isHost || state.autoApprove ? 'approved' : 'pending';

      const { error: insertErr } = await supabase
        .from('event_photo_submissions')
        .insert({
          event_id: eventId,
          user_id: currentUserId,
          display_name: currentDisplayName || 'Guest',
          story_id: activeStory.id,
          slot_index: slot.slotIndex,
          slot_prompt: slot.prompt,
          story_caption: caption,
          image_data_url: imageUrl,
          status: initialStatus,
        })
        .select('id')
        .single();

      if (insertErr) {
        showNotice('Upload Failed', insertErr.message || 'Could not save photo submission.');
        return;
      }

      await loadSavedPhotos();

      showNotice(
        initialStatus === 'approved' ? 'Added to Story Timeline!' : 'Sent to Host Inbox!',
        initialStatus === 'approved'
          ? 'Your photo is live on the Mad-Lib Story Timeline.'
          : 'Your photo was sent to the host for approval onto the live story reel.'
      );
    } catch {
      showNotice('Photo Error', 'Could not capture photo. Try choosing from library.');
    } finally {
      setCapturingSlot(null);
    }
  };

  const handleModerate = async (subId: string, nextStatus: 'approved' | 'rejected') => {
    const previousSubmissions = state.submissions;
    setState((prev) => ({
      ...prev,
      submissions: prev.submissions.map((sub) =>
        sub.id === subId ? { ...sub, status: nextStatus } : sub
      ),
    }));

    try {
      const { error } = await supabase
        .from('event_photo_submissions')
        .update({ status: nextStatus })
        .eq('id', subId);
      if (error) {
        setState((prev) => ({ ...prev, submissions: previousSubmissions }));
        showNotice('Moderation Failed', error.message || 'Could not update photo status.');
        return;
      }
      await loadSavedPhotos();
    } catch (err: any) {
      setState((prev) => ({ ...prev, submissions: previousSubmissions }));
      showNotice('Moderation Failed', err?.message || 'Could not update photo status.');
    }
  };

  const currentReelSlide =
    reelFrames.length > 0
      ? reelFrames[reelIndex % reelFrames.length]
      : null;

  const myDoneCount = useMemo(
    () =>
      activeStory.slots.filter((slot) =>
        state.submissions.some(
          (sub) =>
            sub.storyId === activeStory.id &&
            sub.slotIndex === slot.slotIndex &&
            sub.userId === currentUserId &&
            sub.status !== 'rejected'
        )
      ).length,
    [activeStory.id, activeStory.slots, currentUserId, state.submissions]
  );

  const hostRecap = useMemo<HostRoundRecapData | null>(() => {
    if (approvedForStory.length === 0) return null;

    const highlights: HostRecapHighlight[] = [];
    const contribCounts = new Map<string, number>();
    const promptCounts = new Map<string, number>();

    approvedForStory.forEach((sub) => {
      contribCounts.set(sub.displayName, (contribCounts.get(sub.displayName) || 0) + 1);
      promptCounts.set(sub.slotPrompt, (promptCounts.get(sub.slotPrompt) || 0) + 1);
    });

    const topContrib = Array.from(contribCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topContrib) {
      highlights.push({
        label: 'Top Photographer',
        headline: `${topContrib[0]} (${topContrib[1]} photo${topContrib[1] === 1 ? '' : 's'})`,
        detail: `${contribCounts.size} guest${contribCounts.size === 1 ? '' : 's'} starred in "${activeStory.title}"`,
        accent: 'gold',
      });
    }

    const topPrompt = Array.from(promptCounts.entries()).sort((a, b) => b[1] - a[1])[0];
    if (topPrompt) {
      highlights.push({
        label: 'Most Popular Prompt',
        headline: `"${topPrompt[0]}"`,
        detail: `${topPrompt[1]} approved submission${topPrompt[1] === 1 ? '' : 's'}`,
        accent: 'copper',
      });
    }

    const uniqueSlotsFilled = new Set(approvedForStory.map((s) => s.slotIndex)).size;
    highlights.push({
      label: 'Story Progress',
      headline: `${uniqueSlotsFilled} of ${activeStory.slots.length} story scenes filled`,
      detail: `${approvedForStory.length} total approved photos`,
      accent: 'emerald',
    });

    const spotlight = approvedForStory[approvedForStory.length - 1];
    if (spotlight?.storyCaption) {
      highlights.push({
        label: 'Spotlight Caption',
        headline: `"${spotlight.storyCaption}"`,
        detail: `Starring ${spotlight.displayName}`,
        accent: 'crimson',
      });
    }

    return {
      gameTitle: 'Photo Mad Libs',
      roundLabel: activeStory.title,
      micOpener: topContrib
        ? `"Let's check out '${activeStory.title}'! Shout out to ${topContrib[0]} for leading the camera roll with ${topContrib[1]} scene${topContrib[1] === 1 ? '' : 's'}!"`
        : `"Here's our live Photo Story recap for '${activeStory.title}'!"`,
      highlights,
    };
  }, [activeStory.slots.length, activeStory.title, approvedForStory]);

  useEffect(() => {
    if (!isHost) return;
    onRoundRecapChange?.(showRecap && !state.screensaverActive ? hostRecap : null);
  }, [hostRecap, isHost, onRoundRecapChange, showRecap, state.screensaverActive]);

  useEffect(() => {
    if (!isHost) return;
    return () => {
      onRoundRecapChange?.(null);
    };
  }, [isHost, onRoundRecapChange]);

  const guestRecap = state.recap || hostRecap;

  return (
    <View style={s.wrapper}>
      {isHost && state.screensaverActive ? (
        <HostActiveRoundBar
          gameLabel="Photo Story Reel"
          statusText={`Live on all phones • ${approvedForStory.length} approved scene${approvedForStory.length === 1 ? '' : 's'}`}
          stopLabel="Stop Live Reel"
          confirmTitle="Stop Live Story Reel?"
          confirmMessage="Stop broadcasting the photo reel to guests' phones and show the Host Mic Recap?"
          onStopRound={() => {
            setShowRecap(true);
            broadcastConfig({
              storyId: state.storyId,
              autoApprove: state.autoApprove,
              screensaverActive: false,
              showRecap: true,
              recap: hostRecap,
            });
          }}
        />
      ) : null}

      {isHost && showRecap && hostRecap && !state.screensaverActive ? (
        <HostRoundRecapCard
          recap={hostRecap}
          onDismiss={() => {
            setShowRecap(false);
            broadcastConfig({
              storyId: state.storyId,
              autoApprove: state.autoApprove,
              screensaverActive: state.screensaverActive,
              showRecap: false,
              recap: null,
            });
          }}
        />
      ) : null}

      {!isHost && state.showRecap && !state.screensaverActive && guestRecap ? (
        <HostRoundRecapCard recap={guestRecap} audience="guest" />
      ) : null}
      {/* Header */}
      <View style={s.headerCard}>
        <View style={s.rowGap}>
          <Film size={20} color={Colors.accent.copper} />
          <Text style={s.headerTitle}>MAD-LIB PHOTO STORY</Text>
        </View>
        <Text style={s.headerSub}>{activeStory.title} — {activeStory.tagline}</Text>
        <View style={s.consentRow}>
          <ShieldCheck size={14} color={Colors.accent.emerald} />
          <Text style={s.consentText}>
            Privacy Notice: Challenge photos go to the host and may appear on the live event story reel.
          </Text>
        </View>
      </View>

      {/* Live Story / Downtime Reel (visible to host & all attendees) */}
      {isReelActive && currentReelSlide ? (
        <View style={s.reelCard}>
          <View style={s.reelHeader}>
            <Sparkles size={15} color={Colors.accent.copper} />
            <Text style={s.reelEyebrow}>
              {localReelPlaying ? 'MY STORY REEL' : 'LIVE ROOM STORY REEL'} • SCENE{' '}
              {(reelIndex % reelFrames.length) + 1} OF {reelFrames.length}
            </Text>
          </View>
          <Image
            source={{ uri: currentReelSlide.imageDataUrl }}
            style={s.reelImage}
            resizeMode="cover"
          />
          <Text style={s.reelCaption}>{currentReelSlide.storyCaption}</Text>
          <Text style={s.reelCredit}>Starring {currentReelSlide.displayName}</Text>
        </View>
      ) : null}

      {/* Host Controls & Inbox */}
      {isHost ? (
        <View style={s.card}>
          <Text style={s.sectionLabel}>HOST PHOTO STORY CONTROLS</Text>

          {approvedForStory.length > 0 && !showRecap && !state.screensaverActive ? (
            <TouchableOpacity
              style={s.recapToggleBtn}
              onPress={() => {
                setShowRecap(true);
                broadcastConfig({
                  storyId: state.storyId,
                  autoApprove: state.autoApprove,
                  screensaverActive: false,
                  showRecap: true,
                  recap: hostRecap,
                });
              }}
            >
              <Sparkles size={15} color="#FBBF24" />
              <Text style={s.recapToggleText}>Show Host Mic Recap ({approvedForStory.length} scenes)</Text>
            </TouchableOpacity>
          ) : null}

          <HostIntroBox
            gameTitle="Mad-Lib Photo Story"
            readAloudScript={activeStory.readAloudScript}
            howToPlay={activeStory.howToPlay}
            defaultExpanded={false}
          />

          <Text style={s.subLabel}>Choose Story Template</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.storyRow}>
            {PHOTO_MADLIB_STORIES.map((st) => {
              const active = st.id === activeStory.id;
              return (
                <TouchableOpacity
                  key={st.id}
                  style={[s.storyChip, active && s.storyChipActive]}
                  onPress={() => {
                    setShowRecap(false);
                    broadcastConfig({
                      storyId: st.id,
                      autoApprove: state.autoApprove,
                      screensaverActive: state.screensaverActive,
                      showRecap: false,
                      recap: null,
                    });
                  }}
                >
                  <Text style={[s.storyChipText, active && s.storyChipTextActive]}>
                    {st.title}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          <View style={s.rowGap}>
            <TouchableOpacity
              style={[s.toggleBtn, state.autoApprove && s.toggleBtnActive]}
              onPress={() =>
                broadcastConfig({
                  storyId: state.storyId,
                  autoApprove: !state.autoApprove,
                  screensaverActive: state.screensaverActive,
                })
              }
            >
              <Text style={[s.toggleBtnText, state.autoApprove && { color: Colors.text.onEmerald }]}>
                {state.autoApprove ? 'Auto-Approve: ON' : 'Host Inbox Approval: ON'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[s.toggleBtn, state.screensaverActive && s.reelBtnActive]}
              onPress={() => {
                const nextActive = !state.screensaverActive;
                if (nextActive) setShowRecap(false);
                broadcastConfig({
                  storyId: state.storyId,
                  autoApprove: state.autoApprove,
                  screensaverActive: nextActive,
                  showRecap: nextActive ? false : state.showRecap,
                  recap: nextActive ? null : state.recap,
                });
                if (nextActive) onReelStart?.();
              }}
            >
              <Play size={13} color="#FFF" />
              <Text style={[s.toggleBtnText, { color: '#FFF' }]}>
                {state.screensaverActive ? 'Stop Reel' : 'Play Downtime Reel'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* Host Inbox Queue */}
          <View style={[s.rowGap, { justifyContent: 'space-between' }]}>
            <Text style={s.subLabel}>
              Host Inbox ({pendingSubmissions.length} pending approval)
            </Text>
            <TouchableOpacity onPress={loadSavedPhotos} hitSlop={8}>
              <RefreshCw size={14} color={Colors.text.copper} />
            </TouchableOpacity>
          </View>
          {pendingSubmissions.length === 0 ? (
            <Text style={s.emptyInboxText}>No pending photos in your inbox yet.</Text>
          ) : (
            pendingSubmissions.map((sub) => (
              <View key={sub.id} style={s.inboxItem}>
                <Image
                  source={{ uri: sub.imageDataUrl }}
                  style={s.inboxThumb}
                  resizeMode="cover"
                />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={s.inboxName}>{sub.displayName}</Text>
                  <Text style={s.inboxPrompt}>{sub.slotPrompt}</Text>
                  <View style={s.rowGap}>
                    <TouchableOpacity
                      style={s.approveBtn}
                      onPress={() => handleModerate(sub.id, 'approved')}
                    >
                      <Check size={14} color={Colors.text.onEmerald} />
                      <Text style={s.approveBtnText}>Approve</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={s.rejectBtn}
                      onPress={() => handleModerate(sub.id, 'rejected')}
                    >
                      <X size={14} color="#FFF" />
                      <Text style={s.modBtnText}>Reject</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))
          )}
        </View>
      ) : (
        <>
          <View style={s.card}>
            <Text style={s.sectionLabel}>HOW THE PHOTO STORY WORKS</Text>
            {activeStory.howToPlay.map((step, i) => (
              <Text key={i} style={s.guideStep}>
                {i + 1}. {step}
              </Text>
            ))}
          </View>

          <View style={s.attendeeTabRow}>
            <TouchableOpacity
              style={[s.attendeeTabBtn, attendeeTab === 'prompts' && s.attendeeTabBtnActive]}
              onPress={() => setAttendeeTab('prompts')}
            >
              <Camera
                size={14}
                color={attendeeTab === 'prompts' ? '#FFFFFF' : Colors.text.secondary}
              />
              <Text
                style={[
                  s.attendeeTabText,
                  attendeeTab === 'prompts' && s.attendeeTabTextActive,
                ]}
              >
                Prompts ({myDoneCount}/{activeStory.slots.length})
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.attendeeTabBtn, attendeeTab === 'reel' && s.attendeeTabBtnActive]}
              onPress={() => setAttendeeTab('reel')}
            >
              <Film
                size={14}
                color={attendeeTab === 'reel' ? '#FFFFFF' : Colors.text.secondary}
              />
              <Text
                style={[
                  s.attendeeTabText,
                  attendeeTab === 'reel' && s.attendeeTabTextActive,
                ]}
              >
                Story Reel ({visibleStoryFrames.length})
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}

      {isHost ? (
        <TouchableOpacity
          style={s.hostCaptureToggle}
          onPress={() => setShowHostCapture((prev) => !prev)}
        >
          <Camera size={15} color={Colors.text.copper} />
          <Text style={s.hostCaptureToggleText}>
            {showHostCapture
              ? 'Hide Host Photo Capture Prompts'
              : `Participate & Snap Photos (Host) • ${myDoneCount}/${activeStory.slots.length}`}
          </Text>
        </TouchableOpacity>
      ) : null}

      {/* Directed Photo Prompts */}
      {(isHost ? showHostCapture : attendeeTab === 'prompts') ? (
        <View style={s.card}>
          <Text style={s.sectionLabel}>DIRECTED PHOTO PROMPTS ({activeStory.slots.length})</Text>
          {activeStory.slots.map((slot) => {
            const isBusy = capturingSlot === slot.slotIndex;
            const mySub = state.submissions.find(
              (sub) =>
                sub.storyId === activeStory.id &&
                sub.slotIndex === slot.slotIndex &&
                sub.userId === currentUserId &&
                sub.status !== 'rejected'
            );
            const isDone = Boolean(mySub);

            return (
              <View key={slot.slotIndex} style={[s.slotCard, isDone && s.slotCardDone]}>
                <View style={s.slotTopRow}>
                  <View style={s.slotBadge}>
                    <Text style={s.slotBadgeText}>
                      FRAME {slot.slotIndex + 1} • {slot.mode.toUpperCase()}
                    </Text>
                  </View>
                  {mySub ? (
                    <View style={s.doneBadge}>
                      <Check size={11} color={Colors.accent.emerald} />
                      <Text style={s.doneBadgeText}>
                        {mySub.status === 'approved' ? 'APPROVED' : 'SUBMITTED'}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Text style={[s.slotPrompt, isDone && s.slotPromptDone]}>{slot.prompt}</Text>
                {isDone ? (
                  <View style={s.doneBar}>
                    <Check size={14} color={Colors.accent.emerald} />
                    <Text style={s.doneBarText}>
                      {mySub?.status === 'approved'
                        ? 'Completed — Live on Story Timeline'
                        : 'Completed — Waiting for Host Approval'}
                    </Text>
                  </View>
                ) : (
                  <View style={s.rowGap}>
                    <TouchableOpacity
                      style={s.snapBtn}
                      disabled={isBusy}
                      onPress={() => handleCapturePhoto(slot, true)}
                    >
                      <Camera size={15} color="#FFF" />
                      <Text style={s.snapBtnText}>{isBusy ? 'Opening...' : 'Snap Photo'}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={s.libBtn}
                      disabled={isBusy}
                      onPress={() => handleCapturePhoto(slot, false)}
                    >
                      <ImageIcon size={15} color={Colors.text.copper} />
                      <Text style={s.libBtnText}>Library</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      ) : null}

      {/* Compiled Still-Frame Story Timeline */}
      {(isHost || attendeeTab === 'reel') ? (
        <View style={s.card}>
          <View style={[s.rowGap, { justifyContent: 'space-between' }]}>
            <View style={s.rowGap}>
              <Film size={16} color={Colors.accent.copper} />
              <Text style={s.sectionLabel}>
                {storyScope === 'mine' ? 'MY STORY TIMELINE' : 'ROOM STORY TIMELINE'} (
                {visibleStoryFrames.length})
              </Text>
            </View>
            <TouchableOpacity onPress={loadSavedPhotos} hitSlop={8}>
              <RefreshCw size={14} color={Colors.text.copper} />
            </TouchableOpacity>
          </View>

          <View style={s.rowGap}>
            {!isHost || myDoneCount > 0 ? (
              <TouchableOpacity
                style={[s.toggleBtn, storyScope === 'mine' && s.toggleBtnActive]}
                onPress={() => setStoryScope('mine')}
              >
                <Text style={[s.toggleBtnText, storyScope === 'mine' && { color: Colors.text.onEmerald }]}>
                  My Story
                </Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[s.toggleBtn, storyScope === 'room' && s.toggleBtnActive]}
              onPress={() => setStoryScope('room')}
            >
              <Text style={[s.toggleBtnText, storyScope === 'room' && { color: Colors.text.onEmerald }]}>
                Room Story
              </Text>
            </TouchableOpacity>
            {visibleStoryFrames.length > 0 ? (
              <TouchableOpacity
                style={[s.toggleBtn, localReelPlaying && s.reelBtnActive]}
                onPress={() => {
                  const nextPlaying = !localReelPlaying;
                  setReelIndex(0);
                  setLocalReelPlaying(nextPlaying);
                  if (nextPlaying) onReelStart?.();
                }}
              >
                <Play size={13} color="#FFF" />
                <Text style={[s.toggleBtnText, { color: '#FFF' }]}>
                  {localReelPlaying ? 'Stop Reel' : 'Play Reel'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {visibleStoryFrames.length === 0 ? (
            <Text style={s.emptyInboxText}>
              {storyScope === 'mine'
                ? 'Your approved photos will compile into your personal story timeline here!'
                : 'Approved photos from the room will compile into a still-frame story here!'}
            </Text>
          ) : (
            visibleStoryFrames.map((frame, i) => (
              <View key={frame.id} style={s.timelineFrame}>
                <View style={s.timelineTop}>
                  <Text style={s.timelineNum}>SCENE {i + 1}</Text>
                  <Text style={s.timelineBy}>Starring {frame.displayName}</Text>
                  {isHost ? (
                    <TouchableOpacity onPress={() => handleModerate(frame.id, 'rejected')}>
                      <Trash2 size={14} color={Colors.accent.crimson} />
                    </TouchableOpacity>
                  ) : null}
                </View>
                <Image
                  source={{ uri: frame.imageDataUrl }}
                  style={s.timelineImage}
                  resizeMode="cover"
                />
                <Text style={s.timelineCaption}>{frame.storyCaption}</Text>
              </View>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrapper: { gap: Spacing.md },
  headerCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 6,
  },
  rowGap: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headerTitle: { fontSize: 15, fontWeight: '800', color: Colors.text.primary },
  headerSub: { fontSize: 14, color: Colors.text.secondary, lineHeight: 19 },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(52, 211, 153, 0.12)',
    borderRadius: BorderRadius.sm,
    padding: 8,
    marginTop: 4,
  },
  consentText: { fontSize: 13, color: Colors.accent.emerald, fontWeight: '600', flex: 1 },
  reelCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 2,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  reelHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  reelEyebrow: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  reelImage: { width: '100%', height: 220, borderRadius: BorderRadius.sm, backgroundColor: '#000' },
  reelCaption: { fontSize: 15, fontWeight: '800', color: Colors.text.primary, lineHeight: 21 },
  reelCredit: { fontSize: 13, color: Colors.text.secondary },
  card: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  sectionLabel: { fontSize: 13, fontWeight: '800', color: Colors.text.primary, letterSpacing: 0.5 },
  subLabel: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  storyRow: { gap: 8 },
  storyChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  storyChipActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  storyChipText: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary },
  storyChipTextActive: { color: '#FFFFFF' },
  toggleBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    paddingVertical: 9,
  },
  toggleBtnActive: { backgroundColor: Colors.accent.emerald, borderColor: Colors.accent.emerald },
  reelBtnActive: { backgroundColor: Colors.accent.copper, borderColor: Colors.accent.copper },
  toggleBtnText: { fontSize: 13, fontWeight: '800', color: Colors.text.secondary },
  emptyInboxText: { fontSize: 14, color: Colors.text.muted, fontStyle: 'italic' },
  inboxItem: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: Colors.background.card,
    borderRadius: BorderRadius.sm,
    padding: 8,
    alignItems: 'center',
  },
  inboxThumb: { width: 68, height: 68, borderRadius: BorderRadius.sm, backgroundColor: '#000' },
  inboxName: { fontSize: 15, fontWeight: '800', color: Colors.text.primary },
  inboxPrompt: { fontSize: 13, color: Colors.text.secondary },
  approveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.emerald,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  rejectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.crimson,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: BorderRadius.sm,
  },
  modBtnText: { color: '#FFF', fontSize: 13, fontWeight: '800' },
  approveBtnText: { color: Colors.text.onEmerald, fontSize: 13, fontWeight: '800' },
  guideStep: { fontSize: 14, color: Colors.text.secondary, lineHeight: 20 },
  slotCard: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 8,
  },
  slotTopRow: { flexDirection: 'row', alignItems: 'center' },
  slotBadge: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  slotBadgeText: { fontSize: 12, fontWeight: '800', color: Colors.text.copper },
  slotPrompt: { fontSize: 16, fontWeight: '700', color: Colors.text.primary, lineHeight: 21 },
  snapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingVertical: 9,
  },
  snapBtnText: { color: '#FFF', fontSize: 14, fontWeight: '800' },
  libBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  libBtnText: { color: Colors.text.copper, fontSize: 14, fontWeight: '800' },
  timelineFrame: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.sm,
    padding: 10,
    gap: 8,
  },
  timelineTop: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  timelineNum: { fontSize: 12, fontWeight: '800', color: Colors.text.copper },
  timelineBy: { fontSize: 13, fontWeight: '700', color: Colors.text.secondary, flex: 1 },
  timelineImage: { width: '100%', height: 190, borderRadius: BorderRadius.sm, backgroundColor: '#000' },
  timelineCaption: { fontSize: 15, fontWeight: '700', color: Colors.text.primary, lineHeight: 21 },
  slotCardDone: {
    opacity: 0.8,
    borderColor: Colors.accent.emerald,
  },
  slotPromptDone: {
    color: Colors.text.secondary,
    textDecorationLine: 'line-through',
  },
  doneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginLeft: 'auto',
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  doneBadgeText: { fontSize: 12, fontWeight: '800', color: Colors.accent.emerald },
  doneBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  doneBarText: { fontSize: 14, fontWeight: '700', color: Colors.accent.emerald },
  attendeeTabRow: { flexDirection: 'row', gap: 8 },
  attendeeTabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
  },
  attendeeTabBtnActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  attendeeTabText: { fontSize: 14, fontWeight: '800', color: Colors.text.secondary },
  attendeeTabTextActive: { color: '#FFFFFF' },
  hostCaptureToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
  },
  hostCaptureToggleText: { fontSize: 14, fontWeight: '800', color: Colors.text.copper },
  recapToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(251, 191, 36, 0.14)',
    borderWidth: 1,
    borderColor: '#FBBF24',
    borderRadius: BorderRadius.sm,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  recapToggleText: { fontSize: 14, fontWeight: '800', color: '#FDE68A' },
});
