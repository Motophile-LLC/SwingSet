import { useCallback, useEffect, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';

const MURDER_SOUND = require('../../assets/sounds/murder_sting.wav');
const ALERT_SOUND = require('../../assets/sounds/camera_shutter.wav');
const CLUE_SOUND = require('../../assets/sounds/pass.wav');
const TICK_SOUND = require('../../assets/sounds/tick.wav');

export function useMysteryEffects() {
  const murderPlayer = useAudioPlayer(MURDER_SOUND);
  const alertPlayer = useAudioPlayer(ALERT_SOUND);
  const cluePlayer = useAudioPlayer(CLUE_SOUND);
  const tickPlayer = useAudioPlayer(TICK_SOUND);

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
    }).catch(() => {});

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
      // Ignore pre-init seek
    }
    try {
      player.play();
    } catch {
      // Safe no-op on web/unsupported audio
    }
  }, []);

  const safeImpact = (style: Haptics.ImpactFeedbackStyle) => {
    try {
      void Haptics.impactAsync(style).catch(() => {});
    } catch {
      // Safe no-op
    }
  };

  const safeNotify = (type: Haptics.NotificationFeedbackType) => {
    try {
      void Haptics.notificationAsync(type).catch(() => {});
    } catch {
      // Safe no-op
    }
  };

  const playMurderCue = useCallback(() => {
    void triggerPlayer(murderPlayer, 1.0);
    safeNotify(Haptics.NotificationFeedbackType.Error);
    safeImpact(Haptics.ImpactFeedbackStyle.Heavy);
    scheduleTimeout(() => safeImpact(Haptics.ImpactFeedbackStyle.Heavy), 160);
    scheduleTimeout(() => safeImpact(Haptics.ImpactFeedbackStyle.Heavy), 340);
    scheduleTimeout(() => safeImpact(Haptics.ImpactFeedbackStyle.Heavy), 520);
  }, [murderPlayer, scheduleTimeout, triggerPlayer]);

  const playPaparazziFlash = useCallback(() => {
    void triggerPlayer(alertPlayer, 0.9);
    safeNotify(Haptics.NotificationFeedbackType.Warning);
    safeImpact(Haptics.ImpactFeedbackStyle.Medium);
  }, [alertPlayer, triggerPlayer]);

  const playClueUnlocked = useCallback(() => {
    void triggerPlayer(cluePlayer, 0.95);
    safeNotify(Haptics.NotificationFeedbackType.Success);
  }, [cluePlayer, triggerPlayer]);

  const playWarningTick = useCallback(() => {
    void triggerPlayer(tickPlayer, 0.65);
    safeImpact(Haptics.ImpactFeedbackStyle.Light);
  }, [tickPlayer, triggerPlayer]);

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  return {
    playMurderCue,
    playPaparazziFlash,
    playClueUnlocked,
    playWarningTick,
    isMuted,
    toggleMute,
  };
}
