import { GameCategoryId, PartyGameSubModeId, RoomMode, WordGameSubModeId } from '../types/swingset';

export interface WordGameSubModeDefinition {
  id: WordGameSubModeId;
  category: 'WORD_GAMES';
  name: string;
  shortLabel: string;
  tagline: string;
  durationSec: number;
  hostIntro: {
    readAloudScript: string;
    howToPlay: string[];
  };
}

export interface PartyGameSubModeDefinition {
  id: PartyGameSubModeId;
  category: 'PARTY_MODE';
  name: string;
  shortLabel: string;
  tagline: string;
  briefOverview: string;
  hostIntro: {
    readAloudScript: string;
    howToPlay: string[];
  };
}

export interface GameCategoryDefinition<TSubModes extends string = string> {
  id: GameCategoryId;
  roomMode: RoomMode;
  name: string;
  shortLabel: string;
  tagline: string;
  subModes?: Record<TSubModes, WordGameSubModeDefinition>;
}

export const WORD_GAME_SUB_MODES: Record<WordGameSubModeId, WordGameSubModeDefinition> = {
  WORD_ANAGRAM_BLITZ: {
    id: 'WORD_ANAGRAM_BLITZ',
    category: 'WORD_GAMES',
    name: 'Anagram Blitz',
    shortLabel: 'Anagram Blitz',
    tagline: '7–9 shuffled letters, 60 seconds — build as many words as you can!',
    durationSec: 60,
    hostIntro: {
      readAloudScript:
        '“Everyone eyes on your phone! We are playing Anagram Blitz—you have 60 seconds to tap the shuffled letter tiles and build as many 3+ letter words as possible. Spot the full bonus word for massive points!”',
      howToPlay: [
        'Tap letter tiles to spell words of 3 or more letters, then hit Submit.',
        'Longer words earn more points—and finding the full 7–9 letter bonus word scores 250 pts.',
        'Use Shuffle anytime to spark a fresh look at the remaining letters.',
      ],
    },
  },
  WORD_VOWEL_REVEAL: {
    id: 'WORD_VOWEL_REVEAL',
    category: 'WORD_GAMES',
    name: 'Vowel Reveal',
    shortLabel: 'Vowel Reveal',
    tagline: 'Consonants only at first — vowels reveal over 30s. Solve it first!',
    durationSec: 30,
    hostIntro: {
      readAloudScript:
        '“Get ready for Vowel Reveal! You will see a phrase with all the vowels stripped out. Every few seconds, another vowel pops in—type your guess as soon as you see it, because faster solves earn more points!”',
      howToPlay: [
        'Read the consonant skeleton and category hint on your screen.',
        'Vowels progressively reveal over the 30-second countdown.',
        'Type the full phrase to lock in your solve—wrong guesses trigger a 3-second cooldown!',
      ],
    },
  },
};

export const WORD_GAME_SUB_MODE_LIST: WordGameSubModeId[] = [
  'WORD_ANAGRAM_BLITZ',
  'WORD_VOWEL_REVEAL',
];

