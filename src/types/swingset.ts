import type { HostRoundRecapData } from '@/src/components/HostRoundRecapCard';

export type EventStatus = 'draft' | 'scheduled' | 'active' | 'ended';
export type HostRole = 'owner' | 'co_host';
export type BlockType = 'activity' | 'travel_transition' | 'couple_reconnect';
export type BlockState =
  | 'planned'
  | 'announced'
  | 'active'
  | 'paused'
  | 'ended'
  | 'skipped'
  | 'ended_early';

export type AudienceBucket = 'everyone' | 'singles' | 'couples' | 'groups';
export type AttendeeBucketType = 'single' | 'couple' | 'group';
export type GenderType = 'man' | 'woman' | 'non_binary';
export type InterestedInType = 'women' | 'men' | 'couples' | 'everyone';
export type ExchangeStatus = 'pending' | 'accepted' | 'declined';
export type VerificationMethod = 'nfc' | 'ble_code' | 'ble_auto_pair';

export type SubscriptionTier = 'free' | 'plus' | 'vip' | 'host_pro';
export type SubscriptionStatus = 'none' | 'trialing' | 'active' | 'past_due' | 'canceled';

export type GameSkinId =
  | 'fuse_spark'
  | 'outbreak'
  | 'drop_beat'
  | 'secret_agent'
  | 'cocktail_mixer';

export type GameCategoryId =
  | 'TRIVIA'
  | 'SOCIAL_GAMES'
  | 'PHOTO'
  | 'MADLIB'
  | 'WORD_GAMES'
  | 'PARTY_MODE'
  | 'MURDER_MYSTERY';

export type RoomMode = 'social' | 'trivia' | 'photos' | 'word_games' | 'party' | 'murder_mystery';

export type WordGameSubModeId = 'WORD_ANAGRAM_BLITZ' | 'WORD_VOWEL_REVEAL';

export type PartyGameSubModeId = 'PARTY_CATCHPHRASE_TABOO' | 'PARTY_TELESTRATIONS';

export interface CustomContactField {
  label: string;
  value: string;
}

export interface UserProfile {
  id: string;
  default_display_name: string;
  sso_full_name?: string | null;
  avatar_url?: string | null;
  bucket_type: AttendeeBucketType;
  gender: GenderType;
  interested_in: InterestedInType[];
  bio_tagline?: string | null;
  karaoke_song?: string | null;
  favorite_travel_spot?: string | null;
  hidden_skill?: string | null;
  play_style?: string | null;
  play_boundaries?: string[] | null;
  partner_link_code?: string | null;
  linked_partner_code?: string | null;
  onboarding_completed?: boolean;
  subscription_tier?: SubscriptionTier;
  subscription_status?: SubscriptionStatus;
  subscription_expires_at?: string | null;
  can_host_events?: boolean;
  contact_phone?: string | null;
  contact_email?: string | null;
  contact_instagram?: string | null;
  contact_club_account?: string | null;
  contact_sls?: string | null;
  contact_custom_fields: CustomContactField[];
}

export interface CouplePrivateCheckin {
  id: string;
  event_id?: string | null;
  user_id: string;
  partner_user_id?: string | null;
  note?: string | null;
  mood?: string | null;
  checked_in_at: string;
  created_at: string;
}

export interface UnlockedContactPayload {
  partner_user_id?: string;
  display_name: string;
  event_title?: string;
  responded_at?: string;
  event_photo_url?: string | null;
  bio_tagline?: string | null;
  phone?: string;
  email?: string;
  instagram?: string;
  club_account?: string;
  sls?: string;
  custom_fields?: CustomContactField[];
}

export interface CatalystGameConfig {
  skin_id: GameSkinId | 'random';
  scramble_min_sec: number; // Default 30
  scramble_max_sec: number; // Default 60
  mingle_duration_sec: number; // 0 (Off), 120, 180, 300
  promo_reward_text?: string;
}

export interface TimelineBlock {
  id: string;
  event_id: string;
  venue_id?: string | null;
  sort_order: number;
  type: BlockType;
  state: BlockState;
  title: string;
  target_bucket: AudienceBucket;
  config: CatalystGameConfig & Record<string, unknown>;
  scheduled_start?: string | null;
  duration_minutes: number;
  host_rating?: 1 | 2 | 3 | null;
  host_feedback_note?: string | null;
  started_at?: string | null;
  ended_at?: string | null;
}

export interface EventAttendee {
  id: string;
  event_id: string;
  user_id: string;
  display_name: string;
  bucket_type: AttendeeBucketType;
  gender: GenderType;
  interested_in: InterestedInType[];
  event_photo_url?: string | null;
  is_checked_in: boolean;
  checked_in_at?: string | null;
  current_venue_id?: string | null;
  shared_field_keys: string[];
  short_code_3?: string | null;
  is_removed: boolean;
}

