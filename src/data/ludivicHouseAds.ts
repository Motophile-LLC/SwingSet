import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';

export interface LudivicLatinRoot {
  word: string;
  meaning: string;
}

export interface LudivicHouseAd {
  id: 'join_fun' | 'community_games' | 'dont_just_watch';
  eyebrow: string;
  headline: string;
  accentLine: string;
  body: string;
  ctaLabel: string;
  filename: string;
  latinRoots?: LudivicLatinRoot[];
  modeTags?: string[];
}

export const LUDIVIC_HOUSE_ADS: LudivicHouseAd[] = [
  {
    id: 'join_fun',
    eyebrow: 'FREE FOR GUESTS • PLAY FROM YOUR PHONE',
    headline: 'Want to Join the Fun?',
    accentLine: 'Download Ludivic Now',
    body: 'Scan the QR code to grab the app and jump straight into tonight’s live room.',
    ctaLabel: 'SCAN TO DOWNLOAD & JOIN',
    filename: 'ludivic-ad-join-the-fun.png',
  },
  {
    id: 'community_games',
    eyebrow: 'WHAT DOES LUDIVIC MEAN?',
    headline: 'It Means “Community Games.”',
    accentLine: 'Your community, in play.',
    latinRoots: [
      { word: 'ludi', meaning: 'public games & play' },
      { word: 'vicus', meaning: 'neighborhood & community' },
    ],
    body: 'Blends the Latin roots “ludi” + “vicus” — built to get people laughing and talking in real life.',
    ctaLabel: 'SCAN TO JOIN TONIGHT’S PLAY',
    filename: 'ludivic-ad-community-games.png',
  },
  {
    id: 'dont_just_watch',
    eyebrow: 'LIVE IN THIS ROOM RIGHT NOW',
    headline: 'Don’t Just Watch.',
    accentLine: 'Join Now!',
    body: 'Live Trivia, Party Games, Icebreakers & Photo Hunts — synced right to your phone.',
    ctaLabel: 'SCAN TO JUMP IN FREE',
    filename: 'ludivic-ad-dont-just-watch.png',
    modeTags: ['Live Trivia', 'Party Mode', 'Icebreakers', 'Photo Hunts'],
  },
];

export type SpotlightMixItem<T> =
  | { kind: 'host'; slide: T }
  | { kind: 'house_ad'; ad: LudivicHouseAd }
  | { kind: 'recap'; recap: HostRoundRecapData };

/**
 * Interleaves host/venue/guest slides with the 3 built-in Ludivic house ads.
 * When no host/guest slides exist, returns the 3 house ads so idle TVs always cycle promos.
 */
export function buildSpotlightMix<T>(
  hostSlides: T[],
  houseAds: LudivicHouseAd[] = LUDIVIC_HOUSE_ADS
): Array<SpotlightMixItem<T>> {
  if (!hostSlides.length) {
    return houseAds.map((ad) => ({ kind: 'house_ad', ad }));
  }

  const out: Array<SpotlightMixItem<T>> = [];
  const interval = hostSlides.length <= 3 ? 1 : 2;
  let adIdx = 0;

  hostSlides.forEach((slide, idx) => {
    out.push({ kind: 'host', slide });
    if ((idx + 1) % interval === 0 && adIdx < houseAds.length) {
      out.push({ kind: 'house_ad', ad: houseAds[adIdx++] });
    }
  });

  while (adIdx < houseAds.length) {
    out.push({ kind: 'house_ad', ad: houseAds[adIdx++] });
  }

  return out;
}

/**
 * Interleaves an active Round Recap at index 0 and after every photo/promo slide
 * so the recap takes center stage immediately and keeps cycling with spotlight slides.
 */
export function buildSpotlightMixWithRecap<T>(
  hostSlides: T[],
  activeRecap: HostRoundRecapData | null,
  houseAds: LudivicHouseAd[] = LUDIVIC_HOUSE_ADS
): Array<SpotlightMixItem<T>> {
  const base = buildSpotlightMix(hostSlides, houseAds);
  if (!activeRecap) return base;

  const recapItem: SpotlightMixItem<T> = { kind: 'recap', recap: activeRecap };
  if (!base.length) return [recapItem];

  const out: Array<SpotlightMixItem<T>> = [];
  for (const item of base) {
    out.push(recapItem, item);
  }
  return out;
}
