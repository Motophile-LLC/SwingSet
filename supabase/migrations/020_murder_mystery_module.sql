-- Ludivic Migration 020: Murder Mystery Game Module
-- Includes:
--   1. events.active_mode extension ('murder_mystery')
--   2. mystery_* schema with anti-spoiler RLS & partial unique clue indexes
--   3. SECURITY DEFINER RPC surface + SwingSet event_taps integration
--   4. Unauthenticated sanitized TV endpoint (get_mystery_tv_state)
--   5. Launch Pack #1 Seed: "The Last Kiss at the Velvet Lounge"

-- ==========================================
-- 1. ALLOW 'murder_mystery' IN events.active_mode
-- ==========================================
alter table public.events
  drop constraint if exists events_active_mode_check;

alter table public.events
  add constraint events_active_mode_check
  check (active_mode in ('social', 'trivia', 'photos', 'word_games', 'party', 'murder_mystery'));

-- ==========================================
-- 2. ENUMS
-- ==========================================
do $$
begin
  create type public.mystery_phase as enum (
    'lobby',
    'act1_mingle',
    'murder_reveal',
    'act2_investigation',
    'voting',
    'solution_reveal',
    'completed'
  );
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.mystery_role_tier as enum ('core', 'optional', 'bystander');
exception when duplicate_object then null;
end $$;

do $$
begin
  create type public.mystery_objective_type as enum ('nfc_tap', 'photo', 'peer_confirm', 'honor');
exception when duplicate_object then null;
end $$;

-- ==========================================
-- 3. CORE MYSTERY PACK & SESSION TABLES
-- ==========================================
create table if not exists public.mystery_packs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  title text not null,
  theme text not null,
  tone text not null,
  min_players int not null default 4,
  max_recommended_players int not null default 12,
  victim_name text not null,
  victim_cause_of_death text not null,
  killer_motive_key text not null,
  motive_options jsonb not null default '[]'::jsonb,
  host_scripts jsonb not null default '{}'::jsonb,
  bystander_objectives_pool jsonb not null default '[]'::jsonb,
  is_published boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.mystery_characters (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.mystery_packs(id) on delete cascade,
  sort_order int not null,
  role_tier public.mystery_role_tier not null default 'core',
  name text not null,
  archetype text not null,
  backstory text not null,
  personality text not null,
  wardrobe text not null,
  prop_name text not null,
  power_name text not null,
  power_code text not null,
  power_description text not null,
  power_max_uses int,
  power_min_phase public.mystery_phase not null default 'act1_mingle',
  social_objectives jsonb not null default '[]'::jsonb,
  secret text not null,
  starting_clue text not null,
  is_killer boolean not null default false,
  confession_script text,
  unique (pack_id, sort_order)
);

create table if not exists public.mystery_hard_clues (
  id uuid primary key default gen_random_uuid(),
  pack_id uuid not null references public.mystery_packs(id) on delete cascade,
  clue_number int not null,
  clue_text text not null,
  unique (pack_id, clue_number)
);

create table if not exists public.mystery_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  pack_id uuid not null references public.mystery_packs(id),
  host_user_id uuid not null references public.profiles(id),
  host_participates boolean not null default false,
  phone_only_mode boolean not null default true,
  phase public.mystery_phase not null default 'lobby',
  act1_duration_sec int not null default 1800 check (act1_duration_sec between 60 and 7200),
  act2_duration_sec int not null default 2700 check (act2_duration_sec between 60 and 7200),
  phase_ends_at timestamptz,
  paused_remaining_sec int,
  reveal_step int not null default 0,
  results_summary jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mystery_player_assignments (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.mystery_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  display_name text not null,
  character_id uuid references public.mystery_characters(id),
  role_tier public.mystery_role_tier not null,
  player_pin varchar(4) not null,
  bystander_objectives jsonb,
  objectives_state jsonb not null default '[{"done":false},{"done":false},{"done":false}]'::jsonb,
  power_uses_remaining int,
  power_state jsonb not null default '{}'::jsonb,
  lipstick_marks int not null default 0,
  is_off_duty boolean not null default false,
  suspect_notes jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (session_id, user_id)
);

create table if not exists public.mystery_unlocked_clues (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.mystery_sessions(id) on delete cascade,
  clue_id uuid not null references public.mystery_hard_clues(id),
  unlocked_by_user_id uuid references public.profiles(id),
  is_public boolean not null default false,
  unlock_source text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.mystery_power_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.mystery_sessions(id) on delete cascade,
  actor_user_id uuid not null references public.profiles(id),
  target_user_id uuid references public.profiles(id),
  power_code text not null,
  is_public_feed boolean not null default false,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.mystery_ballots (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.mystery_sessions(id) on delete cascade,
  voter_user_id uuid not null references public.profiles(id),
  accused_character_id uuid not null references public.mystery_characters(id),
  guessed_motive_key text not null,
  best_actor_user_id uuid references public.profiles(id),
  best_dressed_user_id uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  unique (session_id, voter_user_id)
);

-- ==========================================
-- 4. COVERING & PARTIAL UNIQUE INDEXES
-- ==========================================
create index if not exists idx_mystery_characters_pack_tier
  on public.mystery_characters (pack_id, role_tier, sort_order);

create index if not exists idx_mystery_sessions_event_created
  on public.mystery_sessions (event_id, created_at desc);

create index if not exists idx_mystery_sessions_pack_id
  on public.mystery_sessions (pack_id);

create index if not exists idx_mystery_sessions_host_user_id
  on public.mystery_sessions (host_user_id);

create index if not exists idx_mystery_assignments_session_user
  on public.mystery_player_assignments (session_id, user_id);

create index if not exists idx_mystery_assignments_session_pin
  on public.mystery_player_assignments (session_id, player_pin);

create index if not exists idx_mystery_assignments_user_id
  on public.mystery_player_assignments (user_id);

create index if not exists idx_mystery_assignments_character_id
  on public.mystery_player_assignments (character_id);

create unique index if not exists uq_mystery_unlocked_clues_private
  on public.mystery_unlocked_clues (session_id, clue_id, unlocked_by_user_id)
  where unlocked_by_user_id is not null;

create unique index if not exists uq_mystery_unlocked_clues_public
  on public.mystery_unlocked_clues (session_id, clue_id)
  where is_public = true;

create index if not exists idx_mystery_unlocked_clues_session_public
  on public.mystery_unlocked_clues (session_id, is_public);

create index if not exists idx_mystery_unlocked_clues_user_id
  on public.mystery_unlocked_clues (unlocked_by_user_id);

create index if not exists idx_mystery_power_events_session_created
  on public.mystery_power_events (session_id, created_at desc);

create index if not exists idx_mystery_power_events_target
  on public.mystery_power_events (session_id, target_user_id);

create index if not exists idx_mystery_ballots_session
  on public.mystery_ballots (session_id);

create index if not exists idx_mystery_ballots_voter
  on public.mystery_ballots (voter_user_id);

-- ==========================================
-- 5. ANTI-SPOILER RLS & PRIVILEGE LOCKDOWN
-- ==========================================
alter table public.mystery_packs enable row level security;
alter table public.mystery_characters enable row level security;
alter table public.mystery_hard_clues enable row level security;
alter table public.mystery_sessions enable row level security;
alter table public.mystery_player_assignments enable row level security;
alter table public.mystery_unlocked_clues enable row level security;
alter table public.mystery_power_events enable row level security;
alter table public.mystery_ballots enable row level security;

-- Lock down secret content tables completely from direct client SELECT/writes
revoke all on public.mystery_packs from public, anon, authenticated;
revoke all on public.mystery_characters from public, anon, authenticated;
revoke all on public.mystery_hard_clues from public, anon, authenticated;

-- Session & runtime tables: read-only for scoped authenticated members, mutations via RPC
revoke all on public.mystery_sessions from public, anon;
grant select on public.mystery_sessions to authenticated;

revoke all on public.mystery_player_assignments from public, anon;
grant select on public.mystery_player_assignments to authenticated;

revoke all on public.mystery_unlocked_clues from public, anon;
grant select on public.mystery_unlocked_clues to authenticated;

revoke all on public.mystery_power_events from public, anon;
grant select on public.mystery_power_events to authenticated;

revoke all on public.mystery_ballots from public, anon;
grant select on public.mystery_ballots to authenticated;

drop policy if exists "Event members read mystery sessions" on public.mystery_sessions;
create policy "Event members read mystery sessions"
  on public.mystery_sessions for select
  to authenticated
  using (
    public.is_event_host(event_id)
    or public.is_active_attendee(event_id)
  );

drop policy if exists "Players read only their own assignment row" on public.mystery_player_assignments;
create policy "Players read only their own assignment row"
  on public.mystery_player_assignments for select
  to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists "Players read own or public clues in their event" on public.mystery_unlocked_clues;
create policy "Players read own or public clues in their event"
  on public.mystery_unlocked_clues for select
  to authenticated
  using (
    unlocked_by_user_id = (select auth.uid())
    or (
      is_public = true
      and exists (
        select 1
        from public.mystery_sessions ms
        where ms.id = mystery_unlocked_clues.session_id
          and (public.is_event_host(ms.event_id) or public.is_active_attendee(ms.event_id))
      )
    )
  );

drop policy if exists "Players read public or targeted power events" on public.mystery_power_events;
create policy "Players read public or targeted power events"
  on public.mystery_power_events for select
  to authenticated
  using (
    actor_user_id = (select auth.uid())
    or target_user_id = (select auth.uid())
    or (
      is_public_feed = true
      and exists (
        select 1
        from public.mystery_sessions ms
        where ms.id = mystery_power_events.session_id
          and (public.is_event_host(ms.event_id) or public.is_active_attendee(ms.event_id))
      )
    )
  );

drop policy if exists "Players read only their own ballot" on public.mystery_ballots;
create policy "Players read only their own ballot"
  on public.mystery_ballots for select
  to authenticated
  using (voter_user_id = (select auth.uid()));

-- ==========================================
-- 6. REALTIME PUBLICATION
-- ==========================================
do $$
begin
  begin
    alter publication supabase_realtime add table public.mystery_sessions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.mystery_unlocked_clues;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.mystery_power_events;
  exception when duplicate_object then null;
  end;
end $$;

-- ==========================================
-- 7. PRIVATE HELPER: RECORD SWINGSET / LUDIVIC EVENT TAP
-- ==========================================
create or replace function public._record_mystery_event_tap(
  p_event_id uuid,
  p_user_a uuid,
  p_user_b uuid,
  p_context text,
  p_method text default 'ble_code'
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_att_a uuid;
  v_att_b uuid;
  v_small uuid;
  v_large uuid;
  v_method text;
  v_existing_id uuid;
begin
  if p_event_id is null or p_user_a is null or p_user_b is null or p_user_a = p_user_b then
    return;
  end if;

  select ea.id into v_att_a
  from public.event_attendees ea
  where ea.event_id = p_event_id and ea.user_id = p_user_a and ea.is_removed = false
  limit 1;

  select ea.id into v_att_b
  from public.event_attendees ea
  where ea.event_id = p_event_id and ea.user_id = p_user_b and ea.is_removed = false
  limit 1;

  if v_att_a is null or v_att_b is null or v_att_a = v_att_b then
    return;
  end if;

  if v_att_a::text < v_att_b::text then
    v_small := v_att_a;
    v_large := v_att_b;
  else
    v_small := v_att_b;
    v_large := v_att_a;
  end if;

  v_method := case
    when p_method in ('nfc', 'ble_code', 'ble_auto_pair') then p_method
    else 'ble_code'
  end;

  select t.id into v_existing_id
  from public.event_taps t
  where t.event_id = p_event_id
    and t.block_id is null
    and t.attendee_a_id = v_small
    and t.attendee_b_id = v_large
  limit 1;

  if v_existing_id is not null then
    update public.event_taps
    set interaction_context = coalesce(nullif(trim(p_context), ''), interaction_context),
        verification_method = v_method,
        tapped_at = now()
    where id = v_existing_id;
  else
    insert into public.event_taps (
      event_id,
      block_id,
      attendee_a_id,
      attendee_b_id,
      interaction_context,
      verification_method,
      tapped_at
    ) values (
      p_event_id,
      null,
      v_small,
      v_large,
      coalesce(nullif(trim(p_context), ''), 'Connected in Murder Mystery'),
      v_method,
      now()
    );
  end if;
end;
$$;

revoke all on function public._record_mystery_event_tap(uuid, uuid, uuid, text, text) from public, anon, authenticated;

-- ==========================================
-- 8. AUTHORITATIVE SECURITY DEFINER RPCS
-- ==========================================

-- 8.1 List Published Mystery Packs (No Spoilers)
create or replace function public.list_mystery_packs()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_packs jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', p.id,
      'slug', p.slug,
      'title', p.title,
      'theme', p.theme,
      'tone', p.tone,
      'min_players', p.min_players,
      'max_recommended_players', p.max_recommended_players,
      'victim_name', p.victim_name,
      'motive_options', p.motive_options
    ) order by p.created_at asc
  ), '[]'::jsonb)
  into v_packs
  from public.mystery_packs p
  where p.is_published = true;

  return v_packs;
