import triviaData from './triviaBank.json';

export type TriviaGenre =
  | 'General Knowledge'
  | '90s Pop Culture'
  | '2000s Nostalgia'
  | 'Music & Movies'
  | 'TV & Streaming'
  | 'Sports'
  | 'Food & Drink'
  | 'Science & Space'
  | 'Travel & Geography'
  | 'Nashville / Local'
  | 'Seasonal / Holiday';

export interface TriviaQuestion {
  id: string;
  genre: TriviaGenre;
  question: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  points: number;
  isCustom?: boolean;
}

export const TRIVIA_GENRES: TriviaGenre[] = [
  'General Knowledge',
  '90s Pop Culture',
  '2000s Nostalgia',
  'Music & Movies',
  'TV & Streaming',
  'Sports',
  'Food & Drink',
  'Science & Space',
  'Travel & Geography',
  'Nashville / Local',
  'Seasonal / Holiday',
];

export const CURATED_TRIVIA_BANK: TriviaQuestion[] = triviaData as TriviaQuestion[];
