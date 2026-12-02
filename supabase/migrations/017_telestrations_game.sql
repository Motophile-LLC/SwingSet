-- Ludivic Migration 017: Phone-First Telestrations Game Schema, RPC, Realtime & 120 Seeded Prompts

-- ==========================================
-- 1. TELESTRATIONS PROMPT BANK (120 CURATED PROMPTS)
-- ==========================================
create table if not exists public.telestrations_prompts (
  id uuid primary key default gen_random_uuid(),
  deck_name text not null check (deck_name in ('standard', 'pop_culture', 'party', 'everyday', 'after_dark')),
  is_lifestyle_only boolean not null default false,
  prompt_text text not null,
  created_at timestamptz not null default now()
);

create unique index if not exists idx_telestrations_prompts_deck_text_unique
  on public.telestrations_prompts (deck_name, lower(trim(prompt_text)));

create index if not exists idx_telestrations_prompts_deck_lifestyle
  on public.telestrations_prompts (deck_name, is_lifestyle_only);

alter table public.telestrations_prompts enable row level security;

revoke all on public.telestrations_prompts from anon;
grant select on public.telestrations_prompts to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_prompts'
      and policyname = 'Authenticated users read permitted telestrations prompts'
  ) then
    create policy "Authenticated users read permitted telestrations prompts"
      on public.telestrations_prompts for select
      to authenticated
      using (
        is_lifestyle_only = false
        or exists (
          select 1
          from public.profiles p
          where p.id = (select auth.uid())
            and p.swingset_opted_in = true
        )
      );
  end if;
end $$;

-- ==========================================
-- 2. TELESTRATIONS SESSIONS
-- ==========================================
create table if not exists public.telestrations_sessions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  host_user_id uuid not null,
  status text not null default 'lobby' check (status in ('lobby', 'active_step', 'reveal', 'completed')),
  deck_name text not null default 'mixed',
  scoring_mode text not null default 'casual' check (scoring_mode in ('casual', 'competitive')),
  draw_duration_sec int not null default 50 check (draw_duration_sec between 15 and 180),
  guess_duration_sec int not null default 30 check (guess_duration_sec between 10 and 120),
  current_step int not null default 0,
  total_steps int not null default 0,
  ring_start_offset int not null default 0,
  step_type text not null default 'draw' check (step_type in ('draw', 'guess')),
  step_deadline timestamptz,
  player_order jsonb not null default '[]'::jsonb,
  player_roster jsonb not null default '[]'::jsonb,
  reveal_chain_index int not null default 0,
  reveal_step_index int not null default 0,
  chain_matches jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_telestrations_sessions_event_id
  on public.telestrations_sessions (event_id, created_at desc);

create index if not exists idx_telestrations_sessions_host_user_id
  on public.telestrations_sessions (host_user_id);

alter table public.telestrations_sessions enable row level security;

