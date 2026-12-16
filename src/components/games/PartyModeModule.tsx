import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Flame, Palette } from 'lucide-react-native';
import { BorderRadius, Colors } from '@/constants/theme';
import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';
import { CatchPhraseModule } from '@/src/components/games/CatchPhraseModule';
import { TelestrationsModule } from '@/src/components/games/TelestrationsModule';
import {
  PARTY_GAME_SUB_MODE_LIST,
  PARTY_GAME_SUB_MODES,
} from '@/src/config/gameCategories';
import { supabase } from '@/src/lib/supabase';
import { EventAttendee, PartyGameSubModeId } from '@/src/types/swingset';

interface PartyModeModuleProps {
  eventId: string;
  isHost: boolean;
  isLifestyleEvent: boolean;
  currentUserId: string | null;
  currentDisplayName: string;
  attendees: EventAttendee[];
  resyncNonce?: number;
  hostJoinsGame?: boolean;
  onToggleHostJoinsGame?: (value: boolean) => void;
  onRoundActiveChange?: (isActive: boolean) => void;
  onScrollLockChange?: (locked: boolean) => void;
  onRoundRecapChange?: (recap: HostRoundRecapData | null) => void;
}

export function PartyModeModule({
  eventId,
  isHost,
  isLifestyleEvent,
  currentUserId,
  currentDisplayName,
  attendees,
  resyncNonce = 0,
  hostJoinsGame,
  onToggleHostJoinsGame,
  onRoundActiveChange,
  onScrollLockChange,
  onRoundRecapChange,
}: PartyModeModuleProps) {
  const [selectedSubMode, setSelectedSubMode] = useState<PartyGameSubModeId>(
    'PARTY_CATCHPHRASE_TABOO'
  );
  const [isSubRoundActive, setIsSubRoundActive] = useState<boolean>(false);

  const selectedSubModeRef = useRef(selectedSubMode);
  selectedSubModeRef.current = selectedSubMode;
  const channelRef = useRef<any>(null);
  const hasReceivedHostBroadcastRef = useRef(false);

  const handleSubRoundActiveChange = useCallback(
    (active: boolean) => {
      setIsSubRoundActive(active);
      onRoundActiveChange?.(active);
    },
    [onRoundActiveChange]
  );

  // Detect any currently active/reveal Telestrations session on mount
  useEffect(() => {
    if (!eventId) return;
    let cancelled = false;

    const detectActiveTelestrations = async () => {
      try {
        const { data, error } = await supabase
          .from('telestrations_sessions')
          .select('id, status')
          .eq('event_id', eventId)
          .in('status', ['active_step', 'reveal'])
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!cancelled && !error && data?.id && !hasReceivedHostBroadcastRef.current) {
          setSelectedSubMode('PARTY_TELESTRATIONS');
        }
      } catch {
        // Safe fallback to default Catch Phrase / Taboo
      }
    };

    void detectActiveTelestrations();
    return () => {
      cancelled = true;
    };
  }, [eventId]);

  // Sync Host-selected Party sub-mode across all phones
  useEffect(() => {
    if (!eventId) return;

    const ch = supabase.channel(`party_router:${eventId}`, {
      config: { broadcast: { self: false } },
    });

    ch.on(
      'broadcast',
      { event: 'party_submode' },
      ({ payload }: { payload: { subMode: PartyGameSubModeId } }) => {
        if (!isHost && payload?.subMode) {
          hasReceivedHostBroadcastRef.current = true;
          setSelectedSubMode(payload.subMode);
          onScrollLockChange?.(false);
        }
      }
    )
      .on('broadcast', { event: 'party_submode_request_sync' }, () => {
        if (isHost) {
          ch.send({
            type: 'broadcast',
            event: 'party_submode',
            payload: { subMode: selectedSubModeRef.current },
          });
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && !isHost) {
          ch.send({
            type: 'broadcast',
            event: 'party_submode_request_sync',
            payload: { requesterId: currentUserId },
          });
        }
      });

    channelRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [currentUserId, eventId, isHost, onScrollLockChange]);

  useEffect(() => {
    if (resyncNonce <= 0) return;
    if (isHost) {
      channelRef.current?.send({
        type: 'broadcast',
        event: 'party_submode',
        payload: { subMode: selectedSubModeRef.current },
      });
      return;
    }
    channelRef.current?.send({
      type: 'broadcast',
      event: 'party_submode_request_sync',
      payload: { requesterId: currentUserId },
    });
  }, [currentUserId, isHost, resyncNonce]);

  const handleSelectSubMode = (nextMode: PartyGameSubModeId) => {
    if (!isHost || isSubRoundActive || nextMode === selectedSubMode) return;
    hasReceivedHostBroadcastRef.current = true;
    onScrollLockChange?.(false);
    handleSubRoundActiveChange(false);
    onRoundRecapChange?.(null);
    setSelectedSubMode(nextMode);
    channelRef.current?.send({
      type: 'broadcast',
      event: 'party_submode',
      payload: { subMode: nextMode },
    });
  };

  return (
    <View style={s.wrap}>
      {isHost && !isSubRoundActive ? (
        <View style={s.subModeBar}>
          {PARTY_GAME_SUB_MODE_LIST.map((id) => {
            const def = PARTY_GAME_SUB_MODES[id];
            const active = selectedSubMode === id;
            const Icon = id === 'PARTY_TELESTRATIONS' ? Palette : Flame;
            return (
              <Pressable
                key={id}
                style={[s.subModeChip, active && s.subModeChipActive]}
                onPress={() => handleSelectSubMode(id)}
              >
                <Icon
                  size={14}
                  color={active ? '#FFFFFF' : Colors.text.secondary}
                />
                <Text
                  style={[
                    s.subModeChipText,
                    active && s.subModeChipTextActive,
                  ]}
                  numberOfLines={1}
                >
                  {def.shortLabel}
                </Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {selectedSubMode === 'PARTY_TELESTRATIONS' ? (
        <TelestrationsModule
          eventId={eventId}
          isHost={isHost}
          isLifestyleEvent={isLifestyleEvent}
          currentUserId={currentUserId}
          currentDisplayName={currentDisplayName}
          attendees={attendees}
          resyncNonce={resyncNonce}
          hostJoinsGame={hostJoinsGame}
          onToggleHostJoinsGame={onToggleHostJoinsGame}
          onRoundActiveChange={handleSubRoundActiveChange}
          onScrollLockChange={onScrollLockChange}
          onRoundRecapChange={onRoundRecapChange}
        />
      ) : (
        <CatchPhraseModule
          eventId={eventId}
          isHost={isHost}
          isLifestyleEvent={isLifestyleEvent}
          currentUserId={currentUserId}
          currentDisplayName={currentDisplayName}
          attendees={attendees}
          resyncNonce={resyncNonce}
          hostJoinsGame={hostJoinsGame}
          onToggleHostJoinsGame={onToggleHostJoinsGame}
          onRoundActiveChange={handleSubRoundActiveChange}
          onRoundRecapChange={onRoundRecapChange}
        />
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: {
    gap: 12,
  },
  subModeBar: {
    flexDirection: 'row',
    gap: 8,
  },
  subModeChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.md,
    backgroundColor: Colors.background.darkSteel,
    borderWidth: 1,
    borderColor: Colors.border.steelGray,
  },
  subModeChipActive: {
    backgroundColor: Colors.accent.copper,
    borderColor: Colors.accent.copper,
  },
  subModeChipText: {
    color: Colors.text.secondary,
    fontSize: 15,
    fontWeight: '800',
  },
  subModeChipTextActive: {
    color: '#FFFFFF',
  },
});
