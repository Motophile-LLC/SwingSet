import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import {
  Check,
  ExternalLink,
  ImagePlus,
  Monitor,
  Palette,
  Plus,
  Share2,
  Trash2,
  Tv,
  Type,
  X,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { LUDIVIC_HOUSE_ADS } from '@/src/data/ludivicHouseAds';
import { getPublicWebUrl } from '@/src/lib/runtimeUrls';
import { supabase } from '@/src/lib/supabase';
import {
  EventTvConfig,
  EventTvFontStyle,
  EventTvScreenMode,
  EventTvThemePreset,
  normalizeEventTvConfig,
} from '@/src/types/tvStudio';

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const len = clean.length;
  let pad = 0;
  if (len >= 2 && clean[len - 1] === '=') pad++;
  if (len >= 2 && clean[len - 2] === '=') pad++;
  const outLen = Math.floor((len * 3) / 4) - pad;
  const bytes = new Uint8Array(Math.max(0, outLen));
  let p = 0;
  for (let i = 0; i < len; i += 4) {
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

const SCREEN_MODES: Array<{ id: EventTvScreenMode; label: string }> = [
  { id: 'auto', label: 'Auto (Follow Game)' },
  { id: 'leaderboard', label: 'Event Leaderboard' },
  { id: 'welcome', label: 'Welcome / Sponsor' },
  { id: 'photos', label: 'Photo Wall' },
];

const THEME_PRESETS: Array<{ id: EventTvThemePreset; label: string; dot: string }> = [
  { id: 'electric', label: 'Electric', dot: '#5A6BFF' },
  { id: 'noir_crimson', label: 'Noir Crimson', dot: '#E11D48' },
  { id: 'gold_gala', label: 'Gold Gala', dot: '#F59E0B' },
  { id: 'emerald_lounge', label: 'Emerald', dot: '#10B981' },
  { id: 'clean_mono', label: 'Monochrome', dot: '#E2E8F0' },
];

const FONT_STYLES: Array<{ id: EventTvFontStyle; label: string }> = [
  { id: 'modern', label: 'Modern Sans' },
  { id: 'editorial', label: 'Editorial Serif' },
  { id: 'display', label: 'Bold Display' },
  { id: 'mono', label: 'Retro Mono' },
];

interface EventTvStudioModalProps {
  visible: boolean;
  eventId: string;
  inviteCode: string;
  currentUserId: string | null;
  initialConfig?: Partial<EventTvConfig> | null;
  isLifestyleEvent?: boolean;
  onConfigSaved?: (cfg: EventTvConfig) => void;
  onBroadcastTvConfig?: (cfg: EventTvConfig) => Promise<void> | void;
  onClose: () => void;
}

export function EventTvStudioModal({
  visible,
  eventId,
  inviteCode,
  currentUserId,
  initialConfig,
  isLifestyleEvent = false,
  onConfigSaved,
  onBroadcastTvConfig,
  onClose,
}: EventTvStudioModalProps) {
  const router = useRouter();
  const [tab, setTab] = useState<'launch' | 'branding' | 'links'>('launch');
  const [draft, setDraft] = useState<EventTvConfig>(() => normalizeEventTvConfig(initialConfig));
  const [saving, setSaving] = useState(false);
  const [uploadingKind, setUploadingKind] = useState<'logo' | 'photo' | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Add social row state
  const [newPlatform, setNewPlatform] = useState('Instagram');
  const [newLabel, setNewLabel] = useState('');
  const [newUrl, setNewUrl] = useState('');

  useEffect(() => {
    if (visible) {
      setDraft(normalizeEventTvConfig(initialConfig));
      setStatusMsg(null);
    }
  }, [visible, initialConfig]);

  const cleanCode = inviteCode.trim().toUpperCase();
  const tvDirectUrl = getPublicWebUrl(`tv/${cleanCode}`);

  const persistConfig = async (nextConfig: EventTvConfig, quietMsg?: string) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const { data, error } = await supabase.rpc('update_event_tv_config', {
        p_event_id: eventId,
        p_tv_config: nextConfig,
      });
      if (error) {
        Alert.alert('Could Not Save TV Settings', error.message);
        return false;
      }
      const saved = normalizeEventTvConfig((data as Partial<EventTvConfig>) || nextConfig);
      setDraft(saved);
      onConfigSaved?.(saved);

      // Push instant update to all connected Big Screen TVs
      if (onBroadcastTvConfig) {
        await onBroadcastTvConfig(saved);
      } else {
        const ch = supabase.channel(`tv_studio:${eventId}`);
        await ch.subscribe();
        await ch.send({
          type: 'broadcast',
          event: 'tv_config_updated',
          payload: { tv_config: saved },
        });
        setTimeout(() => {
          void supabase.removeChannel(ch);
        }, 400);
      }

      setStatusMsg(quietMsg || 'Live TV updated!');
      return true;
    } finally {
      setSaving(false);
    }
  };

  const handleUploadImage = async (kind: 'logo' | 'photo') => {
    if (!currentUserId) {
      Alert.alert('Sign In Required', 'Please sign in before uploading branding assets.');
      return;
    }
    if (kind === 'photo' && draft.sponsor_photos.length >= 6) {
      Alert.alert('Limit Reached', 'You can add up to 6 sponsor/event photos.');
      return;
    }

    setUploadingKind(kind);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert('Permission Needed', 'Allow photo library access to upload your logo or photo.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.75,
        base64: true,
        allowsEditing: kind === 'logo',
      });
      if (result.canceled || !result.assets?.[0]) return;

      const asset = result.assets[0];
      const base64Data =
        asset.base64 ||
        (asset.uri?.startsWith('data:') && asset.uri.includes(';base64,')
          ? asset.uri.split(';base64,')[1]
          : '');
      if (!base64Data) {
        Alert.alert('Upload Failed', 'Could not read image bytes.');
        return;
      }

      const bytes = base64ToUint8Array(base64Data);
      const storagePath = `tv-branding/${currentUserId}/${eventId}_${kind}_${Date.now()}.jpg`;
      const { error: uploadErr } = await supabase.storage
        .from('event-photos')
        .upload(storagePath, bytes, { contentType: 'image/jpeg', upsert: true });

      if (uploadErr) {
        Alert.alert('Storage Upload Failed', uploadErr.message);
        return;
      }

      const { data: pub } = supabase.storage.from('event-photos').getPublicUrl(storagePath);
      const publicUrl = pub?.publicUrl;
      if (!publicUrl) {
        Alert.alert('Upload Error', 'Could not resolve public URL for image.');
        return;
      }

      if (kind === 'logo') {
        setDraft((prev) => ({ ...prev, logo_url: publicUrl }));
        setStatusMsg('Logo uploaded! Tap Save & Push Live to apply.');
      } else {
        setDraft((prev) => ({
          ...prev,
          sponsor_photos: [...prev.sponsor_photos, { url: publicUrl, caption: '' }].slice(0, 6),
        }));
        setStatusMsg('Photo added! Tap Save & Push Live to apply.');
      }
    } finally {
      setUploadingKind(null);
    }
  };

  const handleAddSocialLink = () => {
    const label = newLabel.trim();
    if (!label) {
      Alert.alert('Handle Required', 'Enter a handle or display text (e.g. @ludivicapp).');
      return;
    }
    const rawUrl = newUrl.trim();
    if (rawUrl && !/^https?:\/\//i.test(rawUrl)) {
      Alert.alert('Invalid URL', 'Include https:// before the profile link or leave URL blank.');
      return;
    }
    if (draft.social_links.length >= 6) {
      Alert.alert('Limit Reached', 'You can add up to 6 social links.');
      return;
    }
    setDraft((prev) => ({
      ...prev,
      social_links: [...prev.social_links, { platform: newPlatform, label, url: rawUrl }],
    }));
    setNewLabel('');
    setNewUrl('');
  };

  const handleOpenBrowser = async () => {
    try {
      await Linking.openURL(tvDirectUrl);
    } catch {
      Alert.alert('Big Screen TV', `Open ludivic.com/tv and enter code: ${cleanCode}`);
    }
  };

  const handleShareTv = async () => {
    const msg = `Ludivic Big Screen TV\nOpen: ${tvDirectUrl}\nOr visit ludivic.com/tv and enter room code: ${cleanCode}`;
    try {
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(tvDirectUrl);
        setStatusMsg('TV URL copied to clipboard!');
        return;
      }
      await Share.share({ message: msg, url: tvDirectUrl });
    } catch {
      Alert.alert('Big Screen TV Link', msg);
    }
  };

  const platformChoices = isLifestyleEvent
    ? ['Instagram', 'Website', 'TikTok', 'X', 'SwingSet']
    : ['Instagram', 'Website', 'TikTok', 'X'];

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.backdrop}>
        <View style={s.sheet}>
          {/* Header */}
          <View style={s.head}>
            <View style={s.headLeft}>
              <Monitor size={18} color={Colors.accent.copper} />
              <Text style={s.headTitle}>EVENT TV STUDIO</Text>
            </View>
            <Pressable style={s.closeBtn} onPress={onClose} accessibilityLabel="Close TV Studio">
              <X size={18} color={Colors.text.secondary} />
            </Pressable>
          </View>

          {/* 3-Tab Switcher */}
          <View style={s.tabBar}>
            {(
              [
                { id: 'launch', label: 'Launch & Screen' },
                { id: 'branding', label: 'Logos & Theme' },
                { id: 'links', label: 'Text & Socials' },
              ] as const
            ).map((t) => (
              <Pressable
                key={t.id}
                style={[s.tabBtn, tab === t.id && s.tabBtnActive]}
                onPress={() => setTab(t.id)}
              >
                <Text style={[s.tabText, tab === t.id && s.tabTextActive]}>{t.label}</Text>
              </Pressable>
            ))}
          </View>

          {statusMsg ? (
            <View style={s.statusBanner}>
              <Text style={s.statusText}>{statusMsg}</Text>
            </View>
          ) : null}

          <ScrollView style={s.body} contentContainerStyle={s.bodyContent}>
            {tab === 'launch' ? (
              <View style={s.sectionGap}>
                {/* Room Code Hero */}
                <View style={s.codeBox}>
                  <Text style={s.codeCaption}>OPEN LUDIVIC.COM/TV ON ANY SCREEN</Text>
                  <Text style={s.codeBig}>{cleanCode}</Text>
                  <Text style={s.codeUrl} selectable>
                    {tvDirectUrl}
                  </Text>
                </View>

                <View style={s.btnStack}>
                  <TouchableOpacity style={s.primaryBtn} onPress={() => void handleOpenBrowser()}>
                    <ExternalLink size={16} color="#FFFFFF" />
                    <Text style={s.primaryBtnText}>Open TV Page in Browser</Text>
                  </TouchableOpacity>
                  <View style={s.twoColRow}>
                    <TouchableOpacity style={s.secondaryBtn} onPress={() => void handleShareTv()}>
                      <Share2 size={15} color="#F59E0B" />
                      <Text style={s.secondaryBtnText}>Share / Copy</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={s.secondaryBtn}
                      onPress={() => {
                        onClose();
                        router.push(`/tv/${encodeURIComponent(cleanCode)}` as any);
                      }}
                    >
                      <Tv size={15} color={Colors.text.primary} />
                      <Text style={s.secondaryBtnText}>Use This Device</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Live Main Screen Control */}
                <View style={s.groupCard}>
                  <Text style={s.groupLabel}>MAIN SCREEN DISPLAY MODE</Text>
                  <Text style={s.helperText}>
                    Tap to switch all connected TVs instantly—no TV remote required.
                  </Text>
                  <View style={s.chipGrid}>
                    {SCREEN_MODES.map((m) => {
                      const active = draft.screen_mode === m.id;
                      return (
                        <Pressable
                          key={m.id}
                          style={[s.choiceChip, active && s.choiceChipActive]}
                          onPress={() => {
                            const updated = { ...draft, screen_mode: m.id };
                            setDraft(updated);
                            void persistConfig(updated, `TV switched to ${m.label}`);
                          }}
                        >
                          <Text style={[s.choiceText, active && s.choiceTextActive]}>
                            {m.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={s.tipCard}>
                  <Text style={s.tipTitle}>VIZIO, ROKU &amp; GALAXY S24 ULTRA</Text>
                  <Text style={s.tipCopy}>
                    • Pull down Quick Settings &rarr; tap <Text style={s.bold}>DeX (Wireless)</Text>{' '}
                    &rarr; pick Vizio or Roku &rarr; tap{' '}
                    <Text style={s.bold}>Open TV Page in Browser</Text>. Your phone stays private
                    for Host controls.{'\n'}• Games work 100% Phone-Only even if you never open a TV.
                  </Text>
                </View>
              </View>
            ) : null}

            {tab === 'branding' ? (
              <View style={s.sectionGap}>
                {/* Company / Event Logo */}
                <View style={s.groupCard}>
                  <Text style={s.groupLabel}>COMPANY / HOST LOGO</Text>
                  {draft.logo_url ? (
                    <View style={s.logoRow}>
                      <Image source={{ uri: draft.logo_url }} style={s.logoPreview} />
                      <View style={{ flex: 1, gap: 6 }}>
                        <TouchableOpacity
                          style={s.smallBtn}
                          onPress={() => void handleUploadImage('logo')}
                          disabled={uploadingKind !== null}
                        >
                          <Text style={s.smallBtnText}>Replace Logo</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[s.smallBtn, s.dangerBtn]}
                          onPress={() => setDraft((p) => ({ ...p, logo_url: null }))}
                        >
                          <Trash2 size={13} color="#FCA5A5" />
                          <Text style={[s.smallBtnText, { color: '#FCA5A5' }]}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={s.uploadBtn}
                      onPress={() => void handleUploadImage('logo')}
                      disabled={uploadingKind !== null}
                    >
                      {uploadingKind === 'logo' ? (
                        <ActivityIndicator size="small" color={Colors.accent.copper} />
                      ) : (
                        <>
                          <ImagePlus size={18} color={Colors.accent.copper} />
                          <Text style={s.uploadBtnText}>Upload Logo (PNG / JPG)</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  )}
                </View>

                {/* Sponsor / Slideshow Photos */}
                <View style={s.groupCard}>
                  <View style={s.groupHeadRow}>
                    <Text style={s.groupLabel}>
                      EVENT / SPONSOR PHOTOS ({draft.sponsor_photos.length}/6)
                    </Text>
                    <TouchableOpacity
                      style={s.addMiniBtn}
                      onPress={() => void handleUploadImage('photo')}
                      disabled={uploadingKind !== null || draft.sponsor_photos.length >= 6}
                    >
                      {uploadingKind === 'photo' ? (
                        <ActivityIndicator size="small" color="#FFF" />
                      ) : (
                        <>
                          <Plus size={14} color="#FFF" />
                          <Text style={s.addMiniText}>Add Photo</Text>
                        </>
                      )}
                    </TouchableOpacity>
                  </View>

                  {draft.sponsor_photos.map((photo, idx) => (
                    <View key={`${photo.url}-${idx}`} style={s.photoItemRow}>
                      <Image source={{ uri: photo.url }} style={s.photoThumb} />
                      <TextInput
                        style={[s.input, { flex: 1 }]}
                        value={photo.caption || ''}
                        onChangeText={(txt) =>
                          setDraft((prev) => ({
                            ...prev,
                            sponsor_photos: prev.sponsor_photos.map((p, i) =>
                              i === idx ? { ...p, caption: txt } : p
                            ),
                          }))
                        }
                        placeholder="Optional caption or sponsor name..."
                        placeholderTextColor={Colors.text.muted}
                        maxLength={100}
                      />
                      <Pressable
                        style={s.iconRemoveBtn}
                        onPress={() =>
                          setDraft((prev) => ({
                            ...prev,
                            sponsor_photos: prev.sponsor_photos.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={16} color="#FCA5A5" />
                      </Pressable>
                    </View>
                  ))}
                </View>

                {/* Included Ludivic House Promo Slides */}
                <View style={s.groupCard}>
                  <View style={s.groupHeadRow}>
                    <Text style={s.groupLabel}>INCLUDED LUDIVIC PROMO PACK (3 ADS)</Text>
                    <View style={s.includedBadge}>
                      <Text style={s.includedBadgeText}>ALWAYS INCLUDED</Text>
                    </View>
                  </View>
                  <Text style={s.helperText}>
                    Automatically rotates with your sponsor &amp; event photos whenever games are idle or between rounds. Upload your own sponsor photos above to mix them together.
                  </Text>
                  {LUDIVIC_HOUSE_ADS.map((ad, idx) => (
                    <View key={ad.id} style={s.houseAdPreviewRow}>
                      <Text style={s.houseAdPreviewNum}>{idx + 1}</Text>
                      <View style={{ flex: 1 }}>
                        <Text style={s.houseAdPreviewTitle}>
                          {ad.headline} {ad.accentLine}
                        </Text>
                        <Text style={s.houseAdPreviewSub} numberOfLines={2}>
                          {ad.body}
                        </Text>
                      </View>
                    </View>
                  ))}
                </View>

                {/* Color Theme */}
                <View style={s.groupCard}>
                  <View style={s.groupHeadRow}>
                    <Palette size={14} color="#F59E0B" />
                    <Text style={s.groupLabel}>TV COLOR THEME</Text>
                  </View>
                  <View style={s.chipGrid}>
                    {THEME_PRESETS.map((tp) => {
                      const active = draft.theme_preset === tp.id;
                      return (
                        <Pressable
                          key={tp.id}
                          style={[s.choiceChip, active && s.choiceChipActive]}
                          onPress={() => setDraft((p) => ({ ...p, theme_preset: tp.id }))}
                        >
                          <View style={[s.themeDot, { backgroundColor: tp.dot }]} />
                          <Text style={[s.choiceText, active && s.choiceTextActive]}>
                            {tp.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {/* Font Style */}
                <View style={s.groupCard}>
                  <View style={s.groupHeadRow}>
                    <Type size={14} color="#F59E0B" />
                    <Text style={s.groupLabel}>TYPOGRAPHY STYLE</Text>
                  </View>
                  <View style={s.chipGrid}>
                    {FONT_STYLES.map((fs) => {
                      const active = draft.font_style === fs.id;
                      return (
                        <Pressable
                          key={fs.id}
                          style={[s.choiceChip, active && s.choiceChipActive]}
                          onPress={() => setDraft((p) => ({ ...p, font_style: fs.id }))}
                        >
                          <Text style={[s.choiceText, active && s.choiceTextActive]}>
                            {fs.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : null}

            {tab === 'links' ? (
              <View style={s.sectionGap}>
                {/* Custom Copy */}
                <View style={s.groupCard}>
                  <Text style={s.groupLabel}>WELCOME TEXT &amp; SCROLLING TICKER</Text>
                  <TextInput
                    style={s.input}
                    value={draft.headline}
                    onChangeText={(headline) => setDraft((p) => ({ ...p, headline }))}
                    placeholder="Headline (defaults to Event Title)"
                    placeholderTextColor={Colors.text.muted}
                    maxLength={120}
                  />
                  <TextInput
                    style={s.input}
                    value={draft.subtitle}
                    onChangeText={(subtitle) => setDraft((p) => ({ ...p, subtitle }))}
                    placeholder="Subtitle / Tagline (e.g. Drink Specials & VIP Doors Open)"
                    placeholderTextColor={Colors.text.muted}
                    maxLength={200}
                  />
                  <TextInput
                    style={s.input}
                    value={draft.ticker_text}
                    onChangeText={(ticker_text) => setDraft((p) => ({ ...p, ticker_text }))}
                    placeholder="Bottom ticker marquee (e.g. Tag @yourbrand • Next round at 9PM!)"
                    placeholderTextColor={Colors.text.muted}
                    maxLength={280}
                  />
                </View>

                {/* Social Profile Links */}
                <View style={s.groupCard}>
                  <Text style={s.groupLabel}>
                    SOCIAL PROFILES &amp; LINKS ({draft.social_links.length}/6)
                  </Text>
                  <View style={s.chipGrid}>
                    {platformChoices.map((plat) => (
                      <Pressable
                        key={plat}
                        style={[s.choiceChip, newPlatform === plat && s.choiceChipActive]}
                        onPress={() => setNewPlatform(plat)}
                      >
                        <Text
                          style={[s.choiceText, newPlatform === plat && s.choiceTextActive]}
                        >
                          {plat}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  <TextInput
                    style={s.input}
                    value={newLabel}
                    onChangeText={setNewLabel}
                    placeholder="Display handle or label (e.g. @ludivicclub)"
                    placeholderTextColor={Colors.text.muted}
                    maxLength={80}
                  />
                  <View style={s.twoColRow}>
                    <TextInput
                      style={[s.input, { flex: 1 }]}
                      value={newUrl}
                      onChangeText={setNewUrl}
                      placeholder="https://... (optional QR URL)"
                      placeholderTextColor={Colors.text.muted}
                      autoCapitalize="none"
                      keyboardType="url"
                    />
                    <TouchableOpacity style={s.addMiniBtn} onPress={handleAddSocialLink}>
                      <Plus size={15} color="#FFF" />
                      <Text style={s.addMiniText}>Add</Text>
                    </TouchableOpacity>
                  </View>

                  {draft.social_links.map((link, idx) => (
                    <View key={`${link.platform}-${link.label}-${idx}`} style={s.socialRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={s.socialPlat}>{link.platform.toUpperCase()}</Text>
                        <Text style={s.socialLabel}>{link.label}</Text>
                        {link.url ? <Text style={s.socialUrl}>{link.url}</Text> : null}
                      </View>
                      <Pressable
                        style={s.iconRemoveBtn}
                        onPress={() =>
                          setDraft((p) => ({
                            ...p,
                            social_links: p.social_links.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        <Trash2 size={15} color="#FCA5A5" />
                      </Pressable>
                    </View>
                  ))}
                </View>

                {/* TV Overlays */}
                <View style={s.groupCard}>
                  <Text style={s.groupLabel}>TV OVERLAYS</Text>
                  {(
                    [
                      ['show_join_qr', 'Show Join QR Corner'],
                      ['show_leaderboard', 'Show Event Leaderboard'],
                      ['show_ticker', 'Show Scrolling Ticker'],
                      ['show_socials', 'Show Social Profile Footer'],
                    ] as const
                  ).map(([key, label]) => (
                    <View key={key} style={s.toggleRow}>
                      <Text style={s.toggleLabel}>{label}</Text>
                      <Switch
                        value={draft[key]}
                        onValueChange={(v) => setDraft((p) => ({ ...p, [key]: v }))}
                        trackColor={{
                          false: Colors.border.steelGray,
                          true: Colors.accent.copper,
                        }}
                        thumbColor="#FFFFFF"
                      />
                    </View>
                  ))}
                </View>
              </View>
            ) : null}
          </ScrollView>

          {/* Persistent Footer Save Button */}
          <View style={s.footer}>
            <TouchableOpacity
              style={[s.saveBtn, saving && { opacity: 0.6 }]}
              disabled={saving}
              onPress={() => void persistConfig(draft)}
            >
              {saving ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Check size={17} color="#FFFFFF" />
                  <Text style={s.saveBtnText}>Save &amp; Push Live to TV</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5, 5, 10, 0.85)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.background.card,
    borderTopLeftRadius: BorderRadius.lg,
    borderTopRightRadius: BorderRadius.lg,
    borderTopWidth: 1,
    borderColor: Colors.border.steelGray,
    maxHeight: '92%',
    minHeight: '68%',
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border.steelGray,
  },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  headTitle: { color: Colors.text.primary, fontSize: 16, fontWeight: '900', letterSpacing: 0.8 },
  closeBtn: {
    padding: 6,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.inputBg,
  },
  tabBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.xs,
  },
  tabBtn: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 9,
    borderRadius: BorderRadius.sm,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  tabBtnActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  tabText: { color: Colors.text.secondary, fontSize: 12, fontWeight: '800' },
  tabTextActive: { color: '#FFFFFF' },
  statusBanner: {
    marginHorizontal: Spacing.md,
    marginTop: 4,
    padding: 8,
    borderRadius: BorderRadius.sm,
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    alignItems: 'center',
  },
  statusText: { color: '#A7F3D0', fontSize: 12, fontWeight: '800' },
  body: { flex: 1 },
  bodyContent: { padding: Spacing.md, paddingBottom: 28 },
  sectionGap: { gap: Spacing.md },
  codeBox: {
    backgroundColor: Colors.background.black,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    alignItems: 'center',
    gap: 4,
  },
  codeCaption: { color: Colors.text.secondary, fontSize: 11, fontWeight: '800', letterSpacing: 0.9 },
  codeBig: { color: '#FFFFFF', fontSize: 30, fontWeight: '900', letterSpacing: 6 },
  codeUrl: { color: '#F59E0B', fontSize: 12, fontWeight: '700' },
  btnStack: { gap: 8 },
  twoColRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
  },
  primaryBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingVertical: 11,
  },
  secondaryBtnText: { color: Colors.text.primary, fontSize: 13, fontWeight: '800' },
  groupCard: {
    backgroundColor: Colors.background.black,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  groupHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  groupLabel: { color: '#F59E0B', fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  helperText: { color: Colors.text.secondary, fontSize: 12 },
  chipGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  choiceChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  choiceText: { color: Colors.text.secondary, fontSize: 12, fontWeight: '800' },
  choiceTextActive: { color: '#FFFFFF' },
  themeDot: { width: 10, height: 10, borderRadius: 5 },
  tipCard: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 4,
  },
  tipTitle: { color: '#F59E0B', fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  tipCopy: { color: Colors.text.secondary, fontSize: 12, lineHeight: 18 },
  bold: { color: Colors.text.primary, fontWeight: '800' },
  uploadBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: Colors.accent.copper,
    backgroundColor: Colors.background.inputBg,
  },
  uploadBtnText: { color: Colors.text.primary, fontSize: 14, fontWeight: '800' },
  logoRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoPreview: {
    width: 72,
    height: 72,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.inputBg,
  },
  smallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    paddingVertical: 8,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  smallBtnText: { color: Colors.text.primary, fontSize: 12, fontWeight: '800' },
  dangerBtn: { borderColor: 'rgba(225, 29, 72, 0.45)' },
  addMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addMiniText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  photoItemRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  photoThumb: { width: 48, height: 48, borderRadius: BorderRadius.sm },
  iconRemoveBtn: { padding: 8 },
  includedBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.16)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  includedBadgeText: { color: '#6EE7B7', fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  houseAdPreviewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  houseAdPreviewNum: {
    width: 24,
    height: 24,
    borderRadius: 12,
    textAlign: 'center',
    textAlignVertical: 'center',
    lineHeight: 24,
    backgroundColor: 'rgba(90, 107, 255, 0.22)',
    color: '#A5B4FC',
    fontSize: 12,
    fontWeight: '900',
  },
  houseAdPreviewTitle: { color: Colors.text.primary, fontSize: 13, fontWeight: '800' },
  houseAdPreviewSub: { color: Colors.text.muted, fontSize: 11, marginTop: 2 },
  input: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    color: Colors.text.primary,
    paddingHorizontal: 10,
    paddingVertical: 9,
    fontSize: 13,
  },
  socialRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  socialPlat: { color: '#F59E0B', fontSize: 10, fontWeight: '900', letterSpacing: 0.7 },
  socialLabel: { color: Colors.text.primary, fontSize: 13, fontWeight: '800' },
  socialUrl: { color: Colors.text.muted, fontSize: 11 },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  toggleLabel: { color: Colors.text.primary, fontSize: 13, fontWeight: '700' },
  footer: {
    padding: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: Colors.border.steelGray,
    backgroundColor: Colors.background.card,
  },
  saveBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#10B981',
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
  },
  saveBtnText: { color: '#FFFFFF', fontSize: 15, fontWeight: '900' },
});
