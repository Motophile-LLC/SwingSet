import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import {
  Award,
  Camera,
  Clock,
  Crown,
  FileText,
  Flame,
  Gavel,
  Shield,
  Skull,
  Sparkles,
  Trophy,
  Type,
  Users,
  Zap,
} from 'lucide-react-native';
import { BorderRadius, Colors, Spacing } from '@/constants/theme';
import {
  formatPublicRecapHeadline,
  HostRecapAccent,
  HostRoundRecapData,
} from '@/src/components/HostRoundRecapCard';
import { QrCodeSvg } from '@/src/components/QrCodeSvg';
import {
  formatMysteryClock,
  MYSTERY_PHASE_META,
  NoirColors,
} from '@/src/data/murderMysteryMeta';
import {
  LUDIVIC_HOUSE_ADS,
  buildSpotlightMixWithRecap,
  LudivicHouseAd,
} from '@/src/data/ludivicHouseAds';
import { getEventInviteQrValue } from '@/src/lib/qrPayloads';
import { supabase } from '@/src/lib/supabase';
import {
  EventTvState,
  TvRoundRecapPayload,
  normalizeEventTvConfig,
} from '@/src/types/tvStudio';

const THEME_ACCENTS: Record<string, string> = {
  electric: '#5A6BFF',
  noir_crimson: '#E11D48',
  gold_gala: '#F59E0B',
  emerald_lounge: '#10B981',
  clean_mono: '#E2E8F0',
};

const RECAP_ACCENT_STYLES: Record<HostRecapAccent, { border: string; label: string; bg: string }> = {
  gold: {
    border: '#F59E0B',
    label: '#FDE68A',
    bg: 'rgba(245, 158, 11, 0.14)',
  },
  emerald: {
    border: '#10B981',
    label: '#6EE7B7',
    bg: 'rgba(16, 185, 129, 0.14)',
  },
  copper: {
    border: '#5A6BFF',
    label: '#C7D2FE',
    bg: 'rgba(90, 107, 255, 0.16)',
  },
  crimson: {
    border: '#E11D48',
    label: '#FDA4AF',
    bg: 'rgba(225, 29, 72, 0.16)',
  },
};

function maskVowelsForTv(phrase?: string | null): string {
  return String(phrase || '')
    .toUpperCase()
    .replace(/[AEIOU]/g, '_');
}

