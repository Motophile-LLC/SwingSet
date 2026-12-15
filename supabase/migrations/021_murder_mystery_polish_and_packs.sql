-- Migration: 021_murder_mystery_polish_and_packs.sql
-- Purpose:
--   1. Add 6 covering FK indexes flagged for optimal Supabase query performance
--   2. Add is_lifestyle_only gating on mystery_packs and upgrade list_mystery_packs(p_include_lifestyle)
--   3. Add join_mystery_as_bystander(p_session_id) RPC so late arrivals can join Act 1/Act 2 live
--   4. Upgrade use_mystery_power() with expansion powers + generic fallback (never fails on new packs)
--   5. Seed Pack #2 ("The Silent Night") & Pack #3 ("Midnight at the Masquerade" - SwingSet Exclusive)

-- ==========================================
-- 1. COVERING FOREIGN KEY INDEXES
-- ==========================================
create index if not exists idx_mystery_ballots_accused_character_id
  on public.mystery_ballots (accused_character_id);

create index if not exists idx_mystery_ballots_best_actor_user_id
  on public.mystery_ballots (best_actor_user_id);

create index if not exists idx_mystery_ballots_best_dressed_user_id
  on public.mystery_ballots (best_dressed_user_id);

create index if not exists idx_mystery_power_events_actor_user_id
  on public.mystery_power_events (actor_user_id);

create index if not exists idx_mystery_power_events_target_user_id
  on public.mystery_power_events (target_user_id);

create index if not exists idx_mystery_unlocked_clues_clue_id
  on public.mystery_unlocked_clues (clue_id);

-- ==========================================
-- 2. LIFESTYLE PACK GATING & LIST RPCS
-- ==========================================
alter table public.mystery_packs
  add column if not exists is_lifestyle_only boolean not null default false;

drop function if exists public.list_mystery_packs();

create or replace function public.list_mystery_packs(
  p_include_lifestyle boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_opted_in boolean := false;
  v_packs jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select coalesce(p.swingset_opted_in, false)
  into v_opted_in
  from public.profiles p
  where p.id = v_uid;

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
      'motive_options', p.motive_options,
      'is_lifestyle_only', p.is_lifestyle_only
    ) order by p.is_lifestyle_only asc, p.created_at asc
  ), '[]'::jsonb)
  into v_packs
  from public.mystery_packs p
  where p.is_published = true
    and (
      p.is_lifestyle_only = false
      or (p_include_lifestyle = true and coalesce(v_opted_in, false) = true)
    );

  return v_packs;
end;
$$;

revoke all on function public.list_mystery_packs(boolean) from public, anon;
grant execute on function public.list_mystery_packs(boolean) to authenticated;

-- ==========================================
-- 3. LATE-JOINER VIP DETECTIVE / BYSTANDER RPC
-- ==========================================
create or replace function public.join_mystery_as_bystander(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_session public.mystery_sessions%rowtype;
  v_pack public.mystery_packs%rowtype;
  v_display_name text;
  v_pin text;
  v_bystander_objs jsonb;
  v_existing_id uuid;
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
    raise exception 'Late check-in is closed once voting begins.';
  end if;

  -- Idempotent if caller already has an assignment
  select id into v_existing_id
  from public.mystery_player_assignments
  where session_id = p_session_id and user_id = v_uid;

  if v_existing_id is not null then
    return public.get_my_mystery_dossier(p_session_id);
  end if;

  -- Verify active event attendee or host
  select ea.display_name into v_display_name
  from public.event_attendees ea
  where ea.event_id = v_session.event_id
    and ea.user_id = v_uid
    and ea.is_removed = false
  limit 1;

  if v_display_name is null then
    if public.is_event_host(v_session.event_id) then
      select coalesce(nullif(trim(p.default_display_name), ''), 'Host')
      into v_display_name
      from public.profiles p
      where p.id = v_uid;

      insert into public.event_attendees (
        event_id, user_id, display_name, is_checked_in, is_removed, checked_in_at
      ) values (
        v_session.event_id, v_uid, coalesce(v_display_name, 'Host'), true, false, now()
      )
      on conflict (event_id, user_id) do update
        set is_checked_in = true,
            is_removed = false;
    else
      raise exception 'Check in to this event before joining the mystery.';
    end if;
  end if;

  select * into v_pack
  from public.mystery_packs
  where id = v_session.pack_id;

  -- Unique 4-digit PIN within this session
  loop
    v_pin := lpad((1000 + floor(random() * 9000)::int)::text, 4, '0');
    exit when not exists (
      select 1 from public.mystery_player_assignments pa
      where pa.session_id = p_session_id and pa.player_pin = v_pin
    );
  end loop;

  -- Pick 3 randomized mixer objectives from the pack's pool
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
    v_uid,
    coalesce(v_display_name, 'VIP Guest'),
    null,
    'bystander',
    v_pin,
    v_bystander_objs,
    null
  )
  on conflict (session_id, user_id) do nothing;

  return public.get_my_mystery_dossier(p_session_id);
end;
$$;

revoke all on function public.join_mystery_as_bystander(uuid) from public, anon;
grant execute on function public.join_mystery_as_bystander(uuid) to authenticated;

