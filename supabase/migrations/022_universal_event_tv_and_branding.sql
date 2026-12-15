-- Migration: 022_universal_event_tv_and_branding.sql
-- Purpose:
--   1. Add events.tv_config jsonb column for per-event Big Screen TV customization & branding
--   2. Add update_event_tv_config(p_event_id, p_tv_config) host-only SECURITY DEFINER RPC
--   3. Add get_event_tv_state(p_invite_code) zero-login TV companion RPC covering ALL Ludivic games + Unified Event Leaderboard

-- ==========================================
-- 1. ADD TV_CONFIG COLUMN TO EVENTS
-- ==========================================
alter table public.events
  add column if not exists tv_config jsonb not null default '{}'::jsonb;

-- ==========================================
-- 2. HOST RPC: UPDATE_EVENT_TV_CONFIG
-- ==========================================
create or replace function public.update_event_tv_config(
  p_event_id uuid,
  p_tv_config jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_raw jsonb := coalesce(p_tv_config, '{}'::jsonb);
  v_screen_mode text;
  v_theme text;
  v_font text;
  v_logo_url text;
  v_headline text;
  v_subtitle text;
  v_ticker text;
  v_photos jsonb := '[]'::jsonb;
  v_socials jsonb := '[]'::jsonb;
  v_clean jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if not public.is_event_host(p_event_id) then
    raise exception 'Only the event host can customize TV settings.';
  end if;

  v_screen_mode := case
    when (v_raw->>'screen_mode') in ('auto', 'leaderboard', 'welcome', 'photos')
    then v_raw->>'screen_mode'
    else 'auto'
  end;

  v_theme := case
    when (v_raw->>'theme_preset') in ('electric', 'noir_crimson', 'gold_gala', 'emerald_lounge', 'clean_mono')
    then v_raw->>'theme_preset'
    else 'electric'
  end;

  v_font := case
    when (v_raw->>'font_style') in ('modern', 'editorial', 'display', 'mono')
    then v_raw->>'font_style'
    else 'modern'
  end;

  v_logo_url := nullif(trim(coalesce(v_raw->>'logo_url', '')), '');
  if v_logo_url is not null and v_logo_url !~* '^https?://' then
    v_logo_url := null;
  end if;

  v_headline := left(trim(coalesce(v_raw->>'headline', '')), 120);
  v_subtitle := left(trim(coalesce(v_raw->>'subtitle', '')), 200);
  v_ticker := left(trim(coalesce(v_raw->>'ticker_text', '')), 280);

  if jsonb_typeof(v_raw->'sponsor_photos') = 'array' then
    select coalesce(jsonb_agg(item), '[]'::jsonb)
    into v_photos
    from (
      select jsonb_build_object(
        'url', trim(elem->>'url'),
        'caption', left(trim(coalesce(elem->>'caption', '')), 100)
      ) as item
      from jsonb_array_elements(v_raw->'sponsor_photos') as elem
      where jsonb_typeof(elem) = 'object'
        and coalesce(elem->>'url', '') ~* '^https?://'
      limit 6
    ) p;
  end if;

  if jsonb_typeof(v_raw->'social_links') = 'array' then
    select coalesce(jsonb_agg(item), '[]'::jsonb)
    into v_socials
    from (
      select jsonb_build_object(
        'platform', left(trim(coalesce(elem->>'platform', 'website')), 32),
        'label', left(trim(coalesce(elem->>'label', '')), 80),
        'url', case
          when coalesce(elem->>'url', '') ~* '^https?://' then trim(elem->>'url')
          else ''
        end
      ) as item
      from jsonb_array_elements(v_raw->'social_links') as elem
      where jsonb_typeof(elem) = 'object'
        and trim(coalesce(elem->>'label', '')) <> ''
      limit 6
    ) s;
  end if;

  v_clean := jsonb_build_object(
    'screen_mode', v_screen_mode,
    'theme_preset', v_theme,
    'font_style', v_font,
    'logo_url', v_logo_url,
    'headline', v_headline,
    'subtitle', v_subtitle,
    'ticker_text', v_ticker,
    'sponsor_photos', v_photos,
    'social_links', v_socials,
    'show_join_qr', coalesce((v_raw->>'show_join_qr')::boolean, true),
    'show_leaderboard', coalesce((v_raw->>'show_leaderboard')::boolean, true),
    'show_ticker', coalesce((v_raw->>'show_ticker')::boolean, true),
    'show_socials', coalesce((v_raw->>'show_socials')::boolean, true)
  );

  update public.events
  set tv_config = v_clean,
      updated_at = now()
  where id = p_event_id;

  return v_clean;
end;
$$;

revoke all on function public.update_event_tv_config(uuid, jsonb) from public, anon;
grant execute on function public.update_event_tv_config(uuid, jsonb) to authenticated;

-- ==========================================
-- 3. PUBLIC ZERO-LOGIN RPC: GET_EVENT_TV_STATE
-- ==========================================
create or replace function public.get_event_tv_state(p_invite_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_code text := upper(trim(coalesce(p_invite_code, '')));
  v_event public.events%rowtype;
  v_attendees jsonb := '[]'::jsonb;
  v_leaderboard jsonb := '[]'::jsonb;
  v_active_block public.timeline_blocks%rowtype;
  v_total_taps int := 0;
  v_top_connectors jsonb := '[]'::jsonb;
  v_trivia_teams jsonb := '[]'::jsonb;
  v_trivia_solo jsonb := '[]'::jsonb;
  v_photos jsonb := '[]'::jsonb;
  v_cp public.catchphrase_sessions%rowtype;
  v_cp_holder_name text;
  v_cp_json jsonb := null;
  v_tele public.telestrations_sessions%rowtype;
  v_tele_chain public.telestrations_chains%rowtype;
  v_tele_entries jsonb := '[]'::jsonb;
  v_tele_json jsonb := null;
  v_mystery jsonb := null;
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

  -- Checked-in Attendees
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'user_id', ea.user_id,
      'display_name', ea.display_name
    ) order by ea.checked_in_at asc
  ), '[]'::jsonb)
  into v_attendees
  from public.event_attendees ea
  where ea.event_id = v_event.id and ea.is_removed = false;

  -- Unified Event Leaderboard (Trivia + Taps + Photos + Telestrations Awards)
  with attendee_stats as (
    select
      ea.id as attendee_id,
      ea.user_id,
      ea.display_name,
      coalesce((
        select sum(coalesce(ts.points_awarded, 0))::int
        from public.trivia_submissions ts
        where ts.event_id = v_event.id and ts.user_id = ea.user_id
      ), 0) as trivia_points,
      coalesce((
        select count(*)::int
        from public.event_taps et
        where et.event_id = v_event.id
          and (et.attendee_a_id = ea.id or et.attendee_b_id = ea.id)
      ), 0) as taps_count,
      coalesce((
        select count(*)::int
        from public.event_photo_submissions eps
        where eps.event_id = v_event.id
          and eps.user_id = ea.user_id
          and eps.status = 'approved'
      ), 0) as photos_count,
      coalesce((
        select count(*)::int
        from public.telestrations_reactions tr
        join public.telestrations_entries te on te.id = tr.entry_id
        where tr.event_id = v_event.id and te.author_user_id = ea.user_id
      ), 0) as awards_count
    from public.event_attendees ea
    where ea.event_id = v_event.id and ea.is_removed = false
  ),
  scored as (
    select
      user_id,
      display_name,
      trivia_points,
      taps_count,
      photos_count,
      awards_count,
      (trivia_points + (taps_count * 10) + (photos_count * 15) + (awards_count * 20))::int as total_points
    from attendee_stats
    order by total_points desc, taps_count desc, display_name asc
    limit 15
  )
  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
  into v_leaderboard
  from scored s;

  -- Social Mode State
  select count(*)::int into v_total_taps
  from public.event_taps et
  where et.event_id = v_event.id;

  select * into v_active_block
  from public.timeline_blocks tb
  where tb.event_id = v_event.id
    and tb.state::text in ('active', 'paused', 'announced')
  order by tb.started_at desc nulls last, tb.created_at desc
  limit 1;

  select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb)
  into v_top_connectors
  from (
    select
      ea.user_id,
      ea.display_name,
      count(et.id)::int as taps_count
    from public.event_attendees ea
    join public.event_taps et
      on et.event_id = v_event.id
     and (et.attendee_a_id = ea.id or et.attendee_b_id = ea.id)
    where ea.event_id = v_event.id and ea.is_removed = false
    group by ea.user_id, ea.display_name
    order by taps_count desc, ea.display_name asc
    limit 8
  ) c;

  -- Trivia Standings
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', tt.id,
      'name', tt.name,
      'score', tt.score,
      'member_count', (
        select count(*)::int from public.trivia_team_members tm where tm.team_id = tt.id
      )
    ) order by tt.score desc, tt.name asc
  ), '[]'::jsonb)
  into v_trivia_teams
  from public.trivia_teams tt
  where tt.event_id = v_event.id;

  select coalesce(jsonb_agg(to_jsonb(sl)), '[]'::jsonb)
  into v_trivia_solo
  from (
    select
      ts.user_id,
      coalesce(max(ea.display_name), 'Player') as display_name,
      sum(coalesce(ts.points_awarded, 0))::int as score
    from public.trivia_submissions ts
    left join public.event_attendees ea
      on ea.event_id = v_event.id and ea.user_id = ts.user_id
    where ts.event_id = v_event.id
    group by ts.user_id
    order by score desc, display_name asc
    limit 12
  ) sl;

  -- Approved Guest Photo Submissions (newest 24)
  select coalesce(jsonb_agg(to_jsonb(ph)), '[]'::jsonb)
  into v_photos
  from (
    select
      eps.id,
      eps.display_name,
      eps.story_id,
      eps.slot_index,
      eps.slot_prompt,
      eps.story_caption,
      eps.image_data_url,
      eps.created_at
    from public.event_photo_submissions eps
    where eps.event_id = v_event.id and eps.status = 'approved'
    order by eps.created_at desc
    limit 24
  ) ph;

  -- Catchphrase Session (Safe: never exposes secret current_word_id/word)
  select * into v_cp
  from public.catchphrase_sessions cs
  where cs.event_id = v_event.id
  order by cs.updated_at desc, cs.created_at desc
  limit 1;

  if v_cp.id is not null then
    if v_cp.active_holder_user_id is not null then
      select coalesce(
        (
          select r->>'display_name'
          from jsonb_array_elements(coalesce(v_cp.roster, '[]'::jsonb)) r
          where (r->>'user_id')::uuid = v_cp.active_holder_user_id
          limit 1
        ),
        (
          select ea.display_name
          from public.event_attendees ea
          where ea.event_id = v_event.id and ea.user_id = v_cp.active_holder_user_id
          limit 1
        ),
        'Player'
      ) into v_cp_holder_name;
    end if;

    v_cp_json := jsonb_build_object(
      'id', v_cp.id,
      'status', v_cp.status,
      'deck_name', v_cp.deck_name,
      'points_to_win', v_cp.points_to_win,
      'team_a_score', v_cp.team_a_score,
      'team_b_score', v_cp.team_b_score,
      'round_number', v_cp.round_number,
      'words_cleared_this_round', v_cp.words_cleared_this_round,
      'active_holder_name', v_cp_holder_name
    );
  end if;

  -- Telestrations Session + Reveal Chain (when revealing/completed)
  select * into v_tele
  from public.telestrations_sessions ts
  where ts.event_id = v_event.id
  order by ts.updated_at desc, ts.created_at desc
  limit 1;

  if v_tele.id is not null then
    if v_tele.status in ('revealing', 'completed') then
      select * into v_tele_chain
      from public.telestrations_chains tc
      where tc.session_id = v_tele.id
        and tc.chain_index = coalesce(v_tele.reveal_chain_index, 0)
      limit 1;

      if v_tele_chain.id is not null then
        select coalesce(jsonb_agg(
          jsonb_build_object(
            'step_number', te.step_number,
            'entry_type', te.entry_type,
            'author_name', coalesce(ea.display_name, 'Player'),
            'drawing_data', te.drawing_data,
            'guess_text', te.guess_text
          ) order by te.step_number asc
        ), '[]'::jsonb)
        into v_tele_entries
        from public.telestrations_entries te
        left join public.event_attendees ea
          on ea.event_id = v_event.id and ea.user_id = te.author_user_id
        where te.chain_id = v_tele_chain.id
          and (
            v_tele.status = 'completed'
            or te.step_number <= coalesce(v_tele.reveal_step_index, 0)
          );
      end if;
    end if;

    v_tele_json := jsonb_build_object(
      'id', v_tele.id,
      'status', v_tele.status,
      'deck_name', v_tele.deck_name,
      'current_step', v_tele.current_step,
      'total_steps', v_tele.total_steps,
      'step_type', v_tele.step_type,
      'step_deadline', v_tele.step_deadline,
      'reveal_chain_index', v_tele.reveal_chain_index,
      'reveal_step_index', v_tele.reveal_step_index,
      'reveal_chain', case
        when v_tele_chain.id is not null then jsonb_build_object(
          'seed_prompt', v_tele_chain.seed_prompt,
          'entries', v_tele_entries
        )
        else null
      end
    );
  end if;

  -- Murder Mystery TV State (delegated safely)
  v_mystery := public.get_mystery_tv_state(v_clean_code);

  return jsonb_build_object(
    'event', jsonb_build_object(
      'id', v_event.id,
      'title', v_event.title,
      'invite_code', v_event.invite_code,
      'category', v_event.category,
      'venue_name', v_event.venue_name,
      'is_lifestyle', v_event.is_lifestyle,
      'active_mode', v_event.active_mode,
      'tv_config', coalesce(v_event.tv_config, '{}'::jsonb)
    ),
    'attendees', v_attendees,
    'leaderboard', v_leaderboard,
    'social', jsonb_build_object(
      'total_taps', v_total_taps,
      'active_block', case
        when v_active_block.id is not null then jsonb_build_object(
          'id', v_active_block.id,
          'title', v_active_block.title,
          'state', v_active_block.state,
          'type', v_active_block.type,
          'started_at', v_active_block.started_at,
          'duration_minutes', v_active_block.duration_minutes,
          'config', coalesce(v_active_block.config, '{}'::jsonb)
        )
        else null
      end,
      'top_connectors', v_top_connectors
    ),
    'trivia', jsonb_build_object(
      'teams', v_trivia_teams,
      'solo_leaders', v_trivia_solo
    ),
    'photos', v_photos,
    'party', jsonb_build_object(
      'catchphrase', v_cp_json,
      'telestrations', v_tele_json
    ),
    'murder_mystery', v_mystery
  );
end;
$$;

revoke all on function public.get_event_tv_state(text) from public;
grant execute on function public.get_event_tv_state(text) to anon, authenticated;
