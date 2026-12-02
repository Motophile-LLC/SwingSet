import { useCallback, useEffect, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const TICK_SOUND = require('../../assets/sounds/tick.wav');
const PASS_SOUND = require('../../assets/sounds/pass.wav');
const BUZZ_SOUND = require('../../assets/sounds/buzz.wav');
const EXPLOSION_SOUND = require('../../assets/sounds/explosion.wav');

export function usePartySoundEffects() {
  const tickPlayer = useAudioPlayer(TICK_SOUND);
  const passPlayer = useAudioPlayer(PASS_SOUND);
  const buzzPlayer = useAudioPlayer(BUZZ_SOUND);
  const explosionPlayer = useAudioPlayer(EXPLOSION_SOUND);

  const [isMuted, setIsMuted] = useState(false);
  const isMutedRef = useRef(false);
  isMutedRef.current = isMuted;

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {
      // Safe no-op on Web or environments where audio session config is unsupported
    });
  }, []);

  const triggerPlayer = useCallback(async (player: AudioPlayer, volume = 1.0) => {
    if (isMutedRef.current) return;
    try {
      player.volume = volume;
      await player.seekTo(0);
    } catch {
      // Ignore seek error before first play
    }
    try {
      player.play();
    } catch {
      // Safe no-op on unsupported environments
    }
  }, []);

  const playTick = useCallback(
    (intensity: 'calm' | 'medium' | 'urgent') => {
      const vol = intensity === 'urgent' ? 0.95 : intensity === 'medium' ? 0.72 : 0.5;
      void triggerPlayer(tickPlayer, vol);
      try {
        void Haptics.impactAsync(
          intensity === 'urgent'
            ? Haptics.ImpactFeedbackStyle.Medium
            : Haptics.ImpactFeedbackStyle.Light
        );
      } catch {
        // Safe no-op without haptic motor
      }
    },
    [tickPlayer, triggerPlayer]
  );

  const playPass = useCallback(
    (isNewHolder: boolean) => {
      void triggerPlayer(passPlayer, 1.0);
      try {
        if (isNewHolder) {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          setTimeout(() => {
            try {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
            } catch {
              // Ignore
            }
          }, 120);
        } else {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        }
      } catch {
        // Safe no-op
      }
    },
    [passPlayer, triggerPlayer]
  );

  const playBuzz = useCallback(() => {
    void triggerPlayer(buzzPlayer, 1.0);
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } catch {
      // Safe no-op
    }
  }, [buzzPlayer, triggerPlayer]);

  const playExplosion = useCallback(() => {
    void triggerPlayer(explosionPlayer, 1.0);
    try {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
      setTimeout(() => {
        try {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } catch {
          // Ignore
        }
      }, 150);
      setTimeout(() => {
        try {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
        } catch {
          // Ignore
        }
      }, 320);
    } catch {
      // Safe no-op
    }
  }, [explosionPlayer, triggerPlayer]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  return {
    playTick,
    playPass,
    playBuzz,
    playExplosion,
    isMuted,
    toggleMute,
  };
}
