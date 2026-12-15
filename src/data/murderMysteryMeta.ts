import { MysteryPhase } from '@/src/types/murderMystery';

export const NoirColors = {
  crimson: '#DC3553',
  crimsonDeep: '#7F1D2E',
  crimsonGlow: 'rgba(220, 53, 83, 0.22)',
  gold: '#F59E0B',
  goldSoft: 'rgba(245, 158, 11, 0.16)',
  velvet: '#14111D',
  velvetCard: '#1A1625',
  velvetBorder: '#382C4C',
  emerald: '#34D399',
  emeraldSoft: 'rgba(52, 211, 153, 0.16)',
};

export const MYSTERY_PHASE_META: Record<
  MysteryPhase,
  { label: string; shortLabel: string; accent: string }
> = {
  lobby: { label: 'Lobby & Role Setup', shortLabel: 'LOBBY', accent: '#A4B0FF' },
  act1_mingle: { label: 'Act 1: Cocktail Mingle', shortLabel: 'ACT 1', accent: '#F59E0B' },
  murder_reveal: { label: 'Breaking: Murder!', shortLabel: 'MURDER', accent: '#DC3553' },
  act2_investigation: { label: 'Act 2: Investigation', shortLabel: 'ACT 2', accent: '#DC3553' },
  voting: { label: 'Official Police Report', shortLabel: 'VOTING', accent: '#5262FF' },
  solution_reveal: { label: 'The Final Reveal', shortLabel: 'REVEAL', accent: '#F59E0B' },
  completed: { label: 'Case Closed', shortLabel: 'CLOSED', accent: '#34D399' },
};

export type MysteryPowerKind =
  | 'target'
  | 'contract'
  | 'lab_notes'
  | 'toggle'
  | 'paparazzi'
  | 'card_draw'
  | 'will'
  | 'coin_flip'
  | 'bystander';

export const MYSTERY_POWER_KIND: Record<string, MysteryPowerKind> = {
  the_mark: 'target',
  the_charm: 'target',
  the_bribe: 'target',
  truth_serum: 'target',
  the_spotlight: 'target',
  the_contract: 'contract',
  lab_notes: 'lab_notes',
  on_off_duty: 'toggle',
  the_paparazzi: 'paparazzi',
  the_gamble: 'card_draw',
  the_will: 'will',
  fate_coin: 'coin_flip',
  bystander_detective: 'bystander',
  hot_potato: 'target',
  sugar_rush: 'target',
  guilt_trip: 'target',
  velvet_whisper: 'target',
  champagne_toast: 'target',
  mask_off: 'toggle',
  midnight_flash: 'paparazzi',
};

export const ACT1_DURATION_PRESETS = [
  { label: '15m', sec: 900 },
  { label: '25m', sec: 1500 },
  { label: '30m', sec: 1800 },
  { label: '45m', sec: 2700 },
];

export const ACT2_DURATION_PRESETS = [
  { label: '20m', sec: 1200 },
  { label: '30m', sec: 1800 },
  { label: '45m', sec: 2700 },
  { label: '60m', sec: 3600 },
];

export function formatMysteryClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
