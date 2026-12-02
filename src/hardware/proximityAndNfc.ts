import * as Haptics from 'expo-haptics';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

export interface NearbyBlePeer {
  ephemeralBleId: string;
  rssi: number; // e.g., -55 dBm (~1.5m), -75 dBm (~4m)
  lastSeenAt: number;
}

const PROXIMITY_RSSI_THRESHOLD = -72; // ~2.5 to 3 meters max range for short-code fallback
const PEER_STALE_MS = 6000;
const WAKE_LOCK_TAG = 'ludivic-active-round';

export class LudivicHardwareController {
  private nearbyPeers = new Map<string, NearbyBlePeer>();
  private nfcModule: any = null;
  private pendingHapticTimers: ReturnType<typeof setTimeout>[] = [];

  /**
   * 1. SCREEN WAKE-LOCK: Keeps iOS/Android screen awake during active Scramble & Mingle rounds
   */
  public async acquireWakeLock(): Promise<void> {
    try {
      await activateKeepAwakeAsync(WAKE_LOCK_TAG);
    } catch {
      // Safe fallback if device restricts keep-awake
    }
  }

  public async releaseWakeLock(): Promise<void> {
    try {
      await deactivateKeepAwake(WAKE_LOCK_TAG);
    } catch {
      // Ignore
    }
  }

  /**
   * 2. NATIVE HAPTIC SIGNATURES (expo-haptics): Eyes-up tactile feedback
   */
  public async triggerHaptic(
    pattern: 'catalyst_received' | 'tap_confirmed' | 'mingle_start' | 'hot_proximity'
  ): Promise<void> {
    try {
      switch (pattern) {
        case 'catalyst_received':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
          this.pendingHapticTimers.push(
            setTimeout(() => {
              void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
            }, 140)
          );
          break;
        case 'tap_confirmed':
          await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          break;
        case 'mingle_start':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
          this.pendingHapticTimers.push(
            setTimeout(() => {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
            }, 180)
          );
          break;
        case 'hot_proximity':
          await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
          break;
      }
    } catch {
      // Safe no-op on web preview or simulators without haptic motor
    }
  }

  public clearPendingHaptics(): void {
    this.pendingHapticTimers.forEach((t) => clearTimeout(t));
    this.pendingHapticTimers = [];
  }

  /**
   * 3. NFC TAP LISTENER (Safe no-op until native NFC manager is explicitly added to a dev build;
   *    avoids static Metro bundling errors in Expo Go / EAS builds)
   */
  public async startNfcScan(_onTagScanned: (payloadText: string) => void): Promise<boolean> {
    try {
      if (this.nfcModule?.cancelTechnologyRequest) {
        await this.nfcModule.cancelTechnologyRequest().catch(() => {});
      }
      return false;
    } finally {
      if (this.nfcModule?.cancelTechnologyRequest) {
        await this.nfcModule.cancelTechnologyRequest().catch(() => {});
        this.nfcModule = null;
      }
    }
  }

  public async stopNfcScan(): Promise<void> {
    try {
      if (this.nfcModule?.cancelTechnologyRequest) {
        await this.nfcModule.cancelTechnologyRequest().catch(() => {});
        this.nfcModule = null;
      }
    } catch {
      // Ignore
    }
  }

  /**
   * 4. BLE PROXIMITY & ANTI-CHEAT GATE
   */
  public recordBleSighting(ephemeralBleId: string, rssi: number): void {
    this.nearbyPeers.set(ephemeralBleId, {
      ephemeralBleId,
      rssi,
      lastSeenAt: Date.now(),
    });
  }

  public isPeerWithinProximity(
    targetEphemeralBleId: string,
    enforceHardwarePresence = true
  ): boolean {
    if (!enforceHardwarePresence) return true;
    const peer = this.nearbyPeers.get(targetEphemeralBleId);
    if (!peer) return false;

    const isFresh = Date.now() - peer.lastSeenAt <= PEER_STALE_MS;
    const isCloseEnough = peer.rssi >= PROXIMITY_RSSI_THRESHOLD;
    return isFresh && isCloseEnough;
  }

  public getClosestPeerIds(): string[] {
    const now = Date.now();
    return Array.from(this.nearbyPeers.values())
      .filter((p) => now - p.lastSeenAt <= PEER_STALE_MS * 2)
      .sort((a, b) => b.rssi - a.rssi)
      .map((p) => p.ephemeralBleId);
  }
}

export const SwingSetHardwareController = LudivicHardwareController;
