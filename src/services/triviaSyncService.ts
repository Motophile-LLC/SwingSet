import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  CURATED_TRIVIA_BANK,
  TRIVIA_GENRES,
  TriviaGenre,
  TriviaQuestion,
} from '@/src/data/triviaBank';
import { supabase } from '@/src/lib/supabase';

export const TRIVIA_HISTORY_WINDOW_DAYS = 30;
export const MONTHLY_REFRESH_INTERVAL_MS = 30 * 24 * 60 * 60 * 1000;

const STORAGE_LAST_REFRESH_KEY = '@ludivic/trivia_last_refresh_at';
const STORAGE_FEED_CACHE_KEY = '@ludivic/trivia_monthly_feed_cache';

/**
 * Unbiased Fisher-Yates shuffle returning a new array.
 */
export function shuffleArray<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Paginates Supabase `trivia_questions` so all 2,200+ active questions are loaded
 * (never truncated at PostgREST's 1,000-row limit).
 */
export async function fetchAllActiveTriviaQuestions(
  genreSelection: TriviaGenre | 'Random Mix'
): Promise<TriviaQuestion[]> {
  const pageSize = 1000;
  let from = 0;
  const collected: TriviaQuestion[] = [];

  while (true) {
    let query = supabase
      .from('trivia_questions')
      .select('id, genre, question, options, correct_index, points, is_custom')
      .eq('status', 'active')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (genreSelection !== 'Random Mix') {
      query = query.eq('genre', genreSelection);
    }

    const { data, error } = await query;
    if (error || !data || data.length === 0) break;

    for (const row of data) {
      if (Array.isArray(row.options) && row.options.length === 4) {
        collected.push({
          id: row.id,
          genre: row.genre as TriviaGenre,
          question: row.question,
          options: row.options as [string, string, string, string],
          correctIndex: row.correct_index as 0 | 1 | 2 | 3,
          points: row.points || 100,
          isCustom: Boolean(row.is_custom),
        });
      }
    }

    if (data.length < pageSize) break;
    from += pageSize;
  }

  return shuffleArray(collected);
}

/**
 * Loads question IDs used by this host or venue within the last 30 days.
 * Questions older than 30 days automatically rotate back into eligibility.
 */
export async function fetchRecentUsedQuestionIds(
  hostUserId: string,
  venueName: string
): Promise<string[]> {
  const cutoffIso = new Date(
    Date.now() - TRIVIA_HISTORY_WINDOW_DAYS * 24 * 60 * 60 * 1000
  ).toISOString();
  const venueKey = (venueName || '').trim().toLowerCase();

  const baseQuery = supabase
    .from('trivia_question_history')
    .select('question_id')
    .gte('used_at', cutoffIso)
    .order('used_at', { ascending: false })
    .limit(2500);

  const escapedVenue = venueKey.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const { data, error } = venueKey
    ? await baseQuery.or(`venue_key.eq."${escapedVenue}",host_user_id.eq.${hostUserId}`)
    : await baseQuery.eq('host_user_id', hostUserId);

  if (error || !data) return [];
  return Array.from(new Set(data.map((r: any) => r.question_id)));
}

/**
 * Reads any cached monthly feed questions from AsyncStorage.
 */
export async function getCachedMonthlyFeedQuestions(): Promise<TriviaQuestion[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_FEED_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

/**
 * Automatically checks once every 30 days (or when `force` is true) for a remote
 * monthly trivia JSON feed (`EXPO_PUBLIC_TRIVIA_FEED_URL`) and caches it locally.
 */
export async function syncMonthlyTriviaFeedIfNeeded(
  force = false
): Promise<{ refreshed: boolean; count: number; questions: TriviaQuestion[] }> {
  try {
    const lastStr = await AsyncStorage.getItem(STORAGE_LAST_REFRESH_KEY);
    const lastMs = lastStr ? Number(lastStr) : 0;
    const isDue = force || !lastMs || Date.now() - lastMs >= MONTHLY_REFRESH_INTERVAL_MS;

    const cached = await getCachedMonthlyFeedQuestions();
    if (!isDue) {
      return { refreshed: false, count: cached.length, questions: cached };
    }

    const feedUrl = process.env.EXPO_PUBLIC_TRIVIA_FEED_URL;

    if (!feedUrl) {
      await AsyncStorage.setItem(STORAGE_LAST_REFRESH_KEY, String(Date.now()));
      return { refreshed: true, count: cached.length, questions: cached };
    }

    const res = await fetch(feedUrl);
    if (!res.ok) {
      return { refreshed: false, count: cached.length, questions: cached };
    }

    const payload = await res.json();
    const rawList = Array.isArray(payload) ? payload : payload?.questions;
    if (!Array.isArray(rawList)) {
      return { refreshed: false, count: cached.length, questions: cached };
    }

    const validGenres = new Set<string>(TRIVIA_GENRES);
    const normalized: TriviaQuestion[] = rawList
      .filter(
        (q: any) =>
          q &&
          typeof q.question === 'string' &&
          validGenres.has(q.genre) &&
          Array.isArray(q.options) &&
          q.options.length === 4 &&
          typeof q.correctIndex === 'number' &&
          q.correctIndex >= 0 &&
          q.correctIndex <= 3
      )
      .map((q: any, idx: number) => ({
        id: String(q.id || `feed_${Date.now()}_${idx}`),
        genre: q.genre as TriviaGenre,
        question: q.question.trim(),
        options: q.options.map((o: any) => String(o)) as [string, string, string, string],
        correctIndex: q.correctIndex as 0 | 1 | 2 | 3,
        points: typeof q.points === 'number' ? q.points : 100,
        isCustom: false,
      }));

    await AsyncStorage.setItem(STORAGE_FEED_CACHE_KEY, JSON.stringify(normalized));
    await AsyncStorage.setItem(STORAGE_LAST_REFRESH_KEY, String(Date.now()));
    return { refreshed: true, count: normalized.length, questions: normalized };
  } catch {
    const fallback = await getCachedMonthlyFeedQuestions();
    return { refreshed: false, count: fallback.length, questions: fallback };
  }
}

/**
 * Picks a random unused question from the pool, falling back to a random question
 * from the full pool (excluding the immediately preceding question) if all are used.
 */
export function pickRandomTriviaQuestion(
  pool: TriviaQuestion[],
  usedIds: string[],
  currentQuestionId?: string | null
): TriviaQuestion {
  const safePool = pool.length > 0 ? pool : CURATED_TRIVIA_BANK;
  const usedSet = new Set(usedIds);
  const unused = safePool.filter(
    (q) => !usedSet.has(q.id) && q.id !== currentQuestionId
  );
  if (unused.length > 0) {
    return unused[Math.floor(Math.random() * unused.length)];
  }
  const withoutCurrent = safePool.filter((q) => q.id !== currentQuestionId);
  const finalPool = withoutCurrent.length > 0 ? withoutCurrent : safePool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}
