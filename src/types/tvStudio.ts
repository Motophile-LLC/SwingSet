import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';
import { MysteryTvState } from '@/src/types/murderMystery';
import { DrawingStroke, RoomMode } from '@/src/types/swingset';

export interface TvRoundRecapPayload {
  mode: RoomMode;
  recap: HostRoundRecapData | null;
  sentAtMs: number;
}

export type EventTvScreenMode = 'auto' | 'leaderboard' | 'welcome' | 'photos';

export type EventTvThemePreset =
  | 'electric'
  | 'noir_crimson'
  | 'gold_gala'
  | 'emerald_lounge'
  | 'clean_mono';

export type EventTvFontStyle = 'modern' | 'editorial' | 'display' | 'mono';

export interface EventTvSponsorPhoto {
  url: string;
  caption?: string;
}

export interface EventTvSocialLink {
  platform: string;
  label: string;
  url: string;
}

export interface EventTvConfig {
  screen_mode: EventTvScreenMode;
  theme_preset: EventTvThemePreset;
  font_style: EventTvFontStyle;
  logo_url: string | null;
  headline: string;
  subtitle: string;
  ticker_text: string;
  sponsor_photos: EventTvSponsorPhoto[];
  social_links: EventTvSocialLink[];
  show_join_qr: boolean;
  show_leaderboard: boolean;
  show_ticker: boolean;
  show_socials: boolean;
}

export const DEFAULT_EVENT_TV_CONFIG: EventTvConfig = {
  screen_mode: 'auto',
  theme_preset: 'electric',
  font_style: 'modern',
  logo_url: null,
  headline: '',
  subtitle: '',
  ticker_text: '',
  sponsor_photos: [],
  social_links: [],
  show_join_qr: true,
  show_leaderboard: true,
  show_ticker: true,
  show_socials: true,
};

export function normalizeEventTvConfig(raw?: Partial<EventTvConfig> | null): EventTvConfig {
  const src = raw || {};
  return {
    screen_mode: src.screen_mode || 'auto',
    theme_preset: src.theme_preset || 'electric',
    font_style: src.font_style || 'modern',
    logo_url: src.logo_url || null,
    headline: src.headline || '',
    subtitle: src.subtitle || '',
    ticker_text: src.ticker_text || '',
    sponsor_photos: Array.isArray(src.sponsor_photos) ? src.sponsor_photos : [],
    social_links: Array.isArray(src.social_links) ? src.social_links : [],
    show_join_qr: src.show_join_qr ?? true,
    show_leaderboard: src.show_leaderboard ?? true,
    show_ticker: src.show_ticker ?? true,
    show_socials: src.show_socials ?? true,
  };
}

export interface EventTvLeaderboardEntry {
  user_id: string;
  display_name: string;
  trivia_points: number;
  taps_count: number;
  photos_count: number;
  awards_count: number;
  total_points: number;
}

export interface EventTvState {
  event: {
    id: string;
    title: string;
    invite_code: string;
    category: string;
    venue_name: string | null;
    is_lifestyle: boolean;
    active_mode: RoomMode;
    tv_config: Partial<EventTvConfig>;
  };
  attendees: Array<{ user_id: string; display_name: string }>;
  leaderboard: EventTvLeaderboardEntry[];
  social: {
    total_taps: number;
    active_block: {
      id: string;
      title: string;
      state: string;
      type: string;
      started_at: string | null;
      duration_minutes: number | null;
      config: Record<string, any>;
    } | null;
    top_connectors: Array<{ user_id: string; display_name: string; taps_count: number }>;
  };
  trivia: {
    teams: Array<{ id: string; name: string; score: number; member_count: number }>;
    solo_leaders: Array<{ user_id: string; display_name: string; score: number }>;
  };
  photos: Array<{
    id: string;
    display_name: string;
    story_id: string;
    slot_index: number;
    slot_prompt: string | null;
    story_caption: string | null;
    image_data_url: string;
    created_at: string;
  }>;
  party: {
    catchphrase: {
      id: string;
      status: string;
      deck_name: string;
      points_to_win: number;
      team_a_score: number;
      team_b_score: number;
      round_number: number;
      words_cleared_this_round: number;
      active_holder_name: string | null;
    } | null;
    telestrations: {
      id: string;
      status: string;
      deck_name: string;
      current_step: number;
      total_steps: number;
      step_type: string;
      step_deadline: string | null;
      reveal_chain_index: number;
      reveal_step_index: number;
      reveal_chain: {
        seed_prompt: string;
        entries: Array<{
          step_number: number;
          entry_type: string;
          author_name: string;
          drawing_data: DrawingStroke[] | null;
          guess_text: string | null;
        }>;
      } | null;
    } | null;
  };
  murder_mystery: MysteryTvState | null;
}