// ==========================================
// REAL-TIME GAME ENGINE STATE (WebSockets)
// ==========================================
export type GamePhase = 'scramble' | 'mingle' | 'spectator';

export interface PlayerRoundAssignment {
  attendee_id: string;
  display_name?: string;
  ephemeral_ble_id: string; // Rotating BLE beacon token
  short_code_3: string; // 3-char fallback code (e.g. "K7M")
  is_catalyst: boolean;
  role_label: string;
  role_color_hex: string;
  role_icon: string;
  target_label: string; // What they are looking for
  target_icon: string;
  last_catalyst_received_at?: number; // Epoch ms for 18s anti-stall check
  paired_with_ids: string[]; // Attendee IDs matched in Phase 1
  mingle_prompt?: string;
  won_promo_reward?: boolean;
}

export interface LiveRoundTapEvent {
  id: string;
  initiator_id: string;
  initiator_name: string;
  target_id: string;
  target_name: string;
  kind: 'catalyst_pass' | 'hunter_pair';
  method: 'bump' | 'code';
  at_ms: number;
}

export interface LiveRoundBroadcast {
  block_id: string;
  event_id: string;
  skin_id: GameSkinId;
  phase: GamePhase;
  is_paused: boolean;
  phase_started_at: number; // Server epoch ms
  phase_ends_at: number; // Server epoch ms (randomized for scramble)
  sent_at_ms?: number;
  promo_reward_text?: string;
  last_tap?: LiveRoundTapEvent | null;
  assignments: Record<string, PlayerRoundAssignment>; // Keyed by attendee_id
}

export interface TapTonightRecord {
  tap_id: string;
  event_id: string;
  event_title: string;
  partner_attendee_id: string;
  partner_user_id: string;
  partner_display_name: string;
  partner_photo_url?: string | null;
  interaction_context: string;
  tapped_at: string;
  exchange_status?: ExchangeStatus | 'incoming_pending' | null;
  exchange_id?: string;
  unlocked_contact?: UnlockedContactPayload | null;
}

// ==========================================
// WORD GAMES MODULE STATE
// ==========================================
export interface WordGameAnagramPrompt {
  id: string;
  bonusWord: string;
  shuffledLetters: string[];
  hint: string;
  validWords: string[];
}

export interface WordGameVowelRevealPrompt {
  id: string;
  phrase: string;
  category: string;
  hint: string;
}

export interface WordGamePlayerScore {
  userId: string;
  displayName: string;
  score: number;
  wordsFound?: string[];
  solvedAtMs?: number;
}

export interface WordGameLiveState {
  subMode: WordGameSubModeId;
  phase: 'lobby' | 'playing' | 'round_complete';
  roundNumber: number;
  durationSec: number;
  roundStartedAt: number | null;
  roundEndsAt: number | null;
  anagramPrompt: WordGameAnagramPrompt | null;
  vowelPrompt: WordGameVowelRevealPrompt | null;
  scores: Record<string, WordGamePlayerScore>;
  roundRecap?: HostRoundRecapData | null;
}

// ==========================================
// PARTY MODE / CATCH PHRASE TABOO STATE
// ==========================================
export type CatchPhraseDeckId =
  | 'mixed'
  | 'pop_culture'
  | 'food_drink'
  | 'movies_tv'
  | 'nightlife_social'
  | 'everyday'
  | 'after_dark';

export interface CatchPhraseCard {
  id: string;
  deckName: Exclude<CatchPhraseDeckId, 'mixed'>;
  isLifestyleOnly: boolean;
  targetWord: string;
  tabooWords: string[];
}

export type PartyTeamId = 'A' | 'B';
export type CatchPhrasePhase = 'lobby' | 'playing' | 'round_over' | 'match_over';
export type CatchPhraseTimerPreset = 'quick' | 'classic' | 'marathon';

export interface CatchPhrasePlayer {
  userId: string;
  displayName: string;
  team: PartyTeamId;
  shortCode3: string;
}

export interface CatchPhraseBuzzNotice {
  id: string;
  buzzedByUserId: string;
  buzzedByName: string;
  previousCard: CatchPhraseCard;
  buzzedAt: number;
}

export interface CatchPhraseLiveState {
  subMode: PartyGameSubModeId;
  phase: CatchPhrasePhase;
  deckId: CatchPhraseDeckId;
  timerPreset: CatchPhraseTimerPreset;
  pointsToWin: number;
  teamAScore: number;
  teamBScore: number;
  roundNumber: number;
  roster: CatchPhrasePlayer[];
  activeHolderUserId: string | null;
  previousHolderUserId: string | null;
  currentCard: CatchPhraseCard | null;
  skipsUsedThisTurn: number;
  maxSkipsPerTurn: number;
  wordsClearedThisRound: number;
  bumpArmedUntil: number | null;
  tickIntensity: 'calm' | 'medium' | 'urgent';
  lastPassNotice: {
    fromName: string;
    toName: string;
    method: 'bump' | 'code' | 'host';
    at: number;
  } | null;
  activeBuzzNotice: CatchPhraseBuzzNotice | null;
  roundResult: {
    losingTeam: PartyTeamId;
    winningTeam: PartyTeamId;
    caughtHolderName: string;
    finalWord: string;
    wordsCleared: number;
    stoppedEarly?: boolean;
  } | null;
  winnerTeam: PartyTeamId | null;
  sessionDbId: string | null;
  roundRecap?: HostRoundRecapData | null;
}

