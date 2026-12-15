export type MysteryPhase =
  | 'lobby'
  | 'act1_mingle'
  | 'murder_reveal'
  | 'act2_investigation'
  | 'voting'
  | 'solution_reveal'
  | 'completed';

export type MysteryRoleTier = 'core' | 'optional' | 'bystander';

export type MysteryObjectiveType = 'nfc_tap' | 'photo' | 'peer_confirm' | 'honor';

export interface MysteryObjective {
  index: 0 | 1 | 2;
  title: string;
  prompt: string;
  type: MysteryObjectiveType;
}

export interface MysteryObjectiveState {
  done: boolean;
  proof?: Record<string, unknown>;
  completed_at?: string;
}

export interface MysteryMotiveOption {
  key: string;
  label: string;
}

export interface MysteryPackSummary {
  id: string;
  slug: string;
  title: string;
  theme: string;
  tone: string;
  min_players: number;
  max_recommended_players: number;
  victim_name: string;
  motive_options: MysteryMotiveOption[];
  is_lifestyle_only?: boolean;
}

export interface MysteryUnlockedClue {
  id: string;
  clue_id?: string;
  clue_number: number;
  clue_text: string;
  is_public: boolean;
  unlock_source: string;
  created_at: string;
}

export interface MysteryCastMember {
  user_id: string;
  display_name: string;
  character_id: string | null;
  character_name: string;
  archetype: string;
  prop_name: string;
  role_tier: MysteryRoleTier;
  lipstick_marks: number;
  disqualified_from_innocent: boolean;
  is_off_duty: boolean;
}

export interface MysteryPowerEvent {
  id: string;
  session_id: string;
  actor_user_id: string;
  target_user_id: string | null;
  power_code: string;
  is_public_feed: boolean;
  payload: Record<string, any>;
  created_at: string;
}

export interface MysteryBallotRecord {
  id: string;
  session_id: string;
  voter_user_id: string;
  accused_character_id: string;
  guessed_motive_key: string;
  best_actor_user_id: string | null;
  best_dressed_user_id: string | null;
  created_at: string;
}

export interface MysteryResultsWinner {
  user_id: string;
  display_name: string;
  character_name: string;
  votes?: number;
  lipstick_marks?: number;
}

export interface MysteryResultsSummary {
  victim_name: string;
  victim_cause_of_death: string;
  killer_character_id: string;
  killer_character_name: string;
  killer_user_id: string | null;
  killer_display_name: string;
  true_motive_key: string;
  true_motive_label: string;
  reveal_script?: string;
  accused_tally: Array<{
    character_id: string;
    character_name: string;
    votes: number;
  }>;
  most_suspicious: {
    character_id: string;
    character_name: string;
    votes: number;
  } | null;
  super_sleuths: MysteryResultsWinner[];
  disqualified_sleuths: MysteryResultsWinner[];
  best_actor_winners: MysteryResultsWinner[];
  best_dressed_winners: MysteryResultsWinner[];
  total_ballots: number;
  total_players: number;
}

export interface MysterySession {
  id: string;
  event_id: string;
  pack_id: string;
  host_user_id: string;
  host_participates: boolean;
  phone_only_mode: boolean;
  phase: MysteryPhase;
  act1_duration_sec: number;
  act2_duration_sec: number;
  phase_ends_at: string | null;
  paused_remaining_sec: number | null;
  reveal_step: number;
  results_summary: MysteryResultsSummary | null;
  created_at: string;
  updated_at: string;
}

export interface PlayerDossier {
  session_id: string;
  pack_title: string;
  victim_name: string;
  victim_cause_of_death: string | null;
  motive_options: MysteryMotiveOption[];
  player_pin: string;
  role_tier: MysteryRoleTier;
  character_id: string | null;
  character_name: string;
  archetype: string;
  backstory: string;
  personality: string;
  wardrobe: string;
  prop_name: string;
  power_name: string;
  power_code: string;
  power_description: string;
  power_max_uses: number | null;
  power_uses_remaining: number | null;
  power_min_phase: MysteryPhase;
  power_state: Record<string, any>;
  social_objectives: MysteryObjective[];
  objectives_state: MysteryObjectiveState[];
  secret: string;
  starting_clue: string;
  is_killer: boolean;
  confession_script: string | null;
  lipstick_marks: number;
  disqualified_from_innocent: boolean;
  is_off_duty: boolean;
  suspect_notes: Record<string, string>;
  unlocked_clues: MysteryUnlockedClue[];
  my_ballot: MysteryBallotRecord | null;
}

export interface MysteryHostTelemetry {
  pack_title: string;
  victim_name: string;
  victim_cause_of_death: string;
  player_count: number;
  objectives_completed: number;
  objectives_total: number;
  private_clues_unlocked: number;
  public_clues_count: number;
  remaining_unused_clues: number;
  ballots_submitted: number;
  scripts: {
    welcome: string | null;
    toast: string | null;
    death_announcement: string | null;
    voting: string | null;
    reveal: string | null;
    awards: string | null;
  };
}

export interface MysteryTvState {
  event_id: string;
  event_title: string;
  invite_code: string;
  is_lifestyle: boolean;
  session: {
    id: string;
    phase: MysteryPhase;
    phase_ends_at: string | null;
    paused_remaining_sec: number | null;
    reveal_step: number;
    results_summary: MysteryResultsSummary | null;
  } | null;
  pack_title?: string;
  pack_theme?: string;
  victim_name?: string;
  victim_cause_of_death?: string | null;
  lobby_guests: Array<{ user_id: string; display_name: string }>;
  cast_roster?: MysteryCastMember[];
  progress?: {
    objectives_completed: number;
    objectives_total: number;
    ballots_submitted: number;
    total_voters: number;
  };
  public_clues?: Array<{
    id: string;
    clue_number: number;
    clue_text: string;
    unlock_source: string;
    created_at: string;
  }>;
  public_feed?: Array<{
    id: string;
    power_code: string;
    payload: Record<string, any>;
    created_at: string;
  }>;
}