end;
$$;

revoke all on function public.list_mystery_packs() from public, anon;
grant execute on function public.list_mystery_packs() to authenticated;

-- 8.2 Create Mystery Lobby Session (Host Only)
create or replace function public.create_mystery_session(
  p_event_id uuid,
  p_pack_id uuid,
  p_host_participates boolean default false,
  p_phone_only_mode boolean default true,
  p_act1_duration_sec int default 1800,
  p_act2_duration_sec int default 2700
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_pack_exists boolean;
  v_session public.mystery_sessions%rowtype;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if not public.is_event_host(p_event_id) then
    raise exception 'Only the event host may create a Murder Mystery session.';
  end if;

  select exists (
    select 1 from public.mystery_packs where id = p_pack_id and is_published = true
  ) into v_pack_exists;

  if not v_pack_exists then
    raise exception 'Mystery pack not found.';
  end if;

  -- Mark any old uncompleted lobby sessions for this event as completed cleanly if creating fresh
  update public.mystery_sessions
  set phase = 'completed',
      updated_at = now()
  where event_id = p_event_id
    and phase = 'lobby';

  insert into public.mystery_sessions (
    event_id,
    pack_id,
    host_user_id,
    host_participates,
    phone_only_mode,
    phase,
    act1_duration_sec,
    act2_duration_sec
  ) values (
    p_event_id,
    p_pack_id,
    v_uid,
    coalesce(p_host_participates, false),
    coalesce(p_phone_only_mode, true),
    'lobby',
    greatest(60, least(7200, coalesce(p_act1_duration_sec, 1800))),
    greatest(60, least(7200, coalesce(p_act2_duration_sec, 2700)))
  )
  returning * into v_session;

  return to_jsonb(v_session);
end;
$$;

revoke all on function public.create_mystery_session(uuid, uuid, boolean, boolean, int, int) from public, anon;
grant execute on function public.create_mystery_session(uuid, uuid, boolean, boolean, int, int) to authenticated;

-- 8.3 Assign Roles & Start Act 1 (Host Only, Anti-Spoiler Host Guard)
create or replace function public.assign_mystery_roles(
  p_session_id uuid,
  p_benched_user_ids uuid[] default array[]::uuid[]
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_host_name text;
  v_players jsonb := '[]'::jsonb;
  v_non_host_players jsonb := '[]'::jsonb;
  v_host_player jsonb := null;
  v_total_players int;
  v_core_chars jsonb;
  v_optional_chars jsonb;
  v_killer_char jsonb;
  v_non_killer_core jsonb;
  v_char_queue jsonb := '[]'::jsonb;
  v_used_pins text[] := array[]::text[];
  v_pin text;
  v_idx int;
  v_p jsonb;
  v_char jsonb;
  v_bystander_objs jsonb;
  v_ends_at timestamptz;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  if not public.is_event_host(v_session.event_id) then
    raise exception 'Only the event host may deal roles.';
  end if;

  if v_session.phase <> 'lobby' then
    raise exception 'Roles have already been dealt for this session.';
  end if;

  select * into v_pack
  from public.mystery_packs
  where id = v_session.pack_id;

  -- If host participates, ensure they have an active event_attendees row
  if v_session.host_participates then
    select coalesce(nullif(trim(p.default_display_name), ''), 'Host')
      into v_host_name
    from public.profiles p
    where p.id = v_session.host_user_id;

    insert into public.event_attendees (
      event_id, user_id, display_name, is_checked_in, is_removed, checked_in_at
    ) values (
      v_session.event_id, v_session.host_user_id, coalesce(v_host_name, 'Host'), true, false, now()
    )
    on conflict (event_id, user_id) do update
      set is_checked_in = true,
          is_removed = false;
  end if;

  -- Collect eligible active attendees in random order
  select coalesce(jsonb_agg(row_obj), '[]'::jsonb)
  into v_non_host_players
  from (
    select jsonb_build_object(
      'user_id', ea.user_id,
      'display_name', ea.display_name
    ) as row_obj
    from public.event_attendees ea
    where ea.event_id = v_session.event_id
      and ea.is_removed = false
      and not (ea.user_id = any(coalesce(p_benched_user_ids, array[]::uuid[])))
      and ea.user_id <> v_session.host_user_id
    order by random()
  ) sub;

  if v_session.host_participates and not (v_session.host_user_id = any(coalesce(p_benched_user_ids, array[]::uuid[]))) then
    select jsonb_build_object(
      'user_id', ea.user_id,
      'display_name', ea.display_name
    ) into v_host_player
    from public.event_attendees ea
    where ea.event_id = v_session.event_id
      and ea.user_id = v_session.host_user_id
      and ea.is_removed = false
    limit 1;
  end if;

  -- Build ordered player array: index 0 will receive the Killer if >= 1 non-host player exists,
  -- guaranteeing a participating host is NEVER assigned the Killer role when others play.
  if v_host_player is not null then
    if jsonb_array_length(v_non_host_players) > 0 then
      -- Place non-host players first (slot 0 gets Killer), host in slot 1, rest randomized
      v_players := jsonb_build_array(v_non_host_players->0) || jsonb_build_array(v_host_player);
      if jsonb_array_length(v_non_host_players) > 1 then
        for v_idx in 1..(jsonb_array_length(v_non_host_players) - 1) loop
          v_players := v_players || jsonb_build_array(v_non_host_players->v_idx);
        end loop;
      end if;
    else
      v_players := jsonb_build_array(v_host_player);
    end if;
  else
    v_players := v_non_host_players;
  end if;

  v_total_players := jsonb_array_length(v_players);
  if v_total_players < 2 then
    raise exception 'At least 2 active players are required to start Murder Mystery (4+ recommended).';
  end if;

  -- Fetch characters: Killer first (assigned to slot 0 = non-host), then shuffled remaining Core, then Optional in sort_order
  select to_jsonb(c) into v_killer_char
  from public.mystery_characters c
  where c.pack_id = v_session.pack_id and c.is_killer = true
  order by c.sort_order asc
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
  into v_non_killer_core
  from (
    select *
    from public.mystery_characters c
    where c.pack_id = v_session.pack_id
      and c.role_tier = 'core'
      and c.is_killer = false
    order by random()
  ) c;

  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
  into v_optional_chars
  from (
    select *
    from public.mystery_characters c
    where c.pack_id = v_session.pack_id
      and c.role_tier = 'optional'
    order by c.sort_order asc
  ) c;

  -- Randomize non-killer slot order if host is not participating so Killer isn't predictable
  if v_killer_char is not null then
    v_char_queue := jsonb_build_array(v_killer_char) || v_non_killer_core || v_optional_chars;
  else
    v_char_queue := v_non_killer_core || v_optional_chars;
  end if;

  delete from public.mystery_player_assignments where session_id = p_session_id;

  for v_idx in 0..(v_total_players - 1) loop
    v_p := v_players->v_idx;

    -- Generate unique 4-digit PIN within this session
    loop
      v_pin := lpad((1000 + floor(random() * 9000)::int)::text, 4, '0');
      exit when not (v_pin = any(v_used_pins));
    end loop;
    v_used_pins := array_append(v_used_pins, v_pin);

    if v_idx < jsonb_array_length(v_char_queue) then
      v_char := v_char_queue->v_idx;
      insert into public.mystery_player_assignments (
        session_id,
        user_id,
        display_name,
        character_id,
        role_tier,
        player_pin,
        power_uses_remaining
      ) values (
        p_session_id,
        (v_p->>'user_id')::uuid,
        v_p->>'display_name',
        (v_char->>'id')::uuid,
        (v_char->>'role_tier')::public.mystery_role_tier,
        v_pin,
        case when v_char->>'power_max_uses' is not null then (v_char->>'power_max_uses')::int else null end
      );
    else
      -- Players 13+: VIP Lounge Guest (Bystander) with 3 randomized mixer objectives
      select coalesce(jsonb_agg(obj_item), '[]'::jsonb)
      into v_bystander_objs
      from (
        select jsonb_build_object(
          'index', row_number() over () - 1,
          'title', elem->>'title',
          'prompt', elem->>'prompt',
          'type', coalesce(elem->>'type', 'peer_confirm')
        ) as obj_item
        from (
          select elem
          from jsonb_array_elements(v_pack.bystander_objectives_pool) as elem
          order by random()
          limit 3
        ) picked
      ) numbered;

      insert into public.mystery_player_assignments (
        session_id,
        user_id,
        display_name,
        character_id,
        role_tier,
        player_pin,
        bystander_objectives,
        power_uses_remaining
      ) values (
        p_session_id,
        (v_p->>'user_id')::uuid,
        v_p->>'display_name',
        null,
        'bystander',
        v_pin,
        v_bystander_objs,
        null
      );
    end if;
  end loop;

  v_ends_at := now() + make_interval(secs => v_session.act1_duration_sec);

  update public.mystery_sessions
  set phase = 'act1_mingle',
      phase_ends_at = v_ends_at,
      paused_remaining_sec = null,
      updated_at = now()
  where id = p_session_id;

  return jsonb_build_object(
    'session_id', p_session_id,
    'assigned_count', v_total_players,
    'phase', 'act1_mingle',
    'phase_ends_at', v_ends_at
  );
end;
$$;

revoke all on function public.assign_mystery_roles(uuid, uuid[]) from public, anon;
grant execute on function public.assign_mystery_roles(uuid, uuid[]) to authenticated;

-- 8.4 Get Caller's Private Dossier
create or replace function public.get_my_mystery_dossier(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_assign public.mystery_player_assignments%rowtype;
  v_char public.mystery_characters%rowtype;
  v_clues jsonb;
  v_ballot jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  select * into v_assign
  from public.mystery_player_assignments
  where session_id = p_session_id and user_id = v_uid;

  if not found then
    return null;
  end if;

  select * into v_pack
  from public.mystery_packs
  where id = v_session.pack_id;

  if v_assign.character_id is not null then
    select * into v_char
    from public.mystery_characters
    where id = v_assign.character_id;
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', uc.id,
      'clue_id', hc.id,
      'clue_number', hc.clue_number,
      'clue_text', hc.clue_text,
      'is_public', uc.is_public,
      'unlock_source', uc.unlock_source,
      'created_at', uc.created_at
    ) order by uc.created_at asc
  ), '[]'::jsonb)
  into v_clues
  from public.mystery_unlocked_clues uc
  join public.mystery_hard_clues hc on hc.id = uc.clue_id
  where uc.session_id = p_session_id
    and (uc.is_public = true or uc.unlocked_by_user_id = v_uid);

  select to_jsonb(b) into v_ballot
  from public.mystery_ballots b
  where b.session_id = p_session_id and b.voter_user_id = v_uid;

  return jsonb_build_object(
    'session_id', v_session.id,
    'pack_title', v_pack.title,
    'victim_name', v_pack.victim_name,
    'victim_cause_of_death', case
      when v_session.phase in ('murder_reveal', 'act2_investigation', 'voting', 'solution_reveal', 'completed')
      then v_pack.victim_cause_of_death
      else null
    end,
    'motive_options', v_pack.motive_options,
    'player_pin', v_assign.player_pin,
    'role_tier', v_assign.role_tier,
    'character_id', v_assign.character_id,
    'character_name', coalesce(v_char.name, 'VIP Lounge Guest'),
    'archetype', coalesce(v_char.archetype, 'Undercover Detective'),
    'backstory', coalesce(v_char.backstory, 'You are an invited VIP guest at the Velvet Lounge. Work the room, verify leads, and help solve the mystery.'),
    'personality', coalesce(v_char.personality, 'Sharp, curious, and observant.'),
    'wardrobe', coalesce(v_char.wardrobe, 'Cocktail attire or Velvet Lounge chic.'),
    'prop_name', coalesce(v_char.prop_name, 'VIP Pass'),
    'power_name', coalesce(v_char.power_name, 'Guest Instinct'),
    'power_code', coalesce(v_char.power_code, 'bystander_detective'),
    'power_description', coalesce(v_char.power_description, 'Complete your 3 Social Objectives to unlock Hard Evidence and cast a full Police Report vote.'),
    'power_max_uses', v_char.power_max_uses,
    'power_uses_remaining', v_assign.power_uses_remaining,
    'power_min_phase', coalesce(v_char.power_min_phase::text, 'act1_mingle'),
    'power_state', v_assign.power_state,
    'social_objectives', coalesce(v_char.social_objectives, v_assign.bystander_objectives, '[]'::jsonb),
    'objectives_state', v_assign.objectives_state,
    'secret', coalesce(v_char.secret, 'You have no dark secret—keep your eyes open and watch who gets nervous after the toast.'),
    'starting_clue', coalesce(v_char.starting_clue, 'Stay alert near the bar before the toast and note anyone acting possessive.'),
    'is_killer', coalesce(v_char.is_killer, false),
    'confession_script', case
      when coalesce(v_char.is_killer, false) and v_session.phase in ('solution_reveal', 'completed')
      then v_char.confession_script
      else null
    end,
    'lipstick_marks', v_assign.lipstick_marks,
    'disqualified_from_innocent', (v_assign.lipstick_marks >= 3),
    'is_off_duty', v_assign.is_off_duty,
    'suspect_notes', v_assign.suspect_notes,
    'unlocked_clues', v_clues,
    'my_ballot', v_ballot
  );