export const PARTY_GAME_SUB_MODES: Record<PartyGameSubModeId, PartyGameSubModeDefinition> = {
  PARTY_CATCHPHRASE_TABOO: {
    id: 'PARTY_CATCHPHRASE_TABOO',
    category: 'PARTY_MODE',
    name: 'Catch Phrase / Taboo',
    shortLabel: 'Catch Phrase',
    tagline: 'Hidden timer, forbidden Taboo words, and phone-bump handoffs!',
    briefOverview:
      "Team A vs. Team B hot-potato word guessing — right on your phones! Get your teammates to shout the word without saying any forbidden Taboo words, physically bump phones with an opponent to pass it, and don't get caught holding the phone when the hidden timer explodes.",
    hostIntro: {
      readAloudScript:
        '“Everyone check your phone — we’re playing Catch Phrase Taboo in Team A vs. Team B! When your screen turns GREEN, get your team to shout the word without saying any of the red Taboo words. As soon as they nail it, tap ARM BUMP and physically bump phones with anyone on the other team to pass the hot potato! Opponents: watch your screen like a hawk and smash BUZZ if they slip a forbidden word. Don’t get caught when the bomb blows!”',
      howToPlay: [
        'Green Screen (Hot Potato): Give verbal clues so your team guesses the word—never say any of the 5 red Taboo words.',
        'Free-Roam Phone Bump: Once your team guesses it, tap ARM BUMP and physically bump your phone against any opposing player’s phone to pass it!',
        '3-Char Code Fallback: If phones don’t register a bump, type the opposing player’s 3-char code shown on their screen.',
        'Red Screen (Watchdogs): You see the exact same card! Hit BUZZ! if the clue-giver says a Taboo word to force a brand-new word.',
      ],
    },
  },
  PARTY_TELESTRATIONS: {
    id: 'PARTY_TELESTRATIONS',
    category: 'PARTY_MODE',
    name: 'Telestrations',
    shortLabel: 'Telestrations',
    tagline: 'Draw a secret prompt, pass it around the room, and watch guesses go off the rails!',
    briefOverview:
      'Telephone meets Pictionary — played right on everyone’s phones! Sketch a secret prompt, pass your digital sketchbook around the circle to alternate drawing and guessing, then gather around for a synchronized phone-by-phone reveal and live reaction voting.',
    hostIntro: {
      readAloudScript:
        '“Everyone look at your phone — we’re playing Telestrations! In Step 1, you’ll get a secret phrase to sketch right on your screen. Next, your drawing passes to someone else in the room to guess what on earth you drew, and it keeps bouncing back and forth! When all rounds finish, every phone syncs up for the live reveal so we can see how badly things derailed and vote on the funniest moments!”',
      howToPlay: [
        'Draw Step: Sketch the prompt on your phone canvas before the timer runs out, then tap Submit Drawing.',
        'Guess Step: Study the sketch passed to your phone (zoom in if needed!) and type your best guess in 50 characters or less.',
        'Synchronized Phone Reveal: Every phone shows the same sketchbook page-by-page with animated stroke replays.',
        'Vote Live: Tap Best Drawing, Best Guess, or Most Cursed right on your phone during the reveal showcase.',
      ],
    },
  },
};

export const PARTY_GAME_SUB_MODE_LIST: PartyGameSubModeId[] = [
  'PARTY_CATCHPHRASE_TABOO',
  'PARTY_TELESTRATIONS',
];

export const GAME_CATEGORIES: Record<GameCategoryId, GameCategoryDefinition> = {
  TRIVIA: {
    id: 'TRIVIA',
    roomMode: 'trivia',
    name: 'Trivia',
    shortLabel: 'Trivia',
    tagline: 'Team or solo rapid-fire trivia rounds with synced countdowns.',
  },
  SOCIAL_GAMES: {
    id: 'SOCIAL_GAMES',
    roomMode: 'social',
    name: 'Social Games',
    shortLabel: 'Social',
    tagline: 'Live NFC & code-tap icebreaker rounds across the room.',
  },
  PHOTO: {
    id: 'PHOTO',
    roomMode: 'photos',
    name: 'Photo',
    shortLabel: 'Photo',
    tagline: 'Capture live room moments and project the event reel.',
  },
  MADLIB: {
    id: 'MADLIB',
    roomMode: 'photos',
    name: 'MadLib',
    shortLabel: 'MadLib',
    tagline: 'Fill-in-the-blank photo story prompts shared with the room.',
  },
  WORD_GAMES: {
    id: 'WORD_GAMES',
    roomMode: 'word_games',
    name: 'Word Games',
    shortLabel: 'Word Games',
    tagline: 'Fast-paced 30s–60s mobile word rounds between mingling.',
    subModes: WORD_GAME_SUB_MODES,
  },
  PARTY_MODE: {
    id: 'PARTY_MODE',
    roomMode: 'party',
    name: 'Party Mode',
    shortLabel: 'Party Mode',
    tagline: 'High-energy phone-to-phone social party games — Catch Phrase & Telestrations.',
  },
  MURDER_MYSTERY: {
    id: 'MURDER_MYSTERY',
    roomMode: 'murder_mystery',
    name: 'Murder Mystery',
    shortLabel: 'Mystery',
    tagline: 'Noir social deduction with private dossiers, character powers & forensic clues.',
  },
};

export const TOP_LEVEL_GAME_CATEGORIES: GameCategoryId[] = [
  'SOCIAL_GAMES',
  'TRIVIA',
  'WORD_GAMES',
  'PARTY_MODE',
  'MURDER_MYSTERY',
  'PHOTO',
  'MADLIB',
];
