import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Colors } from '@/constants/theme';
import {
  ActiveMysteryOverlay,
  MysteryAlertOverlay,
} from '@/src/components/games/mystery/MysteryAlertOverlay';
import { MysteryHostConsole } from '@/src/components/games/mystery/MysteryHostConsole';
import { MysteryLobbyView } from '@/src/components/games/mystery/MysteryLobbyView';
import { MysteryPlayerView } from '@/src/components/games/mystery/MysteryPlayerView';
import { NoirColors } from '@/src/data/murderMysteryMeta';
import { useMysteryEffects } from '@/src/hooks/useMysteryEffects';
import { supabase } from '@/src/lib/supabase';
import {
  MysteryCastMember,
  MysteryHostTelemetry,
  MysteryPackSummary,
  MysteryPhase,
  MysteryPowerEvent,
  MysterySession,
  PlayerDossier,
} from '@/src/types/murderMystery';
import { EventAttendee } from '@/src/types/swingset';

interface MurderMysteryModuleProps {
  eventId: string;
  inviteCode: string;
  isHost: boolean;
  isLifestyleEvent: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  attendees: EventAttendee[];
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onRoundActiveChange?: (isActive: boolean) => void;
}

export function MurderMysteryModule({
  eventId,
  inviteCode,
  isHost,
  isLifestyleEvent,
  currentUserId,
  attendees,
  resyncNonce = 0,
  hostJoinsGame = false,
  onToggleHostJoinsGame,
  onRoundActiveChange,
}: MurderMysteryModuleProps) {
  const [loading, setLoading] = useState(true);
  const [packs, setPacks] = useState<MysteryPackSummary[]>([]);
  const [session, setSession] = useState<MysterySession | null>(null);
  const [dossier, setDossier] = useState<PlayerDossier | null>(null);
  const [castRoster, setCastRoster] = useState<MysteryCastMember[]>([]);
  const [publicFeed, setPublicFeed] = useState<MysteryPowerEvent[]>([]);
  const [telemetry, setTelemetry] = useState<MysteryHostTelemetry | null>(null);
  const [overlay, setOverlay] = useState<ActiveMysteryOverlay | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);
  const [joiningLate, setJoiningLate] = useState(false);
  const [lateJoinError, setLateJoinError] = useState<string | null>(null);

  const sessionIdRef = useRef<string | null>(null);
  sessionIdRef.current = session?.id || null;
  const prevPhaseRef = useRef<MysteryPhase | null>(null);
  const roomChannelRef = useRef<any>(null);
  const paparazziTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const {
    playMurderCue,
    playPaparazziFlash,
    playClueUnlocked,
    isMuted,
    toggleMute,
  } = useMysteryEffects();

  const isRoundActive = Boolean(
    session && session.phase !== 'lobby' && session.phase !== 'completed'
  );

  useEffect(() => {
    onRoundActiveChange?.(isRoundActive);
  }, [isRoundActive, onRoundActiveChange]);

  useEffect(() => {
    return () => {
      onRoundActiveChange?.(false);
      if (paparazziTimerRef.current) clearInterval(paparazziTimerRef.current);
    };
  }, [onRoundActiveChange]);

  const loadSessionDetails = useCallback(
    async (sess: MysterySession | null) => {
      if (!sess || sess.phase === 'lobby') {
        setDossier(null);
        setCastRoster([]);
        setPublicFeed([]);
        setTelemetry(null);
        return;
      }

      const calls: PromiseLike<any>[] = [
        supabase.rpc('get_my_mystery_dossier', { p_session_id: sess.id }),
        supabase.rpc('get_mystery_cast_roster', { p_session_id: sess.id }),
        supabase
          .from('mystery_power_events')
          .select('*')
          .eq('session_id', sess.id)
          .eq('is_public_feed', true)
          .order('created_at', { ascending: false })
          .limit(30),
      ];

      if (isHost) {
        calls.push(
          supabase.rpc('get_mystery_host_telemetry', { p_session_id: sess.id })
        );
      }

      const results = await Promise.all(calls);
      if (results[0]?.data !== undefined) setDossier(results[0].data as PlayerDossier | null);
      if (Array.isArray(results[1]?.data)) setCastRoster(results[1].data as MysteryCastMember[]);
      if (Array.isArray(results[2]?.data)) setPublicFeed(results[2].data as MysteryPowerEvent[]);
      if (isHost && results[3]?.data) setTelemetry(results[3].data as MysteryHostTelemetry);
    },
    [isHost]
  );

  const hydrateAll = useCallback(async () => {
    if (!eventId) return;
    try {
      const [packsRes, sessRes] = await Promise.all([
        isHost
          ? supabase.rpc('list_mystery_packs', { p_include_lifestyle: isLifestyleEvent })
          : Promise.resolve({ data: null }),
        supabase
          .from('mystery_sessions')
          .select('*')
          .eq('event_id', eventId)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (Array.isArray(packsRes?.data)) {
        setPacks(packsRes.data as MysteryPackSummary[]);
      }

      const latest = (sessRes?.data as MysterySession | null) || null;
      if (latest && latest.phase !== 'completed') {
        setSession(latest);
        await loadSessionDetails(latest);
      } else if (latest && latest.phase === 'completed') {
        // Keep completed session visible if it was already open or recently finished
        setSession(latest);
        await loadSessionDetails(latest);
      } else {
        setSession(null);
        await loadSessionDetails(null);
      }
    } finally {
      setLoading(false);
    }
  }, [eventId, isHost, loadSessionDetails]);

  useEffect(() => {
    void hydrateAll();
  }, [hydrateAll, resyncNonce]);

  // Countdown ticker synced with phase_ends_at / paused_remaining_sec
  useEffect(() => {
    const compute = () => {
      if (!session) return 0;
      if (session.paused_remaining_sec !== null && session.paused_remaining_sec !== undefined) {
        return Math.max(0, session.paused_remaining_sec);
      }
      if (!session.phase_ends_at) return 0;
      return Math.max(0, Math.floor((new Date(session.phase_ends_at).getTime() - Date.now()) / 1000));
    };
    setRemainingSec(compute());
    if (!session?.phase_ends_at || session.paused_remaining_sec !== null) return;
    const t = setInterval(() => setRemainingSec(compute()), 1000);
    return () => clearInterval(t);
  }, [session?.phase_ends_at, session?.paused_remaining_sec, session?.phase]);

  // Trigger dramatic murder notice when transitioning into murder_reveal
  useEffect(() => {
    const prev = prevPhaseRef.current;
    const curr = session?.phase || null;
    prevPhaseRef.current = curr;
    if (prev && prev !== 'murder_reveal' && curr === 'murder_reveal') {
      playMurderCue();
      setOverlay({
        kind: 'murder',
        victimName: dossier?.victim_name || telemetry?.victim_name || 'Julian Vane',
        causeOfDeath:
          dossier?.victim_cause_of_death ||
          telemetry?.victim_cause_of_death ||
          'Poisoned during the toast!',
      });
    }
  }, [
    dossier?.victim_cause_of_death,
    dossier?.victim_name,
    playMurderCue,
    session?.phase,
    telemetry?.victim_cause_of_death,
    telemetry?.victim_name,
  ]);

  // Subscribe to event-level session inserts/updates + room:{session_id} broadcasts
  useEffect(() => {
    if (!eventId) return;
    const evChannel = supabase
      .channel(`mystery_event_${eventId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mystery_sessions', filter: `event_id=eq.${eventId}` },
        (payload: any) => {
          const next = payload?.new as MysterySession | undefined;
          if (next?.id) {
            setSession(next);
            void loadSessionDetails(next);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(evChannel);
    };
  }, [eventId, loadSessionDetails]);

  useEffect(() => {
    const sid = session?.id;
    if (!sid) return;

    const triggerPaparazziOverlay = (actorName: string, durationSec = 5) => {
      playPaparazziFlash();
      if (paparazziTimerRef.current) clearInterval(paparazziTimerRef.current);
      let secs = durationSec;
      setOverlay({ kind: 'paparazzi', actorName, secondsLeft: secs });
      paparazziTimerRef.current = setInterval(() => {
        secs -= 1;
        if (secs <= 0) {
          if (paparazziTimerRef.current) clearInterval(paparazziTimerRef.current);
          paparazziTimerRef.current = null;
          setOverlay((curr) => (curr?.kind === 'paparazzi' ? null : curr));
        } else {
          setOverlay({ kind: 'paparazzi', actorName, secondsLeft: secs });
        }
      }, 1000);
    };

    const ch = supabase
      .channel(`room:${sid}`, { config: { broadcast: { self: false } } })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'mystery_unlocked_clues', filter: `session_id=eq.${sid}` },
        () => {
          if (sessionIdRef.current === sid) {
            void loadSessionDetails(session);
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'mystery_power_events', filter: `session_id=eq.${sid}` },
        (payload: any) => {
          const evt = payload?.new as MysteryPowerEvent | undefined;
          if (!evt) return;
          if (evt.is_public_feed) {
            setPublicFeed((prev) => [evt, ...prev.slice(0, 29)]);
            if (
              (evt.power_code === 'the_paparazzi' || evt.power_code === 'midnight_flash') &&
              evt.actor_user_id !== currentUserId
            ) {
              triggerPaparazziOverlay(evt.payload?.actor_character || 'Paparazzi Flash', 5);
            }
          }
          if (
            evt.target_user_id === currentUserId &&
            [
              'truth_serum',
              'the_charm',
              'the_bribe',
              'the_spotlight',
              'hot_potato',
              'sugar_rush',
              'guilt_trip',
              'velvet_whisper',
              'champagne_toast',
            ].includes(evt.power_code)
          ) {
            playPaparazziFlash();
            setOverlay({
              kind: 'power_prompt',
              eventId: evt.id,
              powerCode: evt.power_code,
              actorCharacter: evt.payload?.actor_character || 'Suspect',
              prompt: evt.payload?.prompt || evt.payload?.summary_text || 'Power triggered on you!',
            });
          }
          void loadSessionDetails(session);
        }
      )
      .on('broadcast', { event: 'MURDER_TRIGGERED' }, ({ payload }: { payload: any }) => {
        playMurderCue();
        setOverlay({
          kind: 'murder',
          victimName: payload?.victim_name || 'Julian Vane',
          causeOfDeath: payload?.cause_of_death || 'Poisoned during the toast!',
        });
      })
      .on('broadcast', { event: 'BREAKING_NEWS_FREEZE' }, ({ payload }: { payload: any }) => {
        triggerPaparazziOverlay(payload?.actor_name || 'Trixie Labelle', payload?.duration_sec || 5);
      })
      .on('broadcast', { event: 'BALLOT_PROGRESS' }, () => {
        if (isHost) void loadSessionDetails(session);
      })
      .subscribe();

    roomChannelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      roomChannelRef.current = null;
    };
  }, [currentUserId, isHost, loadSessionDetails, playMurderCue, playPaparazziFlash, session?.id]);

  // Actions
  const handleStartMystery = async (opts: {
    packId: string;
    hostParticipates: boolean;
    phoneOnlyMode: boolean;
    act1Sec: number;
    act2Sec: number;
    benchedUserIds: string[];
  }) => {
    const { data: created, error: cErr } = await supabase.rpc('create_mystery_session', {
      p_event_id: eventId,
      p_pack_id: opts.packId,
      p_host_participates: opts.hostParticipates,
      p_phone_only_mode: opts.phoneOnlyMode,
      p_act1_duration_sec: opts.act1Sec,
      p_act2_duration_sec: opts.act2Sec,
    });
    if (cErr || !created?.id) throw new Error(cErr?.message || 'Could not create session.');

    const { error: dErr } = await supabase.rpc('assign_mystery_roles', {
      p_session_id: created.id,
      p_benched_user_ids: opts.benchedUserIds,
    });
    if (dErr) throw new Error(dErr.message);

    await hydrateAll();
  };

  const handleAdvancePhase = async (nextPhase: MysteryPhase, revealStep?: number) => {
    if (!session) return;
    const { data, error } = await supabase.rpc('advance_mystery_phase', {
      p_session_id: session.id,
      p_next_phase: nextPhase,
      p_reveal_step: revealStep ?? null,
    });
    if (error) throw new Error(error.message);

    if (nextPhase === 'murder_reveal') {
      roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'MURDER_TRIGGERED',
        payload: {
          victim_name: telemetry?.victim_name || 'Julian Vane',
          cause_of_death: telemetry?.victim_cause_of_death || '',
          triggered_at: new Date().toISOString(),
        },
      });
    }
    const updated = data as MysterySession;
    setSession(updated);
    await loadSessionDetails(updated);
  };

  const handleTimerAction = async (
    action: 'pause' | 'resume' | 'add_time',
    deltaSec = 300
  ) => {
    if (!session) return;
    const { data, error } = await supabase.rpc('update_mystery_timer', {
      p_session_id: session.id,
      p_action: action,
      p_delta_sec: deltaSec,
    });
    if (error) throw new Error(error.message);
    setSession(data as MysterySession);
  };

  const handleDropPublicClue = async () => {
    if (!session) return;
    const { error } = await supabase.rpc('drop_mystery_public_clue', {
      p_session_id: session.id,
    });
    if (error) throw new Error(error.message);
    playClueUnlocked();
    await loadSessionDetails(session);
  };

  const handleCompleteObjective = async (
    index: number,
    proof: Record<string, unknown>
  ) => {
    if (!session) return;
    const { data, error } = await supabase.rpc('complete_mystery_objective', {
      p_session_id: session.id,
      p_objective_index: index,
      p_proof: proof,
    });
    if (error) throw new Error(error.message);
    if (data?.unlocked_clue) {
      playClueUnlocked();
    }
    await loadSessionDetails(session);
  };

  const handleUsePower = async (args: {
    targetUserId?: string;
    targetPin?: string;
    payload?: Record<string, unknown>;
  }) => {
    if (!session) return null;
    const { data, error } = await supabase.rpc('use_mystery_power', {
      p_session_id: session.id,
      p_target_user_id: args.targetUserId ?? null,
      p_target_pin: args.targetPin ?? null,
      p_payload: args.payload ?? {},
    });
    if (error) throw new Error(error.message);
    if (data?.power_code === 'the_paparazzi' || data?.power_code === 'midnight_flash') {
      roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'BREAKING_NEWS_FREEZE',
        payload: { actor_name: dossier?.character_name || 'Paparazzi Flash', duration_sec: 5 },
      });
    }
    if (data?.power_code === 'the_will') {
      roomChannelRef.current?.send({
        type: 'broadcast',
        event: 'THE_WILL_OPENED',
        payload: { summary_text: 'Julian left his entire estate to charity.' },
      });
    }
    if (data?.result?.unlocked_clue || data?.result?.public_clue) {
      playClueUnlocked();
    }
    await loadSessionDetails(session);
    return data;
  };

  const handleRespondPower = async (eventIdRow: string, response: string) => {
    setOverlay(null);
    await supabase.rpc('respond_mystery_power_event', {
      p_event_id: eventIdRow,
      p_response: response,
    });
    if (session) await loadSessionDetails(session);
  };

  const handleSaveNotes = async (notes: Record<string, string>) => {
    if (!session) return;
    await supabase.rpc('save_mystery_suspect_notes', {
      p_session_id: session.id,
      p_notes: notes,
    });
  };

  const handleSubmitBallot = async (ballot: {
    accusedCharacterId: string;
    guessedMotiveKey: string;
    bestActorUserId: string | null;
    bestDressedUserId: string | null;
  }) => {
    if (!session) return;
    const { data, error } = await supabase.rpc('submit_mystery_ballot', {
      p_session_id: session.id,
      p_accused_character_id: ballot.accusedCharacterId,
      p_guessed_motive_key: ballot.guessedMotiveKey,
      p_best_actor_user_id: ballot.bestActorUserId,
      p_best_dressed_user_id: ballot.bestDressedUserId,
    });
    if (error) throw new Error(error.message);
    roomChannelRef.current?.send({
      type: 'broadcast',
      event: 'BALLOT_PROGRESS',
      payload: data || {},
    });
    await loadSessionDetails(session);
  };

  if (loading) {
    return (
      <View style={s.loadingBox}>
        <ActivityIndicator size="small" color={Colors.accent.copper} />
        <Text style={s.loadingText}>Loading Murder Mystery...</Text>
      </View>
    );
  }

  // Show Lobby if no session yet, or session is in lobby, or Host clicked "Start a New Murder Mystery"
  if (!session || session.phase === 'lobby') {
    return (
      <MysteryLobbyView
        eventId={eventId}
        inviteCode={inviteCode}
        isHost={isHost}
        isLifestyleEvent={isLifestyleEvent}
        currentUserId={currentUserId}
        attendees={attendees}
        packs={packs}
        hostJoinsGame={hostJoinsGame}
        onToggleHostJoinsGame={onToggleHostJoinsGame}
        onStartMystery={handleStartMystery}
      />
    );
  }

  const handleJoinAsBystander = async () => {
    if (!session || joiningLate) return;
    setJoiningLate(true);
    setLateJoinError(null);
    try {
      const { data, error } = await supabase.rpc('join_mystery_as_bystander', {
        p_session_id: session.id,
      });
      if (error) {
        setLateJoinError(error.message || 'Could not join as VIP Detective.');
        return;
      }
      if (data) setDossier(data as PlayerDossier);
      await loadSessionDetails(session);
    } finally {
      setJoiningLate(false);
    }
  };

  const canLateJoin = Boolean(
    !dossier &&
      session &&
      ['act1_mingle', 'murder_reveal', 'act2_investigation'].includes(session.phase)
  );

  const playerNode =
    dossier && currentUserId ? (
      <MysteryPlayerView
        eventId={eventId}
        session={session}
        dossier={dossier}
        castRoster={castRoster}
        publicFeed={publicFeed}
        currentUserId={currentUserId}
        remainingSec={remainingSec}
        isMuted={isMuted}
        onToggleMute={toggleMute}
        onCompleteObjective={handleCompleteObjective}
        onUsePower={handleUsePower}
        onSaveNotes={handleSaveNotes}
        onSubmitBallot={handleSubmitBallot}
      />
    ) : canLateJoin ? (
      <View style={s.lateJoinCard}>
        <Text style={s.lateJoinTitle}>JOIN LIVE AS VIP DETECTIVE</Text>
        <Text style={s.loadingText}>
          Roles were already dealt for this round, but the doors are still open! Jump in with a 4-digit Guest PIN, 3 mixer objectives to unlock Hard Evidence, and voting rights in the finale.
        </Text>
        {lateJoinError ? <Text style={s.lateJoinErr}>{lateJoinError}</Text> : null}
        <TouchableOpacity
          style={[s.lateJoinBtn, joiningLate && { opacity: 0.6 }]}
          disabled={joiningLate}
          onPress={handleJoinAsBystander}
        >
          {joiningLate ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={s.lateJoinBtnText}>Join Now as VIP Detective</Text>
          )}
        </TouchableOpacity>
      </View>
    ) : (
      <View style={s.loadingBox}>
        <Text style={s.loadingText}>
          You joined after roles were dealt for this round. Wait for the next Murder Mystery or ask your Host to start a fresh round.
        </Text>
      </View>
    );

  return (
    <View>
      {isHost ? (
        <MysteryHostConsole
          inviteCode={inviteCode}
          session={session}
          telemetry={telemetry}
          dossier={dossier}
          remainingSec={remainingSec}
          isMuted={isMuted}
          onToggleMute={toggleMute}
          onAdvancePhase={handleAdvancePhase}
          onTimerAction={handleTimerAction}
          onDropPublicClue={handleDropPublicClue}
          onResetToLobby={() => setSession(null)}
          playerViewNode={playerNode}
        />
      ) : (
        playerNode
      )}

      <MysteryAlertOverlay
        overlay={overlay}
        onDismiss={() => setOverlay(null)}
        onRespondPower={handleRespondPower}
      />
    </View>
  );
}

const s = StyleSheet.create({
  loadingBox: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    color: Colors.text.secondary,
    fontSize: 14,
    textAlign: 'center',
  },
  lateJoinCard: {
    margin: 12,
    padding: 18,
    borderRadius: 12,
    backgroundColor: Colors.background.card,
    borderWidth: 1,
    borderColor: NoirColors.gold,
    alignItems: 'center',
    gap: 10,
  },
  lateJoinTitle: {
    color: NoirColors.gold,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  lateJoinErr: {
    color: '#FDA4AF',
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  lateJoinBtn: {
    backgroundColor: NoirColors.crimson,
    paddingVertical: 13,
    paddingHorizontal: 20,
    borderRadius: 10,
    alignItems: 'center',
    width: '100%',
  },
  lateJoinBtnText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },
});