-- ==========================================
-- 4. UPGRADED USE_MYSTERY_POWER RPC
-- ==========================================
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
        'prompt', format('%s charmed you! Give a genuine compliment before declining any question.', v_char.name)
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

  elsif v_power in ('on_off_duty', 'mask_off') then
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
          when v_power = 'mask_off' and v_assign.is_off_duty then
            format('%s lowered their masquerade mask — MASK OFF (Unfiltered Truth Mode!).', v_char.name)
          when v_power = 'mask_off' then
            format('%s slipped their masquerade mask back ON — Secrets Sealed.', v_char.name)
          when v_assign.is_off_duty then
            format('%s took off their sunglasses — OFF DUTY (Gossip Open!).', v_char.name)
          else
            format('%s put sunglasses ON — ON DUTY ("No Comment").', v_char.name)
        end
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object('is_off_duty', v_assign.is_off_duty);

  elsif v_power in ('the_paparazzi', 'midnight_flash') then
    v_new_uses := greatest(0, coalesce(v_new_uses, 2) - 1);
    if v_target_uid is not null then
      perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: ' || v_char.power_name, v_method);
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
        'summary_text', format('BREAKING NEWS FLASH! %s triggered a 5-second Freeze!', v_char.name)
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
        'prompt', format('%s slipped you a hush envelope! Whisper a secret detail in person.', v_char.name)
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
        'prompt', format('%s offers you a drink from the flask. Accept (must answer next question honestly) or Refuse (flagged Uptight)?', v_char.name)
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

  -- Pack #2: The Silent Night Powers
  elsif v_power = 'hot_potato' then
    if v_target_uid is null then raise exception 'Select or scan a guest to deflect the question to.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Hot Potato', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'prompt', format('%s raised the Oven Mitt (HOT POTATO)! You have to answer their tough question instead!', v_char.name),
        'summary_text', format('%s passed HOT POTATO to %s (%s) — spotlight deflected!',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object(
      'target_name', v_target.display_name,
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'summary_text', format('Deflected the heat onto %s (%s)!', coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
    );

  elsif v_power = 'sugar_rush' then
    if v_target_uid is null then raise exception 'Select or scan a guest to hit with Sugar Rush.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Sugar Rush', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'prompt', format('%s pointed a Candy Cane (SUGAR RUSH)! Answer their next question in under 3 seconds or confess the truth!', v_char.name),
        'summary_text', format('%s hit %s (%s) with SUGAR RUSH — 3 seconds to answer!',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object(
      'target_name', v_target.display_name,
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'summary_text', format('Sugar Rush fired at %s — 3 seconds on the clock!', v_target.display_name)
    );

  elsif v_power = 'guilt_trip' then
    if v_target_uid is null then raise exception 'Select or scan a guest to hand your Christmas Card to.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 2) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Guilt Trip', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'prompt', format('%s says: "Santa is watching!" You must share one Clue or observation you uncovered with the room.', v_char.name),
        'summary_text', format('%s triggered GUILT TRIP on %s (%s): "Santa is watching — reveal a clue!"',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object(
      'target_name', v_target.display_name,
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'summary_text', format('Guilt Trip delivered to %s — they must share a clue!', v_target.display_name)
    );

  -- Pack #3: Midnight at the Masquerade Powers
  elsif v_power = 'velvet_whisper' then
    if v_target_uid is null then raise exception 'Select or scan a masked guest to whisper to.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Velvet Whisper', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, false,
      jsonb_build_object(
        'actor_character', v_char.name,
        'actor_name', v_assign.display_name,
        'target_name', v_target.display_name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'prompt', format('%s leans close behind their velvet mask — whisper one honest clue or midnight confession in person.', v_char.name)
      )
    ) returning id into v_event_id;

    v_result := jsonb_build_object(
      'target_name', v_target.display_name,
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'clue_hint', coalesce(
        v_target_char.starting_clue,
        'This VIP guest arrived late and has been observing the ballroom closely.'
      )
    );

  elsif v_power = 'champagne_toast' then
    if v_target_uid is null then raise exception 'Select or scan a guest to toast with.'; end if;
    v_new_uses := greatest(0, coalesce(v_new_uses, 3) - 1);
    perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: Champagne Toast', v_method);

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id, v_uid, v_target_uid, v_power, true,
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', coalesce(v_target_char.name, 'VIP Guest'),
        'target_name', v_target.display_name,
        'prompt', format('%s clinked glasses with you for a CHAMPAGNE TOAST! Name the guest you trust LEAST tonight.', v_char.name),
        'summary_text', format('%s toasted %s (%s) — forced to reveal who they trust least in the villa!',
          v_char.name, coalesce(v_target_char.name, 'VIP Guest'), v_target.display_name)
      )
    ) returning id into v_event_id;
    v_result := jsonb_build_object(
      'target_name', v_target.display_name,
      'target_character', coalesce(v_target_char.name, 'VIP Guest'),
      'summary_text', format('Champagne Toast clinked with %s!', v_target.display_name)
    );

  else
    -- Generic fallback so custom/future packs never fail with Unknown power code
    if v_new_uses is not null then
      v_new_uses := greatest(0, v_new_uses - 1);
    end if;
    if v_target_uid is not null then
      perform public._record_mystery_event_tap(v_session.event_id, v_uid, v_target_uid, 'Murder Mystery: ' || v_char.power_name, v_method);
    end if;

    insert into public.mystery_power_events (session_id, actor_user_id, target_user_id, power_code, is_public_feed, payload)
    values (
      p_session_id,
      v_uid,
      v_target_uid,
      v_power,
      (v_target_uid is null),
      jsonb_build_object(
        'actor_character', v_char.name,
        'target_character', case when v_target_uid is not null then coalesce(v_target_char.name, 'VIP Guest') else null end,
        'target_name', case when v_target_uid is not null then v_target.display_name else null end,
        'prompt', case
          when v_target_uid is not null then format('%s triggered %s on you!', v_char.name, v_char.power_name)
          else null
        end,
        'summary_text', case
          when v_target_uid is not null then format('%s used %s on %s.', v_char.name, v_char.power_name, v_target.display_name)
          else format('%s activated %s!', v_char.name, v_char.power_name)
        end
      )
    ) returning id into v_event_id;

    v_result := jsonb_build_object(
      'activated', true,
      'power_name', v_char.power_name,
      'target_name', case when v_target_uid is not null then v_target.display_name else null end,
      'summary_text', case
        when v_target_uid is not null then format('%s activated on %s!', v_char.power_name, v_target.display_name)
        else format('%s activated!', v_char.power_name)
      end
    );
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

-- ==========================================
-- 5. SEED PACK #2: THE SILENT NIGHT (CHRISTMAS CHAOS)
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
    is_published,
    is_lifestyle_only
  ) values (
    'silent-night',
    'The Silent Night',
    'Christmas Holiday Comedy Mystery',
    'Family-Friendly, Playful & Festive Chaos',
    3,
    6,
    'Dad — The Caroling King',
    'Put into a deep Sugar Coma after someone spiked his Sleepy Cup hot cocoa with Snooze Syrup so he could not hand out presents or sing loud carols.',
    'quiet_evening',
    '[
      {"key":"quiet_evening","label":"Peace & Quiet — Stop Dad''s 4-hour Jingle Bell Rock and 12 Days of Christmas marathon"},
      {"key":"early_presents","label":"Early Presents — Unlock the gifts under the tree ahead of schedule"},
      {"key":"cookie_revenge","label":"Cookie Payback — Revenge for Dad eating the whole batch of holiday cookies"},
      {"key":"sweater_sabotage","label":"Sweater Sabotage — Stop Dad from wearing his light-up singing sweater all evening"}
    ]'::jsonb,
    '{
      "welcome": "Welcome to our Christmas Eve Party! I, your beloved Father and the King of Carols, am ready to lead us in 4 hours of non-stop singing! Check your Ludivic dossier for your Character, Holiday Challenge, and Prop Power. First... a toast with my special Hot Cocoa from the Sleepy Cup!",
      "toast": "To family, festive cheer, and four glorious hours of non-stop caroling! *Drink from the Sleepy Cup, count to 5, yawn loudly, slump in your chair, and snore dramatically. Host: You are now The Victim and cannot speak!*",
      "death_announcement": "Oh dear! Dad has fallen into the legendary Silent Night Slumber! Someone spiked his cocoa with Snooze Syrup. He won''t wake up until morning—which means NO PRESENTS unless we solve the crime in 30 minutes! Check your Secrets, use your Prop Powers, and finish your Holiday Challenges to reveal clues.",
      "voting": "Santa''s sleigh bells are chiming outside! Everyone open the Official Police Report on your phone and submit your vote for who spiked Dad''s cocoa, why they did it, plus Best Actor and Best Dressed.",
      "reveal": "I am awake! And I know who silenced me! It wasn''t Grandma Gingerbread, even though I ate her cookies. It wasn''t Elf Jingle, even though he wanted to open gifts early. It was... Mrs. Holly! Why? Because I threatened to wear my light-up singing sweater all night, and she just wanted some peace and quiet!",
      "awards": "Let''s crown our Holiday Super Sleuth, Best Actor, and Best Dressed in festive style!"
    }'::jsonb,
    '[
      {"title":"Ugly Sweater Audit","prompt":"Take a festive selfie with a guest wearing red, green, or sparkles.","type":"photo"},
      {"title":"Stocking Check","prompt":"Connect via QR or PIN with someone who already ate a holiday cookie tonight.","type":"nfc_tap"},
      {"title":"Carol Confession","prompt":"Ask 2 guests what their go-to Christmas karaoke song is.","type":"peer_confirm"},
      {"title":"Tree Inspector","prompt":"Find a guest who opens at least one gift on Christmas Eve and connect via QR or PIN.","type":"nfc_tap"},
      {"title":"Cocoa Toast","prompt":"Raise mugs with two other guests and snap a holiday toast photo.","type":"photo"},
      {"title":"Wishlist Scout","prompt":"Learn someone''s #1 item on their wish list this year.","type":"honor"}
    ]'::jsonb,
    true,
    false
  )
  on conflict (slug) do nothing;

  select id into v_pack_id from public.mystery_packs where slug = 'silent-night';

  insert into public.mystery_characters (
    pack_id, sort_order, role_tier, name, archetype, backstory, personality, wardrobe, prop_name,
    power_name, power_code, power_description, power_max_uses, power_min_phase,
    social_objectives, secret, starting_clue, is_killer, confession_script
  ) values
  -- 1. Mrs. Holly (Core #1 - THE KILLER)
  (
    v_pack_id, 1, 'core', 'Mrs. Holly', 'Mom / Festive Matriarch',
    'You hosted the entire holiday feast, baked three trays of cookies, and all you wanted was a peaceful evening. Dad just threatened to sing The 12 Days of Christmas for four hours straight.',
    'Warm, stressed, and trying desperately to keep it together.',
    'Cozy holiday sweater or festive red apron.',
    'An Oven Mitt',
    'Hot Potato', 'hot_potato',
    'If someone asks you a tough question, raise the Oven Mitt and scan or tap a guest to deflect the question onto them instead.',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Storytime","prompt":"Get Grandma Gingerbread (or another guest) to share a favorite holiday memory from when they were little.","type":"peer_confirm"},
      {"index":1,"title":"Search the Stockings","prompt":"Inspect the room or connect via QR/PIN with another suspect to track down the Hidden Receipt.","type":"nfc_tap"},
      {"index":2,"title":"Host Check-In","prompt":"Ask two guests what their favorite holiday movie is to watch on the couch.","type":"peer_confirm"}
    ]'::jsonb,
    'YOU DID IT. Dad''s singing was driving you crazy. You slipped Snooze Syrup into his cocoa so you could watch a movie in peace.',
    'You saw Elf Jingle trying to peek at the presents under the tree earlier.',
    true,
    'Fine, I admit it! I love you dear, but one more chorus of Jingle Bell Rock in that light-up sweater and the whole block was going to move out! A cozy fire and two hours of quiet was all I wanted!'
  ),
  -- 2. Elf Jingle (Core #2)
  (
    v_pack_id, 2, 'core', 'Elf Jingle', 'The Impatient Son / Kid',
    'You have been staring at the presents under the tree since Tuesday. You are fueled by peppermint bark and zero patience.',
    'Hyperactive, mischievous, and impossibly impatient.',
    'Green flannel, elf ears, or striped holiday socks.',
    'A Candy Cane',
    'Sugar Rush', 'sugar_rush',
    'Point the Candy Cane at someone and tap/scan their PIN—they have 3 seconds to answer your question fast or tell the absolute truth.',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Tree Patrol","prompt":"Search near the tree or snap a quick photo of your top suspect near the gifts.","type":"photo"},
      {"index":1,"title":"Sweater Truth","prompt":"Get Mrs. Holly (or another suspect) to admit nobody wants a 4-hour sweater concert tonight.","type":"peer_confirm"},
      {"index":2,"title":"Sugar Buddy","prompt":"Connect via QR or PIN with someone else who loves sweet holiday treats.","type":"nfc_tap"}
    ]'::jsonb,
    'You didn''t put Dad to sleep! You actually wanted him wide awake so you could open presents RIGHT NOW.',
    'You saw Mrs. Holly holding a small bottle labeled Syrup near the kitchen.',
    false, null
  ),
  -- 3. Grandma Gingerbread (Core #3)
  (
    v_pack_id, 3, 'core', 'Grandma Gingerbread', 'Sweet Holiday Matriarch',
    'You brought your prized homemade cookies and your sharpest reading glasses. People think you miss things—you catch every whisper.',
    'Sweet, innocent on the surface, and secretly sharp as a tack.',
    'Cardigan, pearls, or festive scarf.',
    'A Christmas Card',
    'Guilt Trip', 'guilt_trip',
    'Hand someone the Christmas Card, scan/tap their PIN, and say Santa is watching—they must reveal one Clue they found!',
    2, 'act1_mingle',
    '[
      {"index":0,"title":"Sofa Detective","prompt":"Look around the sofa area (or compare notes with another player) to trace the Empty Vial.","type":"peer_confirm"},
      {"index":1,"title":"Gift Guess","prompt":"Get Elf Jingle (or a younger guest) to tell you what they think their biggest present is.","type":"nfc_tap"},
      {"index":2,"title":"Cookie Critique","prompt":"Snap a quick photo with someone rating your imaginary holiday cookies 10/10.","type":"photo"}
    ]'::jsonb,
    'You didn''t do it. You actually love Dad''s loud singing (your hearing isn''t great anyway).',
    'You saw Mrs. Holly slipping earplugs into her pocket right before the party started.',
    false, null
  ),
  -- 4. Cousin Sparkle (Optional #4)
  (
    v_pack_id, 4, 'optional', 'Cousin Sparkle', 'Social Media Aunt/Cousin',
    'You arrived carrying three iced lattes and a ring light, live-posting every second of family drama.',
    'Bubbly, dramatic, and chronically online.',
    'Sequins, velvet, or metallic holiday glam.',
    'Holiday Ring Light / Tinsel',
    'Holiday Flash', 'the_paparazzi',
    'Trigger a 5-second room-wide Freeze Flash to break up suspicious huddles, and optionally inspect a target guest.',
    2, 'act2_investigation',
    '[
      {"index":0,"title":"Story Content","prompt":"Snap a festive group selfie featuring at least 2 other guests.","type":"photo"},
      {"index":1,"title":"Hot Gossip","prompt":"Connect via QR or PIN with the guest acting most defensive tonight.","type":"nfc_tap"},
      {"index":2,"title":"Alibi Interview","prompt":"Ask two players where they were when the cocoa kettle boiled.","type":"peer_confirm"}
    ]'::jsonb,
    'You spilled hot cocoa on the hallway rug before dinner and hid the stain under a throw pillow.',
    'Someone turned the living room TV volume to mute right before the toast.',
    false, null
  ),
  -- 5. Uncle Tinsel (Optional #5)
  (
    v_pack_id, 5, 'optional', 'Uncle Tinsel', 'Loud Holiday Uncle',
    'You bring terrible dad jokes, eggnog opinions, and a pocket silver coin you flip before taking sides.',
    'Jovial, unpredictable, and addicted to chaos.',
    'Santa hat or novelty Christmas tie.',
    'Lucky Holiday Coin',
    'Naughty or Nice Coin', 'fate_coin',
    'Before siding with anyone in a debate, flip the coin: HEADS = defend them, TAILS = roast their alibi.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Joke Tax","prompt":"Make two different guests groan at a terrible holiday pun.","type":"peer_confirm"},
      {"index":1,"title":"Eggnog Debate","prompt":"Connect via QR or PIN with someone who disagrees with your eggnog stance.","type":"nfc_tap"},
      {"index":2,"title":"Santa Pose","prompt":"Snap a photo giving your best dramatic Santa impression.","type":"photo"}
    ]'::jsonb,
    'You swapped Dad''s favorite caroling kazoo for a celery stick as a harmless prank.',
    'A pharmacy bag was tucked quickly behind the coat rack before the party.',
    false, null
  ),
  -- 6. Auntie Fruitcake (Optional #6)
  (
    v_pack_id, 6, 'optional', 'Auntie Fruitcake', 'Kitchen Critic',
    'You take holiday baking seriously and notice every bottle moved in the pantry.',
    'Opinionated, observant, and fiercely loyal to recipes.',
    'Festive plaid or holiday apron.',
    'Reindeer Mug',
    'Carol Switch', 'on_off_duty',
    'Toggle between Festive Mode (refuse questions with "Happy Holidays!") and Spy Mode (trade clues openly).',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Recipe Swap","prompt":"Ask two guests for their strangest family holiday food tradition.","type":"peer_confirm"},
      {"index":1,"title":"Pantry Check","prompt":"Connect via QR or PIN with someone who has been near the drinks table twice.","type":"nfc_tap"},
      {"index":2,"title":"Mug Shot","prompt":"Take a quick photo cheersing mugs with another suspect.","type":"photo"}
    ]'::jsonb,
    'You secretly re-gifted last year''s fruitcake back to the host this evening.',
    'Whoever spiked the Sleepy Cup knew Mom hid the spare mug on the top shelf.',
    false, null
  )
  on conflict (pack_id, sort_order) do nothing;

  insert into public.mystery_hard_clues (pack_id, clue_number, clue_text) values
  (v_pack_id, 1, 'THE HIDDEN NOTE (found under the tree): "If you sing The 12 Days of Christmas one more time, I will silence you!" Complaints about the noise point straight to Mrs. Holly.'),
  (v_pack_id, 2, 'THE EMPTY VIAL (tucked under the sofa): A small bottle labeled "Snooze Syrup" was wedged beneath the exact cushion where Mrs. Holly was sitting.'),
  (v_pack_id, 3, 'THE STOCKING RECEIPT (hidden in a stocking): A receipt for "Earplugs" and "Sleepy Tea." Grandma''s hearing is fading and Elf Jingle is loud—only Mrs. Holly needed earplugs.'),
  (v_pack_id, 4, 'KITCHEN COUNTER TRACE: A faint cinnamon cocoa ring matches Dad''s Sleepy Cup beside Mrs. Holly''s Oven Mitt.'),
  (v_pack_id, 5, 'LIVING ROOM REMOTE LOG: Someone queued up a 2-hour silent fireplace and holiday movie marathon right before the toast.'),
  (v_pack_id, 6, 'CLOSET DISCOVERY: Dad''s infamous battery-powered light-up singing sweater was found tucked behind the winter coats with its batteries popped out.')
  on conflict (pack_id, clue_number) do nothing;