end;
$$;

revoke all on function public.get_my_mystery_dossier(uuid) from public, anon;
grant execute on function public.get_my_mystery_dossier(uuid) to authenticated;

-- 8.5 Public Cast Roster (Zero Secrets / Zero Killer Flags)
create or replace function public.get_mystery_cast_roster(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_roster jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  if not (public.is_event_host(v_session.event_id) or public.is_active_attendee(v_session.event_id)) then
    raise exception 'Access denied.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', pa.user_id,
      'display_name', pa.display_name,
      'character_id', pa.character_id,
      'character_name', coalesce(c.name, 'VIP Lounge Guest'),
      'archetype', coalesce(c.archetype, 'VIP Detective'),
      'prop_name', coalesce(c.prop_name, 'VIP Pass'),
      'role_tier', pa.role_tier,
      'lipstick_marks', pa.lipstick_marks,
      'disqualified_from_innocent', (pa.lipstick_marks >= 3),
      'is_off_duty', pa.is_off_duty
    ) order by coalesce(c.sort_order, 999) asc, pa.created_at asc
  ), '[]'::jsonb)
  into v_roster
  from public.mystery_player_assignments pa
  left join public.mystery_characters c on c.id = pa.character_id
  where pa.session_id = p_session_id;

  return v_roster;
end;
$$;

revoke all on function public.get_mystery_cast_roster(uuid) from public, anon;
grant execute on function public.get_mystery_cast_roster(uuid) to authenticated;

