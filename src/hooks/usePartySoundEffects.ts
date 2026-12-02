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
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  const scheduleTimeout = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      timersRef.current.delete(t);
      fn();
    }, ms);
    timersRef.current.add(t);
  }, []);

  useEffect(() => {
    setAudioModeAsync({
      playsInSilentMode: true,
      interruptionMode: 'mixWithOthers',
    }).catch(() => {
      // Safe no-op on Web or environments where audio session config is unsupported
    });

    return () => {
      timersRef.current.forEach((t) => clearTimeout(t));
      timersRef.current.clear();
    };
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

  const safeImpact = (style: Haptics.ImpactFeedbackStyle) => {
    try {
      void Haptics.impactAsync(style).catch(() => {});
    } catch {
      // Safe no-op without haptic motor
    }
  };

  const safeNotify = (type: Haptics.NotificationFeedbackType) => {
    try {
      void Haptics.notificationAsync(type).catch(() => {});
    } catch {
      // Safe no-op without haptic motor
    }
  };

  const playTick = useCallback(
    (intensity: 'calm' | 'medium' | 'urgent') => {
      const vol = intensity === 'urgent' ? 0.95 : intensity === 'medium' ? 0.72 : 0.5;
      void triggerPlayer(tickPlayer, vol);
      safeImpact(
        intensity === 'urgent'
          ? Haptics.ImpactFeedbackStyle.Medium
          : Haptics.ImpactFeedbackStyle.Light
      );
    },
    [tickPlayer, triggerPlayer]
  );

  const playPass = useCallback(
    (isNewHolder: boolean) => {
      void triggerPlayer(passPlayer, 1.0);
      if (isNewHolder) {
        safeNotify(Haptics.NotificationFeedbackType.Success);
        scheduleTimeout(() => {
          safeImpact(Haptics.ImpactFeedbackStyle.Heavy);
        }, 120);
      } else {
        safeImpact(Haptics.ImpactFeedbackStyle.Light);
      }
    },
    [passPlayer, scheduleTimeout, triggerPlayer]
  );

  const playBuzz = useCallback(() => {
    void triggerPlayer(buzzPlayer, 1.0);
    safeNotify(Haptics.NotificationFeedbackType.Error);
  }, [buzzPlayer, triggerPlayer]);

  const playExplosion = useCallback(() => {
    void triggerPlayer(explosionPlayer, 1.0);
    safeNotify(Haptics.NotificationFeedbackType.Error);
    safeImpact(Haptics.ImpactFeedbackStyle.Heavy);
    scheduleTimeout(() => {
      safeImpact(Haptics.ImpactFeedbackStyle.Heavy);
    }, 150);
    scheduleTimeout(() => {
      safeImpact(Haptics.ImpactFeedbackStyle.Heavy);
    }, 320);
  }, [explosionPlayer, scheduleTimeout, triggerPlayer]);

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