end $$;

-- ==========================================
-- 6. SEED PACK #3: MIDNIGHT AT THE MASQUERADE (SWINGSET EXCLUSIVE)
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
    is_published,
    is_lifestyle_only
  ) values (
    'midnight-masquerade',
    'Midnight at the Masquerade',
    'Velvet After-Hours Masquerade',
    'Seductive, Cheeky, Bold & Playful',
    6,
    12,
    'Sebastian Black',
    'Collapsed behind the Velvet Curtain in the Conservatory after sipping a poisoned vintage absinthe coupe just before the midnight unmasking.',
    'vault_blackmail',
    '[
      {"key":"vault_blackmail","label":"The Midnight Vault — Destroy Sebastian''s locked dossier of private masquerade secrets before the auction"},
      {"key":"jealous_muse","label":"Broken Covenant — Revenge after Sebastian promised his golden key to a newcomer"},
      {"key":"club_coup","label":"Hostile Coup — Seize ownership of the Midnight Masquerade Villa and its VIP guest list"},
      {"key":"missing_diamond","label":"The Sapphire Mask — Murdered over the priceless stolen jewel hidden inside the villa"}
    ]'::jsonb,
    '{
      "welcome": "Welcome behind closed doors to the Midnight Masquerade. Tonight, masks conceal names—but not chemistry. Check your Ludivic dossier for your Persona, Secret, Prop Power, and 3 Playful Objectives. Remember: every connection via QR or PIN counts toward your Tonight''s Connections drawer if you want to keep talking after the unmasking. Keep it consensual, stay bold, and guard your alibi.",
      "toast": "Raise your coupes to temptation, secrets kept in velvet, and what happens after midnight. When the clock strikes twelve... some masks will never come off. Cheers!",
      "death_announcement": "Lock the French doors! Sebastian Black has collapsed behind the Velvet Curtain—his absinthe coupe laced with bitter nightshade. We have 45 minutes before security arrives. Question everyone, trade Velvet Whispers and Champagne Toasts, and unlock forensic clues before voting.",
      "voting": "Midnight is over! Open the Official Police Report on your phone and submit your vote for the killer, their true motive, Best Actor, and Best Dressed.",
      "reveal": "Remove your masks, darlings. Sebastian was not killed for his villa or a jewel—he threatened to read aloud his blackmail vault at midnight. Lady Seraphina slipped nightshade into his coupe to silence the auction forever!",
      "awards": "Time to honor our sharpest Super Sleuth, boldest Best Actor, Best Dressed, and check your Connections drawer to say hello after the game!"
    }'::jsonb,
    '[
      {"title":"Velvet Toast","prompt":"Clink glasses with two guests wearing masks or cocktail attire and snap a playful toast photo.","type":"photo"},
      {"title":"After-Hours Spark","prompt":"Meet a VIP guest you haven''t chatted with yet tonight and connect via QR or PIN.","type":"nfc_tap"},
      {"title":"Bold Alibi","prompt":"Ask 2 guests what their wildest fake masquerade alias would be.","type":"peer_confirm"},
      {"title":"Backstage Scout","prompt":"Connect via QR or PIN with someone guarding the bar or VIP lounge.","type":"nfc_tap"},
      {"title":"Mascara Check","prompt":"Snap a glamorous mirror or cocktail photo with another guest.","type":"photo"},
      {"title":"House Rules","prompt":"Learn someone''s favorite celebratory cocktail order for after midnight.","type":"honor"}
    ]'::jsonb,
    true,
    true
  )
  on conflict (slug) do nothing;

  select id into v_pack_id from public.mystery_packs where slug = 'midnight-masquerade';

  insert into public.mystery_characters (
    pack_id, sort_order, role_tier, name, archetype, backstory, personality, wardrobe, prop_name,
    power_name, power_code, power_description, power_max_uses, power_min_phase,
    social_objectives, secret, starting_clue, is_killer, confession_script
  ) values
  -- 1. Lady Seraphina (Core #1 - THE KILLER)
  (
    v_pack_id, 1, 'core', 'Lady Seraphina', 'The Ice Muse',
    'Glamorous and untouchable, you co-founded the Villa''s first invitation list with Sebastian years ago—until he threatened to reveal your private letters at tonight''s auction.',
    'Cool, magnetic, and always one step ahead.',
    'Black silk, lace masquerade mask, bold heels.',
    'Black Lace Mask',
    'Mask Off', 'mask_off',
    'Toggle your mask ON (refuse questions with poised silence) or OFF (trade open, unfiltered confessions with trusted guests).',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Scent of Danger","prompt":"Ask 2 guests what perfume, cologne, or cocktail vibe defines tonight.","type":"peer_confirm"},
      {"index":1,"title":"Secret Handshake","prompt":"Connect via QR or PIN with someone you trust enough to stand behind the velvet rope.","type":"nfc_tap"},
      {"index":2,"title":"Masked Gaze","prompt":"Snap a dramatic mystery selfie hiding half your face behind a prop or glass.","type":"photo"}
    ]'::jsonb,
    'YOU ARE THE KILLER. Sebastian was about to unlock the Midnight Vault and expose your past. You slipped bitter nightshade into his absinthe coupe when the chandeliers dimmed.',
    'You saw Lord Julian Vance arguing softly with Sebastian near the Conservatory bar.',
    true,
    'You really thought I would let him auction off my life to a room full of strangers? Look at yourselves—every mask in this room has something to hide. I simply kept ours safe.'
  ),
  -- 2. Lord Julian Vance (Core #2)
  (
    v_pack_id, 2, 'core', 'Lord Julian Vance', 'The Velvet Collector',
    'You fund half the art inside the villa and know every whisper circulating the lounge.',
    'Charming, observant, and dangerously discreet.',
    'Tailored velvet jacket and gold pin.',
    'Monogrammed Pocket Square',
    'Velvet Whisper', 'velvet_whisper',
    'Lean in close and scan/tap a guest to trade a private whispered alibi and uncover their starting clue.',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Velvet Introduction","prompt":"Introduce two guests who haven''t mingled yet tonight.","type":"peer_confirm"},
      {"index":1,"title":"Backroom Deal","prompt":"Connect via QR or PIN with a guest holding a cocktail.","type":"nfc_tap"},
      {"index":2,"title":"VIP Pose","prompt":"Snap a stylish pose with another suspect showing off tonight''s best detail.","type":"photo"}
    ]'::jsonb,
    'You owed Sebastian fifty grand from a private Baccarat table, and asked for two more weeks.',
    'You saw Lady Seraphina carrying a slim silver vial toward the Conservatory.',
    false, null
  ),
  -- 3. Countess Margot (Core #3)
  (
    v_pack_id, 3, 'core', 'Countess Margot', 'The Champagne Heiress',
    'You bring the vintage Dom Perignon and command attention the moment you enter any room.',
    'Daring, witty, and thrives on eye contact.',
    'Gold or champagne cocktail dress with feathered mask.',
    'Champagne Flute',
    'Champagne Toast', 'champagne_toast',
    'Clink glasses via QR or PIN—your target must name the single guest in the room they trust LEAST.',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Sparkling Chemistry","prompt":"Find someone who shares your favorite weekend getaway vibe and connect via QR or PIN.","type":"nfc_tap"},
      {"index":1,"title":"Raise a Glass","prompt":"Snap a celebratory clinking glasses photo with two other guests.","type":"photo"},
      {"index":2,"title":"Trust Check","prompt":"Ask two different players who gives off the best poker face tonight.","type":"peer_confirm"}
    ]'::jsonb,
    'You were slipping your own invitation list into Sebastian''s coat so your weekend party steals his crowd.',
    'The absinthe bottle behind the Conservatory curtain had a smudge of dark satin lint beside it.',
    false, null
  ),
  -- 4. Sloane Sterling (Core #4)
  (
    v_pack_id, 4, 'core', 'Sloane Sterling', 'The Paparazzi Phantom',
    'You capture candid moments at every underground masquerade and know where every hallway leads.',
    'Restless, daring, and obsessed with scoops.',
    'Sleek monochrome noir outfit with dark mask.',
    'Vintage Flash Prop',
    'Midnight Flash', 'midnight_flash',
    'Freeze the ballroom for 5 seconds with a Breaking News Alert and optionally inspect a suspect''s clue count.',
    2, 'act2_investigation',
    '[
      {"index":0,"title":"Candid Frame","prompt":"Snap a candid laugh or pose of two guests chatting across the room.","type":"photo"},
      {"index":1,"title":"Doorway Alibi","prompt":"Connect via QR or PIN with someone standing near the room entrance.","type":"nfc_tap"},
      {"index":2,"title":"Whisper Hunt","prompt":"Spot two guests whispering and ask what theory they are cooking up.","type":"peer_confirm"}
    ]'::jsonb,
    'You hid a disposable film camera inside the plant pot to snap who went into the Vault.',
    'Lady Seraphina checked her watch twice three minutes before the lights dimmed.',
    false, null
  ),
  -- 5. Raven Beaumont (Core #5)
  (
    v_pack_id, 5, 'core', 'Raven Beaumont', 'The Secret Keeper',
    'Every VIP trusts you with their real name—for the right favor in return.',
    'Sultry, calculating, and hard to rattle.',
    'Deep emerald, burgundy, or satin black.',
    'Wax-Sealed Envelope',
    'The Bribe', 'the_bribe',
    'Slip an envelope via QR or PIN during Act 2 to uncover another player''s private secret snippet.',
    4, 'act2_investigation',
    '[
      {"index":0,"title":"Door Fee","prompt":"Connect via QR or PIN with two guests before Midnight Toast.","type":"nfc_tap"},
      {"index":1,"title":"True Confession","prompt":"Trade one fun real-life bucket-list travel destination with another guest.","type":"peer_confirm"},
      {"index":2,"title":"Envelope Shot","prompt":"Snap a quick photo looking mysterious with your best poker face.","type":"photo"}
    ]'::jsonb,
    'You locked the Vault backup key inside your clutch so nobody could blame you.',
    'Nightshade leaves a faint bitter-almond scent—check who rinsed their hands right after the blackout.',
    false, null
  ),
  -- 6. Dante Reyes (Core #6)
  (
    v_pack_id, 6, 'core', 'Dante Reyes', 'The High Roller',
    'You pour smoky mezcal, take big risks, and love putting suspects on the spot.',
    'Bold, playful, and fearless.',
    'Open-collar dark shirt or blazer with silver rings.',
    'Silver Pocket Flask',
    'Truth Serum', 'truth_serum',
    'Offer a guest a drink via QR or PIN—they must accept (answer your next question honestly) or refuse (flagged Uptight).',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Bold Taste","prompt":"Ask 2 guests for their boldest late-night cocktail or mocktail order.","type":"peer_confirm"},
      {"index":1,"title":"High Stakes","prompt":"Connect via QR or PIN with someone willing to make a daring prediction right now.","type":"nfc_tap"},
      {"index":2,"title":"Cheers Frame","prompt":"Take a quick toast photo with a partner-in-crime tonight.","type":"photo"}
    ]'::jsonb,
    'You bet Countess Margot that Sebastian''s auction would end early tonight.',
    'Someone swapped the garnish tweezers near the bar just before the toast.',
    false, null
  ),
  -- 7. Bianca DeLuxe (Optional #7)
  (
    v_pack_id, 7, 'optional', 'Bianca DeLuxe', 'The Siren',
    'Headliner vocalist of the underground club scene who notices every flirtatious glance.',
    'Charismatic, playful, and captivating.',
    'Silk wrap dress or sparkling evening wear.',
    'Velvet Fan',
    'The Charm', 'the_charm',
    'Charm a guest via QR or PIN—they must pay you a genuine compliment before deflecting any question.',
    3, 'act1_mingle',
    '[
      {"index":0,"title":"Compliment Circle","prompt":"Give two strangers genuine compliments about their masquerade style.","type":"peer_confirm"},
      {"index":1,"title":"Front Row","prompt":"Connect via QR or PIN with someone wearing velvet or lace.","type":"nfc_tap"},
      {"index":2,"title":"Encore","prompt":"Snap a glamorous selfie with your favorite outfit partner.","type":"photo"}
    ]'::jsonb,
    'Sebastian promised you top billing next Friday, then gave the slot to a newcomer.',
    'A black lace glove thread snagged on the brass latch behind the Conservatory curtain.',
    false, null
  ),
  -- 8. Atticus Gold (Optional #8)
  (
    v_pack_id, 8, 'optional', 'Atticus Gold', 'The Broker',
    'You broker private villa weekends and always make guests sign on the dotted line.',
    'Smooth, persuasive, and transactional.',
    'Crisp suit with pocket watch or cufflinks.',
    'Gold Fountain Pen',
    'The Contract', 'the_contract',
    'Collect 3 signatures via QR or PIN from fellow guests to unlock a private forensic clue.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Deal Maker","prompt":"Connect via QR or PIN with 2 different guests to lock down alliances.","type":"nfc_tap"},
      {"index":1,"title":"Asset Check","prompt":"Ask someone what city hosts their dream weekend villa escape.","type":"peer_confirm"},
      {"index":2,"title":"Signature Look","prompt":"Snap a photo with two guests striking a deal handshake.","type":"photo"}
    ]'::jsonb,
    'You drafted a buyout offer for the villa without telling Sebastian.',
    'Sebastian''s ledger was already missing its top page before midnight.',
    false, null
  ),
  -- 9. Monroe Velvet (Optional #9)
  (
    v_pack_id, 9, 'optional', 'Monroe Velvet', 'The Matchmaker',
    'You know who is sneaking off to whisper in corners—and love calling them out.',
    'Observant, witty, and unapologetically curious.',
    'Burgundy blazer or bold lipstick.',
    'Opera Glasses',
    'The Spotlight', 'the_spotlight',
    'Spot two people whispering? Tag one via QR or PIN to fire a public Spotlight alert across the room.',
    3, 'act2_investigation',
    '[
      {"index":0,"title":"Chemistry Read","prompt":"Point out two guests who share top detective energy tonight.","type":"peer_confirm"},
      {"index":1,"title":"Corner Patrol","prompt":"Connect via QR or PIN with someone standing near a corner table.","type":"nfc_tap"},
      {"index":2,"title":"Dramatic Duo","prompt":"Snap a photo with another guest giving a dramatic spy glance.","type":"photo"}
    ]'::jsonb,
    'You matched two rivals earlier this week just to watch sparks fly tonight.',
    'Lady Seraphina refused to touch any absinthe coupe all evening.',
    false, null
  ),
  -- 10. Caspian Fox (Optional #10)
  (
    v_pack_id, 10, 'optional', 'Caspian Fox', 'The Mixologist',
    'You guard the top-shelf spirits and know every drop poured tonight.',
    'Detail-obsessed, suave, and quiet until asked.',
    'Vest, rolled sleeves, or sleek monochrome.',
    'Tasting Notebook',
    'Lab Notes', 'lab_notes',
    'Log what 4 guests are drinking tonight to unlock a Public Forensic Clue for the room.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Cocktail Census","prompt":"Ask 3 guests what drink or mocktail keeps them sharpest tonight.","type":"peer_confirm"},
      {"index":1,"title":"Bar Neighbor","prompt":"Connect via QR or PIN with someone who refreshed their glass recently.","type":"nfc_tap"},
      {"index":2,"title":"Pour Check","prompt":"Snap a quick photo of a colorful drink or bar setup.","type":"photo"}
    ]'::jsonb,
    'You noticed a missing miniature vial from the botanical bitters shelf at 11:45 PM.',
    'Only someone with backstage access knew which coupe belonged strictly to Sebastian.',
    false, null
  ),
  -- 11. Vesper Quinn (Optional #11)
  (
    v_pack_id, 11, 'optional', 'Vesper Quinn', 'The Illusionist',
    'You play cards by candlelight and let luck decide who keeps your secrets.',
    'Playful, enigmatic, and thrives on tension.',
    'Dark shawl, metallic jewelry, or evening gloves.',
    'Marked Playing Card',
    'The Gamble', 'the_gamble',
    'Draw a random card before answering any accusation: RED = Tell the Truth, BLACK = Tell a Lie.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Poker Face","prompt":"Challenge a guest to a 5-second staring contest without blinking.","type":"honor"},
      {"index":1,"title":"Lucky Number","prompt":"Connect via QR or PIN with someone born in a different season than yours.","type":"nfc_tap"},
      {"index":2,"title":"Card Trick","prompt":"Snap a photo holding up any random prop as if revealing a trump card.","type":"photo"}
    ]'::jsonb,
    'You slipped an unmarked tarot card into Sebastian''s pocket as a cheeky warning.',
    'A perfume atomizer smelling faintly of nightshade rested behind a velvet drape.',
    false, null
  ),
  -- 12. Sterling Reed (Optional #12)
  (
    v_pack_id, 12, 'optional', 'Sterling Reed', 'The Night Owl',
    'You know every shortcut inside the villa and never turn down a midnight dare.',
    'Easygoing, charming, and always slightly suspicious.',
    'Midnight blue suit or sleek black silk.',
    'Silver Coin',
    'Fate Coin', 'fate_coin',
    'Flip your Fate Coin before vouching for anyone: HEADS = back them up, TAILS = throw them under the bus.',
    null, 'act1_mingle',
    '[
      {"index":0,"title":"Night Shift","prompt":"Connect via QR or PIN with a guest who is a genuine night owl.","type":"nfc_tap"},
      {"index":1,"title":"Late Dare","prompt":"Ask two players what the boldest party game they have ever played is.","type":"peer_confirm"},
      {"index":2,"title":"Midnight Proof","prompt":"Snap a quick photo with someone showing off their masquerade accessory.","type":"photo"}
    ]'::jsonb,
    'You unlocked the Conservatory terrace doors so guests could get fresh air before midnight.',
    'Someone burned a folded slip of parchment in the terrace ashtray just after 11:55 PM.',
    false, null
  )
  on conflict (pack_id, sort_order) do nothing;

  insert into public.mystery_hard_clues (pack_id, clue_number, clue_text) values
  (v_pack_id, 1, 'LAB REPORT: Residue inside Sebastian''s vintage absinthe coupe contained concentrated belladonna nightshade—tasteless under anise.'),
  (v_pack_id, 2, 'CONSERVATORY LATCH: A snagged black silk thread—matching Lady Seraphina''s mask ribbons—was caught on the brass door hook.'),
  (v_pack_id, 3, 'ASH TRAY BURN FRAGMENT: Charred parchment edges read "AUCTION CANCELLED—PRIVATE LEDGERS RECLAIMED."'),
  (v_pack_id, 4, 'COAT CHECK LOG: Only two co-founders held master keys to the Midnight Vault: Sebastian Black and Lady Seraphina.'),
  (v_pack_id, 5, 'BAR BOTANICAL SHELF: The locked apothecary drawer was opened cleanly without forcing the lock, ruling out an outsider.'),
  (v_pack_id, 6, 'SINK DRAIN SWAB: Traces of silver polish and bitter-almond oil washed down the VIP powder room sink at 11:52 PM.'),
  (v_pack_id, 7, 'ABSINTHE GARNISH: No sugar cube was placed on Sebastian''s spoon—someone poured directly from a slim silver vial.'),
  (v_pack_id, 8, 'WITNESS TIMELINE: Lord Julian Vance argued about money at 11:30 PM, well before the fatal pour at 11:50 PM.'),
  (v_pack_id, 9, 'COUNTESS MARGOT''S CLUTCH: Contained only rival party invitations—not toxins or keys.'),
  (v_pack_id, 10, 'MIDNIGHT CHIME: Two minutes before the blackout, Lady Seraphina stepped behind the Velvet Curtain alone carrying two coupes.'),
  (v_pack_id, 11, 'CELLAR KEYCHAIN: Sebastian''s vault key is missing from his pocket, leaving the blackmail files locked away.'),
  (v_pack_id, 12, 'HANDWRITING MATCH: A note in Sebastian''s pocket warns "If you bid tonight, I talk"—initialed with a cold S.')
  on conflict (pack_id, clue_number) do nothing;
end $$;