-- 8.6 Host Telemetry & Phase-Gated Teleprompter Script (Host Only)
create or replace function public.get_mystery_host_telemetry(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_player_count int;
  v_obj_done int := 0;
  v_obj_total int := 0;
  v_private_clues int := 0;
  v_public_clues int := 0;
  v_unused_clues int := 0;
  v_ballots_count int := 0;
  v_scripts jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  if not public.is_event_host(v_session.event_id) then
    raise exception 'Only the event host may view host telemetry.';
  end if;

  select * into v_pack
  from public.mystery_packs
  where id = v_session.pack_id;

  select
    count(*)::int,
    coalesce(sum(
      (case when (pa.objectives_state->0->>'done')::boolean then 1 else 0 end) +
      (case when (pa.objectives_state->1->>'done')::boolean then 1 else 0 end) +
      (case when (pa.objectives_state->2->>'done')::boolean then 1 else 0 end)
    ), 0)::int,
    (count(*) * 3)::int
  into v_player_count, v_obj_done, v_obj_total
  from public.mystery_player_assignments pa
  where pa.session_id = p_session_id;

  select
    count(*) filter (where is_public = false)::int,
    count(*) filter (where is_public = true)::int
  into v_private_clues, v_public_clues
  from public.mystery_unlocked_clues
  where session_id = p_session_id;

  select count(*)::int
  into v_unused_clues
  from public.mystery_hard_clues hc
  where hc.pack_id = v_session.pack_id
    and not exists (
      select 1 from public.mystery_unlocked_clues uc
      where uc.session_id = p_session_id and uc.clue_id = hc.id
    );

  select count(*)::int
  into v_ballots_count
  from public.mystery_ballots
  where session_id = p_session_id;

  -- Strictly gate reveal/awards scripts until solution_reveal or completed so a participating host never gets spoiled
  v_scripts := jsonb_build_object(
    'welcome', v_pack.host_scripts->>'welcome',
    'toast', v_pack.host_scripts->>'toast',
    'death_announcement', v_pack.host_scripts->>'death_announcement',
    'voting', v_pack.host_scripts->>'voting',
    'reveal', case when v_session.phase in ('solution_reveal', 'completed') then v_pack.host_scripts->>'reveal' else null end,
    'awards', case when v_session.phase in ('solution_reveal', 'completed') then v_pack.host_scripts->>'awards' else null end
  );

  return jsonb_build_object(
    'pack_title', v_pack.title,
    'victim_name', v_pack.victim_name,
    'victim_cause_of_death', v_pack.victim_cause_of_death,
    'player_count', v_player_count,
    'objectives_completed', v_obj_done,
    'objectives_total', v_obj_total,
    'private_clues_unlocked', v_private_clues,
    'public_clues_count', v_public_clues,
    'remaining_unused_clues', v_unused_clues,
    'ballots_submitted', v_ballots_count,
    'scripts', v_scripts
  );
end;
$$;

revoke all on function public.get_mystery_host_telemetry(uuid) from public, anon;
grant execute on function public.get_mystery_host_telemetry(uuid) to authenticated;

-- 8.7 Complete Social Objective & Atomic Clue Unlock (+ Event Tap)
create or replace function public.complete_mystery_objective(
  p_session_id uuid,
  p_objective_index int,
  p_proof jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_assign public.mystery_player_assignments%rowtype;
  v_states jsonb;
  v_all_done boolean;
  v_clue public.mystery_hard_clues%rowtype;
  v_unlocked_clue jsonb := null;
  v_target_user_id uuid := null;
  v_target_pin text;
  v_method text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_objective_index is null or p_objective_index < 0 or p_objective_index > 2 then
    raise exception 'Objective index must be between 0 and 2.';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  if v_session.phase not in ('act1_mingle', 'act2_investigation') then
    raise exception 'Objectives can only be completed during active mingle or investigation.';
  end if;

  select * into v_assign
  from public.mystery_player_assignments
  where session_id = p_session_id and user_id = v_uid
  for update;

  if not found then
    raise exception 'Player not assigned to this session.';
  end if;

  -- Resolve optional target player for SwingSet/Ludivic Taps Tonight connection
  if nullif(trim(coalesce(p_proof->>'target_user_id', '')), '') is not null then
    v_target_user_id := (p_proof->>'target_user_id')::uuid;
  elsif nullif(trim(coalesce(p_proof->>'target_pin', '')), '') is not null then
    v_target_pin := regexp_replace(trim(p_proof->>'target_pin'), '\D', '', 'g');
    select pa.user_id into v_target_user_id
    from public.mystery_player_assignments pa
    where pa.session_id = p_session_id and pa.player_pin = v_target_pin
    limit 1;
    if v_target_user_id is null then
      raise exception 'No guest found with PIN #%.', v_target_pin;
    end if;
  end if;

  if v_target_user_id = v_uid then
    raise exception 'You cannot target yourself for this objective.';
  end if;

  if v_target_user_id is not null then
    v_method := coalesce(nullif(trim(p_proof->>'method'), ''), 'ble_code');
    perform public._record_mystery_event_tap(
      v_session.event_id,
      v_uid,
      v_target_user_id,
      'Murder Mystery Objective',
      v_method
    );
  end if;

  v_states := v_assign.objectives_state;
  v_states := jsonb_set(
    v_states,
    array[p_objective_index::text],
    jsonb_build_object(
      'done', true,
      'proof', coalesce(p_proof, '{}'::jsonb),
      'completed_at', now()
    )
  );

  update public.mystery_player_assignments
  set objectives_state = v_states
  where id = v_assign.id;

  v_all_done := (
    coalesce((v_states->0->>'done')::boolean, false)
    and coalesce((v_states->1->>'done')::boolean, false)
    and coalesce((v_states->2->>'done')::boolean, false)
  );

  if v_all_done and not exists (
    select 1 from public.mystery_unlocked_clues uc
    where uc.session_id = p_session_id
      and uc.unlocked_by_user_id = v_uid
      and uc.unlock_source = 'objectives_complete'
  ) then
    select hc.* into v_clue
    from public.mystery_hard_clues hc
    where hc.pack_id = v_session.pack_id
      and not exists (
        select 1 from public.mystery_unlocked_clues uc
        where uc.session_id = p_session_id and uc.clue_id = hc.id
      )
    order by random()
    limit 1;

    -- Fallback for 13+ player rooms once all 12 unique clues have been assigned
    if v_clue.id is null then
      select hc.* into v_clue
      from public.mystery_hard_clues hc
      where hc.pack_id = v_session.pack_id
        and not exists (
          select 1 from public.mystery_unlocked_clues uc
          where uc.session_id = p_session_id
            and uc.clue_id = hc.id
            and uc.unlocked_by_user_id = v_uid
        )
      order by random()
      limit 1;
    end if;

    if v_clue.id is not null then
      insert into public.mystery_unlocked_clues (
        session_id, clue_id, unlocked_by_user_id, is_public, unlock_source
      ) values (
        p_session_id, v_clue.id, v_uid, false, 'objectives_complete'
      )
      on conflict do nothing;

      v_unlocked_clue := jsonb_build_object(
        'clue_id', v_clue.id,
        'clue_number', v_clue.clue_number,
        'clue_text', v_clue.clue_text
      );
    end if;
  end if;

  return jsonb_build_object(
    'objectives_state', v_states,
    'unlocked_clue', v_unlocked_clue
  );
end;
$$;

revoke all on function public.complete_mystery_objective(uuid, int, jsonb) from public, anon;
grant execute on function public.complete_mystery_objective(uuid, int, jsonb) to authenticated;

-- 8.8 Execute Character Power (All 12 Velvet Lounge Powers + Event Taps)
create or replace function public.use_mystery_power(
  p_session_id uuid,
  p_target_user_id uuid default null,
  p_target_pin text default null,
  p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_assign public.mystery_player_assignments%rowtype;
  v_char public.mystery_characters%rowtype;
  v_target public.mystery_player_assignments%rowtype;
  v_target_char public.mystery_characters%rowtype;
  v_target_uid uuid := p_target_user_id;
  v_clean_pin text;
  v_power text;
  v_state jsonb;
  v_result jsonb := '{}'::jsonb;
  v_sigs jsonb;
  v_clue public.mystery_hard_clues%rowtype;
  v_drink_log jsonb;
  v_drink_name text;
  v_other_count int;
  v_new_marks int;
  v_is_red boolean;
  v_ranks text[] := array['A','2','3','4','5','6','7','8','9','10','J','Q','K'];
  v_suits_red text[] := array['Hearts','Diamonds'];
  v_suits_black text[] := array['Spades','Clubs'];
  v_card_label text;
  v_flip text;
  v_target_clues_count int;
  v_method text := coalesce(nullif(trim(p_payload->>'method'), ''), 'ble_code');
  v_event_id uuid;
  v_act1_uses int;
  v_new_uses int;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session
  from public.mystery_sessions
  where id = p_session_id;

  if not found then
    raise exception 'Mystery session not found.';
  end if;

  if v_session.phase not in ('act1_mingle', 'murder_reveal', 'act2_investigation') then
    raise exception 'Character powers can only be used during active acts.';
  end if;

  select * into v_assign
  from public.mystery_player_assignments
  where session_id = p_session_id and user_id = v_uid
  for update;

  if not found or v_assign.character_id is null then
    raise exception 'You do not have a character power in this session.';
  end if;

  select * into v_char
  from public.mystery_characters
  where id = v_assign.character_id;

  v_power := v_char.power_code;
  v_state := coalesce(v_assign.power_state, '{}'::jsonb);

  if v_char.power_min_phase = 'act2_investigation'
     and v_session.phase in ('lobby', 'act1_mingle', 'murder_reveal') then
    raise exception '% is locked until Act 2 Investigation begins.', v_char.power_name;
  end if;

  if v_assign.power_uses_remaining is not null and v_assign.power_uses_remaining <= 0 then
    raise exception 'No uses remaining for %.', v_char.power_name;
  end if;

  -- Resolve target if pin or user_id supplied
  if v_target_uid is null and nullif(trim(coalesce(p_target_pin, '')), '') is not null then
    v_clean_pin := regexp_replace(trim(p_target_pin), '\D', '', 'g');
    select pa.user_id into v_target_uid
    from public.mystery_player_assignments pa
    where pa.session_id = p_session_id and pa.player_pin = v_clean_pin
    limit 1;
    if v_target_uid is null then
      raise exception 'No guest found with PIN #%.', v_clean_pin;
    end if;
  end if;

  if v_target_uid is not null then
    if v_target_uid = v_uid then
      raise exception 'You cannot target yourself.';
    end if;
    select * into v_target
    from public.mystery_player_assignments
    where session_id = p_session_id and user_id = v_target_uid
    for update;
    if not found then
      raise exception 'Target player is not in this session.';
    end if;
    if v_target.character_id is not null then
      select * into v_target_char from public.mystery_characters where id = v_target.character_id;
    end if;
  end if;

  v_new_uses := v_assign.power_uses_remaining;

  -- Execute power logic
  if v_power = 'the_mark' then
    if v_target_uid is null then raise exception 'Select or scan a target guest to mark.'; end if;
    v_act1_uses := coalesce((v_state->>'act1_uses')::int, 0);
    if v_session.phase = 'act1_mingle' and v_act1_uses >= 1 then
      raise exception 'The Mark can only be used once during Act 1. Save your second mark for Act 2!';
    end if;
    if v_session.phase = 'act1_mingle' then
      v_state := jsonb_set(v_state, '{act1_uses}', to_jsonb(v_act1_uses + 1));
    end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 2) - 1);

    update public.mystery_player_assignments
    set lipstick_marks = lipstick_marks + 1
    where id = v_target.id
    returning lipstick_marks into v_new_marks;

    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: The Mark', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'lipstick_marks', v_new_marks,
        'disqualified', (v_new_marks >= 3),
        'summary_text', format('%s placed a Lipstick Mark on %s (%s) — %s/3 marks.',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name, v_new_marks)
      )
    ) returning id into v_event_id;

    v_result := jsonb_build_object('lipstick_marks', v_new_marks, 'disqualified', (v_new_marks >= 3));

  elsif v_power = 'the_contract' then
    if v_target_uid is null then raise exception 'Select or scan a guest to sign The Contract.'; end if;
    v_sigs := coalesce(v_state->'signatures', '[]'::jsonb);
    if v_sigs @> to_jsonb(v_target_uid::text) then
      raise exception 'You already collected a signature from %.', v_target.display_name;
    end if;
    v_sigs := v_sigs || to_jsonb(v_target_uid::text);
    v_state := jsonb_set(v_state, '{signatures}', v_sigs);

    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: The Contract', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, false,
      jsonb_build_object(
        'actor_character', v_char.name,
        'actor_name', v_assign.display_name,
        'target_name', v_target.display_name,
        'signature_count', jsonb_array_length(v_sigs),
        'status', 'signed'
      )
    ) returning id into v_event_id;

    if jsonb_array_length(v_sigs) >= 3 and not exists (
      select 1 from public.mystery_unlocked_clues uc
      where uc.session_id = p_session_id and uc.unlocked_by_user_id = v_uid and uc.unlock_source = 'power_contract'
    ) then
      select hc.* into v_clue
      from public.mystery_hard_clues hc
      where hc.pack_id = v_session.pack_id
        and not exists (
          select 1 from public.mystery_unlocked_clues uc where uc.session_id = p_session_id and uc.clue_id = hc.id
        )
      order by random() limit 1;

      if v_clue.id is null then
        select hc.* into v_clue from public.mystery_hard_clues hc
        where hc.pack_id = v_session.pack_id
          and not exists (
            select 1 from public.mystery_unlocked_clues uc
            where uc.session_id = p_session_id and uc.clue_id = hc.id and uc.unlocked_by_user_id = v_uid
          )
        order by random() limit 1;
      end if;

      if v_clue.id is not null then
        insert into public.mystery_unlocked_clues (session_id, clue_id, unlocked_by_user_id, is_public, unlock_source)
        values (p_session_id, v_clue.id, v_uid, false, 'power_contract')
        on conflict do nothing;
        v_result := jsonb_build_object(
          'signatures_count', jsonb_array_length(v_sigs),
          'unlocked_clue', jsonb_build_object('clue_number', v_clue.clue_number, 'clue_text', v_clue.clue_text)
        );
      else
        v_result := jsonb_build_object('signatures_count', jsonb_array_length(v_sigs));
      end if;
    else
      v_result := jsonb_build_object('signatures_count', jsonb_array_length(v_sigs));
    end if;

  elsif v_power = 'the_charm' then
    if v_target_uid is null then raise exception 'Select or scan a guest to use The Charm.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: The Charm', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, false,
      jsonb_build_object(
        'actor_character', v_char.name,
        'actor_name', v_assign.display_name,
        'target_name', v_target.display_name,
        'prompt', 'Coco Divine charmed you! Give a genuine compliment before declining any question.'
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('charmed_target', v_target.display_name);

  elsif v_power = 'lab_notes' then
    if v_target_uid is null then raise exception 'Select a guest to log their drink.'; end if;
    v_drink_name := nullif(trim(coalesce(p_payload->>'drink_name', '')), '');
    if v_drink_name is null then raise exception 'Enter what the guest is drinking.'; end if;

    v_drink_log := coalesce(v_state->'drink_log', '{}'::jsonb);
    v_drink_log := jsonb_set(
      v_drink_log,
      array[v_target_uid::text],
      jsonb_build_object('display_name', v_target.display_name, 'drink', v_drink_name, 'logged_at', now())
    );
    v_state := jsonb_set(v_state, '{drink_log}', v_drink_log);

    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Lab Notes', v_method);

    select greatest(1, count(*) - 1)::int into v_other_count
    from public.mystery_player_assignments where session_id = p_session_id;

    if (select count(*) from jsonb_object_keys(v_drink_log)) >= least(4, v_other_count)
       and not exists (
         select 1 from public.mystery_unlocked_clues uc
         where uc.session_id = p_session_id and uc.unlock_source = 'power_lab_notes'
       ) then
      select hc.* into v_clue
      from public.mystery_hard_clues hc
      where hc.pack_id = v_session.pack_id
        and not exists (
          select 1 from public.mystery_unlocked_clues uc where uc.session_id = p_session_id and uc.clue_id = hc.id
        )
      order by random() limit 1;

      if v_clue.id is not null then
        insert into public.mystery_unlocked_clues (session_id, clue_id, unlocked_by_user_id, is_public, unlock_source)
        values (p_session_id, v_clue.id, v_uid, true, 'power_lab_notes')
        on conflict do nothing;

        insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
        values (
          p_session_id, v_uid, null, v_power, true,
          jsonb_build_object(
            'actor_character', v_char.name,
            'summary_text', format('%s completed Lab Notes and unlocked Public Clue #%s: %s',
              v_char.name, v_clue.clue_number, v_clue.clue_text)
          )
        );
        v_result := jsonb_build_object(
          'logged_count', (select count(*) from jsonb_object_keys(v_drink_log)),
          'public_clue', jsonb_build_object('clue_number', v_clue.clue_number, 'clue_text', v_clue.clue_text)
        );
      else
        v_result := jsonb_build_object('logged_count', (select count(*) from jsonb_object_keys(v_drink_log)));
      end if;
    else
      v_result := jsonb_build_object('logged_count', (select count(*) from jsonb_object_keys(v_drink_log)));
    end if;

  elsif v_power = 'on_off_duty' then
    update public.mystery_player_assignments
    set is_off_duty = not is_off_duty
    where id = v_assign.id
    returning is_off_duty into v_assign.is_off_duty;

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, null, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'is_off_duty', v_assign.is_off_duty,
        'summary_text', case
          when v_assign.is_off_duty then format('%s took off their sunglasses — OFF DUTY (Gossip Open!).', v_char.name)
          else format('%s put sunglasses ON — ON DUTY ("No Comment").', v_char.name)
        end
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('is_off_duty', v_assign.is_off_duty);

  elsif v_power = 'the_paparazzi' then
    v_new_uses := greatest(0, coalesce(v_new_uses, 2) - 1);
    if v_target_uid is not null then
      perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Paparazzi Scoop', v_method);
      select count(*)::int into v_target_clues_count
      from public.mystery_unlocked_clues uc
      where uc.session_id = p_session_id and uc.unlocked_by_user_id = v_target_uid;

      v_result := jsonb_build_object(
        'inspected_name', v_target.display_name,
        'inspected_character', coalesce(v_target_char.name, 'VIP Guest'),
        'inspected_prop', coalesce(v_target_char.prop_name, 'VIP Pass'),
        'inspected_clue_count', v_target_clues_count
      );
    end if;

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, null, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'duration_sec', 5,
        'summary_text', format('BREAKING NEWS FLASH! %s triggered a 5-second Paparazzi Freeze!', v_char.name)
      )
    ) returning id into v_event_id;

  elsif v_power = 'the_bribe' then
    if v_target_uid is null then raise exception 'Select or scan a guest to bribe.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 5) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: The Bribe', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, false,
      jsonb_build_object(
        'actor_character', v_char.name,
        'actor_name', v_assign.display_name,
        'target_name', v_target.display_name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'prompt', 'The Baroness slipped you a cash envelope! Whisper a secret detail in person.'
      )
    ) returning id into v_event_id;

    v_result := jsonb_build_object(
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'target_name', v_target.display_name,
      'secret_snippet', coalesce(
        v_target_char.secret,
        'VIP Guest has no hidden murder motive, but has been watching the room closely.'
      )
    );

  elsif v_power = 'the_gamble' then
    v_is_red := (random() < 0.5);
    v_card_label := v_ranks[1 + floor(random() * array_length(v_ranks, 1))::int] || ' of ' ||
      case when v_is_red
        then v_suits_red[1 + floor(random() * 2)::int]
        else v_suits_black[1 + floor(random() * 2)::int]
      end;
    v_result := jsonb_build_object(
      'color', case when v_is_red then 'red' else 'black' end,
      'card', v_card_label,
      'directive', case when v_is_red then 'RED = TELL THE TRUTH' else 'BLACK = TELL A LIE' end,
      'drawn_at', now()
    );
    v_state := jsonb_set(
      v_state,
      '{draws}',
      (jsonb_build_array(v_result) || coalesce(v_state->'draws', '[]'::jsonb))
    );
    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (p_session_id, v_uid, null, v_power, false, v_result);

  elsif v_power = 'truth_serum' then
    if v_target_uid is null then raise exception 'Select or scan a guest to offer a drink.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Truth Serum', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, false,
      jsonb_build_object(
        'actor_character', v_char.name,
        'actor_name', v_assign.display_name,
        'target_name', v_target.display_name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'status', 'pending',
        'prompt', 'Ash Hunter offers you a drink from the flask. Accept (must answer next question honestly) or Refuse (flagged Uptight)?'
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('event_id', v_event_id, 'target_name', v_target.display_name);

  elsif v_power = 'the_will' then
    v_new_uses := greatest(0, coalesce(v_new_uses, 1) - 1);
    v_state := jsonb_set(v_state, '{will_unsealed}', 'true'::jsonb);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, null, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'summary_text', 'MORGAN SHADE UNSEALED THE WILL: Julian Vane left his entire estate to charity. Nobody in this room gets a dime!'
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('unsealed', true);

  elsif v_power = 'the_spotlight' then
    if v_target_uid is null then raise exception 'Select or scan a whispering guest to spotlight.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: The Spotlight', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'summary_text', format('%s shone THE SPOTLIGHT on %s (%s) — CAUGHT WHISPERING! SEPARATE!',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('spotlighted', v_target.display_name);

  elsif v_power = 'fate_coin' then
    v_flip := case when random() < 0.5 then 'heads' else 'tails' end;
    v_result := jsonb_build_object(
      'flip', v_flip,
      'directive', case when v_flip = 'heads' then 'HEADS = HELP THEM' else 'TAILS = THROW UNDER THE BUS' end,
      'flipped_at', now()
    );
    v_state := jsonb_set(
      v_state,
      '{flips}',
      (jsonb_build_array(v_result) || coalesce(v_state->'flips', '[]'::jsonb))
    );
    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (p_session_id, v_uid, null, v_power, false, v_result);

  else
    raise exception 'Unknown power code: %', v_power;
  end if;

  update public.mystery_player_assignments
  set power_uses_remaining = v_new_uses,
      power_state = v_state
  where id = v_assign.id;

  return jsonb_build_object(
    'power_code', v_power,
    'power_uses_remaining', v_new_uses,
    'power_state', v_state,
    'result', v_result
  );
end;
$$;

revoke all on function public.use_mystery_power(uuid, uuid, text, jsonb) from public, anon;
grant execute on function public.use_mystery_power(uuid, uuid, text, jsonb) to authenticated;

-- 8.9 Respond to Incoming Targeted Power (e.g., Ash Truth Serum Accept/Refuse)
create or replace function public.respond_mystery_power_event(
  p_event_id uuid,
  p_response text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_evt public.mystery_power_events%rowtype;
  v_clean text := lower(trim(coalesce(p_response, '')));
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_evt
  from public.mystery_power_events
  where id = p_event_id
  for update;

  if not found or v_evt.target_user_id <> v_uid then
    raise exception 'Power prompt not found for caller.';
  end if;

  if v_evt.power_code = 'truth_serum' then
    if v_clean = 'refuse' then
      update public.mystery_power_events
      set is_public_feed = true,
          payload = v_evt.payload || jsonb_build_object(
            'status', 'refused',
            'summary_text', format('%s (%s) refused Ash Hunter''s drink and was flagged UPTIGHT!',
              coalesce(v_evt.payload->>'target_character', 'Guest'),
              coalesce(v_evt.payload->>'target_name', 'Player'))
          )
      where id = p_event_id;
    else
      update public.mystery_power_events
      set payload = v_evt.payload || jsonb_build_object('status', 'accepted')
      where id = p_event_id;
    end if;
  else
    update public.mystery_power_events
    set payload = v_evt.payload || jsonb_build_object('status', coalesce(nullif(v_clean, ''), 'acknowledged'))
    where id = p_event_id;
  end if;

  return jsonb_build_object('ok', true, 'response', v_clean);
end;
$$;

revoke all on function public.respond_mystery_power_event(uuid, text) from public, anon;
grant execute on function public.respond_mystery_power_event(uuid, text) to authenticated;

-- 8.10 Save Private Suspect Notes
create or replace function public.save_mystery_suspect_notes(
  p_session_id uuid,
  p_notes jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  update public.mystery_player_assignments
  set suspect_notes = coalesce(p_notes, '{}'::jsonb)
  where session_id = p_session_id and user_id = v_uid;

  if not found then
    raise exception 'Player assignment not found.';
  end if;

  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.save_mystery_suspect_notes(uuid, jsonb) from public, anon;
grant execute on function public.save_mystery_suspect_notes(uuid, jsonb) to authenticated;

-- 8.11 Host Drop Public Clue
create or replace function public.drop_mystery_public_clue(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_clue public.mystery_hard_clues%rowtype;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_session from public.mystery_sessions where id = p_session_id;
  if not found then raise exception 'Mystery session not found.'; end if;
  if not public.is_event_host(v_session.event_id) then raise exception 'Host only.'; end if;

  select hc.* into v_clue
  from public.mystery_hard_clues hc
  where hc.pack_id = v_session.pack_id
    and not exists (
      select 1 from public.mystery_unlocked_clues uc
      where uc.session_id = p_session_id and uc.clue_id = hc.id and uc.is_public = true
    )
  order by
    exists (
      select 1 from public.mystery_unlocked_clues uc
      where uc.session_id = p_session_id and uc.clue_id = hc.id
    ) asc,
    random()
  limit 1;

  if v_clue.id is null then
    raise exception 'All forensic clues from this pack are already public.';
  end if;

  insert into public.mystery_unlocked_clues (
    session_id, clue_id, unlocked_by_user_id, is_public, unlock_source
  ) values (
    p_session_id, v_clue.id, null, true, 'host_drop'
  )
  on conflict do nothing;

  insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
  values (
    p_session_id, v_uid, null, 'host_drop', true,
    jsonb_build_object(
      'clue_number', v_clue.clue_number,
      'summary_text', format('HOST EVIDENCE DROP — Clue #%s: %s', v_clue.clue_number, v_clue.clue_text)
    )
  );

  return jsonb_build_object(
    'clue_id', v_clue.id,
    'clue_number', v_clue.clue_number,
    'clue_text', v_clue.clue_text
  );
end;
$$;

revoke all on function public.drop_mystery_public_clue(uuid) from public, anon;
grant execute on function public.drop_mystery_public_clue(uuid) to authenticated;

-- 8.12 Host Timer Controls (Pause / Resume / +5 Min)
create or replace function public.update_mystery_timer(
  p_session_id uuid,
  p_action text,
  p_delta_sec int default 300
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_remaining int;
  v_action text := lower(trim(coalesce(p_action, '')));
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select * into v_session from public.mystery_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found.'; end if;
  if not public.is_event_host(v_session.event_id) then raise exception 'Host only.'; end if;

  if v_action = 'pause' then
    if v_session.phase_ends_at is not null then
      v_remaining := greatest(0, floor(extract(epoch from (v_session.phase_ends_at - now())))::int);
      update public.mystery_sessions
      set paused_remaining_sec = v_remaining,
          phase_ends_at = null,
          updated_at = now()
      where id = p_session_id
      returning * into v_session;
    end if;
  elsif v_action = 'resume' then
    if v_session.paused_remaining_sec is not null then
      update public.mystery_sessions
      set phase_ends_at = now() + make_interval(secs => greatest(10, v_session.paused_remaining_sec)),
          paused_remaining_sec = null,
          updated_at = now()
      where id = p_session_id
      returning * into v_session;
    end if;
  elsif v_action = 'add_time' then
    if v_session.paused_remaining_sec is not null then
      update public.mystery_sessions
      set paused_remaining_sec = greatest(10, v_session.paused_remaining_sec + coalesce(p_delta_sec, 300)),
          updated_at = now()
      where id = p_session_id
      returning * into v_session;
    else
      update public.mystery_sessions
      set phase_ends_at = greatest(now(), coalesce(v_session.phase_ends_at, now())) + make_interval(secs => coalesce(p_delta_sec, 300)),
          updated_at = now()
      where id = p_session_id
      returning * into v_session;
    end if;
  else
    raise exception 'Unsupported timer action: %', p_action;
  end if;

  return to_jsonb(v_session);
end;
$$;

revoke all on function public.update_mystery_timer(uuid, text, int) from public, anon;
grant execute on function public.update_mystery_timer(uuid, text, int) to authenticated;

-- 8.13 Host Advance Phase & Compute Reveal / Awards Summary
create or replace function public.advance_mystery_phase(
  p_session_id uuid,
  p_next_phase public.mystery_phase,
  p_reveal_step int default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_killer_char public.mystery_characters%rowtype;
  v_killer_assign public.mystery_player_assignments%rowtype;
  v_ends_at timestamptz := null;
  v_reveal_step int;
  v_results jsonb;
  v_accused_tally jsonb;
  v_super_sleuths jsonb;
  v_disqualified_sleuths jsonb;
  v_best_actor jsonb;
  v_best_dressed jsonb;
  v_most_suspicious jsonb;
  v_total_ballots int;
  v_total_players int;
  v_motive_label text;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select * into v_session from public.mystery_sessions where id = p_session_id for update;
  if not found then raise exception 'Session not found.'; end if;
  if not public.is_event_host(v_session.event_id) then raise exception 'Host only.'; end if;

  select * into v_pack from public.mystery_packs where id = v_session.pack_id;

  if p_next_phase = 'act1_mingle' then
    v_ends_at := now() + make_interval(secs => v_session.act1_duration_sec);
  elsif p_next_phase = 'act2_investigation' then
    v_ends_at := now() + make_interval(secs => v_session.act2_duration_sec);
  end if;

  v_reveal_step := coalesce(
    p_reveal_step,
    case
      when p_next_phase = 'solution_reveal' then greatest(1, v_session.reveal_step)
      when p_next_phase = 'completed' then 4
      else 0
    end
  );

  v_results := v_session.results_summary;

  if p_next_phase in ('solution_reveal', 'completed') and v_results is null then
    select * into v_killer_char
    from public.mystery_characters c
    where c.pack_id = v_session.pack_id and c.is_killer = true
    limit 1;

    select * into v_killer_assign
    from public.mystery_player_assignments pa
    where pa.session_id = p_session_id and pa.character_id = v_killer_char.id
    limit 1;

    select elem->>'label' into v_motive_label
    from jsonb_array_elements(v_pack.motive_options) elem
    where elem->>'key' = v_pack.killer_motive_key
    limit 1;

    select count(*)::int into v_total_ballots from public.mystery_ballots where session_id = p_session_id;
    select count(*)::int into v_total_players from public.mystery_player_assignments where session_id = p_session_id;

    select coalesce(jsonb_agg(row_obj order by votes desc), '[]'::jsonb)
    into v_accused_tally
    from (
      select
        c.id as character_id,
        c.name as character_name,
        count(b.id)::int as votes,
        jsonb_build_object(
          'character_id', c.id,
          'character_name', c.name,
          'votes', count(b.id)::int
        ) as row_obj
      from public.mystery_ballots b
      join public.mystery_characters c on c.id = b.accused_character_id
      where b.session_id = p_session_id
      group by c.id, c.name
    ) t;

    select v_accused_tally->0 into v_most_suspicious;

    select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id', pa.user_id,
        'display_name', pa.display_name,
        'character_name', coalesce(c.name, 'VIP Lounge Guest'),
        'lipstick_marks', pa.lipstick_marks
      )
    ), '[]'::jsonb)
    into v_super_sleuths
    from public.mystery_ballots b
    join public.mystery_player_assignments pa
      on pa.session_id = b.session_id and pa.user_id = b.voter_user_id
    left join public.mystery_characters c on c.id = pa.character_id
    where b.session_id = p_session_id
      and b.accused_character_id = v_killer_char.id
      and b.guessed_motive_key = v_pack.killer_motive_key
      and pa.lipstick_marks < 3;

    select coalesce(jsonb_agg(
      jsonb_build_object(
        'user_id', pa.user_id,
        'display_name', pa.display_name,
        'character_name', coalesce(c.name, 'VIP Lounge Guest'),
        'lipstick_marks', pa.lipstick_marks
      )
    ), '[]'::jsonb)
    into v_disqualified_sleuths
    from public.mystery_ballots b
    join public.mystery_player_assignments pa
      on pa.session_id = b.session_id and pa.user_id = b.voter_user_id
    left join public.mystery_characters c on c.id = pa.character_id
    where b.session_id = p_session_id
      and b.accused_character_id = v_killer_char.id
      and b.guessed_motive_key = v_pack.killer_motive_key
      and pa.lipstick_marks >= 3;

    with actor_counts as (
      select
        pa.user_id,
        pa.display_name,
        coalesce(c.name, 'VIP Lounge Guest') as character_name,
        count(*)::int as votes
      from public.mystery_ballots b
      join public.mystery_player_assignments pa
        on pa.session_id = b.session_id and pa.user_id = b.best_actor_user_id
      left join public.mystery_characters c on c.id = pa.character_id
      where b.session_id = p_session_id and b.best_actor_user_id is not null
      group by pa.user_id, pa.display_name, c.name
    )
    select coalesce(jsonb_agg(to_jsonb(ac)), '[]'::jsonb)
    into v_best_actor
    from actor_counts ac
    where ac.votes = (select max(votes) from actor_counts);

    with dressed_counts as (
      select
        pa.user_id,
        pa.display_name,
        coalesce(c.name, 'VIP Lounge Guest') as character_name,
        count(*)::int as votes
      from public.mystery_ballots b
      join public.mystery_player_assignments pa
        on pa.session_id = b.session_id and pa.user_id = b.best_dressed_user_id
      left join public.mystery_characters c on c.id = pa.character_id
      where b.session_id = p_session_id and b.best_dressed_user_id is not null
      group by pa.user_id, pa.display_name, c.name
    )
    select coalesce(jsonb_agg(to_jsonb(dc)), '[]'::jsonb)
    into v_best_dressed
    from dressed_counts dc
    where dc.votes = (select max(votes) from dressed_counts);

    v_results := jsonb_build_object(
      'victim_name', v_pack.victim_name,
      'victim_cause_of_death', v_pack.victim_cause_of_death,
      'killer_character_id', v_killer_char.id,
      'killer_character_name', v_killer_char.name,
      'killer_user_id', v_killer_assign.user_id,
      'killer_display_name', coalesce(v_killer_assign.display_name, 'Unassigned'),
      'true_motive_key', v_pack.killer_motive_key,
      'true_motive_label', coalesce(v_motive_label, v_pack.killer_motive_key),
      'reveal_script', v_pack.host_scripts->>'reveal',
      'accused_tally', v_accused_tally,
      'most_suspicious', v_most_suspicious,
      'super_sleuths', v_super_sleuths,
      'disqualified_sleuths', v_disqualified_sleuths,
      'best_actor_winners', v_best_actor,
      'best_dressed_winners', v_best_dressed,
      'total_ballots', v_total_ballots,
      'total_players', v_total_players
    );
  end if;

  update public.mystery_sessions
  set phase = p_next_phase,
      phase_ends_at = v_ends_at,
      paused_remaining_sec = null,
      reveal_step = v_reveal_step,
      results_summary = v_results,
      updated_at = now()
  where id = p_session_id
  returning * into v_session;

  return to_jsonb(v_session);
end;
$$;

revoke all on function public.advance_mystery_phase(uuid, public.mystery_phase, int) from public, anon;
grant execute on function public.advance_mystery_phase(uuid, public.mystery_phase, int) to authenticated;

-- 8.14 Submit Official Police Report Ballot
create or replace function public.submit_mystery_ballot(
  p_session_id uuid,
  p_accused_character_id uuid,
  p_guessed_motive_key text,
  p_best_actor_user_id uuid default null,
  p_best_dressed_user_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_submitted int;
  v_total int;
begin
  if v_uid is null then raise exception 'Not authenticated'; end if;

  select * into v_session from public.mystery_sessions where id = p_session_id;
  if not found then raise exception 'Session not found.'; end if;
  if v_session.phase <> 'voting' then
    raise exception 'Official ballots are only open during Voting phase.';
  end if;

  if not exists (
    select 1 from public.mystery_player_assignments pa
    where pa.session_id = p_session_id and pa.user_id = v_uid
  ) then
    raise exception 'Only assigned players may vote.';
  end if;

  insert into public.mystery_ballots (
    session_id,
    voter_user_id,
    accused_character_id,
    guessed_motive_key,
    best_actor_user_id,
    best_dressed_user_id
  ) values (
    p_session_id,
    v_uid,
    p_accused_character_id,
    trim(p_guessed_motive_key),
    p_best_actor_user_id,
    p_best_dressed_user_id
  )
  on conflict (session_id, voter_user_id) do update
    set accused_character_id = excluded.accused_character_id,
        guessed_motive_key = excluded.guessed_motive_key,
        best_actor_user_id = excluded.best_actor_user_id,
        best_dressed_user_id = excluded.best_dressed_user_id;

  select count(*)::int into v_submitted from public.mystery_ballots where session_id = p_session_id;
  select count(*)::int into v_total from public.mystery_player_assignments where session_id = p_session_id;

  return jsonb_build_object('submitted_count', v_submitted, 'total_voters', v_total);
end;
$$;

revoke all on function public.submit_mystery_ballot(uuid, uuid, text, uuid, uuid) from public, anon;
grant execute on function public.submit_mystery_ballot(uuid, uuid, text, uuid, uuid) to authenticated;

-- 8.15 Sanitized Big Screen TV State (Invite Code Capability Token, Works for Mainstream & SwingSet)
create or replace function public.get_mystery_tv_state(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_invite_code, '')));
  v_event public.events%rowtype;
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_roster jsonb := '[]'::jsonb;
  v_public_clues jsonb := '[]'::jsonb;
  v_public_feed jsonb := '[]'::jsonb;
  v_obj_done int := 0;
  v_obj_total int := 0;
  v_ballots_count int := 0;
  v_total_voters int := 0;
  v_lobby_guests jsonb := '[]'::jsonb;
begin
  if v_clean_code = '' then
    return null;
  end if;

  select * into v_event
  from public.events e
  where upper(trim(e.invite_code)) = v_clean_code
  order by e.created_at desc
  limit 1;

  if not found then
    return null;
  end if;

  select * into v_session
  from public.mystery_sessions ms
  where ms.event_id = v_event.id
  order by ms.created_at desc
  limit 1;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', ea.user_id,
      'display_name', ea.display_name
    ) order by ea.checked_in_at asc
  ), '[]'::jsonb)
  into v_lobby_guests
  from public.event_attendees ea
  where ea.event_id = v_event.id and ea.is_removed = false;

  if v_session.id is null then
    return jsonb_build_object(
      'event_id', v_event.id,
      'event_title', v_event.title,
      'invite_code', v_event.invite_code,
      'is_lifestyle', v_event.is_lifestyle,
      'session', null,
      'lobby_guests', v_lobby_guests
    );
  end if;

  select * into v_pack from public.mystery_packs where id = v_session.pack_id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', pa.user_id,
      'display_name', pa.display_name,
      'character_id', pa.character_id,
      'character_name', coalesce(c.name, 'VIP Lounge Guest'),
      'archetype', coalesce(c.archetype, 'VIP Detective'),
      'prop_name', coalesce(c.prop_name, 'VIP Pass'),
      'role_tier', pa.role_tier,
      'lipstick_marks', pa.lipstick_marks,
      'disqualified_from_innocent', (pa.lipstick_marks >= 3),
      'is_off_duty', pa.is_off_duty
    ) order by coalesce(c.sort_order, 999) asc, pa.created_at asc
  ), '[]'::jsonb)
  into v_roster
  from public.mystery_player_assignments pa
  left join public.mystery_characters c on c.id = pa.character_id
  where pa.session_id = v_session.id;

  select
    count(*)::int,
    coalesce(sum(
      (case when (pa.objectives_state->0->>'done')::boolean then 1 else 0 end) +
      (case when (pa.objectives_state->1->>'done')::boolean then 1 else 0 end) +
      (case when (pa.objectives_state->2->>'done')::boolean then 1 else 0 end)
    ), 0)::int,
    (count(*) * 3)::int
  into v_total_voters, v_obj_done, v_obj_total
  from public.mystery_player_assignments pa
  where pa.session_id = v_session.id;

  select count(*)::int into v_ballots_count
  from public.mystery_ballots where session_id = v_session.id;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', uc.id,
      'clue_number', hc.clue_number,
      'clue_text', hc.clue_text,
      'unlock_source', uc.unlock_source,
      'created_at', uc.created_at
    ) order by uc.created_at desc
  ), '[]'::jsonb)
  into v_public_clues
  from public.mystery_unlocked_clues uc
  join public.mystery_hard_clues hc on hc.id = uc.clue_id
  where uc.session_id = v_session.id and uc.is_public = true;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', pe.id,
      'power_code', pe.power_code,
      'payload', pe.payload,
      'created_at', pe.created_at
    ) order by pe.created_at desc
  ), '[]'::jsonb)
  into v_public_feed
  from (
    select id, power_code, payload, created_at
    from public.mystery_power_events
    where session_id = v_session.id and is_public_feed = true
    order by created_at desc
    limit 20
  ) pe;

  return jsonb_build_object(
    'event_id', v_event.id,
    'event_title', v_event.title,
    'invite_code', v_event.invite_code,
    'is_lifestyle', v_event.is_lifestyle,
    'session', jsonb_build_object(
      'id', v_session.id,
      'phase', v_session.phase,
      'phase_ends_at', v_session.phase_ends_at,
      'paused_remaining_sec', v_session.paused_remaining_sec,
      'reveal_step', v_session.reveal_step,
      'results_summary', case
        when v_session.phase in ('solution_reveal', 'completed') then v_session.results_summary
        else null
      end
    ),
    'pack_title', v_pack.title,
    'pack_theme', v_pack.theme,
    'victim_name', v_pack.victim_name,
    'victim_cause_of_death', case
      when v_session.phase in ('murder_reveal', 'act2_investigation', 'voting', 'solution_reveal', 'completed')
      then v_pack.victim_cause_of_death
      else null
    end,
    'lobby_guests', v_lobby_guests,
    'cast_roster', v_roster,
    'progress', jsonb_build_object(
      'objectives_completed', v_obj_done,
      'objectives_total', v_obj_total,
      'ballots_submitted', v_ballots_count,
      'total_voters', v_total_voters
    ),
    'public_clues', v_public_clues,
    'public_feed', v_public_feed
  );