// ==========================================
// PARTY MODE / PHONE-FIRST TELESTRATIONS
// ==========================================
export type TelestrationsDeckId =
  | 'mixed'
  | 'standard'
  | 'pop_culture'
  | 'party'
  | 'everyday'
  | 'after_dark'
  | 'custom';

export type TelestrationsScoringMode = 'casual' | 'competitive';
export type TelestrationsTimerPreset = 'fast' | 'classic' | 'relaxed';
export type TelestrationsSessionStatus = 'lobby' | 'active_step' | 'reveal' | 'completed';
export type TelestrationsStepType = 'draw' | 'guess';
export type TelestrationsAwardType = 'best_drawing' | 'best_guess' | 'most_cursed';

export interface DrawingPoint {
  x: number;
  y: number;
}

export interface DrawingStroke {
  color: string;
  strokeWidth: number;
  points: DrawingPoint[];
}

export interface TelestrationsPlayer {
  userId: string;
  displayName: string;
}

export interface TelestrationsPrompt {
  id: string;
  deckName: 'standard' | 'pop_culture' | 'party' | 'everyday' | 'after_dark';
  isLifestyleOnly: boolean;
  promptText: string;
}

export interface TelestrationsSession {
  id: string;
  event_id: string;
  host_user_id: string;
  status: TelestrationsSessionStatus;
  deck_name: TelestrationsDeckId;
  scoring_mode: TelestrationsScoringMode;
  draw_duration_sec: number;
  guess_duration_sec: number;
  current_step: number;
  total_steps: number;
  ring_start_offset: number;
  step_type: TelestrationsStepType;
  step_deadline: string | null;
  player_order: string[];
  player_roster: TelestrationsPlayer[];
  reveal_chain_index: number;
  reveal_step_index: number;
  chain_matches: Record<string, boolean>;
  created_at?: string;
  updated_at?: string;
}

export interface TelestrationsChain {
  id: string;
  event_id: string;
  session_id: string;
  owner_user_id: string;
  chain_index: number;
  seed_prompt: string;
  created_at?: string;
}

export interface TelestrationsEntry {
  id: string;
  event_id: string;
  session_id: string;
  chain_id: string;
  step_number: number;
  author_user_id: string;
  entry_type: TelestrationsStepType;
  drawing_data: DrawingStroke[] | null;
  guess_text: string | null;
  submitted_at?: string;
}

export interface TelestrationsReaction {
  id: string;
  event_id: string;
  session_id: string;
  entry_id: string;
  voter_user_id: string;
  award_type: TelestrationsAwardType;
  created_at?: string;
}

// ==========================================
// INVITE-ONLY SWINGSET & CHECK-IN RPCS
// ==========================================
export interface EventLookupResult {
  event_id: string;
  title: string;
  description?: string | null;
  venue_name?: string | null;
  venue_address?: string | null;
  dress_code?: string | null;
  category: string;
  is_lifestyle: boolean;
  is_public: boolean;
  status: EventStatus;
  matched_by: 'invite_code' | 'door_pin';
  invite_code?: string | null;
  is_host: boolean;
  already_checked_in: boolean;
  has_valid_invite: boolean;
}

export interface EventCheckinInfo {
  event_id: string;
  title: string;
  description?: string | null;
  venue_name?: string | null;
  dress_code?: string | null;
  category: string;
  is_lifestyle: boolean;
  is_public: boolean;
  status: EventStatus;
  is_host: boolean;
  is_checked_in: boolean;
  has_valid_invite: boolean;
  swingset_opted_in: boolean;
  requires_swingset_gate: boolean;
}

export interface PendingUserInvitation {
  invitation_id: string;
  event_id: string;
  event_title: string;
  event_description?: string | null;
  venue_name?: string | null;
  dress_code?: string | null;
  category: string;
  is_lifestyle: boolean;
  event_status: EventStatus;
  invite_status: 'pending' | 'accepted' | 'revoked';
  invited_by_name: string;
  created_at: string;
}

export interface EventInvitationRecord {
  id: string;
  event_id: string;
  invited_email: string;
  invited_by: string;
  status: 'pending' | 'accepted' | 'revoked';
  accepted_by_user_id?: string | null;
  accepted_at?: string | null;
  created_at: string;
}
