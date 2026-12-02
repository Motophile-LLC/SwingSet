import { useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { Accelerometer } from 'expo-sensors';
import type { AccelerometerMeasurement } from 'expo-sensors';

interface UseBumpDetectorOptions {
  enabled: boolean;
  thresholdG?: number;
  cooldownMs?: number;
  onBump: (magnitude: number) => void;
}

export function useBumpDetector({
  enabled,
  thresholdG = 0.85,
  cooldownMs = 650,
  onBump,
}: UseBumpDetectorOptions): { isAvailable: boolean } {
  const [isAvailable, setIsAvailable] = useState<boolean>(false);
  const onBumpRef = useRef(onBump);
  onBumpRef.current = onBump;

  const prevSampleRef = useRef<AccelerometerMeasurement | null>(null);
  const lastFiredAtRef = useRef<number>(0);

  useEffect(() => {
    let mounted = true;

    if (Platform.OS === 'web') {
      setIsAvailable(false);
      return () => {
        mounted = false;
      };
    }

    Accelerometer.isAvailableAsync()
      .then((avail) => {
        if (mounted) setIsAvailable(Boolean(avail));
      })
      .catch(() => {
        if (mounted) setIsAvailable(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    prevSampleRef.current = null;
    if (!enabled || !isAvailable || Platform.OS === 'web') {
      return;
    }

    try {
      Accelerometer.setUpdateInterval(33);
    } catch {
      // Safe fallback
    }

    const subscription = Accelerometer.addListener((sample) => {
      const prev = prevSampleRef.current;
      prevSampleRef.current = sample;
      if (!prev) return;

      const mag = Math.sqrt(sample.x ** 2 + sample.y ** 2 + sample.z ** 2);
      const dev = Math.abs(mag - 1.0);
      const jerk = Math.sqrt(
        (sample.x - prev.x) ** 2 +
          (sample.y - prev.y) ** 2 +
          (sample.z - prev.z) ** 2
      );

      const score = Math.max(dev, jerk / 1.15);
      if (dev >= thresholdG || jerk >= thresholdG * 1.15) {
        const now = Date.now();
        if (now - lastFiredAtRef.current >= cooldownMs) {
          lastFiredAtRef.current = now;
          onBumpRef.current(score);
        }
      }
    });

    return () => {
      subscription.remove();
      prevSampleRef.current = null;
      try {
        Accelerometer.setUpdateInterval(100);
      } catch {
        // Ignore cleanup reset failure
      }
    };
  }, [enabled, isAvailable, thresholdG, cooldownMs]);

  return { isAvailable };
}