end;
$$;

revoke all on function public.get_mystery_tv_state(text) from public;
grant execute on function public.get_mystery_tv_state(text) to anon, authenticated;

-- ==========================================
-- 9. SEED LAUNCH PACK #1: THE LAST KISS AT THE VELVET LOUNGE
-- ==========================================
do $$
declare
  v_pack_id uuid;
begin
  insert into public.mystery_packs (
    slug,
    title,
    theme,
    tone,
    min_players,
    max_recommended_players,
    victim_name,
    victim_cause_of_death,
    killer_motive_key,
    motive_options,
    host_scripts,
    bystander_objectives_pool,
    is_published
  ) values (
    'velvet-lounge',
    'The Last Kiss at the Velvet Lounge',
    'High-Fashion Noir / Modern Gatsby',
    'Glamorous, Dramatic, Intriguing',
    6,
    12,
    'Julian Vane',
    'Poisoned via a concentrated toxic dose of the ''Obsession'' perfume slipped into his martini.',
    'obsessive_love',
    '[
      {"key":"obsessive_love","label":"Obsessive Love — Preserve Julian forever and stop him from leaving with Coco Divine"},
      {"key":"company_takeover","label":"Corporate Takeover — Seize full control of the Obsession fragrance empire"},
      {"key":"financial_debt","label":"Unpaid Debt / Money — Kill over a massive gambling loan or inheritance"},
      {"key":"jealous_revenge","label":"Romantic Betrayal — Revenge for cheating or leaving them at the altar"}
    ]'::jsonb,
    '{
      "welcome": "Good evening, everyone. Welcome to the Velvet Lounge. Tonight, we celebrate the launch of ''Obsession,'' the revolutionary new fragrance by our guest of honor, Mr. Julian Vane. Check your Ludivic dossier for your Bio, Secrets, Prop Power, and 3 Social Objectives. Keep your secrets hidden! Complete all three objectives on your phone to unlock confidential evidence. No physical violence allowed—now mingle, enjoy the cocktails, and watch your back.",
      "toast": "If I could have everyone''s attention! I would like to propose a toast. To ''Obsession.'' A scent so powerful, it captures the soul... and never lets go. To me!",
      "death_announcement": "Ladies and gentlemen, please remain calm. Julian Vane is dead. The doors are locked, and the police are on their way. You have 45 minutes to investigate. Check your Secrets, question everyone, use your Prop Powers, and finish your Social Objectives to unlock forensic clues. Who killed Julian Vane?",
      "voting": "Time is up! The police have arrived outside. Open the Official Police Report on your phone and submit your killer accusation, motive, Best Actor, and Best Dressed votes.",
      "reveal": "We have reviewed the evidence. Accusations have been made... but only one of you is responsible for the ''Eternal Slumber'' of Julian Vane. Julian wasn''t killed for money or by a jilted ex. He was killed by someone who loved him too much—someone who couldn''t bear him leaving with Coco Divine, using a concentrated dose of ''Obsession'' itself. The killer is... Dr. Eros.",
      "awards": "Let''s celebrate our sharpest detectives and boldest performers: Super Sleuth (correct killer + motive with fewer than 3 Lipstick Marks), Best Actor, and Best Dressed!"
    }'::jsonb,
    '[
      {"title":"Velvet Style","prompt":"Take a quick selfie or outfit photo with a guest wearing red or noir black.","type":"photo"},
      {"title":"Fresh Arrival","prompt":"Connect via QR or PIN with someone who arrived within the last 15 minutes.","type":"nfc_tap"},
      {"title":"Room Pulse","prompt":"Ask 2 guests who they suspect most right now and why.","type":"peer_confirm"},
      {"title":"Alibi Check","prompt":"Find a guest you have not spoken with yet tonight and verify their alibi via PIN or QR.","type":"nfc_tap"},
      {"title":"Toast Snapshot","prompt":"Raise glasses with two other VIP guests and snap a toast photo.","type":"photo"},
      {"title":"Signature Drink","prompt":"Learn someone''s favorite cocktail or mocktail order at a great lounge.","type":"honor"}
    ]'::jsonb,
    true
  )
  on conflict (slug) do nothing;

  select id into v_pack_id from public.mystery_packs where slug = 'velvet-lounge';

  -- 12 Characters (Core 1-6 + Optional 7-12)
  insert into public.mystery_characters (
    pack_id, sort_order, role_tier, name, archetype, backstory, personality, wardrobe, prop_name,
    power_name, power_code, power_description, power_max_uses, power_min_phase,
    social_objectives, secret, starting_clue, is_killer, confession_script
  ) values
  -- 1. Dr. Eros (Core #1 - THE KILLER)
  (
    v_pack_id, 1, 'core', 'Dr. Eros', 'The Chemist',
    'You created the ''Obsession'' perfume formula. You are a genius, but socially awkward and secretly obsessed with Julian, believing he is your "muse," though he barely knows your name. You hate seeing him with anyone else.',
    'Intellectual, twitchy, and observant.',
    'Smart Casual (turtleneck, blazer with elbow patches, or button-down with glasses; lab coat optional).',
    'Small Pocket Notebook',
    'Lab Notes', 'lab_notes',
    'Log what active guests are drinking in your checklist. Completing 4 entries unlocks a public forensic clue for the room.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Conduct Research","prompt":"Ask 3 different people what their favorite alcoholic or non-alcoholic drink is.","type":"peer_confirm"},
      {"index":1,"title":"Find an Intellectual","prompt":"Find someone who prefers reading the book to watching the movie and connect via QR or PIN.","type":"nfc_tap"},
      {"index":2,"title":"Analyze Chemistry","prompt":"Find two people who didn''t know each other before tonight and introduce them.","type":"peer_confirm"}
    ]'::jsonb,
    'YOU ARE THE KILLER. You put a concentrated toxin in Julian''s drink to keep him forever. If anyone asks, say you were just checking the chemical balance of the martini.',
    'Tell people you saw The Baroness threatening Julian near the bar.',
    true,
    'I did it! I had to! He was my muse. He was going to leave me behind for her [point to Coco]. I couldn''t let his genius—or his beauty—fade. Now he belongs to the ages... and to me.'
  ),
  -- 2. Scarlett Rouge (Core #2)
  (
    v_pack_id, 2, 'core', 'Scarlett Rouge', 'The Fiancée',
    'You are the face of the "Obsession" perfume campaign and Julian''s fiancée. You live your life on Instagram and expect perfection, though your engagement ring is feeling heavy lately—you suspect Julian is merely using your fame to sell his scent.',
    'Dramatic, possessive, and used to getting her way.',
    'Red dress, high heels, statement jewelry.',
    'Red Lipstick',
    'The Mark', 'the_mark',
    'Suspect someone is lying? Scan or enter their PIN to place a digital Lipstick Mark (1 in Act 1, 1 in Act 2). 3 marks disqualifies a player from winning Super Sleuth.',
    2, 'act1_mingle',
    '[
      {"index":0,"title":"Relationship Advice","prompt":"Find a guest married or in a relationship longer than you and connect after asking for survival advice.","type":"nfc_tap"},
      {"index":1,"title":"Shoe Check","prompt":"Find the person with the most expensive-looking shoes (besides yours) and snap a quick photo.","type":"photo"},
      {"index":2,"title":"Work Drama","prompt":"Find someone in a different real-life industry and ask about their biggest current work drama.","type":"peer_confirm"}
    ]'::jsonb,
    'You know Julian is cheating on you with Coco Divine because you found her earring in his car.',
    'You saw Dr. Eros staring at Julian earlier with a look of pure rage.',
    false, null
  ),
  -- 3. Damian Cross (Core #3)
  (
    v_pack_id, 3, 'core', 'Damian Cross', 'The Rival',
    'You are Julian''s business partner and Scarlett''s ex-lover. You do all the actual work while Julian takes the credit, and you''re tired of finishing second.',
    'Intense, jealous, and brooding.',
    'Dark suit jacket and pants with a dark t-shirt or unbuttoned shirt underneath (no tie).',
    'Fancy Heavy Pen',
    'The Contract', 'the_contract',
    'Collect 3 unique QR/PIN "signatures" from guests to steal control of the company. At 3/3 signatures, Ludivic automatically unlocks a Hard Evidence Clue for you.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Business Partner","prompt":"Find someone who shares a real-life hobby with you (gaming, sports, etc.) and connect via QR or PIN.","type":"nfc_tap"},
      {"index":1,"title":"Toast to Success","prompt":"Gather at least two other people, raise your glasses to ''Success,'' and snap a group photo.","type":"photo"},
      {"index":2,"title":"Garage Talk","prompt":"Find someone who owns or wants a motorcycle (or drives a car you admire).","type":"peer_confirm"}
    ]'::jsonb,
    'You are secretly glad Julian is dead because you get full control of the company.',
    'You saw Dr. Eros slip something into Julian''s drink, but thought it was just heart medication.',
    false, null
  ),
  -- 4. Coco Divine (Core #4)
  (
    v_pack_id, 4, 'core', 'Coco Divine', 'The Singer / Mistress',
    'Headlining jazz singer at the club and Julian''s mistress. He promised to dump Scarlett and make you the star, but he''s stalling and you''re done waiting in the wings.',
    'Flirtatious, ambitious, and mesmerizing.',
    'Sparkly or velvet cocktail dress, faux fur stole, or silk slip dress.',
    'Small Perfume Bottle',
    'The Charm', 'the_charm',
    'Activate before questioning a guest—they must give you a compliment before they can refuse to answer. (3 uses).',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Find a Fan","prompt":"Ask someone to recommend a song, band, or podcast they are obsessed with.","type":"peer_confirm"},
      {"index":1,"title":"Style Match","prompt":"Find someone wearing a color that matches your outfit, compliment them, and snap a photo.","type":"photo"},
      {"index":2,"title":"Stage Fright","prompt":"Ask someone what their biggest fear is (heights, spiders, public speaking).","type":"honor"}
    ]'::jsonb,
    'You are NOT actually pregnant—you lied about it to force Julian to marry you.',
    'Julian told you earlier tonight that Dr. Eros was "getting too clingy" and he planned to fire them.',
    false, null
  ),
  -- 5. Morgan Shade (Core #5)
  (
    v_pack_id, 5, 'core', 'Morgan Shade', 'The Lawyer',
    'Julian''s personal attorney holding the Will. You are nervous because you''ve been embezzling small amounts of money from him and fear he found out.',
    'Anxious, professional, and tight-lipped.',
    'Stiff corporate attire (button-up, tightly knotted tie, slacks).',
    'Sealed Envelope ("Last Will & Testament")',
    'The Will', 'the_will',
    'Locked during Act 1. Once Act 2 Investigation begins, unseal and broadcast Julian''s Will to the entire room & Big Screen.',
    1, 'act2_investigation',
    '[
      {"index":0,"title":"Cross Examination","prompt":"Find someone who has never broken a bone.","type":"peer_confirm"},
      {"index":1,"title":"Civil Dispute","prompt":"Find two people debating something (food, sports, movies) and act as judge to declare a winner.","type":"honor"},
      {"index":2,"title":"The Alibi","prompt":"Ask someone what they were doing earlier today before the party started and connect to log their alibi.","type":"nfc_tap"}
    ]'::jsonb,
    'The current Will leaves everything to charity. If Julian dies, nobody in this room gets a dime.',
    'You know for a fact that Scarlett is only marrying Julian for the money.',
    false, null
  ),
  -- 6. Indigo Skye (Core #6)
  (
    v_pack_id, 6, 'core', 'Indigo Skye', 'The Photographer',
    'The hired event photographer who fades into the background and overhears private conversations. You saw something shocking earlier tonight.',
    'Quiet, artsy, and watchful.',
    'Boho-chic or hipster (vest, fedora/beanie, scarf, sneakers).',
    'Small Flashlight',
    'The Spotlight', 'the_spotlight',
    'Catch two people whispering? Shine your light and send a "Caught in Spotlight — Separate!" alert to their phone & room feed. (3 uses).',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"New Perspective","prompt":"Ask someone if they are a Morning Person or a Night Owl.","type":"honor"},
      {"index":1,"title":"Composition","prompt":"Ask someone about the best movie they have seen in the last year.","type":"peer_confirm"},
      {"index":2,"title":"Focus","prompt":"Find someone wearing glasses or contacts and snap a portrait/selfie with them.","type":"photo"}
    ]'::jsonb,
    'You are selling candid party photos to gossip blogger Trixie Labelle for cash.',
    'You have a blurry photo on your camera of Dr. Eros holding a poison vial, though you aren''t sure what it is yet.',
    false, null
  ),
  -- 7. Rex Sterling (Optional #7)
  (
    v_pack_id, 7, 'optional', 'Rex Sterling', 'The Bodyguard',
    'Head of Security. Fiercely loyal on the surface, but Julian recently fired your sister, and your loyalty is cracking.',
    'Stoic, alert, and intimidating.',
    'All black everything.',
    'Sunglasses',
    'On/Off Duty', 'on_off_duty',
    'Toggle badge status anytime. Glasses ON = answer every question with "No comment." Glasses OFF = gossip freely.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Security Check","prompt":"Ask where someone traveled on their last vacation.","type":"peer_confirm"},
      {"index":1,"title":"Physicality","prompt":"Find someone who plays a sport or works out and connect via QR or PIN.","type":"nfc_tap"},
      {"index":2,"title":"Background Check","prompt":"Find someone who grew up in a different state or country.","type":"honor"}
    ]'::jsonb,
    'You left the back door unlocked on purpose so Ash Hunter could sneak in.',
    'You know Vinnie the Viper is carrying a gun (prop), but he didn''t use it.',
    false, null
  ),
  -- 8. Trixie Labelle (Optional #8)
  (
    v_pack_id, 8, 'optional', 'Trixie Labelle', 'The Blogger',
    'The city''s most vicious gossip columnist. You weren''t invited—you snuck in—and you have dirt on everyone.',
    'Loud, flashy, and relentlessly nosy.',
    'Loud, trendy, animal prints, big purse.',
    'Smartphone',
    'The Paparazzi', 'the_paparazzi',
    'Broadcasts a room-wide 5-second BREAKING NEWS FREEZE alert and lets you inspect one guest''s prop & clue count. (2 uses).',
    2, 'act1_mingle',
    '[
      {"index":0,"title":"The Scoop","prompt":"Get a funny or embarrassing childhood story from a guest.","type":"peer_confirm"},
      {"index":1,"title":"Fact Check","prompt":"Find someone born in the same month as you (or closest) and connect via QR or PIN.","type":"nfc_tap"},
      {"index":2,"title":"Photo Op","prompt":"Take a selfie with the person you know least in the room.","type":"photo"}
    ]'::jsonb,
    'You are broke. If you don''t land a huge story tonight, you lose your job.',
    'You overheard Julian telling Morgan Shade he wanted to change his will immediately.',
    false, null
  ),
  -- 9. The Baroness (Optional #9)
  (
    v_pack_id, 9, 'optional', 'The Baroness', 'The Investor',
    'Wealthy angel investor funding Julian''s lifestyle. He isn''t giving you a return, and you expect favors for your checks.',
    'Poised, aristocratic, and ruthless.',
    'Old Money (silk blouse, pearls, blazer over shoulders).',
    'Envelope with "Cash"',
    'The Bribe', 'the_bribe',
    '5 digital cash bills. Tap/select a player to force them to accept a bribe and reveal a confidential detail. (5 uses).',
    5, 'act1_mingle',
    '[
      {"index":0,"title":"Financial Audit","prompt":"Ask what someone would buy first if they won the lottery.","type":"honor"},
      {"index":1,"title":"Appraise the Asset","prompt":"Find someone with a hidden talent and connect via QR or PIN.","type":"nfc_tap"},
      {"index":2,"title":"Networking","prompt":"Find someone with a pet and snap a photo together (or of their pet photo).","type":"photo"}
    ]'::jsonb,
    'Julian begged you for one last loan to pay off Vinnie, and you refused.',
    'You saw Damian Cross holding the medicine vial (he took it from Dr. Eros), making Damian look guilty.',
    false, null
  ),
  -- 10. Vinnie "The Viper" (Optional #10)
  (
    v_pack_id, 10, 'optional', 'Vinnie "The Viper"', 'The Club Owner',
    'Owner of the Velvet Lounge. Julian owes you a massive gambling debt and you are here to collect.',
    'Smooth, street-smart, and unpredictable.',
    'Leather jacket, half-unbuttoned shirt, gold chains.',
    'Deck of Playing Cards',
    'The Gamble', 'the_gamble',
    'Draw a digital card when questioned: Red = Tell the Truth, Black = Tell a Lie.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Place Your Bets","prompt":"Play Rock, Paper, Scissors (best 2 of 3) with a guest and connect via QR or PIN.","type":"nfc_tap"},
      {"index":1,"title":"The Regulars","prompt":"Find a homebody and ask their ideal Friday night.","type":"peer_confirm"},
      {"index":2,"title":"Spicy Intel","prompt":"Ask a spicy-food lover for a restaurant recommendation.","type":"honor"}
    ]'::jsonb,
    'You didn''t kill Julian—he is worth nothing to you dead; you need him alive to pay his debt.',
    'You saw Indigo Skye taking photos of the private VIP area—maybe they caught the murder on camera?',
    false, null
  ),
  -- 11. Ash Hunter (Optional #11)
  (
    v_pack_id, 11, 'optional', 'Ash Hunter', 'The Ex',
    'Julian''s high-school sweetheart whom he left at the altar years ago. You snuck in uninvited looking for closure.',
    'Emotional, sharp-tongued, and guarded.',
    'Grunge/Rock chic (ripped jeans, combat boots, band tee, leather jacket).',
    'Flask',
    'Truth Serum', 'truth_serum',
    'Offer a drink via QR/PIN. If they accept, they must answer your next question honestly; if they refuse, they''re flagged "Uptight". (3 uses).',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Good Old Days","prompt":"Find someone who attended your school or studied your subject (or close match).","type":"peer_confirm"},
      {"index":1,"title":"Commiserate","prompt":"Ask someone''s biggest pet peeve and connect via QR or PIN.","type":"nfc_tap"},
      {"index":2,"title":"Escape Plan","prompt":"Ask where they would move if leaving the country tonight.","type":"honor"}
    ]'::jsonb,
    'You still love Julian—you came here to beg him to take you back, not to kill him.',
    'You saw Dr. Eros crying in the bathroom earlier, muttering "I won''t let him leave."',
    false, null
  ),
  -- 12. Jules / Julia Vane (Optional #12)
  (
    v_pack_id, 12, 'optional', 'Jules / Julia Vane', 'The Sibling',
    'Julian''s estranged sibling cut out of the family fortune. You showed up reluctantly to test whether he would help you.',
    'Rebellious, observant, and conflicted.',
    'Hoodie under a nice jacket, dark jeans.',
    'Large Coin',
    'Fate', 'fate_coin',
    'Flip your in-app coin when asked for help or an alibi: Heads = Help Them; Tails = Throw Them Under the Bus.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Family Tree","prompt":"Find someone with the same number of siblings and connect via QR or PIN.","type":"nfc_tap"},
      {"index":1,"title":"Rebellion","prompt":"Ask about a time someone got in trouble at school or work.","type":"peer_confirm"},
      {"index":2,"title":"Comfort Food","prompt":"Ask a guest for their favorite childhood meal.","type":"honor"}
    ]'::jsonb,
    'You aren''t broke—you won the lottery last week and tested Julian''s kindness (he failed).',
    'You saw Coco Divine spiking her own drink with extra vodka, so she definitely didn''t poison Julian''s.',
    false, null
  )
  on conflict (pack_id, sort_order) do nothing;

  -- 12 Hard Evidence Clues
  insert into public.mystery_hard_clues (pack_id, clue_number, clue_text)
  values
    (v_pack_id, 1, 'The killer is NOT a blood relative of the victim.'),
    (v_pack_id, 2, 'The victim was poisoned, not shot or stabbed.'),
    (v_pack_id, 3, 'The killer has a background in science or medicine.'),
    (v_pack_id, 4, 'The motive was passion, not financial gain.'),
    (v_pack_id, 5, 'The killer was seen handling the victim''s drink before the toast.'),
    (v_pack_id, 6, 'A chemical formula for ''Eternal Sleep'' was found in the killer''s pocket.'),
    (v_pack_id, 7, 'The killer wears glasses (or has them on their person).'),
    (v_pack_id, 8, 'The killer is part of the ''Entourage'' group.'),
    (v_pack_id, 9, 'The killer was NOT the person having an affair with Julian.'),
    (v_pack_id, 10, 'Julian was planning to fire the killer after the party.'),
    (v_pack_id, 11, 'The poison used smells faintly of the new perfume.'),
    (v_pack_id, 12, 'The killer is single/unmarried.')
  on conflict (pack_id, clue_number) do nothing;
end $$;