revoke all on public.telestrations_sessions from anon;
grant select, insert, update, delete on public.telestrations_sessions to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_sessions'
      and policyname = 'Event hosts and attendees read telestrations sessions'
  ) then
    create policy "Event hosts and attendees read telestrations sessions"
      on public.telestrations_sessions for select
      to authenticated
      using (
        public.is_event_host(event_id)
        or public.is_active_attendee(event_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_sessions'
      and policyname = 'Event hosts create telestrations sessions'
  ) then
    create policy "Event hosts create telestrations sessions"
      on public.telestrations_sessions for insert
      to authenticated
      with check (public.is_event_host(event_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_sessions'
      and policyname = 'Event hosts update telestrations sessions'
  ) then
    create policy "Event hosts update telestrations sessions"
      on public.telestrations_sessions for update
      to authenticated
      using (public.is_event_host(event_id))
      with check (public.is_event_host(event_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_sessions'
      and policyname = 'Event hosts delete telestrations sessions'
  ) then
    create policy "Event hosts delete telestrations sessions"
      on public.telestrations_sessions for delete
      to authenticated
      using (public.is_event_host(event_id));
  end if;
end $$;

-- ==========================================
-- 3. TELESTRATIONS CHAINS (SKETCHBOOKS)
-- ==========================================
create table if not exists public.telestrations_chains (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  session_id uuid not null references public.telestrations_sessions(id) on delete cascade,
  owner_user_id uuid not null,
  chain_index int not null,
  seed_prompt text not null,
  created_at timestamptz not null default now(),
  constraint uq_telestrations_chain_index unique (session_id, chain_index)
);

create index if not exists idx_telestrations_chains_event_id
  on public.telestrations_chains (event_id);

create index if not exists idx_telestrations_chains_session_index
  on public.telestrations_chains (session_id, chain_index);

create index if not exists idx_telestrations_chains_owner_user_id
  on public.telestrations_chains (owner_user_id);

alter table public.telestrations_chains enable row level security;

revoke all on public.telestrations_chains from anon;
grant select, insert, update, delete on public.telestrations_chains to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_chains'
      and policyname = 'Event hosts and attendees read telestrations chains'
  ) then
    create policy "Event hosts and attendees read telestrations chains"
      on public.telestrations_chains for select
      to authenticated
      using (
        public.is_event_host(event_id)
        or public.is_active_attendee(event_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_chains'
      and policyname = 'Event hosts create telestrations chains'
  ) then
    create policy "Event hosts create telestrations chains"
      on public.telestrations_chains for insert
      to authenticated
      with check (public.is_event_host(event_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_chains'
      and policyname = 'Event hosts update telestrations chains'
  ) then
    create policy "Event hosts update telestrations chains"
      on public.telestrations_chains for update
      to authenticated
      using (public.is_event_host(event_id))
      with check (public.is_event_host(event_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_chains'
      and policyname = 'Event hosts delete telestrations chains'
  ) then
    create policy "Event hosts delete telestrations chains"
      on public.telestrations_chains for delete
      to authenticated
      using (public.is_event_host(event_id));
  end if;
end $$;

-- ==========================================
-- 4. TELESTRATIONS ENTRIES (DRAWINGS & GUESSES)
-- ==========================================
create table if not exists public.telestrations_entries (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  session_id uuid not null references public.telestrations_sessions(id) on delete cascade,
  chain_id uuid not null references public.telestrations_chains(id) on delete cascade,
  step_number int not null,
  author_user_id uuid not null,
  entry_type text not null check (entry_type in ('draw', 'guess')),
  drawing_data jsonb default null,
  guess_text text default null,
  submitted_at timestamptz not null default now(),
  constraint uq_telestrations_chain_step unique (chain_id, step_number)
);

create index if not exists idx_telestrations_entries_event_id
  on public.telestrations_entries (event_id);

create index if not exists idx_telestrations_entries_session_step
  on public.telestrations_entries (session_id, step_number);

create index if not exists idx_telestrations_entries_chain_step
  on public.telestrations_entries (chain_id, step_number);

create index if not exists idx_telestrations_entries_author_user_id
  on public.telestrations_entries (author_user_id);

alter table public.telestrations_entries enable row level security;

revoke all on public.telestrations_entries from anon;
grant select, insert, update, delete on public.telestrations_entries to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_entries'
      and policyname = 'Event hosts and attendees read telestrations entries'
  ) then
    create policy "Event hosts and attendees read telestrations entries"
      on public.telestrations_entries for select
      to authenticated
      using (
        public.is_event_host(event_id)
        or public.is_active_attendee(event_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_entries'
      and policyname = 'Participants insert own telestrations entries'
  ) then
    create policy "Participants insert own telestrations entries"
      on public.telestrations_entries for insert
      to authenticated
      with check (
        (public.is_event_host(event_id) or public.is_active_attendee(event_id))
        and ((select auth.uid()) = author_user_id or public.is_event_host(event_id))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_entries'
      and policyname = 'Participants update own telestrations entries'
  ) then
    create policy "Participants update own telestrations entries"
      on public.telestrations_entries for update
      to authenticated
      using (
        ((select auth.uid()) = author_user_id and (public.is_event_host(event_id) or public.is_active_attendee(event_id)))
        or public.is_event_host(event_id)
      )
      with check (
        ((select auth.uid()) = author_user_id and (public.is_event_host(event_id) or public.is_active_attendee(event_id)))
        or public.is_event_host(event_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_entries'
      and policyname = 'Event hosts delete telestrations entries'
  ) then
    create policy "Event hosts delete telestrations entries"
      on public.telestrations_entries for delete
      to authenticated
      using (public.is_event_host(event_id));
  end if;
end $$;

-- ==========================================
-- 5. TELESTRATIONS REACTIONS (PHONE REVEAL VOTING)
-- ==========================================
create table if not exists public.telestrations_reactions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  session_id uuid not null references public.telestrations_sessions(id) on delete cascade,
  entry_id uuid not null references public.telestrations_entries(id) on delete cascade,
  voter_user_id uuid not null,
  award_type text not null check (award_type in ('best_drawing', 'best_guess', 'most_cursed')),
  created_at timestamptz not null default now(),
  constraint uq_telestrations_reaction unique (entry_id, voter_user_id, award_type)
);

create index if not exists idx_telestrations_reactions_event_id
  on public.telestrations_reactions (event_id);

create index if not exists idx_telestrations_reactions_session_id
  on public.telestrations_reactions (session_id);

create index if not exists idx_telestrations_reactions_entry_id
  on public.telestrations_reactions (entry_id);

create index if not exists idx_telestrations_reactions_voter_user_id
  on public.telestrations_reactions (voter_user_id);

alter table public.telestrations_reactions enable row level security;

revoke all on public.telestrations_reactions from anon;
grant select, insert, delete on public.telestrations_reactions to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_reactions'
      and policyname = 'Event hosts and attendees read telestrations reactions'
  ) then
    create policy "Event hosts and attendees read telestrations reactions"
      on public.telestrations_reactions for select
      to authenticated
      using (
        public.is_event_host(event_id)
        or public.is_active_attendee(event_id)
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_reactions'
      and policyname = 'Participants insert own telestrations reactions'
  ) then
    create policy "Participants insert own telestrations reactions"
      on public.telestrations_reactions for insert
      to authenticated
      with check (
        (select auth.uid()) = voter_user_id
        and (public.is_event_host(event_id) or public.is_active_attendee(event_id))
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'telestrations_reactions'
      and policyname = 'Participants delete own telestrations reactions'
  ) then
    create policy "Participants delete own telestrations reactions"
      on public.telestrations_reactions for delete
      to authenticated
      using (
        (select auth.uid()) = voter_user_id
        or public.is_event_host(event_id)
      );
  end if;
end $$;

-- ==========================================
-- 6. DETERMINISTIC STEP ADVANCEMENT RPC
-- ==========================================
create or replace function public.advance_telestrations_step(
  p_session_id uuid,
  p_expected_step int default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session record;
  v_chain record;
  v_total_players int;
  v_author_id uuid;
  v_next_step int;
  v_next_type text;
  v_next_deadline timestamptz;
begin
  select *
    into v_session
    from public.telestrations_sessions
   where id = p_session_id
     for update;

  if not found then
    raise exception 'Telestrations session not found';
  end if;

  if not public.is_event_host(v_session.event_id) then
    raise exception 'Only the event host may advance Telestrations steps';
  end if;

  if v_session.status <> 'active_step'
     or (p_expected_step is not null and v_session.current_step <> p_expected_step) then
    return jsonb_build_object(
      'advanced', false,
      'status', v_session.status,
      'current_step', v_session.current_step
    );
  end if;

  v_total_players := jsonb_array_length(v_session.player_order);
  if v_total_players <= 0 then
    return jsonb_build_object('advanced', false, 'status', v_session.status, 'current_step', v_session.current_step);
  end if;

  -- Auto-fill any missing submissions for the current step before advancing
  for v_chain in
    select id, chain_index
      from public.telestrations_chains
     where session_id = p_session_id
  loop
    v_author_id := (
      v_session.player_order->>((v_chain.chain_index + v_session.ring_start_offset + v_session.current_step - 1) % v_total_players)
    )::uuid;

    insert into public.telestrations_entries (
      event_id,
      session_id,
      chain_id,
      step_number,
      author_user_id,
      entry_type,
      drawing_data,
      guess_text
    ) values (
      v_session.event_id,
      p_session_id,
      v_chain.id,
      v_session.current_step,
      v_author_id,
      v_session.step_type,
      case when v_session.step_type = 'draw' then '[]'::jsonb else null end,
      case when v_session.step_type = 'guess' then '(Time Expired)' else null end
    )
    on conflict (chain_id, step_number) do nothing;
  end loop;

  v_next_step := v_session.current_step + 1;

  if v_next_step > v_session.total_steps then
    update public.telestrations_sessions
       set status = 'reveal',
           current_step = v_session.total_steps,
           step_deadline = null,
           reveal_chain_index = 0,
           reveal_step_index = 0,
           updated_at = now()
     where id = p_session_id;

    return jsonb_build_object(
      'advanced', true,
      'status', 'reveal',
      'current_step', v_session.total_steps,
      'step_type', v_session.step_type,
      'step_deadline', null
    );
  else
    v_next_type := case when v_next_step % 2 = 1 then 'draw' else 'guess' end;
    v_next_deadline := now() + make_interval(
      secs => case when v_next_type = 'draw' then v_session.draw_duration_sec else v_session.guess_duration_sec end
    );

    update public.telestrations_sessions
       set current_step = v_next_step,
           step_type = v_next_type,
           step_deadline = v_next_deadline,
           updated_at = now()
     where id = p_session_id;

    return jsonb_build_object(
      'advanced', true,
      'status', 'active_step',
      'current_step', v_next_step,
      'step_type', v_next_type,
      'step_deadline', v_next_deadline
    );
  end if;
end;
$$;

revoke all on function public.advance_telestrations_step(uuid, int) from public, anon;
grant execute on function public.advance_telestrations_step(uuid, int) to authenticated;

-- ==========================================
-- 7. REALTIME PUBLICATION
-- ==========================================
do $$
begin
  begin
    alter publication supabase_realtime add table public.telestrations_sessions;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.telestrations_chains;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.telestrations_entries;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.telestrations_reactions;
  exception when duplicate_object then null;
  end;
end $$;

-- ==========================================
-- 8. SEED 120 CURATED DRAWABLE PROMPTS
-- ==========================================
insert into public.telestrations_prompts (deck_name, is_lifestyle_only, prompt_text)
values
  -- Standard / Classic (25)
  ('standard', false, 'A giraffe wearing roller skates'),
  ('standard', false, 'Brain freeze'),
  ('standard', false, 'Walking a grumpy cat on a leash'),
  ('standard', false, 'Pirate losing his treasure map'),
  ('standard', false, 'Sleeping through the alarm'),
  ('standard', false, 'Penguin sunbathing at the beach'),
  ('standard', false, 'A T-Rex trying to make a bed'),
  ('standard', false, 'Alien abducting a slice of pizza'),
  ('standard', false, 'Spilling hot coffee on a laptop'),
  ('standard', false, 'Octopus juggling bowling pins'),
  ('standard', false, 'Grandma riding a skateboard'),
  ('standard', false, 'A snowman melting in a hot tub'),
  ('standard', false, 'Dog stealing a steak off the grill'),
  ('standard', false, 'Astronaut dropping an ice cream cone'),
  ('standard', false, 'Vampire scared of a garlic breadstick'),
  ('standard', false, 'Ninja tripping over a banana peel'),
  ('standard', false, 'Cowboy riding a giant flamingo'),
  ('standard', false, 'A shark at the dentist'),
  ('standard', false, 'Wizard forgetting his magic spell'),
  ('standard', false, 'Chasing a runaway grocery cart'),
  ('standard', false, 'A sloth winning a marathon'),
  ('standard', false, 'Mermaid stuck in a kiddie pool'),
  ('standard', false, 'Chef tossing pizza dough into a fan'),
  ('standard', false, 'Pigeon stealing a french fry'),
  ('standard', false, 'Robot trying to water a cactus'),

  -- Pop Culture (25)
  ('pop_culture', false, 'Taylor Swift dropping her microphone'),
  ('pop_culture', false, 'Mario slipping on his own banana'),
  ('pop_culture', false, 'Baby Yoda sipping soup'),
  ('pop_culture', false, 'Spider-Man pointing at Spider-Man'),
  ('pop_culture', false, 'Barbie stuck in traffic'),
  ('pop_culture', false, 'Shrek taking a mirror selfie'),
  ('pop_culture', false, 'Godzilla stepping on a Lego'),
  ('pop_culture', false, 'Darth Vader grilling burgers'),
  ('pop_culture', false, 'Harry Potter missing the train'),
  ('pop_culture', false, 'Batman waiting at the DMV'),
  ('pop_culture', false, 'Pikachu charging an iPhone'),
  ('pop_culture', false, 'Gordon Ramsay yelling at toast'),
  ('pop_culture', false, 'SpongeBob flipping a burned burger'),
  ('pop_culture', false, 'Elvis at a karaoke bar'),
  ('pop_culture', false, 'Titanic hitting an ice cube'),
  ('pop_culture', false, 'Yoda parallel parking'),
  ('pop_culture', false, 'Indiana Jones afraid of a tiny spider'),
  ('pop_culture', false, 'Beyonce riding a disco horse'),
  ('pop_culture', false, 'Gandalf stuck in an elevator'),
  ('pop_culture', false, 'Homer Simpson chasing a giant donut'),
  ('pop_culture', false, 'Jurassic Park golf cart chase'),
  ('pop_culture', false, 'Sherlock Holmes looking for his glasses'),
  ('pop_culture', false, 'Thor hammering a tiny nail'),
  ('pop_culture', false, 'Minion stealing a traffic cone'),
  ('pop_culture', false, 'Keanu Reeves dodging raindrops'),

  -- Nightlife & Party (25)
  ('party', false, 'Bad karaoke duet'),
  ('party', false, 'Spilling a margarita on the dance floor'),
  ('party', false, 'Bouncer checking an expired ID'),
  ('party', false, 'Sneaking into a speakeasy'),
  ('party', false, 'Waiting forever for an Uber'),
  ('party', false, 'Bartender juggling flaming bottles'),
  ('party', false, 'Eating late-night tacos in the rain'),
  ('party', false, 'Photobombing a stranger selfie'),
  ('party', false, 'Losing your friends at a concert'),
  ('party', false, 'Rooftop cocktail in hurricane wind'),
  ('party', false, 'DJ accidentally unplugging the speakers'),
  ('party', false, 'Breaking the office piñata'),
  ('party', false, 'Champagne cork hitting the ceiling fan'),
  ('party', false, 'Singing along to the wrong lyrics'),
  ('party', false, 'Dancing under a falling disco ball'),
  ('party', false, 'Ordering mystery shots for the table'),
  ('party', false, 'Awkward small talk by the snack bowl'),
  ('party', false, 'Winning bar trivia by pure luck'),
  ('party', false, 'Double-fisting espresso martinis'),
  ('party', false, 'VIP rope snapping in half'),
  ('party', false, 'Trying to split the group dinner bill'),
  ('party', false, 'Silent disco with dead headphones'),
  ('party', false, 'High heels sinking into wet grass'),
  ('party', false, 'Confetti cannon misfiring indoors'),
  ('party', false, 'Ordering brunch with huge sunglasses'),

  -- Everyday Chaos (25)
  ('everyday', false, 'Parallel parking with an audience'),
  ('everyday', false, 'Stubbing your pinky toe at night'),
  ('everyday', false, 'Assembling IKEA furniture backwards'),
  ('everyday', false, 'Dropping your phone face down'),
  ('everyday', false, 'Fighting with an automatic paper towel dispenser'),
  ('everyday', false, 'Forgetting your umbrella in a downpour'),
  ('everyday', false, 'Self-checkout yelling unexpected item'),
  ('everyday', false, 'Chasing a hat in the wind'),
  ('everyday', false, 'Waving back at someone waving behind you'),
  ('everyday', false, 'Carrying 12 grocery bags in one trip'),
  ('everyday', false, 'Getting tangled in wired headphones'),
  ('everyday', false, 'Putting salt instead of sugar in coffee'),
  ('everyday', false, 'Sitting on a freshly painted bench'),
  ('everyday', false, 'Zipper getting stuck on a jacket'),
  ('everyday', false, 'Stepping in a puddle with fresh socks'),
  ('everyday', false, 'Trying to swat a mosquito in the dark'),
  ('everyday', false, 'Running for a closing elevator door'),
  ('everyday', false, 'Reading a tiny menu with a phone flashlight'),
  ('everyday', false, 'Dog tangled around your ankles'),
  ('everyday', false, 'Opening a shaken soda can'),
  ('everyday', false, 'Microwaving soup that explodes'),
  ('everyday', false, 'Dropping your keys down a storm drain'),
  ('everyday', false, 'Forgetting where you parked at the mall'),
  ('everyday', false, 'Getting brain freeze from an iced latte'),
  ('everyday', false, 'Trying to fold a fitted bedsheet'),

  -- After Dark (20, SwingSet Lifestyle-only — playful & tasteful, never explicit)
  ('after_dark', true, 'Losing the hotel keycard in a bathrobe'),
  ('after_dark', true, 'Whispering the secret speakeasy password'),
  ('after_dark', true, 'Masquerade mask slipping at midnight'),
  ('after_dark', true, 'Bubbles overflowing the hot tub'),
  ('after_dark', true, 'Do Not Disturb sign spinning on the doorknob'),
  ('after_dark', true, 'Truth or Dare gone slightly off-script'),
  ('after_dark', true, 'Blindfolded taste-testing mystery cocktails'),
  ('after_dark', true, 'Accidentally locking yourself on the balcony'),
  ('after_dark', true, 'Spin the bottle landing on the host'),
  ('after_dark', true, 'Champagne toast in fuzzy slippers'),
  ('after_dark', true, 'Flirting across a crowded velvet lounge'),
  ('after_dark', true, 'Late checkout panic at 12:05 PM'),
  ('after_dark', true, 'Candlelight dinner setting off the smoke alarm'),
  ('after_dark', true, 'Sneaking back from the midnight pool'),
  ('after_dark', true, 'Penthouse elevator stopping on every floor'),
  ('after_dark', true, 'Silk robe caught in the hotel door'),
  ('after_dark', true, 'Slow dancing in the kitchen at 2 AM'),
  ('after_dark', true, 'Body paint handprint on the mirror'),
  ('after_dark', true, 'Speed dating bell ringing mid-sentence'),
  ('after_dark', true, 'Mystery crush sending a sparkling drink')
on conflict (deck_name, lower(trim(prompt_text))) do nothing;