export default function UniversalBigScreenTvRoute() {
  const params = useLocalSearchParams<{ inviteCode: string }>();
  const inviteCode = decodeURIComponent(String(params.inviteCode || '')).trim().toUpperCase();

  const [loading, setLoading] = useState(true);
  const [tvState, setTvState] = useState<EventTvState | null>(null);
  const [liveTrivia, setLiveTrivia] = useState<any>(null);
  const [liveWord, setLiveWord] = useState<any>(null);
  const [liveParty, setLiveParty] = useState<any>(null);
  const [liveRecap, setLiveRecap] = useState<TvRoundRecapPayload | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [freezeAlert, setFreezeAlert] = useState<string | null>(null);
  const [photoIdx, setPhotoIdx] = useState(0);
  const freezeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastRecapKeyRef = useRef('');

  const fetchState = useCallback(async () => {
    if (!inviteCode) {
      setLoading(false);
      return;
    }
    try {
      const { data, error } = await supabase.rpc('get_event_tv_state', {
        p_invite_code: inviteCode,
      });
      if (!error) {
        setTvState((data as EventTvState | null) || null);
      }
    } finally {
      setLoading(false);
    }
  }, [inviteCode]);

  useEffect(() => {
    void fetchState();
    const poll = setInterval(() => void fetchState(), 5000);
    return () => clearInterval(poll);
  }, [fetchState]);

  type TvPhotoSlide = { url: string; caption: string; by: string };

  const tvCfg = tvState ? normalizeEventTvConfig(tvState.event.tv_config) : null;
  const tvMode = tvState?.event?.active_mode || 'social';

  const activeRecap: HostRoundRecapData | null = (() => {
    if (!tvState?.event) return null;
    if (tvMode === 'trivia') {
      if (liveTrivia?.phase !== 'round_complete') return null;
      const cand = liveTrivia.roundRecap || (liveRecap?.mode === 'trivia' ? liveRecap.recap : null);
      return cand && (cand.micOpener || cand.highlights?.length) ? cand : null;
    }
    if (tvMode === 'word_games') {
      if (liveWord?.phase !== 'round_complete') return null;
      const cand = liveWord.roundRecap || (liveRecap?.mode === 'word_games' ? liveRecap.recap : null);
      return cand && (cand.micOpener || cand.highlights?.length) ? cand : null;
    }
    if (tvMode === 'party') {
      const cp = liveParty || tvState.party?.catchphrase;
      const cpPhase = cp?.phase || cp?.status;
      if (cpPhase === 'round_over' || cpPhase === 'match_over') {
        const cand = liveParty?.roundRecap || (liveRecap?.mode === 'party' ? liveRecap.recap : null);
        return cand && (cand.micOpener || cand.highlights?.length) ? cand : null;
      }
      if (cpPhase === 'playing') return null;
      if (tvState.party?.telestrations?.status === 'completed' && liveRecap?.mode === 'party' && liveRecap?.recap) {
        return liveRecap.recap;
      }
      return null;
    }
    if (tvMode === 'social') {
      if (tvState.social?.active_block?.state === 'active') return null;
      return liveRecap?.mode === 'social' && liveRecap?.recap ? liveRecap.recap : null;
    }
    if (tvMode === 'photos') {
      return liveRecap?.mode === 'photos' && liveRecap?.recap ? liveRecap.recap : null;
    }
    return null;
  })();

  const activeRecapKey = activeRecap
    ? `${tvMode}|${activeRecap.gameTitle}|${activeRecap.roundLabel}|${activeRecap.micOpener}`
    : '';

  useEffect(() => {
    if (!activeRecapKey) {
      lastRecapKeyRef.current = '';
      return;
    }
    if (activeRecapKey !== lastRecapKeyRef.current) {
      lastRecapKeyRef.current = activeRecapKey;
      setPhotoIdx(0);
    }
  }, [activeRecapKey]);

  const allPhotos: TvPhotoSlide[] = tvState && tvCfg
    ? [
        ...tvState.photos.map((p) => ({
          url: p.image_data_url,
          caption: p.story_caption || p.slot_prompt || 'Event Photo',
          by: p.display_name,
        })),
        ...tvCfg.sponsor_photos.map((sp) => ({
          url: sp.url,
          caption: sp.caption || tvState.event.title,
          by: 'Host Spotlight',
        })),
      ]
    : [];

  const spotlightSlides = buildSpotlightMixWithRecap(allPhotos, activeRecap, LUDIVIC_HOUSE_ADS);
  const welcomeSlides = buildSpotlightMixWithRecap(allPhotos, null, LUDIVIC_HOUSE_ADS);
  const activeSlideIndex = spotlightSlides.length ? photoIdx % spotlightSlides.length : 0;
  const activeSlide = spotlightSlides[activeSlideIndex];

  // Auto-advance spotlight slides (12s on Round Recap, 7s on Photo/Promo slides)
  useEffect(() => {
    const delayMs = activeSlide?.kind === 'recap' ? 12000 : 7000;
    const t = setTimeout(() => setPhotoIdx((i) => i + 1), delayMs);
    return () => clearTimeout(t);
  }, [activeSlide?.kind, photoIdx]);

  // Countdown clock for Murder Mystery when active
  const mysterySess = tvState?.murder_mystery?.session;
  useEffect(() => {
    const compute = () => {
      if (!mysterySess) return 0;
      if (mysterySess.paused_remaining_sec !== null && mysterySess.paused_remaining_sec !== undefined) {
        return Math.max(0, mysterySess.paused_remaining_sec);
      }
      if (!mysterySess.phase_ends_at) return 0;
      return Math.max(
        0,
        Math.floor((new Date(mysterySess.phase_ends_at).getTime() - Date.now()) / 1000)
      );
    };
    setRemainingSec(compute());
    if (!mysterySess?.phase_ends_at || mysterySess.paused_remaining_sec !== null) return;
    const t = setInterval(() => setRemainingSec(compute()), 1000);
    return () => clearInterval(t);
  }, [
    mysterySess?.phase_ends_at,
    mysterySess?.paused_remaining_sec,
    mysterySess?.phase,
  ]);

  // Subscribe to TV studio, Trivia, Word Games, Party, Photos, and Murder Mystery Realtime channels
  const eventId = tvState?.event?.id;
  const mysterySessionId = mysterySess?.id;

  useEffect(() => {
    if (!eventId) return;

    const studioCh = supabase
      .channel(`tv_studio:${eventId}`)
      .on('broadcast', { event: 'tv_config_updated' }, () => void fetchState())
      .on('broadcast', { event: 'mode_changed' }, () => void fetchState())
      .on('broadcast', { event: 'round_recap' }, ({ payload }: { payload: TvRoundRecapPayload }) => {
        setLiveRecap(payload?.recap ? payload : null);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void studioCh.send({ type: 'broadcast', event: 'tv_recap_request_sync', payload: {} });
        }
      });

    const triviaCh = supabase
      .channel(`trivia:${eventId}`)
      .on('broadcast', { event: 'trivia_state' }, ({ payload }: { payload: any }) => {
        setLiveTrivia(payload);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void triviaCh.send({ type: 'broadcast', event: 'trivia_request_sync', payload: {} });
        }
      });

    const wordCh = supabase
      .channel(`word_game:${eventId}`)
      .on('broadcast', { event: 'word_game_state' }, ({ payload }: { payload: any }) => {
        setLiveWord(payload?.state || payload);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void wordCh.send({ type: 'broadcast', event: 'word_game_request_sync', payload: {} });
        }
      });

    const partyCh = supabase
      .channel(`party_mode:${eventId}`)
      .on('broadcast', { event: 'party_state' }, ({ payload }: { payload: any }) => {
        setLiveParty(payload?.state || payload);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void partyCh.send({ type: 'broadcast', event: 'party_request_sync', payload: {} });
        }
      });

    const photoCh = supabase
      .channel(`photos:${eventId}`)
      .on('broadcast', { event: 'photo_refresh' }, () => void fetchState())
      .on('broadcast', { event: 'photo_config' }, () => void fetchState())
      .subscribe();

    return () => {
      void supabase.removeChannel(studioCh);
      void supabase.removeChannel(triviaCh);
      void supabase.removeChannel(wordCh);
      void supabase.removeChannel(partyCh);
      void supabase.removeChannel(photoCh);
    };
  }, [eventId, fetchState]);

  useEffect(() => {
    if (!mysterySessionId) return;

    const ch = supabase
      .channel(`room:${mysterySessionId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'MURDER_TRIGGERED' }, () => void fetchState())
      .on('broadcast', { event: 'BREAKING_NEWS_FREEZE' }, ({ payload }: { payload: any }) => {
        setFreezeAlert(payload?.actor_name || 'Paparazzi Flash');
        if (freezeTimerRef.current) clearTimeout(freezeTimerRef.current);
        freezeTimerRef.current = setTimeout(() => setFreezeAlert(null), 5000);
        void fetchState();
      })
      .on('broadcast', { event: 'THE_WILL_OPENED' }, () => void fetchState())
      .on('broadcast', { event: 'BALLOT_PROGRESS' }, () => void fetchState())
      .subscribe();

    return () => {
      void supabase.removeChannel(ch);
      if (freezeTimerRef.current) clearTimeout(freezeTimerRef.current);
    };
  }, [fetchState, mysterySessionId]);

  if (loading) {
    return (
      <SafeAreaView style={s.center}>
        <ActivityIndicator size="large" color={Colors.accent.copper} />
        <Text style={s.loadingText}>Connecting Ludivic Big Screen...</Text>
      </SafeAreaView>
    );
  }

  if (!tvState) {
    return (
      <SafeAreaView style={s.center}>
        <Text style={s.heroTitle}>Event Not Found</Text>
        <Text style={s.subText}>
          No active Ludivic event matched invite code “{inviteCode || '---'}”.
        </Text>
      </SafeAreaView>
    );
  }

  const ev = tvState.event;
  const cfg = tvCfg!;
  const accentColor = THEME_ACCENTS[cfg.theme_preset] || THEME_ACCENTS.electric;
  const headline = cfg.headline || ev.title;
  const activeMode = ev.active_mode || 'social';
  const effectiveScreen = cfg.screen_mode;

  const renderRecapSlideContent = (recap: HostRoundRecapData) => {
    const opener = formatPublicRecapHeadline(recap.micOpener);
    return (
      <View style={s.recapBox}>
        <View style={s.recapHeadRow}>
          <View style={s.recapPill}>
            <Text style={s.recapPillText}>ROUND RECAP</Text>
          </View>
          <Text style={s.recapGameTitle}>
            {recap.gameTitle} • {recap.roundLabel}
          </Text>
        </View>
        {opener ? <Text style={s.recapOpener}>{opener}</Text> : null}
        {recap.highlights.length > 0 ? (
          <View style={s.recapGrid}>
            {recap.highlights.map((item, idx) => {
              const palette = RECAP_ACCENT_STYLES[item.accent || 'copper'];
              return (
                <View
                  key={`${item.label}-${idx}`}
                  style={[
                    s.recapHighlightCard,
                    { borderLeftColor: palette.border, backgroundColor: palette.bg },
                  ]}
                >
                  <Text style={[s.recapHighlightLabel, { color: palette.label }]}>
                    {item.label.toUpperCase()}
                  </Text>
                  <Text style={s.recapHighlightHeadline}>{item.headline}</Text>
                  {item.detail ? (
                    <Text style={s.recapHighlightDetail}>{item.detail}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    );
  };

  const renderHouseAdContent = (ad: LudivicHouseAd) => (
    <View style={[s.houseAdBox, { borderColor: accentColor }]}>
      <View style={s.houseAdLeft}>
        <View style={s.houseAdBrandRow}>
          <Image source={require('@/assets/ludivic-logo.png')} style={s.houseAdLogo} resizeMode="contain" />
          <View>
            <Text style={s.houseAdBrandName}>LUDIVIC</Text>
            <Text style={s.houseAdBrandTag}>Your community, in play.</Text>
          </View>
        </View>
        <View style={s.houseAdEyebrowPill}>
          <Text style={s.houseAdEyebrow}>{ad.eyebrow}</Text>
        </View>
        <Text style={s.houseAdHeadline}>{ad.headline}</Text>
        <Text style={[s.houseAdAccent, { color: accentColor }]}>{ad.accentLine}</Text>
        {ad.latinRoots ? (
          <View style={s.houseAdRootsRow}>
            {ad.latinRoots.map((root, idx) => (
              <React.Fragment key={root.word}>
                <View style={[s.houseAdRootCard, { borderColor: accentColor }]}>
                  <Text style={s.houseAdRootWord}>{root.word}</Text>
                  <Text style={s.houseAdRootMeaning}>{root.meaning}</Text>
                </View>
                {idx === 0 ? <Text style={[s.houseAdPlus, { color: accentColor }]}>+</Text> : null}
              </React.Fragment>
            ))}
          </View>
        ) : null}
        {ad.modeTags ? (
          <View style={s.houseAdModesRow}>
            {ad.modeTags.map((tag) => (
              <View key={tag} style={[s.houseAdModePill, { borderColor: accentColor }]}>
                <Text style={s.houseAdModeText}>{tag}</Text>
              </View>
            ))}
          </View>
        ) : null}
        <Text style={s.houseAdBody}>{ad.body}</Text>
      </View>

      <View style={[s.houseAdQrCol, { borderColor: accentColor }]}>
        <Text style={s.houseAdCta}>{ad.ctaLabel}</Text>
        <QrCodeSvg value={getEventInviteQrValue(ev.invite_code)} size={168} quietZone={10} />
        <Text style={s.houseAdCode}>{ev.invite_code}</Text>
        <View style={[s.houseAdUrlPill, { backgroundColor: accentColor }]}>
          <Text style={s.houseAdUrlText}>ludivic.com</Text>
        </View>
      </View>
    </View>
  );

  const renderSpotlightPanel = (title: string, options?: { includeRecap?: boolean }) => {
    const slides = options?.includeRecap === false ? welcomeSlides : spotlightSlides;
    const idx = slides.length ? photoIdx % slides.length : 0;
    const slide = slides[idx];
    return (
      <View style={[s.rosterPanel, { borderColor: accentColor }]}>
        <View style={s.panelHead}>
          <Sparkles size={22} color={accentColor} />
          <Text style={[s.panelTitle, { color: accentColor }]}>{title}</Text>
        </View>
        {slide.kind === 'recap' ? (
          <View style={{ gap: 10 }}>
            {renderRecapSlideContent(slide.recap)}
            <Text style={s.suspectMeta}>
              Round Recap • {idx + 1} of {slides.length} • Cycling with Spotlight
            </Text>
          </View>
        ) : slide.kind === 'host' ? (
          <View style={{ gap: 10, alignItems: 'center' }}>
            <Image source={{ uri: slide.slide.url }} style={s.heroPhoto} resizeMode="contain" />
            <Text style={s.clueBody}>{slide.slide.caption}</Text>
            <Text style={s.suspectMeta}>
              Shared by {slide.slide.by} • {idx + 1} of {slides.length}
            </Text>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {renderHouseAdContent(slide.ad)}
            <Text style={s.suspectMeta}>
              Ludivic Promo • {idx + 1} of {slides.length}
            </Text>
          </View>
        )}
      </View>
    );
  };

  const renderLeaderboardPanel = () => (
    <View style={[s.panel, { borderColor: accentColor }]}>
      <View style={s.panelHead}>
        <Trophy size={22} color={NoirColors.gold} />
        <Text style={[s.panelTitle, { color: accentColor }]}>EVENT LEADERBOARD</Text>
      </View>
      {tvState.leaderboard.length === 0 ? (
        <Text style={s.subText}>Scores appear live as guests tap, play Trivia, and snap photos!</Text>
      ) : (
        <View style={{ gap: 8 }}>
          {tvState.leaderboard.map((row, idx) => (
            <View key={row.user_id} style={s.leaderRow}>
              <Text style={s.leaderRank}>#{idx + 1}</Text>
              <View style={{ flex: 1 }}>
                <Text style={s.leaderName}>{row.display_name}</Text>
                <Text style={s.leaderMeta}>
                  Trivia {row.trivia_points} • Taps {row.taps_count} • Photos {row.photos_count} • Awards {row.awards_count}
                </Text>
              </View>
              <Text style={s.leaderPts}>{row.total_points} pts</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );

  const renderMurderMystery = () => {
    const mm = tvState.murder_mystery;
    if (!mm) return renderLeaderboardPanel();
    const sess = mm.session;
    const phase = sess?.phase || 'lobby';
    const progress = mm.progress;
    const roster = mm.cast_roster || [];
    const publicClues = mm.public_clues || [];
    const publicFeed = mm.public_feed || [];
    const results = sess?.results_summary;
    const revealStep = phase === 'completed' ? 4 : Math.max(1, sess?.reveal_step || 1);

    if (phase === 'lobby') {
      return (
        <View style={s.splitRow}>
          <View style={s.qrPanel}>
            <Text style={s.panelTitle}>JOIN THE MYSTERY</Text>
            <QrCodeSvg value={getEventInviteQrValue(ev.invite_code)} size={210} quietZone={14} />
            <Text style={s.codeBig}>{ev.invite_code}</Text>
          </View>
          <View style={s.rosterPanel}>
            <View style={s.panelHead}>
              <Users size={22} color={NoirColors.gold} />
              <Text style={s.panelTitle}>CHECKED-IN GUESTS ({mm.lobby_guests.length})</Text>
            </View>
            <View style={s.guestGrid}>
              {mm.lobby_guests.map((g) => (
                <View key={g.user_id} style={s.guestChip}>
                  <Text style={s.guestChipText}>{g.display_name}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      );
    }

    if (phase === 'act1_mingle') {
      return (
        <View style={s.act1Box}>
          <Sparkles size={40} color={NoirColors.gold} />
          <Text style={s.heroTitle}>
            WELCOME TO {(mm.pack_title || 'MYSTERY NIGHT').toUpperCase()}
          </Text>
          <Text style={s.subText}>
            Mingle, follow your phone Dossier, and complete your 3 Social Objectives!
          </Text>
          {progress ? (
            <View style={s.progressBox}>
              <Text style={s.progressText}>
                ROOM OBJECTIVES: {progress.objectives_completed} / {progress.objectives_total}
              </Text>
            </View>
          ) : null}
        </View>
      );
    }

    if (phase === 'murder_reveal') {
      return (
        <View style={s.murderBox}>
          <Skull size={64} color="#FFFFFF" />
          <Text style={s.murderTag}>BREAKING NEWS</Text>
          <Text style={s.murderHeadline}>
            {(mm.victim_name || 'THE VICTIM').toUpperCase()} IS DEAD!
          </Text>
          <Text style={s.murderSub}>{mm.victim_cause_of_death}</Text>
        </View>
      );
    }

    if (phase === 'act2_investigation') {
      return (
        <View style={s.splitRow}>
          <View style={s.rosterPanel}>
            <Text style={s.panelTitle}>SUSPECT MUGSHOT BOARD ({roster.length})</Text>
            <View style={s.suspectGrid}>
              {roster.map((m) => (
                <View key={m.user_id} style={s.suspectCard}>
                  <Text style={s.suspectChar}>{m.character_name}</Text>
                  <Text style={s.suspectPlayer}>{m.display_name}</Text>
                  <Text style={s.suspectMeta}>{m.archetype}</Text>
                  <View style={s.badgeLine}>
                    {m.lipstick_marks > 0 ? (
                      <View style={[s.tinyBadge, { backgroundColor: NoirColors.crimsonGlow }]}>
                        <Text style={s.tinyBadgeText}>{m.lipstick_marks}/3 MARKS</Text>
                      </View>
                    ) : null}
                    {m.is_off_duty ? (
                      <View style={s.tinyBadge}>
                        <Shield size={11} color={NoirColors.emerald} />
                        <Text style={s.tinyBadgeText}>OFF DUTY</Text>
                      </View>
                    ) : null}
                  </View>
                </View>
              ))}
            </View>
          </View>
          <View style={s.evidencePanel}>
            <View style={s.panelHead}>
              <FileText size={20} color={NoirColors.gold} />
              <Text style={s.panelTitle}>FORENSIC EVIDENCE BOARD</Text>
            </View>
            {publicClues.map((c) => (
              <View key={c.id} style={s.clueRow}>
                <Text style={s.clueBadge}>CLUE #{c.clue_number}</Text>
                <Text style={s.clueBody}>{c.clue_text}</Text>
              </View>
            ))}
            {publicFeed.map((f) => (
              <View key={f.id} style={s.feedRow}>
                <Text style={s.feedBody}>{f.payload?.summary_text || f.power_code}</Text>
              </View>
            ))}
          </View>
        </View>
      );
    }

    if (phase === 'voting') {
      return (
        <View style={s.votingBox}>
          <Gavel size={54} color={NoirColors.gold} />
          <Text style={s.heroTitle}>POLICE HAVE ARRIVED — SUBMIT YOUR BALLOT</Text>
          {progress ? (
            <View style={s.progressBox}>
              <Text style={s.progressText}>
                BALLOTS: {progress.ballots_submitted} / {progress.total_voters}
              </Text>
            </View>
          ) : null}
        </View>
      );
    }

    if ((phase === 'solution_reveal' || phase === 'completed') && results) {
      return (
        <View style={{ gap: 18 }}>
          <View style={s.revealRow}>
            <View style={s.evidencePanel}>
              <Text style={s.panelTitle}>BEAT 1 • ACCUSATION TALLY</Text>
              {results.accused_tally.map((t) => (
                <View key={t.character_id} style={s.tallyRow}>
                  <Text style={s.tallyName}>{t.character_name}</Text>
                  <Text style={s.tallyVotes}>{t.votes} votes</Text>
                </View>
              ))}
            </View>
            {revealStep >= 2 ? (
              <View style={s.killerRevealBox}>
                <Skull size={42} color="#FFFFFF" />
                <Text style={s.murderTag}>THE TRUE KILLER</Text>
                <Text style={s.murderHeadline}>{results.killer_character_name}</Text>
                <Text style={s.killerActor}>Played by {results.killer_display_name}</Text>
                <Text style={s.motiveTv}>{results.true_motive_label}</Text>
              </View>
            ) : null}
          </View>
          {revealStep >= 4 ? (
            <View style={s.podiumBox}>
              <View style={s.panelHead}>
                <Crown size={24} color={NoirColors.gold} />
                <Text style={s.panelTitle}>AWARDS PODIUM</Text>
              </View>
              <View style={s.podiumGrid}>
                <View style={s.podiumCard}>
                  <Award size={20} color={NoirColors.emerald} />
                  <Text style={s.podiumLabel}>SUPER SLEUTH</Text>
                  <Text style={s.podiumVal}>
                    {results.super_sleuths.map((w) => w.display_name).join(', ') || 'None'}
                  </Text>
                </View>
                <View style={s.podiumCard}>
                  <Award size={20} color={NoirColors.gold} />
                  <Text style={s.podiumLabel}>BEST ACTOR</Text>
                  <Text style={s.podiumVal}>
                    {results.best_actor_winners.map((w) => w.display_name).join(', ') || 'No votes'}
                  </Text>
                </View>
                <View style={s.podiumCard}>
                  <Award size={20} color={Colors.text.copper} />
                  <Text style={s.podiumLabel}>BEST DRESSED</Text>
                  <Text style={s.podiumVal}>
                    {results.best_dressed_winners.map((w) => w.display_name).join(', ') || 'No votes'}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}
        </View>
      );
    }

    return renderLeaderboardPanel();
  };

  const renderMainBody = () => {
    if (effectiveScreen === 'leaderboard') {
      return renderLeaderboardPanel();
    }

    if (effectiveScreen === 'welcome') {
      return (
        <View style={s.splitRow}>
          <View style={s.qrPanel}>
            <Text style={[s.panelTitle, { color: accentColor }]}>JOIN THE ROOM</Text>
            <QrCodeSvg value={getEventInviteQrValue(ev.invite_code)} size={210} quietZone={14} />
            <Text style={s.codeBig}>{ev.invite_code}</Text>
            <Text style={s.subText}>{cfg.subtitle || `${tvState.attendees.length} guests checked in`}</Text>
          </View>
          {renderSpotlightPanel('HOST & LUDIVIC SPOTLIGHT', { includeRecap: false })}
        </View>
      );
    }

    if (effectiveScreen === 'photos' || activeMode === 'photos') {
      return (
        <View style={s.splitRow}>
          {renderSpotlightPanel(activeRecap ? 'PHOTO STORY RECAP & WALL' : 'LIVE PHOTO & PROMO WALL')}
          {cfg.show_leaderboard ? renderLeaderboardPanel() : null}
        </View>
      );
    }

    if (activeMode === 'murder_mystery') {
      return renderMurderMystery();
    }

    if (activeMode === 'trivia') {
      const q = liveTrivia?.activeQuestion;
      const triviaPhase = liveTrivia?.phase || 'lobby';
      const revealed = triviaPhase === 'revealed';
      const triviaActive = Boolean(q) && (triviaPhase === 'question' || triviaPhase === 'revealed');
      return (
        <View style={s.splitRow}>
          {triviaActive ? (
            <View style={[s.rosterPanel, { borderColor: accentColor }]}>
              <View style={s.panelHead}>
                <Trophy size={22} color={accentColor} />
                <Text style={[s.panelTitle, { color: accentColor }]}>LIVE TRIVIA</Text>
              </View>
              <View style={{ gap: 10 }}>
                <Text style={s.heroTitle}>{q.question || q.prompt}</Text>
                {(q.options || []).map((opt: string, idx: number) => {
                  const isCorrect = revealed && idx === q.correctIndex;
                  return (
                    <View key={idx} style={[s.tallyRow, isCorrect && { borderColor: '#10B981', borderWidth: 2 }]}>
                      <Text style={s.tallyName}>{String.fromCharCode(65 + idx)}. {opt}</Text>
                    </View>
                  );
                })}
              </View>
            </View>
          ) : (
            renderSpotlightPanel(
              triviaPhase === 'round_complete'
                ? activeRecap
                  ? `ROUND ${liveTrivia?.roundNumber || 1} RECAP • NEXT ROUND SOON`
                  : 'BETWEEN ROUNDS • NEXT ROUND SOON'
                : 'TRIVIA LOBBY • SCAN TO JOIN'
            )
          )}
          {cfg.show_leaderboard ? renderLeaderboardPanel() : null}
        </View>
      );
    }

    if (activeMode === 'word_games') {
      const subMode = liveWord?.subMode || 'WORD_ANAGRAM_BLITZ';
      const wordPhase = liveWord?.phase || 'lobby';
      const prompt =
        subMode === 'WORD_ANAGRAM_BLITZ'
          ? Array.isArray(liveWord?.anagramPrompt?.shuffledLetters)
            ? liveWord.anagramPrompt.shuffledLetters.join(' ')
            : liveWord?.anagramPrompt?.scrambled
          : liveWord?.vowelPrompt?.masked || maskVowelsForTv(liveWord?.vowelPrompt?.phrase);
      const wordPlaying = wordPhase === 'playing' && Boolean(prompt);
      const wordAnswer =
        subMode === 'WORD_ANAGRAM_BLITZ'
          ? liveWord?.anagramPrompt?.bonusWord || liveWord?.anagramPrompt?.word
          : liveWord?.vowelPrompt?.phrase || liveWord?.vowelPrompt?.answer;
      return (
        <View style={s.splitRow}>
          {wordPlaying ? (
            <View style={[s.rosterPanel, { borderColor: accentColor }]}>
              <View style={s.panelHead}>
                <Type size={22} color={accentColor} />
                <Text style={[s.panelTitle, { color: accentColor }]}>WORD GAMES</Text>
              </View>
              <Text style={s.codeBig}>{prompt || 'LOBBY'}</Text>
              <Text style={s.subText}>Race to unscramble from your phone!</Text>
            </View>
          ) : (
            renderSpotlightPanel(
              wordPhase === 'round_complete' || wordPhase === 'revealed'
                ? `ROUND COMPLETE${wordAnswer ? ` • ${wordAnswer}` : ''}`
                : 'WORD GAMES • NEXT ROUND SOON'
            )
          )}
          {cfg.show_leaderboard ? renderLeaderboardPanel() : null}
        </View>
      );
    }

    if (activeMode === 'party') {
      const cp = liveParty || tvState.party.catchphrase;
      const cpPhase = cp?.phase || cp?.status || 'lobby';
      const tele = tvState.party.telestrations;
      const hasCpBoard = Boolean(cp && cpPhase !== 'lobby');
      const hasTele = Boolean(tele && tele.status !== 'lobby');
      const partyActive = hasCpBoard || hasTele;
      return (
        <View style={s.splitRow}>
          {partyActive ? (
            <View style={[s.rosterPanel, { borderColor: accentColor }]}>
              <View style={s.panelHead}>
                <Flame size={22} color={accentColor} />
                <Text style={[s.panelTitle, { color: accentColor }]}>PARTY MODE</Text>
              </View>
              {hasCpBoard ? (
                <View style={{ gap: 10 }}>
                  <Text style={s.heroTitle}>
                    Team A {cp.teamAScore ?? cp.team_a_score ?? 0} — Team B {cp.teamBScore ?? cp.team_b_score ?? 0}
                  </Text>
                  <Text style={s.subText}>
                    {cpPhase === 'match_over'
                      ? `TEAM ${cp.winnerTeam || ''} WINS THE MATCH!`
                      : cpPhase === 'round_over'
                        ? `Round ${cp.roundNumber ?? cp.round_number ?? 1} Complete!`
                        : `First to ${cp.pointsToWin ?? cp.points_to_win ?? 7} wins!`}
                  </Text>
                </View>
              ) : tele ? (
                <Text style={s.heroTitle}>Telestrations • {tele.status.toUpperCase()}</Text>
              ) : null}
            </View>
          ) : null}
          {!partyActive || activeRecap
            ? renderSpotlightPanel(activeRecap ? 'ROUND RECAP & SPOTLIGHT' : 'UP NEXT: PARTY MODE • SPOTLIGHT')
            : null}
          {cfg.show_leaderboard ? renderLeaderboardPanel() : null}
        </View>
      );
    }

    // Default: Social Mixer
    const socialIdle = tvState.social.active_block?.state !== 'active';
    return (
      <View style={s.splitRow}>
        <View style={[s.rosterPanel, { borderColor: accentColor }]}>
          <View style={s.panelHead}>
            <Zap size={22} color={accentColor} />
            <Text style={[s.panelTitle, { color: accentColor }]}>SOCIAL MIXER • {tvState.social.total_taps} TAPS</Text>
          </View>
          <Text style={s.heroTitle}>
            {tvState.social.active_block?.title || 'Mingle & Connect via QR or Tap Code'}
          </Text>
          <View style={s.guestGrid}>
            {tvState.attendees.map((g) => (
              <View key={g.user_id} style={s.guestChip}>
                <Text style={s.guestChipText}>{g.display_name}</Text>
              </View>
            ))}
          </View>
        </View>
        {socialIdle || allPhotos.length > 0 || activeRecap
          ? renderSpotlightPanel(activeRecap ? 'ROUND RECAP & SPOTLIGHT' : 'EVENT & LUDIVIC SPOTLIGHT')
          : null}
        {cfg.show_leaderboard ? renderLeaderboardPanel() : null}
      </View>
    );
  };

  return (
    <SafeAreaView style={s.screen}>
      {freezeAlert ? (
        <View style={s.freezeBanner}>
          <Camera size={44} color="#14111D" />
          <Text style={s.freezeTitle}>BREAKING NEWS: PAPARAZZI FREEZE!</Text>
          <Text style={s.freezeSub}>{freezeAlert} snapped a candid photo — FREEZE!</Text>
        </View>
      ) : null}

      <View style={[s.topBar, { borderColor: accentColor }]}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
          {cfg.logo_url ? (
            <Image source={{ uri: cfg.logo_url }} style={s.hostLogo} resizeMode="contain" />
          ) : null}
          <View style={{ flex: 1 }}>
            <Text style={[s.brandTag, { color: accentColor }]}>
              LUDIVIC • CODE {ev.invite_code} • {activeMode.replace('_', ' ').toUpperCase()}
            </Text>
            <Text style={s.packTitle} numberOfLines={1}>{headline}</Text>
          </View>
        </View>

        <View style={s.topRight}>
          {activeMode === 'murder_mystery' &&
          mysterySess &&
          (mysterySess.phase === 'act1_mingle' || mysterySess.phase === 'act2_investigation') ? (
            <View style={s.clockBox}>
              <Clock size={20} color={NoirColors.gold} />
              <Text style={s.clockText}>{formatMysteryClock(remainingSec)}</Text>
            </View>
          ) : null}
          {activeMode === 'murder_mystery' && mysterySess ? (
            <View style={[s.phaseBadge, { backgroundColor: MYSTERY_PHASE_META[mysterySess.phase].accent }]}>
              <Text style={s.phaseBadgeText}>{MYSTERY_PHASE_META[mysterySess.phase].label.toUpperCase()}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <ScrollView contentContainerStyle={s.main}>{renderMainBody()}</ScrollView>

      {cfg.show_ticker && (cfg.ticker_text || cfg.social_links.length > 0) ? (
        <View style={s.tickerBar}>
          <Text style={s.tickerText} numberOfLines={1}>
            {[
              cfg.ticker_text,
              ...(cfg.show_socials ? cfg.social_links.map((l) => `${l.platform}: ${l.label}`) : []),
            ]
              .filter(Boolean)
              .join('   •   ')}
          </Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background.black },
  center: {
    flex: 1,
    backgroundColor: Colors.background.black,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Spacing.xl,
    gap: 12,
  },
  loadingText: { color: Colors.text.secondary, fontSize: 18, fontWeight: '700' },
  freezeBanner: { backgroundColor: NoirColors.gold, padding: 18, alignItems: 'center', gap: 6 },
  freezeTitle: { color: '#14111D', fontSize: 26, fontWeight: '900' },
  freezeSub: { color: '#14111D', fontSize: 16, fontWeight: '800' },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.xl,
    paddingVertical: Spacing.md,
    backgroundColor: NoirColors.velvet,
    borderBottomWidth: 2,
    gap: 16,
  },
  hostLogo: { width: 46, height: 46, borderRadius: 10 },
  brandTag: { fontSize: 13, fontWeight: '900', letterSpacing: 1.4 },
  packTitle: { color: '#FFFFFF', fontSize: 26, fontWeight: '900', marginTop: 2 },
  topRight: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  clockBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  clockText: { color: NoirColors.gold, fontSize: 22, fontWeight: '900' },
  phaseBadge: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: BorderRadius.md },
  phaseBadgeText: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', letterSpacing: 0.8 },
  main: { padding: Spacing.xl, gap: 20 },
  splitRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  panel: {
    minWidth: 320,
    flex: 1,
    backgroundColor: NoirColors.velvetCard,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 12,
  },
  qrPanel: {
    minWidth: 290,
    flex: 1,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 12,
  },
  rosterPanel: {
    minWidth: 340,
    flex: 2,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.velvetBorder,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 14,
  },
  evidencePanel: {
    minWidth: 320,
    flex: 1.4,
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 12,
  },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  panelTitle: { color: NoirColors.gold, fontSize: 18, fontWeight: '900', letterSpacing: 1 },
  codeBig: { color: '#FFFFFF', fontSize: 34, fontWeight: '900', letterSpacing: 4 },
  subText: { color: Colors.text.secondary, fontSize: 16, lineHeight: 24, textAlign: 'center' },
  heroPhoto: { width: '100%', height: 280, borderRadius: BorderRadius.md },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.sm,
    padding: 10,
  },
  leaderRank: { color: NoirColors.gold, fontSize: 16, fontWeight: '900', width: 32 },
  leaderName: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  leaderMeta: { color: Colors.text.muted, fontSize: 11 },
  leaderPts: { color: NoirColors.gold, fontSize: 16, fontWeight: '900' },
  guestGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  guestChip: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.accent.copper,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  guestChipText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  act1Box: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: 36,
    alignItems: 'center',
    gap: 14,
  },
  heroTitle: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', textAlign: 'center' },
  progressBox: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  progressText: { color: NoirColors.gold, fontSize: 18, fontWeight: '900' },
  murderBox: {
    backgroundColor: NoirColors.crimsonDeep,
    borderColor: NoirColors.crimson,
    borderWidth: 3,
    borderRadius: BorderRadius.lg,
    padding: 40,
    alignItems: 'center',
    gap: 12,
  },
  murderTag: { color: '#FFD6DE', fontSize: 18, fontWeight: '900', letterSpacing: 2 },
  murderHeadline: { color: '#FFFFFF', fontSize: 40, fontWeight: '900', textAlign: 'center' },
  murderSub: { color: '#FEE2E2', fontSize: 19, textAlign: 'center', maxWidth: 740, lineHeight: 27 },
  suspectGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  suspectCard: {
    minWidth: 185,
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    padding: 12,
    gap: 4,
  },
  suspectChar: { color: '#FFFFFF', fontSize: 16, fontWeight: '900' },
  suspectPlayer: { color: NoirColors.gold, fontSize: 13, fontWeight: '700' },
  suspectMeta: { color: Colors.text.muted, fontSize: 12 },
  badgeLine: { flexDirection: 'row', gap: 6, marginTop: 4, flexWrap: 'wrap' },
  tinyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: Colors.background.darkSteel,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: BorderRadius.sm,
  },
  tinyBadgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  clueRow: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
    gap: 4,
  },
  clueBadge: { color: NoirColors.gold, fontSize: 12, fontWeight: '900' },
  clueBody: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  feedRow: {
    backgroundColor: Colors.background.inputBg,
    borderColor: Colors.border.steelGray,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 12,
  },
  feedBody: { color: Colors.text.primary, fontSize: 15 },
  votingBox: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.lg,
    padding: 40,
    alignItems: 'center',
    gap: 16,
  },
  revealRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },
  tallyRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: Colors.background.inputBg,
    padding: 12,
    borderRadius: BorderRadius.sm,
  },
  tallyName: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  tallyVotes: { color: NoirColors.gold, fontSize: 17, fontWeight: '900' },
  killerRevealBox: {
    minWidth: 320,
    flex: 1.5,
    backgroundColor: NoirColors.crimsonDeep,
    borderColor: NoirColors.crimson,
    borderWidth: 2,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    alignItems: 'center',
    gap: 10,
  },
  killerActor: { color: NoirColors.gold, fontSize: 20, fontWeight: '800' },
  motiveTv: { color: '#FFFFFF', fontSize: 18, textAlign: 'center', lineHeight: 26, marginTop: 6 },
  podiumBox: {
    backgroundColor: NoirColors.velvetCard,
    borderColor: NoirColors.gold,
    borderWidth: 1.5,
    borderRadius: BorderRadius.lg,
    padding: Spacing.xl,
    gap: 16,
  },
  podiumGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  podiumCard: {
    minWidth: 200,
    flex: 1,
    backgroundColor: Colors.background.inputBg,
    borderRadius: BorderRadius.md,
    padding: 14,
    alignItems: 'center',
    gap: 6,
  },
  podiumLabel: { color: Colors.text.muted, fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  podiumVal: { color: '#FFFFFF', fontSize: 17, fontWeight: '900', textAlign: 'center' },
  tickerBar: {
    backgroundColor: NoirColors.velvet,
    borderTopWidth: 1,
    borderColor: NoirColors.velvetBorder,
    paddingVertical: 10,
    paddingHorizontal: Spacing.xl,
  },
  tickerText: { color: NoirColors.gold, fontSize: 14, fontWeight: '800', textAlign: 'center' },
  houseAdBox: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 18,
    alignItems: 'center',
    backgroundColor: Colors.background.black,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: 18,
  },
  houseAdLeft: { flex: 1, minWidth: 260, gap: 10, alignItems: 'flex-start' },
  houseAdBrandRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  houseAdLogo: { width: 34, height: 34, borderRadius: 8 },
  houseAdBrandName: { color: '#FFFFFF', fontSize: 13, fontWeight: '900', letterSpacing: 1.4 },
  houseAdBrandTag: { color: Colors.text.secondary, fontSize: 11, fontWeight: '700' },
  houseAdEyebrowPill: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: NoirColors.gold,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  houseAdEyebrow: { color: '#FDE68A', fontSize: 11, fontWeight: '900', letterSpacing: 0.8 },
  houseAdHeadline: { color: '#FFFFFF', fontSize: 28, fontWeight: '900', lineHeight: 32 },
  houseAdAccent: { fontSize: 20, fontWeight: '900' },
  houseAdRootsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  houseAdRootCard: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  houseAdRootWord: { color: NoirColors.gold, fontSize: 17, fontWeight: '900', fontStyle: 'italic' },
  houseAdRootMeaning: { color: Colors.text.secondary, fontSize: 12, fontWeight: '700' },
  houseAdPlus: { fontSize: 20, fontWeight: '900' },
  houseAdModesRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  houseAdModePill: {
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  houseAdModeText: { color: '#E0E7FF', fontSize: 12, fontWeight: '800' },
  houseAdBody: { color: Colors.text.secondary, fontSize: 14, lineHeight: 20 },
  houseAdQrCol: {
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.background.inputBg,
    borderWidth: 1.5,
    borderRadius: BorderRadius.md,
    padding: 14,
    minWidth: 205,
  },
  houseAdCta: { color: NoirColors.gold, fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  houseAdCode: { color: '#FFFFFF', fontSize: 20, fontWeight: '900', letterSpacing: 4 },
  houseAdUrlPill: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: BorderRadius.full },
  houseAdUrlText: { color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  recapBox: {
    backgroundColor: Colors.background.black,
    borderWidth: 2,
    borderColor: '#F59E0B',
    borderRadius: BorderRadius.md,
    padding: 18,
    gap: 14,
  },
  recapHeadRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  recapPill: {
    backgroundColor: NoirColors.goldSoft,
    borderColor: '#F59E0B',
    borderWidth: 1,
    borderRadius: BorderRadius.full,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  recapPillText: { color: '#FDE68A', fontSize: 12, fontWeight: '900', letterSpacing: 1 },
  recapGameTitle: { color: '#FFFFFF', fontSize: 22, fontWeight: '900' },
  recapOpener: {
    backgroundColor: Colors.background.inputBg,
    borderColor: 'rgba(245, 158, 11, 0.45)',
    borderWidth: 1,
    borderRadius: BorderRadius.sm,
    padding: 14,
    color: '#FFFBEB',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 28,
  },
  recapGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  recapHighlightCard: {
    minWidth: 240,
    flex: 1,
    borderLeftWidth: 4,
    borderRadius: BorderRadius.sm,
    paddingVertical: 12,
    paddingHorizontal: 14,
    gap: 4,
  },
  recapHighlightLabel: { fontSize: 12, fontWeight: '900', letterSpacing: 0.7 },
  recapHighlightHeadline: { color: '#FFFFFF', fontSize: 17, fontWeight: '800', lineHeight: 23 },
  recapHighlightDetail: { color: Colors.text.secondary, fontSize: 14, fontWeight: '500', lineHeight: 20 },
});
