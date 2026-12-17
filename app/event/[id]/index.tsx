import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, AppState, BackHandler, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import { useLocalSearchParams, useNavigation, useRouter } from 'expo-router';
import {
  AlertTriangle,
  Atom,
  Briefcase,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Coffee,
  Compass,
  Cpu,
  Disc,
  Dna,
  Droplet,
  Flame,
  FlaskConical,
  HeartPulse,
  HelpCircle,
  Key,
  Lock,
  Mic,
  Monitor,
  Music,
  Pause,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Sliders,
  Sparkles,
  Speaker,
  Sun,
  Trash2,
  Trophy,
  Type,
  UserCheck,
  Users,
  Wine,
  X,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import { useUser } from '@/context/UserContext';
import { EventInvitationsCard } from '@/src/components/EventInvitationsCard';
import { EventTvStudioModal } from '@/src/components/EventTvStudioModal';
import { HostIntroBox } from '@/src/components/HostIntroBox';
import { HostLiveDashboard } from '@/src/components/HostLiveDashboard';
import {
  HostRecapHighlight,
  HostRoundRecapCard,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { PhotoMadLibModule } from '@/src/components/PhotoMadLibModule';
import { QrCodeSvg } from '@/src/components/QrCodeSvg';
import { TapsTonightDrawer } from '@/src/components/TapsTonightDrawer';
import { TriviaModule } from '@/src/components/TriviaModule';
import { PartyModeModule } from '@/src/components/games/PartyModeModule';
import { MurderMysteryModule } from '@/src/components/games/MurderMysteryModule';
import { WordGameModule } from '@/src/components/games/WordGameModule';
import { GAME_SKINS } from '@/src/config/gameSkins';
import { CatalystGameEngine, SocialRoundSummary } from '@/src/engine/catalystGameEngine';
import { useBumpDetector } from '@/src/hooks/useBumpDetector';
import { getEventInviteUrl } from '@/src/lib/inviteLinks';
import { getEventDoorPinQrValue, getEventInviteQrValue } from '@/src/lib/qrPayloads';
import { supabase } from '@/src/lib/supabase';
import { ContactExchangeService } from '@/src/services/contactExchangeService';
import {
  BlockState,
  EventAttendee,
  GameSkinId,
  LiveRoundBroadcast,
  RoomMode,
  TimelineBlock,
} from '@/src/types/swingset';
import { EventTvConfig, TvRoundRecapPayload } from '@/src/types/tvStudio';

const SKIN_LIST: GameSkinId[] = [
  'fuse_spark',
  'outbreak',
  'drop_beat',
  'secret_agent',
  'cocktail_mixer',
];

const ARRIVAL_MISSIONS = [
  'Introduce yourself to someone new near the bar and learn their favorite drink.',
  'Find another couple or guest visiting from a different neighborhood.',
  'Compliment someone on their outfit and trade first names.',
];

function buildSocialRecap(
  summary: SocialRoundSummary,
  attendeesList: EventAttendee[]
): HostRoundRecapData {
  const skin = GAME_SKINS[summary.skinId];
  const nameMap = new Map(attendeesList.map((a) => [a.id, a.display_name]));
  const getName = (id: string) => nameMap.get(id) || 'A guest';
  const highlights: HostRecapHighlight[] = [];

  const topTappers = Object.entries(summary.tapCountsByAttendee).sort((a, b) => b[1] - a[1]);
  if (topTappers.length > 0) {
    const [topId, count] = topTappers[0];
    highlights.push({
      label: 'Social Butterfly (Most Taps)',
      headline: `${getName(topId)} — ${count} tap${count === 1 ? '' : 's'}`,
      detail: `${summary.totalTaps} total verified tap${summary.totalTaps === 1 ? '' : 's'} across the room`,
      accent: 'gold',
    });
  } else {
    highlights.push({
      label: 'Room Activity',
      headline: `${summary.totalTaps} manual taps recorded`,
      detail: 'Unpaired guests were auto-matched for Mingle prompts.',
      accent: 'copper',
    });
  }

  if (summary.firstMatch) {
    highlights.push({
      label: 'Fastest Connection',
      headline: `${getName(summary.firstMatch.idA)} & ${getName(summary.firstMatch.idB)} paired in ${summary.firstMatch.elapsedSec}s!`,
      accent: 'emerald',
    });
  }

  if (summary.catalystPassCount > 0 || summary.finalCatalystIds.length > 0) {
    const holderNames = summary.finalCatalystIds.map(getName).join(', ');
    highlights.push({
      label: `${skin?.catalystRole.label || 'Catalyst'} Chaos`,
      headline: `Passed ${summary.catalystPassCount} time${summary.catalystPassCount === 1 ? '' : 's'}`,
      detail: holderNames ? `Final holder${summary.finalCatalystIds.length > 1 ? 's' : ''}: ${holderNames}` : undefined,
      accent: 'crimson',
    });
  }

  highlights.push({
    label: 'Pairs & Connections',
    headline: `${summary.totalPairs} pair${summary.totalPairs === 1 ? '' : 's'} locked in`,
    detail: 'All new connections are saved in Taps Tonight & Black Book.',
    accent: 'copper',
  });

  const micOpener =
    topTappers.length > 0
      ? `"${skin?.name || 'Social Round'} wrap-up! Shout out to ${getName(topTappers[0][0])} for leading the room with ${topTappers[0][1]} verified taps!"`
      : `"${skin?.name || 'Social Round'} is wrapped — check your phones to see who you matched with!"`;

  return {
    gameTitle: skin?.name || 'Social Icebreaker',
    roundLabel: 'Round Complete',
    micOpener,
    highlights,
  };
}

function renderGameTokenIcon(iconName: string, size: number, color: string) {
  switch (iconName) {
    case 'flame': return <Flame size={size} color={color} />;
    case 'droplet': return <Droplet size={size} color={color} />;
    case 'zap': return <Zap size={size} color={color} />;
    case 'shield': return <Shield size={size} color={color} />;
    case 'cpu': return <Cpu size={size} color={color} />;
    case 'biohazard': return <AlertTriangle size={size} color={color} />;
    case 'dna': return <Dna size={size} color={color} />;
    case 'flask-conical': return <FlaskConical size={size} color={color} />;
    case 'atom': return <Atom size={size} color={color} />;
    case 'heart-pulse': return <HeartPulse size={size} color={color} />;
    case 'mic': return <Mic size={size} color={color} />;
    case 'speaker': return <Speaker size={size} color={color} />;
    case 'disc': return <Disc size={size} color={color} />;
    case 'sliders': return <Sliders size={size} color={color} />;
    case 'music': return <Music size={size} color={color} />;
    case 'briefcase': return <Briefcase size={size} color={color} />;
    case 'key': return <Key size={size} color={color} />;
    case 'lock': return <Lock size={size} color={color} />;
    case 'compass': return <Compass size={size} color={color} />;
    case 'radio': return <Radio size={size} color={color} />;
    case 'wine': return <Wine size={size} color={color} />;
    case 'glass-water': return <Wine size={size} color={color} />;
    case 'sun': return <Sun size={size} color={color} />;
    case 'citrus': return <Sun size={size} color={color} />;
    case 'coffee': return <Coffee size={size} color={color} />;
    case 'users': return <Users size={size} color={color} />;
    default: return <Sparkles size={size} color={color} />;
  }
}

export default function EventDetailRoomScreen() {
  const router = useRouter();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ id: string }>();
  const eventId = params.id;
  const { profile } = useUser();
  const exchangeService = React.useMemo(() => new ContactExchangeService(supabase), []);

  const [loading, setLoading] = useState(true);
  const [eventData, setEventData] = useState<any>(null);
  const [blocks, setBlocks] = useState<TimelineBlock[]>([]);
  const [attendees, setAttendees] = useState<EventAttendee[]>([]);
  const [isHost, setIsHost] = useState(false);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [liveRound, setLiveRound] = useState<LiveRoundBroadcast | null>(null);
  const [engine, setEngine] = useState<CatalystGameEngine | null>(null);

  // Host game-builder & participation state
  const [selectedSkin, setSelectedSkin] = useState<GameSkinId>('fuse_spark');
  const [addingBlock, setAddingBlock] = useState(false);
  const [hostJoinsGame, setHostJoinsGame] = useState<boolean>(true);
  const hostCheckinInFlightRef = React.useRef(false);
  const hostCheckinAttemptedRef = React.useRef(false);

  // Attendee tap & mission state
  const [tapCodeInput, setTapCodeInput] = useState('');
  const [tapStatus, setTapStatus] = useState('');
  const [tapStatusTone, setTapStatusTone] = useState<'info' | 'success' | 'warning'>('info');
  const [showTapCodeFallback, setShowTapCodeFallback] = useState(false);
  const [bumpPulseActive, setBumpPulseActive] = useState(false);
  const [completedMissions, setCompletedMissions] = useState<number[]>([]);
  const [tapsDrawerOpen, setTapsDrawerOpen] = useState(false);
  const [roomMode, setRoomMode] = useState<RoomMode>('social');
  const [isTriviaRoundActive, setIsTriviaRoundActive] = useState(false);
  const [isWordGameRoundActive, setIsWordGameRoundActive] = useState(false);
  const [isPartyRoundActive, setIsPartyRoundActive] = useState(false);
  const [isMysteryRoundActive, setIsMysteryRoundActive] = useState(false);
  const [isPhotoReelActive, setIsPhotoReelActive] = useState(false);
  const [isCanvasScrollLocked, setIsCanvasScrollLocked] = useState(false);
  const [lockBannerVisible, setLockBannerVisible] = useState(false);
  const [shareModalVisible, setShareModalVisible] = useState(false);
  const [tvStudioOpen, setTvStudioOpen] = useState(false);
  const [enlargedQr, setEnlargedQr] = useState<{
    title: string;
    codeLabel: string;
    codeValue: string;
    qrValue: string;
  } | null>(null);
  const [lastSocialRecap, setLastSocialRecap] = useState<HostRoundRecapData | null>(null);
  const [showGuestHowToPlay, setShowGuestHowToPlay] = useState(false);
  const [socialNowMs, setSocialNowMs] = useState(() => Date.now());
  const [resyncNonce, setResyncNonce] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const attendeesRef = React.useRef<EventAttendee[]>([]);
  attendeesRef.current = attendees;
  const modeChannelRef = React.useRef<any>(null);
  const tvStudioChannelRef = React.useRef<any>(null);
  const latestTvRecapRef = React.useRef<TvRoundRecapPayload | null>(null);
  const lastSocialRecapRef = React.useRef<HostRoundRecapData | null>(null);
  const engineRef = React.useRef<CatalystGameEngine | null>(null);
  const hostScrollRef = React.useRef<any>(null);
  const guestScrollRef = React.useRef<any>(null);
  const lockBannerTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const attendeeRefreshTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const socialClockOffsetRef = React.useRef(0);
  const resyncInFlightRef = React.useRef(false);
  const appStateRef = React.useRef<string>(AppState.currentState || 'active');
  const allowExitRef = React.useRef(false);
  const bumpPulseTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const catalystHapticTimerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastHandledTapIdRef = React.useRef<string | null>(null);

  const isLifestyleEvent = Boolean(
    eventData?.is_lifestyle || eventData?.category === 'Lifestyle'
  );
  const canUseConnections = Boolean(isLifestyleEvent && profile.swingsetOptedIn);
  const hostDisplayName =
    profile.identity.displayName?.trim() ||
    profile.identity.ssoFullName?.trim() ||
    'Host';

  const isSocialRoundActive =
    roomMode === 'social' &&
    (Boolean(liveRound) || blocks.some((b) => b.state === 'active'));
  const isLockedInGame =
    (roomMode === 'trivia' && isTriviaRoundActive) ||
    (roomMode === 'word_games' && isWordGameRoundActive) ||
    (roomMode === 'party' && isPartyRoundActive) ||
    (roomMode === 'murder_mystery' && isMysteryRoundActive) ||
    (roomMode === 'photos' && isPhotoReelActive) ||
    isSocialRoundActive;

  const showLockFeedback = React.useCallback(() => {
    setLockBannerVisible(true);
    if (lockBannerTimerRef.current) {
      clearTimeout(lockBannerTimerRef.current);
    }
    lockBannerTimerRef.current = setTimeout(() => {
      setLockBannerVisible(false);
    }, 2500);
  }, []);

  useEffect(() => {
    if (!liveRound) return;
    const matchingBlock = blocks.find((b) => b.id === liveRound.block_id);
    if (matchingBlock && matchingBlock.state !== 'active') {
      setLiveRound(null);
    }
  }, [blocks, liveRound]);

  useEffect(() => {
    if (!isLockedInGame) {
      setLockBannerVisible(false);
    }
  }, [isLockedInGame]);

  useEffect(() => {
    if (roomMode !== 'party') {
      setIsCanvasScrollLocked(false);
    }
  }, [roomMode]);

  useEffect(() => {
    return () => {
      if (lockBannerTimerRef.current) {
        clearTimeout(lockBannerTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    navigation.setOptions({
      gestureEnabled: !isLockedInGame,
      headerBackVisible: !isLockedInGame,
      headerLeft: isLockedInGame ? () => null : undefined,
    });
  }, [navigation, isLockedInGame]);

  useEffect(() => {
    const unsubscribe = navigation.addListener('beforeRemove' as any, (e: any) => {
      if (!isLockedInGame || allowExitRef.current) {
        return;
      }
      e.preventDefault();
      showLockFeedback();
    });
    return unsubscribe;
  }, [navigation, isLockedInGame, showLockFeedback]);

  useEffect(() => {
    if (Platform.OS === 'web' || !isLockedInGame) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      showLockFeedback();
      return true;
    });
    return () => sub.remove();
  }, [isLockedInGame, showLockFeedback]);

  useEffect(() => {
    const keepScreenAwake = isHost || isLockedInGame;
    if (keepScreenAwake) {
      activateKeepAwakeAsync('ludivic-event-room').catch(() => {});
    } else {
      deactivateKeepAwake('ludivic-event-room').catch(() => {});
    }
    return () => {
      deactivateKeepAwake('ludivic-event-room').catch(() => {});
    };
  }, [isHost, isLockedInGame]);

  const publishTvRecap = React.useCallback(
    (mode: RoomMode, recap: HostRoundRecapData | null) => {
      if (!isHost) return;
      const payload: TvRoundRecapPayload = {
        mode,
        recap,
        sentAtMs: Date.now(),
      };
      latestTvRecapRef.current = recap ? payload : null;
      tvStudioChannelRef.current?.send({
        type: 'broadcast',
        event: 'round_recap',
        payload,
      });
    },
    [isHost]
  );

  const updateSocialRecap = React.useCallback(
    (recap: HostRoundRecapData | null) => {
      lastSocialRecapRef.current = recap;
      setLastSocialRecap(recap);
      if (!isHost) return;
      modeChannelRef.current?.send({
        type: 'broadcast',
        event: 'social_recap',
        payload: { recap },
      });
      publishTvRecap('social', recap);
    },
    [isHost, publishTvRecap]
  );

  useEffect(() => {
    if (!isHost || !eventId) return;

    const ch = supabase
      .channel(`tv_studio:${eventId}`, {
        config: { broadcast: { self: false } },
      })
      .on('broadcast', { event: 'tv_recap_request_sync' }, () => {
        if (latestTvRecapRef.current) {
          ch.send({
            type: 'broadcast',
            event: 'round_recap',
            payload: latestTvRecapRef.current,
          });
        }
      })
      .subscribe();

    tvStudioChannelRef.current = ch;
    return () => {
      void supabase.removeChannel(ch);
      if (tvStudioChannelRef.current === ch) {
        tvStudioChannelRef.current = null;
      }
    };
  }, [eventId, isHost]);

  const handleResyncRoom = React.useCallback(async () => {
    if (!eventId || !currentUserId || resyncInFlightRef.current) return;
    resyncInFlightRef.current = true;
    setSyncing(true);
    try {
      const [evRes, blksRes, attsRes] = await Promise.all([
        supabase
          .from('events')
          .select('active_mode')
          .eq('id', eventId)
          .maybeSingle(),
        supabase
          .from('timeline_blocks')
          .select('*')
          .eq('event_id', eventId)
          .order('sort_order', { ascending: true }),
        supabase
          .from('event_attendees')
          .select('*')
          .eq('event_id', eventId)
          .eq('is_removed', false),
      ]);

      const nextMode = evRes.data?.active_mode;
      if (
        nextMode === 'social' ||
        nextMode === 'trivia' ||
        nextMode === 'photos' ||
        nextMode === 'word_games' ||
        nextMode === 'party' ||
        nextMode === 'murder_mystery'
      ) {
        setRoomMode(nextMode);
      }
      if (blksRes.data) {
        setBlocks(blksRes.data);
      }
      if (attsRes.data) {
        setAttendees(attsRes.data);
        if (!isHost && !attsRes.data.some((a: any) => a.user_id === currentUserId)) {
          allowExitRef.current = true;
          router.replace('/(tabs)' as any);
          return;
        }
      }
      engineRef.current?.requestSync();
      if (!isHost && modeChannelRef.current) {
        modeChannelRef.current.send({
          type: 'broadcast',
          event: 'social_recap_request_sync',
          payload: { requesterId: currentUserId },
        });
      }
      setResyncNonce((n) => n + 1);
    } catch {
      // Non-blocking resync
    } finally {
      resyncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [currentUserId, eventId, isHost, router]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (nextState) => {
      const prevState = appStateRef.current;
      appStateRef.current = nextState;
      if (
        (prevState === 'background' || prevState === 'inactive') &&
        nextState === 'active'
      ) {
        void handleResyncRoom();
      }
    });
    return () => sub.remove();
  }, [handleResyncRoom]);

  useEffect(() => {
    if ((isHost && !hostJoinsGame) || roomMode !== 'social' || !liveRound || liveRound.is_paused) {
      return;
    }
    const offset = isHost ? 0 : socialClockOffsetRef.current;
    setSocialNowMs(Date.now() + offset);
    const timer = setInterval(() => {
      setSocialNowMs(Date.now() + (isHost ? 0 : socialClockOffsetRef.current));
    }, 1000);
    return () => clearInterval(timer);
  }, [hostJoinsGame, isHost, roomMode, liveRound]);

  useEffect(() => {
    setTapStatus('');
    setTapStatusTone('info');
    setTapCodeInput('');
    setShowTapCodeFallback(false);
    setBumpPulseActive(false);
    lastHandledTapIdRef.current = null;
  }, [liveRound?.block_id, liveRound?.phase]);

  useEffect(() => {
    return () => {
      if (bumpPulseTimerRef.current) {
        clearTimeout(bumpPulseTimerRef.current);
        bumpPulseTimerRef.current = null;
      }
      if (catalystHapticTimerRef.current) {
        clearTimeout(catalystHapticTimerRef.current);
        catalystHapticTimerRef.current = null;
      }
    };
  }, []);

  const ensureHostAttendee = React.useCallback(async (): Promise<EventAttendee[]> => {
    if (!eventId || !currentUserId || !eventData) {
      return attendeesRef.current;
    }
    if (attendeesRef.current.some((a) => a.user_id === currentUserId && !a.is_removed)) {
      return attendeesRef.current;
    }
    if (hostCheckinInFlightRef.current) {
      return attendeesRef.current;
    }
    hostCheckinInFlightRef.current = true;
    try {
      const { error } = await supabase.rpc('checkin_to_event', {
        p_event_id: eventId,
        p_door_pin: String(eventData.checkin_pin_6 || ''),
        p_display_name: hostDisplayName,
        p_bucket_type: profile.identity.whoYouAre || 'single',
        p_gender: profile.identity.gender || 'man',
        p_interested_in: profile.identity.interestedIn?.length
          ? profile.identity.interestedIn
          : ['everyone'],
        p_invite_code: eventData.invite_code || null,
      });
      if (error) {
        return attendeesRef.current;
      }
      const { data: freshAtts } = await supabase
        .from('event_attendees')
        .select('*')
        .eq('event_id', eventId)
        .eq('is_removed', false);
      if (freshAtts) {
        attendeesRef.current = freshAtts;
        setAttendees(freshAtts);
        return freshAtts;
      }
      return attendeesRef.current;
    } catch {
      return attendeesRef.current;
    } finally {
      hostCheckinInFlightRef.current = false;
    }
  }, [
    currentUserId,
    eventData,
    eventId,
    hostDisplayName,
    profile.identity.gender,
    profile.identity.interestedIn,
    profile.identity.whoYouAre,
  ]);

  useEffect(() => {
    hostCheckinAttemptedRef.current = false;
  }, [eventId, hostJoinsGame]);

  useEffect(() => {
    if (
      isHost &&
      !loading &&
      roomMode === 'social' &&
      hostJoinsGame &&
      eventData &&
      currentUserId &&
      !attendees.some((a) => a.user_id === currentUserId && !a.is_removed) &&
      !hostCheckinAttemptedRef.current
    ) {
      hostCheckinAttemptedRef.current = true;
      void ensureHostAttendee();
    }
  }, [attendees, currentUserId, ensureHostAttendee, eventData, hostJoinsGame, isHost, loading, roomMode]);

  const handleToggleHostJoinsGame = React.useCallback(
    (next: boolean) => {
      if (isLockedInGame) return;
      setHostJoinsGame(next);
    },
    [isLockedInGame]
  );

  useEffect(() => {
    let cancelled = false;
    let eng: CatalystGameEngine | null = null;
    let dbChannel: any = null;

    const loadEventRoom = async () => {
      setLoading(true);
      const { data: sessionData } = await supabase.auth.getSession();
      if (cancelled) return;
      const uid = sessionData.session?.user?.id || null;
      if (!uid) {
        setLoading(false);
        allowExitRef.current = true;
        router.replace('/(auth)/login' as any);
        return;
      }
      setCurrentUserId(uid);

      if (!eventId) {
        setLoading(false);
        return;
      }

      const { data: ev } = await supabase
        .from('events')
        .select('*')
        .eq('id', eventId)
        .single();

      if (cancelled) return;
      if (!ev) {
        setLoading(false);
        return;
      }
      setEventData(ev);
      if (
        ev.active_mode === 'social' ||
        ev.active_mode === 'trivia' ||
        ev.active_mode === 'photos' ||
        ev.active_mode === 'word_games' ||
        ev.active_mode === 'party' ||
        ev.active_mode === 'murder_mystery'
      ) {
        setRoomMode(ev.active_mode);
      } else if (ev.category === 'Trivia Night') {
        setRoomMode('trivia');
      } else if (ev.category === 'Murder Mystery') {
        setRoomMode('murder_mystery');
      }

      let hostFlag = ev.owner_id === uid;
      if (!hostFlag) {
        try {
          const { data: coHost } = await supabase
            .from('event_hosts')
            .select('id')
            .eq('event_id', eventId)
            .eq('user_id', uid)
            .maybeSingle();
          if (coHost?.id) hostFlag = true;
        } catch {
          // Ignore if co-host check unavailable
        }
      }
      if (cancelled) return;
      setIsHost(hostFlag);

      const { data: blks } = await supabase
        .from('timeline_blocks')
        .select('*')
        .eq('event_id', eventId)
        .order('sort_order', { ascending: true });
      if (cancelled) return;
      setBlocks(blks || []);

      const { data: atts } = await supabase
        .from('event_attendees')
        .select('*')
        .eq('event_id', eventId)
        .eq('is_removed', false);
      if (cancelled) return;
      const activeAtts = atts || [];
      setAttendees(activeAtts);

      // If guest is not actively checked in (or was removed), route to check-in
      if (!hostFlag && !activeAtts.some((a) => a.user_id === uid)) {
        setLoading(false);
        allowExitRef.current = true;
        router.replace(`/event/${eventId}/checkin` as any);
        return;
      }

      eng = new CatalystGameEngine(
        supabase,
        (updated) => {
          if (!cancelled) {
            if (!hostFlag && typeof updated?.sent_at_ms === 'number') {
              socialClockOffsetRef.current = updated.sent_at_ms - Date.now();
            } else if (!updated) {
              socialClockOffsetRef.current = 0;
            }
            if (!hostFlag && updated) {
              setLastSocialRecap(null);
            }
            setLiveRound(updated);
          }
        },
        (endedBlockId, summary) => {
          if (!cancelled) {
            setBlocks((prev) =>
              prev.map((b) => (b.id === endedBlockId ? { ...b, state: 'ended' } : b))
            );
            if (hostFlag && summary) {
              const recap = buildSocialRecap(summary, attendeesRef.current);
              lastSocialRecapRef.current = recap;
              setLastSocialRecap(recap);
              modeChannelRef.current?.send({
                type: 'broadcast',
                event: 'social_recap',
                payload: { recap },
              });
              const tvPayload: TvRoundRecapPayload = {
                mode: 'social',
                recap,
                sentAtMs: Date.now(),
              };
              latestTvRecapRef.current = tvPayload;
              tvStudioChannelRef.current?.send({
                type: 'broadcast',
                event: 'round_recap',
                payload: tvPayload,
              });
            }
          }
        }
      );
      eng.connectToEventChannel(eventId, hostFlag);
      engineRef.current = eng;
      setEngine(eng);

      // Subscribe to live attendee check-ins, removals, and block updates
      dbChannel = supabase
        .channel(`room_db_${eventId}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'event_attendees', filter: `event_id=eq.${eventId}` },
          () => {
            if (attendeeRefreshTimerRef.current) {
              clearTimeout(attendeeRefreshTimerRef.current);
            }
            attendeeRefreshTimerRef.current = setTimeout(async () => {
              attendeeRefreshTimerRef.current = null;
              const { data: freshAtts } = await supabase
                .from('event_attendees')
                .select('*')
                .eq('event_id', eventId)
                .eq('is_removed', false);
              if (!cancelled && freshAtts) {
                setAttendees(freshAtts);
                if (!hostFlag && !freshAtts.some((a) => a.user_id === uid)) {
                  allowExitRef.current = true;
                  router.replace('/(tabs)' as any);
                }
              }
            }, 500);
          }
        )
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'timeline_blocks', filter: `event_id=eq.${eventId}` },
          async () => {
            const { data: freshBlks } = await supabase
              .from('timeline_blocks')
              .select('*')
              .eq('event_id', eventId)
              .order('sort_order', { ascending: true });
            if (!cancelled && freshBlks) setBlocks(freshBlks);
          }
        )
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'events', filter: `id=eq.${eventId}` },
          (payload: any) => {
            if (cancelled) return;
            const nextMode = payload?.new?.active_mode;
            if (
              nextMode === 'social' ||
              nextMode === 'trivia' ||
              nextMode === 'photos' ||
              nextMode === 'word_games' ||
              nextMode === 'party' ||
              nextMode === 'murder_mystery'
            ) {
              setRoomMode(nextMode);
            }
          }
        )
        .on('broadcast', { event: 'room_mode' }, ({ payload }: { payload: { mode: RoomMode } }) => {
          if (!cancelled && payload?.mode) setRoomMode(payload.mode);
        })
        .on('broadcast', { event: 'social_recap' }, ({ payload }: { payload: { recap: HostRoundRecapData | null } }) => {
          if (!cancelled && !hostFlag) {
            setLastSocialRecap(payload?.recap ?? null);
          }
        })
        .on('broadcast', { event: 'social_recap_request_sync' }, () => {
          if (hostFlag && lastSocialRecapRef.current) {
            dbChannel.send({
              type: 'broadcast',
              event: 'social_recap',
              payload: { recap: lastSocialRecapRef.current },
            });
          }
        })
        .subscribe((status) => {
          if (status === 'SUBSCRIBED' && !hostFlag) {
            dbChannel.send({
              type: 'broadcast',
              event: 'social_recap_request_sync',
              payload: { requesterId: uid },
            });
          }
        });

      modeChannelRef.current = dbChannel;
      setLoading(false);
    };

    loadEventRoom();

    return () => {
      cancelled = true;
      if (attendeeRefreshTimerRef.current) {
        clearTimeout(attendeeRefreshTimerRef.current);
        attendeeRefreshTimerRef.current = null;
      }
      if (eng) eng.disconnect();
      engineRef.current = null;
      if (dbChannel) supabase.removeChannel(dbChannel);
      modeChannelRef.current = null;
    };
  }, [eventId, router]);

  const handleHostChangeMode = async (nextMode: RoomMode) => {
    if (isLockedInGame && nextMode !== roomMode) {
      Alert.alert(
        'Round in Progress',
        'End the current round before switching room modes.'
      );
      return;
    }
    const modeChanged = nextMode !== roomMode;
    setRoomMode(nextMode);
    modeChannelRef.current?.send({
      type: 'broadcast',
      event: 'room_mode',
      payload: { mode: nextMode },
    });
    if (modeChanged) {
      publishTvRecap(nextMode, null);
    }
    try {
      if (tvStudioChannelRef.current) {
        await tvStudioChannelRef.current.send({
          type: 'broadcast',
          event: 'mode_changed',
          payload: { active_mode: nextMode },
        });
      } else {
        const tvCh = supabase.channel(`tv_studio:${eventId}`);
        await tvCh.subscribe();
        await tvCh.send({
          type: 'broadcast',
          event: 'mode_changed',
          payload: { active_mode: nextMode },
        });
        setTimeout(() => {
          void supabase.removeChannel(tvCh);
        }, 350);
      }
    } catch {
      // non-fatal
    }
    try {
      await supabase
        .from('events')
        .update({ active_mode: nextMode })
        .eq('id', eventId);
    } catch {
      // Ignore if migration 010 not applied yet
    }
  };

  const performDeleteEvent = async () => {
    const { error } = await supabase.from('events').delete().eq('id', eventId);
    if (error) {
      if (Platform.OS === 'web') {
        window.alert(`Delete Failed: ${error.message}`);
      } else {
        Alert.alert('Delete Failed', error.message);
      }
      return;
    }
    setShareModalVisible(false);
    allowExitRef.current = true;
    router.replace('/(tabs)' as any);
  };

  const handleDeleteEvent = () => {
    if (!eventData) return;
    const msg = `Permanently delete "${eventData.title}"? This removes the event, timeline, and check-ins.`;
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.confirm(msg)) {
        void performDeleteEvent();
      }
      return;
    }
    Alert.alert('Delete Event?', msg, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void performDeleteEvent();
        },
      },
    ]);
  };

  const handleShareInvite = async () => {
    if (!eventData) return;
    const isLifestyleEvent = Boolean(
      eventData.is_lifestyle || eventData.category === 'Lifestyle'
    );
    const inviteUrl = getEventInviteUrl(eventData.invite_code);
    await Share.share({
      message: isLifestyleEvent
        ? `You're invited to "${eventData.title}" on SwingSet (via Ludivic)!\nOpen Invite Link: ${inviteUrl}\nInvite Code: ${eventData.invite_code}\nDoor PIN: ${eventData.checkin_pin_6}`
        : `Join "${eventData.title}" on Ludivic!\nInvite Link: ${inviteUrl}\nInvite Code: ${eventData.invite_code}\nDoor PIN: ${eventData.checkin_pin_6}`,
    });
  };

  const handleAddGameBlock = async () => {
    if (!eventId) return;
    setAddingBlock(true);
    const skin = GAME_SKINS[selectedSkin];
    const nextOrder = blocks.length + 1;

    const { data: inserted, error } = await supabase
      .from('timeline_blocks')
      .insert({
        event_id: eventId,
        sort_order: nextOrder,
        type: 'activity',
        state: 'planned',
        title: `Round ${nextOrder}: ${skin.name}`,
        target_bucket: 'everyone',
        duration_minutes: 15,
        config: {
          skin_id: selectedSkin,
          scramble_min_sec: 30,
          scramble_max_sec: 60,
          mingle_duration_sec: 180,
        },
      })
      .select()
      .single();

    setAddingBlock(false);
    if (error) {
      Alert.alert('Could Not Add Round', error.message);
      return;
    }
    if (inserted) {
      setBlocks((prev) => [...prev, inserted]);
    }
  };

  const handleTransitionBlock = async (block: TimelineBlock, nextState: BlockState) => {
    if (!engine) return;

    await supabase
      .from('timeline_blocks')
      .update({ state: nextState })
      .eq('id', block.id);

    setBlocks((prev) =>
      prev.map((b) => (b.id === block.id ? { ...b, state: nextState } : b))
    );

    if (nextState === 'active') {
      updateSocialRecap(null);
      const roundAttendees = hostJoinsGame
        ? await ensureHostAttendee()
        : attendeesRef.current.filter((a) => a.user_id !== currentUserId);
      await engine.startRound({
        eventId,
        blockId: block.id,
        attendees: roundAttendees,
        targetBucket: block.target_bucket,
        config: block.config,
      });
    } else if (nextState === 'ended_early' || nextState === 'ended') {
      const summary = await engine.endRound(false);
      if (summary) {
        updateSocialRecap(buildSocialRecap(summary, attendeesRef.current));
      }
    }
  };

  const handleStopActiveSocialRound = async () => {
    if (!engine) return;
    const activeBlk = liveRound
      ? blocks.find((b) => b.id === liveRound.block_id) ||
        blocks.find((b) => b.state === 'active' || b.state === 'paused')
      : blocks.find((b) => b.state === 'active' || b.state === 'paused');

    if (activeBlk) {
      await handleTransitionBlock(activeBlk, 'ended_early');
      return;
    }

    const summary = await engine.endRound(false);
    if (summary) {
      updateSocialRecap(buildSocialRecap(summary, attendeesRef.current));
    }
  };

  const handleExtendMingle = async (seconds: number) => {
    if (engine) await engine.extendMingle(seconds);
  };

  const handleTogglePause = async (paused: boolean) => {
    if (engine) await engine.togglePause(paused);
  };

  const handleRateBlock = async (blockId: string, rating: 1 | 2 | 3) => {
    await supabase.from('timeline_blocks').update({ host_rating: rating }).eq('id', blockId);
    setBlocks((prev) =>
      prev.map((b) => (b.id === blockId ? { ...b, host_rating: rating } : b))
    );
  };

  const handleRemoveAttendeeConfirmed = async (attendeeId: string) => {
    await supabase.from('event_attendees').update({ is_removed: true }).eq('id', attendeeId);
    setAttendees((prev) => prev.filter((a) => a.id !== attendeeId));
  };

  const handleVerifyTapCode = async () => {
    const code = tapCodeInput.trim().toUpperCase();
    if (code.length !== 3 || !myAttendee) return;

    if (liveRound && liveRound.phase === 'scramble' && engine) {
      if (myAssignment?.role_label === 'LOUNGE BREAK') {
        setTapStatusTone('info');
        setTapStatus('You are on a Lounge Break this round.');
        return;
      }
      const targetAssignment = Object.values(liveRound.assignments || {}).find(
        (a) => a.attendee_id !== myAttendee.id && a.short_code_3?.toUpperCase() === code
      );
      if (!targetAssignment) {
        setTapStatusTone('warning');
        setTapStatus('No active guest matches that 3-character code.');
        return;
      }
      if (
        !myAssignment?.is_catalyst &&
        myAssignment?.paired_with_ids.includes(targetAssignment.attendee_id)
      ) {
        setTapStatusTone('info');
        setTapStatus(`Already paired with ${targetAssignment.display_name || 'that guest'}!`);
        return;
      }
      if (
        targetAssignment.is_catalyst ||
        targetAssignment.role_label !== myAssignment?.target_label
      ) {
        setTapStatusTone('warning');
        setTapStatus(
          `${targetAssignment.display_name || 'That guest'} isn't your match (${myAssignment?.target_label}).`
        );
        return;
      }
      await engine.submitTap(myAttendee.id, targetAssignment.attendee_id, 'ble_code');
      setTapCodeInput('');
      setTapStatusTone('info');
      setTapStatus(
        `Tap submitted for ${targetAssignment.display_name || 'your match'}! Checking match...`
      );
      return;
    }

    const partner = attendees.find((a) => {
      if (a.is_removed || a.id === myAttendee.id) return false;
      const roundCode = liveRound?.assignments?.[a.id]?.short_code_3?.toUpperCase();
      return a.short_code_3?.toUpperCase() === code || roundCode === code;
    });
    if (!partner) {
      setTapStatus('No checked-in guest matches that 3-character code.');
      return;
    }

    const [attA, attB] =
      myAttendee.id < partner.id
        ? [myAttendee.id, partner.id]
        : [partner.id, myAttendee.id];

    const currentBlockId = liveRound?.block_id || null;
    if (!currentBlockId) {
      const { data: existingTap } = await supabase
        .from('event_taps')
        .select('id')
        .eq('event_id', eventId)
        .eq('attendee_a_id', attA)
        .eq('attendee_b_id', attB)
        .is('block_id', null)
        .limit(1)
        .maybeSingle();

      if (existingTap?.id) {
        setTapCodeInput('');
        setTapStatusTone('info');
        setTapStatus(
          canUseConnections
            ? `Already connected with ${partner.display_name}!`
            : `Already tapped with ${partner.display_name}!`
        );
        return;
      }

      const { error: insertErr } = await supabase.from('event_taps').insert({
        event_id: eventId,
        attendee_a_id: attA,
        attendee_b_id: attB,
        block_id: null,
        interaction_context: 'Mingling Tap',
        verification_method: 'ble_code',
      });
      if (insertErr) {
        setTapStatusTone('warning');
        setTapStatus(`Could not record tap: ${insertErr.message}`);
        return;
      }
    } else {
      const { error: upsertErr } = await supabase.from('event_taps').upsert(
        {
          event_id: eventId,
          attendee_a_id: attA,
          attendee_b_id: attB,
          block_id: currentBlockId,
          interaction_context: liveRound
            ? `Tapped in ${GAME_SKINS[liveRound.skin_id]?.name || 'Live Game'}`
            : 'Mingling Tap',
          verification_method: 'ble_code',
        },
        { onConflict: 'event_id,block_id,attendee_a_id,attendee_b_id' }
      );
      if (upsertErr) {
        setTapStatusTone('warning');
        setTapStatus(`Could not record tap: ${upsertErr.message}`);
        return;
      }
    }

    setTapCodeInput('');
    setTapStatusTone('success');
    setTapStatus(
      canUseConnections
        ? `Connected with ${partner.display_name}! Added to Taps Tonight.`
        : `Tap verified with ${partner.display_name}!`
    );
  };

  const toggleMission = (idx: number) => {
    setCompletedMissions((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  const myAttendee = currentUserId
    ? attendees.find((a) => a.user_id === currentUserId)
    : undefined;
  const myAssignment =
    myAttendee && liveRound?.assignments ? liveRound.assignments[myAttendee.id] : null;

  const canBumpInSocial = Boolean(
    !loading &&
      roomMode === 'social' &&
      liveRound &&
      liveRound.phase === 'scramble' &&
      !liveRound.is_paused &&
      myAttendee &&
      myAssignment &&
      myAssignment.role_label !== 'LOUNGE BREAK' &&
      (!isHost || hostJoinsGame)
  );

  const handleSocialBump = React.useCallback(() => {
    if (!canBumpInSocial || !myAttendee || !engineRef.current) return;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setBumpPulseActive(true);
    if (bumpPulseTimerRef.current) {
      clearTimeout(bumpPulseTimerRef.current);
    }
    bumpPulseTimerRef.current = setTimeout(() => {
      bumpPulseTimerRef.current = null;
      setBumpPulseActive(false);
    }, 1400);
    void engineRef.current.submitBump(myAttendee.id);
  }, [canBumpInSocial, myAttendee]);

  const { isAvailable: socialBumpAvailable } = useBumpDetector({
    enabled: canBumpInSocial,
    thresholdG: 0.95,
    cooldownMs: 700,
    onBump: handleSocialBump,
  });

  useEffect(() => {
    const tap = liveRound?.last_tap;
    if (!tap || !myAttendee || lastHandledTapIdRef.current === tap.id) return;
    if (myAttendee.id !== tap.initiator_id && myAttendee.id !== tap.target_id) return;

    lastHandledTapIdRef.current = tap.id;
    setBumpPulseActive(false);
    if (bumpPulseTimerRef.current) {
      clearTimeout(bumpPulseTimerRef.current);
      bumpPulseTimerRef.current = null;
    }

    if (tap.kind === 'catalyst_pass' && tap.target_id === myAttendee.id) {
      const catalystLabel =
        GAME_SKINS[liveRound.skin_id]?.catalystRole.label || 'the Catalyst';
      setTapStatusTone('warning');
      setTapStatus(`INCOMING! ${tap.initiator_name} passed you ${catalystLabel}!`);
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
        if (catalystHapticTimerRef.current) {
          clearTimeout(catalystHapticTimerRef.current);
        }
        catalystHapticTimerRef.current = setTimeout(() => {
          catalystHapticTimerRef.current = null;
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
        }, 140);
      }
      return;
    }

    if (tap.kind === 'catalyst_pass' && tap.initiator_id === myAttendee.id) {
      setTapStatusTone('success');
      setTapStatus(`Passed to ${tap.target_name}! Check your new role.`);
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
      return;
    }

    const partnerName =
      tap.initiator_id === myAttendee.id ? tap.target_name : tap.initiator_name;
    setTapStatusTone('success');
    setTapStatus(
      `${tap.method === 'bump' ? 'Bump matched' : 'Matched'} with ${partnerName}!`
    );
    if (Platform.OS !== 'web') {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
  }, [liveRound?.last_tap?.id, liveRound?.last_tap, liveRound?.skin_id, myAttendee]);

  if (loading) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
      </SafeAreaView>
    );
  }

  if (!eventData) {
    return (
      <SafeAreaView style={s.center} edges={['left', 'right', 'bottom']}>
        <Text style={s.errText}>Event not found.</Text>
      </SafeAreaView>
    );
  }

  const renderSocialPlayerCard = () => {
    if (!myAssignment || !liveRound) return null;
    const secLeft = liveRound.phase_ends_at
      ? Math.max(0, Math.ceil((liveRound.phase_ends_at - socialNowMs) / 1000))
      : 0;
    const mins = Math.floor(secLeft / 60);
    const remSec = secLeft % 60;
    const clockText = `${mins}:${String(remSec).padStart(2, '0')}`;
    const matchedNames = (myAssignment.paired_with_ids || [])
      .map(
        (pid) =>
          liveRound.assignments?.[pid]?.display_name ||
          attendees.find((a) => a.id === pid)?.display_name
      )
      .filter((n): n is string => Boolean(n));

    return (
      <View
        style={[
          s.liveCard,
          { borderColor: 'rgba(255,255,255,0.35)', backgroundColor: 'rgba(10,10,16,0.78)' },
        ]}
      >
        <View style={s.liveCardTopRow}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
            <Zap size={16} color="#FFFFFF" />
            <Text style={[s.liveBadge, { color: '#FFFFFF' }]}>
              {GAME_SKINS[liveRound.skin_id]?.name.toUpperCase()} • {liveRound.phase.toUpperCase()}
            </Text>
          </View>
          <View style={s.socialTimerPill}>
            <Clock size={12} color="#FFFFFF" />
            <Text style={s.socialTimerText}>{clockText}</Text>
          </View>
        </View>

        {liveRound.is_paused ? (
          <View style={s.pausedBanner}>
            <Pause size={14} color="#FDE68A" />
            <Text style={s.pausedBannerText}>PAUSED BY HOST</Text>
          </View>
        ) : null}

        {liveRound.phase === 'mingle' ? (
          <>
            {myAssignment.won_promo_reward && liveRound.promo_reward_text ? (
              <View style={s.promoBanner}>
                <Sparkles size={16} color="#FDE68A" />
                <Text style={s.promoBannerText}>
                  ROUND BONUS: {liveRound.promo_reward_text}
                </Text>
              </View>
            ) : null}

            <View style={s.mingleMatchCard}>
              <Text style={s.mingleLabel}>
                {matchedNames.length > 0 ? 'YOUR MINGLE MATCH' : 'MINGLE & CHAT'}
              </Text>
              <Text style={s.minglePartners}>
                {matchedNames.length > 0
                  ? matchedNames.join(' & ')
                  : myAssignment.target_label}
              </Text>
              {myAssignment.mingle_prompt ? (
                <View style={s.minglePromptBox}>
                  <Text style={s.minglePromptLabel}>CONVERSATION STARTER</Text>
                  <Text style={s.minglePromptText}>
                    "{myAssignment.mingle_prompt}"
                  </Text>
                </View>
              ) : null}
            </View>
          </>
        ) : (
          <>
            {/* Large Visual Role Badge */}
            <View style={s.visualRoleWrap}>
              <View
                style={[
                  s.visualIconCircle,
                  { backgroundColor: myAssignment.role_color_hex || Colors.accent.copper },
                ]}
              >
                {renderGameTokenIcon(myAssignment.role_icon, 52, '#FFFFFF')}
              </View>
              <Text style={s.visualRoleLabel}>YOU HAVE</Text>
              <Text style={s.roleText}>{myAssignment.role_label}</Text>
            </View>

            {/* Simple Find: [Icon] [Target] */}
            <View style={s.findTargetBox}>
              <View style={s.findTargetIconCircle}>
                {renderGameTokenIcon(myAssignment.target_icon, 32, '#FFFFFF')}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.findLabel}>
                  {myAssignment.role_label === 'LOUNGE BREAK' ? 'STATUS' : 'FIND & BUMP'}
                </Text>
                <Text style={s.targetText}>{myAssignment.target_label}</Text>
              </View>
            </View>

            {!myAssignment.is_catalyst && matchedNames.length > 0 ? (
              <View style={s.matchedBanner}>
                <CheckCircle2 size={20} color="#34D399" />
                <View style={{ flex: 1 }}>
                  <Text style={s.matchedBannerTitle}>
                    LOCKED IN WITH {matchedNames.join(' & ').toUpperCase()}
                  </Text>
                  <Text style={s.matchedBannerSub}>
                    Stay alert for {GAME_SKINS[liveRound.skin_id]?.catalystRole.label || 'the Catalyst'} until Mingle!
                  </Text>
                </View>
              </View>
            ) : null}

            {myAssignment.role_label !== 'LOUNGE BREAK' ? (
              <>
                <View style={[s.bumpCard, bumpPulseActive && s.bumpCardActive]}>
                  <View style={s.bumpIconCircle}>
                    <Radio size={22} color={bumpPulseActive ? '#06281E' : '#FFFFFF'} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.bumpTitle}>
                      {bumpPulseActive
                        ? 'CLINK FELT — MATCHING...'
                        : socialBumpAvailable
                        ? 'BUMP PHONES TO MATCH'
                        : 'SENSOR UNAVAILABLE'}
                    </Text>
                    <Text style={s.bumpSub}>
                      {socialBumpAvailable
                        ? 'Find your match and gently clink phones together — no typing needed!'
                        : 'Motion sensor unavailable on this device — use Tap to Bump or the 3-char backup below.'}
                    </Text>
                  </View>
                  {!socialBumpAvailable ? (
                    <TouchableOpacity
                      style={s.simBumpBtn}
                      onPress={handleSocialBump}
                      activeOpacity={0.85}
                    >
                      <Text style={s.simBumpBtnText}>Tap to Bump</Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                {tapStatus ? (
                  <Text
                    style={[
                      s.tapFeedback,
                      tapStatusTone === 'success' && s.tapFeedbackSuccess,
                      tapStatusTone === 'warning' && s.tapFeedbackWarning,
                    ]}
                  >
                    {tapStatus}
                  </Text>
                ) : null}

                <View style={s.codeBackupBox}>
                  <TouchableOpacity
                    style={s.codeBackupHeader}
                    onPress={() => setShowTapCodeFallback((prev) => !prev)}
                    activeOpacity={0.8}
                  >
                    <Text style={s.codeBackupHeaderText}>
                      Backup: 3-Char Tap Code • Yours:{' '}
                      {myAssignment.short_code_3 || myAttendee?.short_code_3 || '---'}
                    </Text>
                    {showTapCodeFallback || !socialBumpAvailable ? (
                      <ChevronUp size={16} color={Colors.text.secondary} />
                    ) : (
                      <ChevronDown size={16} color={Colors.text.secondary} />
                    )}
                  </TouchableOpacity>
                  {showTapCodeFallback || !socialBumpAvailable ? (
                    <View style={s.codeBackupBody}>
                      <View style={s.tapRow}>
                        <TextInput
                          style={s.tapInput}
                          value={tapCodeInput}
                          onChangeText={(t) => setTapCodeInput(t.toUpperCase())}
                          placeholder="Enter partner's 3-char code"
                          placeholderTextColor={Colors.text.muted}
                          maxLength={3}
                          autoCapitalize="characters"
                        />
                        <TouchableOpacity style={s.tapBtn} onPress={handleVerifyTapCode}>
                          <Text style={s.tapBtnText}>Verify Tap</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : null}
                </View>
              </>
            ) : null}
          </>
        )}

        {GAME_SKINS[liveRound.skin_id] ? (
          <View style={s.guestHowToBox}>
            <TouchableOpacity
              style={s.guestHowToHeader}
              onPress={() => setShowGuestHowToPlay((prev) => !prev)}
              activeOpacity={0.8}
            >
              <HelpCircle size={15} color={Colors.accent.copper} />
              <Text style={s.guestHowToTitle}>
                How to Play: {GAME_SKINS[liveRound.skin_id].name}
              </Text>
              {showGuestHowToPlay ? (
                <ChevronUp size={16} color={Colors.text.secondary} />
              ) : (
                <ChevronDown size={16} color={Colors.text.secondary} />
              )}
            </TouchableOpacity>
            {showGuestHowToPlay ? (
              <View style={{ gap: 4 }}>
                {GAME_SKINS[liveRound.skin_id].hostIntro.howToPlay.map((step, i) => (
                  <Text key={i} style={s.guestHowToStep}>
                    {i + 1}. {step}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </View>
    );
  };

  if (isHost) {
    const isHostSocialFullScreen = Boolean(
      roomMode === 'social' &&
        hostJoinsGame &&
        myAssignment &&
        liveRound &&
        liveRound.phase === 'scramble'
    );
    const hideSocialBuilderForActivePlay = Boolean(
      liveRound && hostJoinsGame && myAssignment
    );

    return (
      <SafeAreaView
        style={[
          s.container,
          isHostSocialFullScreen && myAssignment?.role_color_hex
            ? { backgroundColor: myAssignment.role_color_hex }
            : null,
        ]}
        edges={['left', 'right', 'bottom']}
      >
        {lockBannerVisible ? (
          <View style={s.lockBanner}>
            <Lock size={14} color="#FFFFFF" />
            <Text style={s.lockBannerText}>
              Round in progress — end the round before leaving the room.
            </Text>
          </View>
        ) : null}
        <ScrollView ref={hostScrollRef} scrollEnabled={!isCanvasScrollLocked} automaticallyAdjustKeyboardInsets={true} contentContainerStyle={{paddingBottom: 140}} keyboardShouldPersistTaps="handled">
          {/* Compact Host Top Bar */}
          <View style={s.hostCompactHeader}>
            <View style={{ flex: 1 }}>
              <Text style={s.hostHeaderTitle} numberOfLines={1}>
                {eventData.title}
              </Text>
              <Text style={s.hostHeaderMeta}>
                Code: <Text style={s.hostHeaderCode}>{eventData.invite_code}</Text> • PIN:{' '}
                <Text style={s.hostHeaderCode}>{eventData.checkin_pin_6}</Text>
              </Text>
            </View>
            <TouchableOpacity
              style={[s.syncHeaderBtn, syncing && { opacity: 0.6 }]}
              onPress={() => void handleResyncRoom()}
              disabled={syncing}
              accessibilityLabel="Sync room"
            >
              <RefreshCw size={15} color={Colors.text.copper} />
            </TouchableOpacity>
            <TouchableOpacity style={s.qrHeaderBtn} onPress={() => setTvStudioOpen(true)}>
              <Monitor size={15} color="#F59E0B" />
              <Text style={[s.qrHeaderBtnText, { color: '#F59E0B' }]}>TV</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.qrHeaderBtn} onPress={() => setShareModalVisible(true)}>
              <QrCode size={16} color={Colors.text.copper} />
              <Text style={s.qrHeaderBtnText}>QR</Text>
            </TouchableOpacity>
            <TouchableOpacity style={s.shareBtn} onPress={() => setShareModalVisible(true)}>
              <Share2 size={15} color="#FFF" />
              <Text style={s.shareBtnText}>Share</Text>
            </TouchableOpacity>
          </View>

          {/* Horizontal Mode Switcher */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={s.roomModeBar}
          >
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'social' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('social')}
            >
              <Zap size={14} color={roomMode === 'social' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'social' && s.roomModeTextActive]}>
                Social
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'trivia' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('trivia')}
            >
              <Trophy size={14} color={roomMode === 'trivia' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'trivia' && s.roomModeTextActive]}>
                Trivia
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'word_games' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('word_games')}
            >
              <Type size={14} color={roomMode === 'word_games' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'word_games' && s.roomModeTextActive]}>
                Word Games
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'party' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('party')}
            >
              <Flame size={14} color={roomMode === 'party' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'party' && s.roomModeTextActive]}>
                Party
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'murder_mystery' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('murder_mystery')}
            >
              <Search size={14} color={roomMode === 'murder_mystery' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'murder_mystery' && s.roomModeTextActive]}>
                Mystery
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[s.roomModeBtn, roomMode === 'photos' && s.roomModeBtnActive]}
              onPress={() => handleHostChangeMode('photos')}
            >
              <Camera size={14} color={roomMode === 'photos' ? '#FFF' : Colors.text.secondary} />
              <Text style={[s.roomModeText, roomMode === 'photos' && s.roomModeTextActive]}>
                Photos
              </Text>
            </TouchableOpacity>
          </ScrollView>

          {!isLockedInGame ? (
            <View style={s.hostPlayBar}>
              <UserCheck
                size={16}
                color={hostJoinsGame ? Colors.accent.copper : Colors.text.muted}
              />
              <View style={s.hostPlayBarLeft}>
                <Text style={s.hostPlayBarTitle}>Play as Host</Text>
                <Text style={s.hostPlayBarSub} numberOfLines={1}>
                  {hostJoinsGame
                    ? `Playing as ${hostDisplayName}`
                    : 'Moderator only (watching)'}
                </Text>
              </View>
              <Switch
                value={hostJoinsGame}
                onValueChange={handleToggleHostJoinsGame}
                trackColor={{
                  false: Colors.border.steelGray,
                  true: Colors.accent.copper,
                }}
                thumbColor="#FFFFFF"
              />
            </View>
          ) : null}

          {roomMode === 'trivia' ? (
            <View style={{ paddingHorizontal: Spacing.md }}>
              <TriviaModule
                eventId={eventId}
                isHost={true}
                isTier2Pro={eventData.host_tier === 'tier_2'}
                currentUserId={currentUserId}
                currentDisplayName={hostDisplayName}
                attendees={attendees}
                hostUserId={eventData.owner_id}
                venueName={eventData.venue_name || ''}
                resyncNonce={resyncNonce}
                hostJoinsGame={hostJoinsGame}
                onToggleHostJoinsGame={handleToggleHostJoinsGame}
                onRoundActiveChange={setIsTriviaRoundActive}
                onRoundRecapChange={(recap) => publishTvRecap('trivia', recap)}
              />
            </View>
          ) : roomMode === 'word_games' ? (
            <View style={{ paddingHorizontal: Spacing.md }}>
              <WordGameModule
                eventId={eventId}
                isHost={true}
                currentUserId={currentUserId}
                currentDisplayName={hostDisplayName}
                resyncNonce={resyncNonce}
                hostJoinsGame={hostJoinsGame}
                onToggleHostJoinsGame={handleToggleHostJoinsGame}
                onRoundActiveChange={setIsWordGameRoundActive}
                onRoundRecapChange={(recap) => publishTvRecap('word_games', recap)}
              />
            </View>
          ) : roomMode === 'party' ? (
            <View style={{ paddingHorizontal: Spacing.md }}>
              <PartyModeModule
                eventId={eventId}
                isHost={true}
                isLifestyleEvent={isLifestyleEvent}
                currentUserId={currentUserId}
                currentDisplayName={hostDisplayName}
                attendees={attendees}
                resyncNonce={resyncNonce}
                hostJoinsGame={hostJoinsGame}
                onToggleHostJoinsGame={handleToggleHostJoinsGame}
                onRoundActiveChange={setIsPartyRoundActive}
                onScrollLockChange={setIsCanvasScrollLocked}
                onRoundRecapChange={(recap) => publishTvRecap('party', recap)}
              />
            </View>
          ) : roomMode === 'murder_mystery' ? (
            <View style={{ paddingHorizontal: Spacing.md, gap: 12 }}>
              <MurderMysteryModule
                eventId={eventId}
                inviteCode={eventData.invite_code || ''}
                isHost={true}
                isLifestyleEvent={isLifestyleEvent}
                currentUserId={currentUserId}
                currentDisplayName={hostDisplayName}
                attendees={attendees}
                resyncNonce={resyncNonce}
                hostJoinsGame={hostJoinsGame}
                onToggleHostJoinsGame={handleToggleHostJoinsGame}
                onRoundActiveChange={setIsMysteryRoundActive}
              />
              {canUseConnections && myAttendee ? (
                <TouchableOpacity
                  style={s.tapsBtn}
                  onPress={() => setTapsDrawerOpen(true)}
                >
                  <Users size={18} color="#FFF" />
                  <Text style={s.tapsBtnText}>Open Taps Tonight & Connections</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : roomMode === 'photos' ? (
            <View style={{ paddingHorizontal: Spacing.md }}>
              <PhotoMadLibModule
                eventId={eventId}
                isHost={true}
                currentUserId={currentUserId}
                currentDisplayName={hostDisplayName}
                resyncNonce={resyncNonce}
                hostJoinsGame={hostJoinsGame}
                onReelStart={() => hostScrollRef.current?.scrollTo({ y: 0, animated: true })}
                onRoundActiveChange={setIsPhotoReelActive}
                onRoundRecapChange={(recap) => publishTvRecap('photos', recap)}
              />
            </View>
          ) : (
            <>
              {hostJoinsGame && myAttendee && !liveRound ? (
                <View style={s.hostSocialPillBar}>
                  <View style={s.tapCodePill}>
                    <Text style={s.tapCodeLabel}>HOST TAP CODE</Text>
                    <Text style={s.tapCodeVal}>
                      {myAttendee.short_code_3 || '---'}
                    </Text>
                  </View>
                  {canUseConnections ? (
                    <TouchableOpacity
                      style={[s.tapsBtn, { flex: 1, paddingVertical: 11 }]}
                      onPress={() => setTapsDrawerOpen(true)}
                    >
                      <Users size={16} color="#FFF" />
                      <Text style={[s.tapsBtnText, { fontSize: 14 }]}>
                        Taps Tonight & Connections
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>
              ) : null}

              {/* Add Any of the 5 Social Games */}
              {!hideSocialBuilderForActivePlay ? (
                <View style={s.builderCard}>
                  <Text style={s.builderTitle}>ADD SOCIAL GAME ROUND</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                    {SKIN_LIST.map((skinId) => {
                      const skin = GAME_SKINS[skinId];
                      const active = selectedSkin === skinId;
                      return (
                        <Pressable
                          key={skinId}
                          onPress={() => setSelectedSkin(skinId)}
                          style={[s.skinChip, active && s.skinChipActive]}
                        >
                          <Text style={[s.skinChipText, active && s.skinChipTextActive]}>
                            {skin.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <Text style={s.skinTagline}>{GAME_SKINS[selectedSkin].tagline}</Text>
                  <HostIntroBox
                    gameTitle={GAME_SKINS[selectedSkin].name}
                    readAloudScript={GAME_SKINS[selectedSkin].hostIntro.readAloudScript}
                    howToPlay={GAME_SKINS[selectedSkin].hostIntro.howToPlay}
                    defaultExpanded={false}
                    isRoundActive={Boolean(liveRound)}
                  />
                  <TouchableOpacity
                    style={s.addRoundBtn}
                    onPress={handleAddGameBlock}
                    disabled={addingBlock}
                  >
                    <Plus size={16} color="#FFF" />
                    <Text style={s.addRoundText}>
                      {addingBlock ? 'Adding...' : `Add ${GAME_SKINS[selectedSkin].name} to Timeline`}
                    </Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              <HostLiveDashboard
                eventTitle={eventData.title}
                blocks={blocks}
                attendees={attendees}
                liveRound={liveRound}
                currentUserId={currentUserId}
                activePlayerCard={
                  hostJoinsGame && myAssignment && liveRound
                    ? renderSocialPlayerCard()
                    : null
                }
                lastSocialRecap={lastSocialRecap}
                onDismissRecap={() => updateSocialRecap(null)}
                onStopActiveRound={handleStopActiveSocialRound}
                onTransitionBlock={handleTransitionBlock}
                onExtendMingle={handleExtendMingle}
                onTogglePause={handleTogglePause}
                onRateBlock={handleRateBlock}
                onRemoveAttendeeConfirmed={handleRemoveAttendeeConfirmed}
              />
            </>
          )}
        </ScrollView>

        {/* Host Share, Invitations & Settings Modal */}
        <Modal
          visible={shareModalVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setShareModalVisible(false)}
        >
          <SafeAreaView style={s.modalSafe} edges={['top', 'left', 'right', 'bottom']}>
            <View style={s.modalHeader}>
              <Text style={s.modalTitle}>Share & Event Settings</Text>
              <TouchableOpacity
                style={s.modalCloseBtn}
                onPress={() => setShareModalVisible(false)}
                hitSlop={8}
              >
                <X size={20} color={Colors.text.primary} />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={s.modalScroll} keyboardShouldPersistTaps="handled">
              <View style={s.modalCodesCard}>
                <Text style={s.qrHelperText}>
                  Guests can scan either QR code with their phone Camera app or the Scan QR button in Ludivic.
                </Text>

                <View style={s.qrPairGrid}>
                  <View style={s.qrCard}>
                    <Text style={s.codeLabel}>1. EVENT INVITE QR</Text>
                    <QrCodeSvg value={getEventInviteQrValue(eventData.invite_code)} size={146} quietZone={10} />
                    <Text style={s.shareCode}>{eventData.invite_code}</Text>
                    <TouchableOpacity
                      style={s.enlargeQrBtn}
                      onPress={() =>
                        setEnlargedQr({
                          title: `${eventData.title} — Event Invite`,
                          codeLabel: 'INVITE CODE',
                          codeValue: eventData.invite_code,
                          qrValue: getEventInviteQrValue(eventData.invite_code),
                        })
                      }
                    >
                      <QrCode size={14} color={Colors.text.copper} />
                      <Text style={s.enlargeQrText}>Tap to Enlarge</Text>
                    </TouchableOpacity>
                  </View>

                  <View style={s.qrCard}>
                    <Text style={s.codeLabel}>2. CONFIRMATION / DOOR PIN QR</Text>
                    <QrCodeSvg
                      value={getEventDoorPinQrValue(
                        eventId,
                        eventData.checkin_pin_6,
                        eventData.invite_code
                      )}
                      size={146}
                      quietZone={10}
                    />
                    <Text style={s.shareCode}>{eventData.checkin_pin_6}</Text>
                    <TouchableOpacity
                      style={s.enlargeQrBtn}
                      onPress={() =>
                        setEnlargedQr({
                          title: `${eventData.title} — Door Check-In`,
                          codeLabel: 'CONFIRMATION / DOOR PIN',
                          codeValue: eventData.checkin_pin_6,
                          qrValue: getEventDoorPinQrValue(
                            eventId,
                            eventData.checkin_pin_6,
                            eventData.invite_code
                          ),
                        })
                      }
                    >
                      <QrCode size={14} color={Colors.text.copper} />
                      <Text style={s.enlargeQrText}>Tap to Enlarge</Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <TouchableOpacity style={s.modalShareBtn} onPress={handleShareInvite}>
                  <Share2 size={16} color="#FFF" />
                  <Text style={s.shareBtnText}>Share Invite Link</Text>
                </TouchableOpacity>
              </View>

              {!eventData.is_public ||
              eventData.is_lifestyle ||
              eventData.category === 'Lifestyle' ? (
                <EventInvitationsCard
                  eventId={eventId}
                  eventTitle={eventData.title}
                  isLifestyle={Boolean(
                    eventData.is_lifestyle || eventData.category === 'Lifestyle'
                  )}
                  inviteCode={eventData.invite_code}
                  checkinPin={eventData.checkin_pin_6}
                  hostUserId={currentUserId}
                  onShareInvite={handleShareInvite}
                  embedded={true}
                />
              ) : null}

              <TouchableOpacity style={s.modalDeleteBtn} onPress={handleDeleteEvent}>
                <Trash2 size={16} color={Colors.accent.crimson} />
                <Text style={s.modalDeleteText}>Delete Event</Text>
              </TouchableOpacity>
            </ScrollView>
          </SafeAreaView>
        </Modal>

        {/* Full-Screen Enlarged QR Modal */}
        <Modal
          visible={Boolean(enlargedQr)}
          animationType="fade"
          presentationStyle="fullScreen"
          onRequestClose={() => setEnlargedQr(null)}
        >
          <SafeAreaView style={s.enlargedSafe} edges={['top', 'left', 'right', 'bottom']}>
            <View style={s.enlargedHeader}>
              <Text style={s.enlargedTitle} numberOfLines={2}>
                {enlargedQr?.title}
              </Text>
              <TouchableOpacity
                style={s.modalCloseBtn}
                onPress={() => setEnlargedQr(null)}
                hitSlop={10}
              >
                <X size={22} color={Colors.text.primary} />
              </TouchableOpacity>
            </View>
            {enlargedQr ? (
              <View style={s.enlargedCenter}>
                <QrCodeSvg value={enlargedQr.qrValue} size={270} quietZone={18} />
                <Text style={s.enlargedLabel}>{enlargedQr.codeLabel}</Text>
                <Text style={s.enlargedCode}>{enlargedQr.codeValue}</Text>
                <Text style={s.qrHelperText}>
                  Point any phone camera or Ludivic scanner here to scan.
                </Text>
              </View>
            ) : null}
          </SafeAreaView>
        </Modal>

        {canUseConnections && myAttendee && currentUserId ? (
          <TapsTonightDrawer
            visible={tapsDrawerOpen}
            eventId={eventId}
            userId={currentUserId}
            exchangeService={exchangeService}
            onClose={() => setTapsDrawerOpen(false)}
          />
        ) : null}

        <EventTvStudioModal
          visible={tvStudioOpen}
          eventId={eventId}
          inviteCode={eventData.invite_code || ''}
          currentUserId={currentUserId}
          initialConfig={eventData.tv_config}
          isLifestyleEvent={isLifestyleEvent}
          onConfigSaved={(cfg: EventTvConfig) =>
            setEventData((prev: any) => (prev ? { ...prev, tv_config: cfg } : prev))
          }
          onBroadcastTvConfig={async (cfg: EventTvConfig) => {
            if (tvStudioChannelRef.current) {
              await tvStudioChannelRef.current.send({
                type: 'broadcast',
                event: 'tv_config_updated',
                payload: { tv_config: cfg },
              });
            }
          }}
          onClose={() => setTvStudioOpen(false)}
        />
      </SafeAreaView>
    );
  }

  const isSocialRoundFullScreen = Boolean(
    roomMode === 'social' && myAssignment && liveRound && liveRound.phase === 'scramble'
  );

  return (
    <SafeAreaView
      edges={['left', 'right', 'bottom']}
      style={[
        s.container,
        isSocialRoundFullScreen && myAssignment?.role_color_hex
          ? { backgroundColor: myAssignment.role_color_hex }
          : null,
      ]}
    >
      {lockBannerVisible ? (
        <View style={s.lockBanner}>
          <Lock size={14} color="#FFFFFF" />
          <Text style={s.lockBannerText}>
            Round in progress — stay on this screen until the round ends.
          </Text>
        </View>
      ) : null}
      <ScrollView ref={guestScrollRef} scrollEnabled={!isCanvasScrollLocked} automaticallyAdjustKeyboardInsets={true} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <View style={s.headerBox}>
          <View style={s.guestHeaderRow}>
            <View style={{ flex: 1 }}>
              <Text style={s.headerTitle} numberOfLines={1}>
                {eventData.title}
              </Text>
              <Text style={s.headerSub}>Invite: {eventData.invite_code}</Text>
            </View>
            <TouchableOpacity
              style={[s.syncHeaderBtn, syncing && { opacity: 0.6 }]}
              onPress={() => void handleResyncRoom()}
              disabled={syncing}
              accessibilityLabel="Sync room"
            >
              <RefreshCw size={15} color={Colors.text.copper} />
              <Text style={s.syncHeaderBtnText}>{syncing ? '...' : 'Sync'}</Text>
            </TouchableOpacity>
            <View style={s.tapCodePill}>
              <Text style={s.tapCodeLabel}>TAP CODE</Text>
              <Text style={s.tapCodeVal}>
                {myAssignment?.short_code_3 || myAttendee?.short_code_3 || '---'}
              </Text>
            </View>
          </View>
        </View>

        {roomMode === 'trivia' ? (
          <TriviaModule
            eventId={eventId}
            isHost={false}
            isTier2Pro={eventData.host_tier === 'tier_2'}
            currentUserId={currentUserId}
            currentDisplayName={myAttendee?.display_name || 'Guest'}
            attendees={attendees}
            hostUserId={eventData.owner_id}
            venueName={eventData.venue_name || ''}
            resyncNonce={resyncNonce}
            onRoundActiveChange={setIsTriviaRoundActive}
          />
        ) : roomMode === 'word_games' ? (
          <WordGameModule
            eventId={eventId}
            isHost={false}
            currentUserId={currentUserId}
            currentDisplayName={myAttendee?.display_name || 'Guest'}
            resyncNonce={resyncNonce}
            onRoundActiveChange={setIsWordGameRoundActive}
          />
        ) : roomMode === 'party' ? (
          <PartyModeModule
            eventId={eventId}
            isHost={false}
            isLifestyleEvent={isLifestyleEvent}
            currentUserId={currentUserId}
            currentDisplayName={myAttendee?.display_name || 'Guest'}
            attendees={attendees}
            resyncNonce={resyncNonce}
            onRoundActiveChange={setIsPartyRoundActive}
            onScrollLockChange={setIsCanvasScrollLocked}
          />
        ) : roomMode === 'murder_mystery' ? (
          <MurderMysteryModule
            eventId={eventId}
            inviteCode={eventData.invite_code || ''}
            isHost={false}
            isLifestyleEvent={isLifestyleEvent}
            currentUserId={currentUserId}
            currentDisplayName={myAttendee?.display_name || 'Guest'}
            attendees={attendees}
            resyncNonce={resyncNonce}
            onRoundActiveChange={setIsMysteryRoundActive}
          />
        ) : roomMode === 'photos' ? (
          <PhotoMadLibModule
            eventId={eventId}
            isHost={false}
            currentUserId={currentUserId}
            currentDisplayName={myAttendee?.display_name || 'Guest'}
            resyncNonce={resyncNonce}
            onReelStart={() => guestScrollRef.current?.scrollTo({ y: 0, animated: true })}
            onRoundActiveChange={setIsPhotoReelActive}
          />
        ) : myAssignment && liveRound ? (
          renderSocialPlayerCard()
        ) : (
          <>
            {lastSocialRecap ? (
              <HostRoundRecapCard
                recap={lastSocialRecap}
                audience="guest"
                onDismiss={() => setLastSocialRecap(null)}
              />
            ) : null}
            <View style={s.emptyCard}>
            <Sparkles size={24} color={Colors.accent.copper} />
            <Text style={s.emptyTitle}>Checked In & Mingling</Text>
            <Text style={s.emptySub}>
              No competitive timers running. Read how the next game works below while you mingle!
            </Text>

            {(() => {
              const nextBlock = blocks.find(
                (b) => b.state === 'announced' || b.state === 'planned'
              );
              const nextSkinId = nextBlock?.config?.skin_id as GameSkinId | undefined;
              const nextSkin = nextSkinId && GAME_SKINS[nextSkinId] ? GAME_SKINS[nextSkinId] : null;
              return (
                <View style={s.guideCard}>
                  <Text style={s.guideHeader}>
                    {nextSkin ? `UP NEXT: ${nextSkin.name.toUpperCase()}` : 'HOW LIVE GAMES WORK'}
                  </Text>
                  <Text style={s.guideTagline}>
                    {nextSkin
                      ? nextSkin.tagline
                      : 'When your host launches a round, every phone receives a live role and target.'}
                  </Text>
                  {(nextSkin
                    ? nextSkin.hostIntro.howToPlay
                    : [
                        'Check your screen when the round starts to see your role or matching target.',
                        'Find your match in the room and bump phones together (or use the 3-char backup code).',
                        'Once paired, use the on-screen Mingle prompt to start a fun conversation!',
                      ]
                  ).map((step, i) => (
                    <Text key={i} style={s.guideStep}>
                      {i + 1}. {step}
                    </Text>
                  ))}
                </View>
              );
            })()}

            <View style={s.missionList}>
              <Text style={s.missionHeader}>OPTIONAL ARRIVAL MINI-MISSIONS (NO POINTS)</Text>
              {ARRIVAL_MISSIONS.map((m, idx) => {
                const done = completedMissions.includes(idx);
                return (
                  <Pressable
                    key={idx}
                    style={[s.missionItem, done && s.missionItemDone]}
                    onPress={() => toggleMission(idx)}
                  >
                    <CheckCircle2
                      size={18}
                      color={done ? Colors.accent.copper : Colors.text.muted}
                    />
                    <Text style={[s.missionText, done && s.missionTextDone]}>{m}</Text>
                  </Pressable>
                );
              })}
            </View>
            </View>
          </>
        )}

        {canUseConnections ? (
          <TouchableOpacity style={s.tapsBtn} onPress={() => setTapsDrawerOpen(true)}>
            <Users size={18} color="#FFF" />
            <Text style={s.tapsBtnText}>Open Taps Tonight & Connections</Text>
          </TouchableOpacity>
        ) : null}

        {isLockedInGame ? (
          <View style={s.lockedHubNotice}>
            <Lock size={15} color={Colors.text.copper} />
            <Text style={s.lockedHubText}>
              Locked in active round until it ends
            </Text>
          </View>
        ) : (
          <TouchableOpacity style={s.backBtn} onPress={() => router.replace('/(tabs)')}>
            <Text style={s.backBtnText}>Return to Event Hub</Text>
          </TouchableOpacity>
        )}
      </ScrollView>

      {canUseConnections && myAttendee && currentUserId ? (
        <TapsTonightDrawer
          visible={tapsDrawerOpen}
          eventId={eventId}
          userId={currentUserId}
          exchangeService={exchangeService}
          onClose={() => setTapsDrawerOpen(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background.black },
  center: { flex: 1, backgroundColor: Colors.background.black, justifyContent: 'center', alignItems: 'center' },
  scroll: { padding: Spacing.md, gap: Spacing.md, paddingBottom: Spacing.xl },
  errText: { color: Colors.accent.crimson, fontSize: 16, fontWeight: '700' },
  hostCompactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.darkSteel,
    borderBottomWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  hostHeaderTitle: {
    color: Colors.text.primary,
    fontSize: 16,
    fontWeight: '800',
  },
  hostHeaderMeta: {
    color: Colors.text.secondary,
    fontSize: 14,
    marginTop: 2,
  },
  hostHeaderCode: {
    color: Colors.text.copper,
    fontWeight: '800',
  },
  shareRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around' },
  shareCode: { color: Colors.accent.copper, fontSize: 22, fontWeight: '900', letterSpacing: 2 },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: BorderRadius.md,
  },
  qrHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
  },
  syncHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    paddingHorizontal: 9,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
  },
  syncHeaderBtnText: { color: Colors.text.copper, fontWeight: '800', fontSize: 13 },
  qrHeaderBtnText: { color: Colors.text.copper, fontWeight: '800', fontSize: 14 },
  shareBtnText: { color: '#FFF', fontWeight: '800', fontSize: 14 },
  qrHelperText: {
    fontSize: 14,
    color: Colors.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  qrPairGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  qrCard: {
    flex: 1,
    minWidth: 230,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 14,
    alignItems: 'center',
    gap: 10,
  },
  enlargeQrBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(82, 98, 255, 0.16)',
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  enlargeQrText: { fontSize: 13, fontWeight: '800', color: Colors.text.copper },
  enlargedSafe: {
    flex: 1,
    backgroundColor: Colors.background.black,
    padding: Spacing.md,
  },
  enlargedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  enlargedTitle: {
    flex: 1,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.text.primary,
  },
  enlargedCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    paddingHorizontal: Spacing.md,
  },
  enlargedLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.text.secondary,
    letterSpacing: 1,
  },
  enlargedCode: {
    fontSize: 34,
    fontWeight: '900',
    color: Colors.text.copper,
    letterSpacing: 4,
  },
  modalSafe: { flex: 1, backgroundColor: Colors.background.black },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.md,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border.steelGray,
  },
  modalTitle: { fontSize: 18, fontWeight: '800', color: Colors.text.primary },
  modalCloseBtn: {
    padding: 7,
    borderRadius: BorderRadius.full,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  modalScroll: { padding: Spacing.md, gap: Spacing.md, paddingBottom: 40 },
  modalCodesCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 14,
  },
  modalShareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 12,
  },
  modalDeleteBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 92, 122, 0.12)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
    borderRadius: BorderRadius.md,
    paddingVertical: 13,
    marginTop: Spacing.sm,
  },
  modalDeleteText: { color: Colors.accent.crimson, fontWeight: '800', fontSize: 16 },
  guestHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  tapCodePill: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignItems: 'center',
  },
  tapCodeLabel: { fontSize: 12, fontWeight: '800', color: Colors.text.secondary, letterSpacing: 0.5 },
  tapCodeVal: { fontSize: 16, fontWeight: '900', color: Colors.text.copper, letterSpacing: 2 },
  guestHowToBox: {
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 10,
    gap: 8,
  },
  guestHowToHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  guestHowToTitle: { flex: 1, fontSize: 14, fontWeight: '700', color: Colors.text.primary },
  guestHowToStep: { fontSize: 14, color: Colors.text.secondary, lineHeight: 19 },
  builderCard: {
    margin: Spacing.md,
    marginBottom: 0,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  builderTitle: { color: Colors.accent.copper, fontSize: 13, fontWeight: '800', letterSpacing: 0.8 },
  skinChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  skinChipActive: { borderColor: Colors.accent.copper, backgroundColor: 'rgba(90, 107, 255, 0.16)' },
  skinChipText: { color: Colors.text.secondary, fontSize: 14, fontWeight: '700' },
  skinChipTextActive: { color: Colors.accent.copper },
  skinTagline: { color: Colors.text.secondary, fontSize: 14 },
  addRoundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.accent.copper,
    paddingVertical: 12,
    borderRadius: BorderRadius.md,
  },
  addRoundText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  headerBox: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 12,
  },
  headerTitle: { color: Colors.text.primary, fontSize: 17, fontWeight: '800' },
  headerSub: { color: Colors.text.secondary, fontSize: 14, marginTop: 2 },
  liveCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 2,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 10,
  },
  liveBadge: { color: Colors.accent.copper, fontWeight: '800', fontSize: 14 },
  liveCardTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  socialTimerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.16)',
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  socialTimerText: { color: '#FFFFFF', fontSize: 14, fontWeight: '900' },
  pausedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(251, 191, 36, 0.2)',
    borderWidth: 1,
    borderColor: '#F59E0B',
    borderRadius: BorderRadius.sm,
    paddingVertical: 7,
  },
  pausedBannerText: { color: '#FDE68A', fontSize: 14, fontWeight: '800', letterSpacing: 0.6 },
  promoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(251, 191, 36, 0.18)',
    borderWidth: 1,
    borderColor: '#FBBF24',
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  promoBannerText: { color: '#FDE68A', fontSize: 15, fontWeight: '800', flex: 1 },
  mingleMatchCard: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    borderRadius: BorderRadius.md,
    padding: Spacing.md,
    gap: 8,
  },
  mingleLabel: { fontSize: 12, fontWeight: '800', color: Colors.text.copper, letterSpacing: 0.8 },
  minglePartners: { fontSize: 20, fontWeight: '900', color: '#FFFFFF' },
  minglePromptBox: {
    backgroundColor: 'rgba(10,10,16,0.65)',
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 4,
  },
  minglePromptLabel: { fontSize: 12, fontWeight: '800', color: Colors.accent.emerald, letterSpacing: 0.6 },
  minglePromptText: { fontSize: 15, fontWeight: '700', color: '#FFFFFF', lineHeight: 22 },
  roleText: { color: Colors.text.primary, fontSize: 19, fontWeight: '800' },
  targetText: { color: Colors.text.secondary, fontSize: 16, fontWeight: '700' },
  codeBox: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
    alignItems: 'center',
  },
  codeLabel: { fontSize: 12, color: Colors.text.secondary, fontWeight: '800' },
  codeText: { fontSize: 28, color: Colors.accent.copper, fontWeight: '900', letterSpacing: 4 },
  tapRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  tapInput: {
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    color: Colors.text.primary,
    fontWeight: '800',
    fontSize: 15,
    textAlign: 'center',
  },
  tapBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 16,
    paddingVertical: 11,
    justifyContent: 'center',
  },
  tapBtnText: { color: '#FFF', fontWeight: '800', fontSize: 15 },
  tapFeedback: { color: Colors.accent.copper, fontSize: 14, fontWeight: '700', textAlign: 'center' },
  tapFeedbackSuccess: { color: '#34D399' },
  tapFeedbackWarning: { color: '#FBBF24' },
  matchedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.18)',
    borderWidth: 1,
    borderColor: '#34D399',
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  matchedBannerTitle: { color: '#6EE7B7', fontSize: 13, fontWeight: '900', letterSpacing: 0.4 },
  matchedBannerSub: { color: '#D1FAE5', fontSize: 12, marginTop: 2 },
  bumpCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  bumpCardActive: {
    backgroundColor: '#34D399',
    borderColor: '#A7F3D0',
  },
  bumpIconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bumpTitle: { color: '#FFFFFF', fontSize: 14, fontWeight: '900', letterSpacing: 0.4 },
  bumpSub: { color: 'rgba(255, 255, 255, 0.85)', fontSize: 12, lineHeight: 17, marginTop: 2 },
  simBumpBtn: {
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  simBumpBtnText: { color: '#FFFFFF', fontSize: 12, fontWeight: '800' },
  codeBackupBox: {
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: BorderRadius.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  codeBackupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  codeBackupHeaderText: {
    flex: 1,
    color: Colors.text.secondary,
    fontSize: 13,
    fontWeight: '800',
  },
  codeBackupBody: {
    marginTop: 8,
  },
  emptyCard: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: Spacing.lg,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: { color: Colors.text.primary, fontSize: 17, fontWeight: '800' },
  emptySub: { color: Colors.text.secondary, fontSize: 14, textAlign: 'center', lineHeight: 20 },
  missionList: { width: '100%', gap: 8, marginTop: 8 },
  missionHeader: { color: Colors.accent.copper, fontSize: 12, fontWeight: '800', letterSpacing: 0.8 },
  missionItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  missionItemDone: { borderColor: Colors.accent.copper, opacity: 0.75 },
  missionText: { flex: 1, color: Colors.text.primary, fontSize: 15 },
  missionTextDone: { textDecorationLine: 'line-through', color: Colors.text.secondary },
  tapsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
  },
  tapsBtnText: { color: '#FFF', fontWeight: '800', fontSize: 16 },
  backBtn: {
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  backBtnText: { color: Colors.text.secondary, fontWeight: '800', fontSize: 16 },
  roomModeBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingTop: Spacing.sm,
    paddingBottom: Spacing.sm,
  },
  roomModeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.full,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  roomModeBtnActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  roomModeText: { color: Colors.text.secondary, fontSize: 14, fontWeight: '800' },
  roomModeTextActive: { color: '#FFFFFF' },
  guideCard: {
    width: '100%',
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: Colors.accent.copper,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 6,
    marginTop: 4,
  },
  guideHeader: {
    color: Colors.text.copper,
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  guideTagline: {
    color: Colors.text.primary,
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  guideStep: {
    color: Colors.text.secondary,
    fontSize: 14,
    lineHeight: 19,
  },
  deleteEventBtn: {
    padding: 10,
    borderRadius: BorderRadius.md,
    backgroundColor: 'rgba(255, 92, 122, 0.14)',
    borderWidth: 1,
    borderColor: Colors.accent.crimson,
  },
  visualRoleWrap: {
    alignItems: 'center',
    paddingVertical: 10,
    gap: 6,
  },
  visualIconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 3,
    borderColor: '#FFFFFF',
  },
  visualRoleLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.text.secondary,
    letterSpacing: 1,
  },
  findTargetBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: BorderRadius.md,
    padding: 12,
  },
  findTargetIconCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: Colors.accent.copper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  findLabel: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.text.copper,
    letterSpacing: 0.8,
  },
  lockBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.accent.copper,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.xs,
    borderRadius: BorderRadius.md,
  },
  lockBannerText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  lockedHubNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  lockedHubText: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '700',
  },
  hostPlayBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
    borderRadius: BorderRadius.md,
  },
  hostPlayBarLeft: {
    flex: 1,
    gap: 1,
  },
  hostPlayBarTitle: {
    color: Colors.text.primary,
    fontSize: 14,
    fontWeight: '800',
  },
  hostPlayBarSub: {
    color: Colors.text.secondary,
    fontSize: 12,
    fontWeight: '600',
  },
  hostSocialPillBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: Spacing.md,
    marginTop: Spacing.xs,
  },
});