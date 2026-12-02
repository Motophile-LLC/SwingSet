-- SwingSet Migration 012: Allow 'word_games' in events.active_mode check constraint

alter table public.events
  drop constraint if exists events_active_mode_check;

alter table public.events
  add constraint events_active_mode_check
  check (active_mode in ('social', 'trivia', 'photos', 'word_games'));
