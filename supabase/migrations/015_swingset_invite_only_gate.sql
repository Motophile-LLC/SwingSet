-- SwingSet Migration 015: Invitation-Only SwingSet Gate, Host Email Invitations & Strict Lifestyle Isolation

-- ==========================================
-- 1. AUDIT COLUMNS & INVITE-ONLY TRIGGER ON PROFILES
-- ==========================================
alter table public.profiles
  add column if not exists swingset_invited_event_id uuid references public.events(id) on delete set null,
  add column if not exists swingset_invited_via text;

alter table public.profiles
  drop constraint if exists profiles_swingset_invited_via_check;

alter table public.profiles
  add constraint profiles_swingset_invited_via_check
  check (swingset_invited_via is null or swingset_invited_via in ('invite_code', 'email_invite', 'legacy'));

create index if not exists idx_profiles_swingset_invited_event_id
  on public.profiles (swingset_invited_event_id);

update public.profiles
set swingset_invited_via = 'legacy'
where swingset_opted_in = true
  and swingset_invited_via is null;

create or replace function public.enforce_swingset_invite_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('role', true) in ('authenticated', 'anon')
     and current_setting('app.allow_swingset_unlock', true) is distinct from 'true' then
    if tg_op = 'INSERT' then
      if new.swingset_opted_in is true
         or new.swingset_invited_event_id is not null
         or new.swingset_invited_via is not null then
        raise exception 'SwingSet access is by invitation only.';
      end if;
    elsif tg_op = 'UPDATE' then
      if (new.swingset_opted_in is true and coalesce(old.swingset_opted_in, false) is false)
         or (new.swingset_invited_event_id is distinct from old.swingset_invited_event_id)
         or (new.swingset_invited_via is distinct from old.swingset_invited_via) then
        raise exception 'SwingSet access is by invitation only.';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_enforce_swingset_invite_only on public.profiles;
create trigger trg_enforce_swingset_invite_only
  before insert or update on public.profiles
  for each row
  execute function public.enforce_swingset_invite_only();

-- ==========================================
-- 2. EVENT INVITATIONS TABLE (HOST EMAIL INVITES)
-- ==========================================
create table if not exists public.event_invitations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events(id) on delete cascade,
  invited_email text not null check (invited_email = lower(trim(invited_email)) and invited_email <> ''),
  invited_by uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  accepted_by_user_id uuid references public.profiles(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, invited_email)
);

create index if not exists idx_event_invitations_email_status
  on public.event_invitations (invited_email, status);

create index if not exists idx_event_invitations_event_id
  on public.event_invitations (event_id);

create index if not exists idx_event_invitations_invited_by
  on public.event_invitations (invited_by);

create index if not exists idx_event_invitations_accepted_by
  on public.event_invitations (accepted_by_user_id);

alter table public.event_invitations enable row level security;

revoke all on public.event_invitations from anon;
grant select, insert, update, delete on public.event_invitations to authenticated;

drop policy if exists "Hosts view event invitations" on public.event_invitations;
create policy "Hosts view event invitations"
  on public.event_invitations for select
  to authenticated
  using (public.is_event_host(event_id));

drop policy if exists "Hosts create event invitations" on public.event_invitations;
create policy "Hosts create event invitations"
  on public.event_invitations for insert
  to authenticated
  with check (public.is_event_host(event_id) and invited_by = (select auth.uid()));

drop policy if exists "Hosts update event invitations" on public.event_invitations;
create policy "Hosts update event invitations"
  on public.event_invitations for update
  to authenticated
  using (public.is_event_host(event_id))
  with check (public.is_event_host(event_id));

drop policy if exists "Hosts delete event invitations" on public.event_invitations;
create policy "Hosts delete event invitations"
  on public.event_invitations for delete
  to authenticated
  using (public.is_event_host(event_id));

drop policy if exists "Invitees view own invitations" on public.event_invitations;
create policy "Invitees view own invitations"
  on public.event_invitations for select
  to authenticated
  using (
    status in ('pending', 'accepted')
    and (
      accepted_by_user_id = (select auth.uid())
      or (
        invited_email = (select lower(coalesce(auth.jwt() ->> 'email', '')))
        and invited_email <> ''
      )
    )
  );

-- ==========================================
-- 3. HIDE LIFESTYLE EVENTS FROM NEARBY & RESTRICT CREATION
-- ==========================================
update public.events
set is_public = false
where (is_lifestyle = true or category = 'Lifestyle')
  and is_public = true;

alter table public.events
  drop constraint if exists lifestyle_events_must_be_private;

alter table public.events
  add constraint lifestyle_events_must_be_private
  check (not ((is_lifestyle = true or category = 'Lifestyle') and is_public = true));

drop policy if exists "Public active events visible in Nearby" on public.events;
create policy "Public active events visible in Nearby"
  on public.events for select
  to authenticated
  using (is_public = true and status = 'active' and is_lifestyle = false and category <> 'Lifestyle');

drop policy if exists "Hosts manage own events" on public.events;
drop policy if exists "Hosts view own events" on public.events;
drop policy if exists "Hosts create events" on public.events;
drop policy if exists "Hosts update own events" on public.events;
drop policy if exists "Hosts delete own events" on public.events;

create policy "Hosts view own events"
  on public.events for select
  to authenticated
  using (public.is_event_host(id) or owner_id = (select auth.uid()));

create policy "Hosts create events"
  on public.events for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and (
      (is_lifestyle = false and category <> 'Lifestyle')
      or (
        is_public = false
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid())
            and p.swingset_opted_in = true
        )
      )
    )
  );

create policy "Hosts update own events"
  on public.events for update
  to authenticated
  using (public.is_event_host(id) or owner_id = (select auth.uid()))
  with check (
    (public.is_event_host(id) or owner_id = (select auth.uid()))
    and (
      (is_lifestyle = false and category <> 'Lifestyle')
      or (
        is_public = false
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid())
            and p.swingset_opted_in = true
        )
      )
    )
  );

create policy "Hosts delete own events"
  on public.events for delete
  to authenticated
  using (public.is_event_host(id) or owner_id = (select auth.uid()));

-- ==========================================
-- 4. PREVENT DIRECT EVENT_ATTENDEES BYPASS FOR LIFESTYLE EVENTS
-- ==========================================
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

create or replace function private.can_join_event_as_attendee(p_event_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.events e
      where e.id = p_event_id
        and (
          (e.is_lifestyle = false and e.category <> 'Lifestyle')
          or e.owner_id = (select auth.uid())
          or exists (
            select 1 from public.event_hosts eh
            where eh.event_id = e.id and eh.user_id = (select auth.uid())
          )
          or exists (
            select 1 from public.profiles p
            where p.id = (select auth.uid()) and p.swingset_opted_in = true
          )
        )
    );
$$;

revoke all on function private.can_join_event_as_attendee(uuid) from public, anon;
grant execute on function private.can_join_event_as_attendee(uuid) to authenticated;

drop policy if exists "Attendees manage own check-in row" on public.event_attendees;
create policy "Attendees manage own check-in row"
  on public.event_attendees for all
  to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and (select private.can_join_event_as_attendee(event_id))
  );

-- ==========================================
-- 5. HARDENED INVITE, GATE & CHECK-IN RPCS
-- ==========================================
create or replace function public.lookup_event_by_code(p_code text)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(trim(coalesce(p_code, '')));
  v_email text;
  v_opted_in boolean := false;
  v_event record;
  v_matched_by text;
  v_is_lifestyle boolean;
  v_is_host boolean;
  v_already_checked_in boolean;
  v_email_invited boolean;
  v_has_valid_invite boolean;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_code = '' then
    return null;
  end if;

  select nullif(lower(trim(u.email)), '')
    into v_email
  from auth.users u
  where u.id = v_uid;

  select coalesce(p.swingset_opted_in, false)
    into v_opted_in
  from public.profiles p
  where p.id = v_uid;
  v_opted_in := coalesce(v_opted_in, false);

  select e.*
    into v_event
  from public.events e
  where e.status in ('active', 'scheduled')
    and upper(trim(e.invite_code)) = v_code
  order by (e.status = 'active') desc, e.created_at desc
  limit 1;

  if found then
    v_matched_by := 'invite_code';
  else
    select e.*
      into v_event
    from public.events e
    where e.status in ('active', 'scheduled')
      and trim(e.checkin_pin_6) = v_code
      and (
        (e.is_lifestyle = false and e.category <> 'Lifestyle')
        or v_opted_in = true
        or e.owner_id = v_uid
        or exists (
          select 1 from public.event_hosts eh
          where eh.event_id = e.id and eh.user_id = v_uid
        )
        or exists (
          select 1 from public.event_attendees ea
          where ea.event_id = e.id
            and ea.user_id = v_uid
            and ea.is_removed = false
        )
        or exists (
          select 1 from public.event_invitations ei
          where ei.event_id = e.id
            and ei.status in ('pending', 'accepted')
            and (
              ei.accepted_by_user_id = v_uid
              or (v_email is not null and ei.invited_email = v_email)
            )
        )
      )
    order by (e.status = 'active') desc, e.created_at desc
    limit 1;

    if not found then
      return null;
    end if;
    v_matched_by := 'door_pin';
  end if;

  v_is_lifestyle := (v_event.is_lifestyle or v_event.category = 'Lifestyle');

  v_is_host := (
    v_event.owner_id = v_uid
    or exists (
      select 1 from public.event_hosts eh
      where eh.event_id = v_event.id and eh.user_id = v_uid
    )
  );

  v_already_checked_in := exists (
    select 1 from public.event_attendees ea
    where ea.event_id = v_event.id
      and ea.user_id = v_uid
      and ea.is_checked_in = true
      and ea.is_removed = false
  );

  v_email_invited := exists (
    select 1 from public.event_invitations ei
    where ei.event_id = v_event.id
      and ei.status in ('pending', 'accepted')
      and (
        ei.accepted_by_user_id = v_uid
        or (v_email is not null and ei.invited_email = v_email)
      )
  );

  v_has_valid_invite := (
    v_matched_by = 'invite_code'
    or v_is_host
    or v_already_checked_in
    or v_email_invited
  );

  return jsonb_build_object(
    'event_id', v_event.id,
    'title', v_event.title,
    'description', v_event.description,
    'venue_name', v_event.venue_name,
    'venue_address', v_event.venue_address,
    'dress_code', v_event.dress_code,
    'category', v_event.category,
    'is_lifestyle', v_is_lifestyle,
    'is_public', v_event.is_public,
    'status', v_event.status::text,
    'matched_by', v_matched_by,
    'invite_code', case when v_matched_by = 'invite_code' or v_is_host then v_event.invite_code else null end,
    'is_host', v_is_host,
    'already_checked_in', v_already_checked_in,
    'has_valid_invite', v_has_valid_invite
  );
end;
$$;

revoke all on function public.lookup_event_by_code(text) from public, anon;
grant execute on function public.lookup_event_by_code(text) to authenticated;

create or replace function public.get_my_event_invitations()
returns table (
  invitation_id uuid,
  event_id uuid,
  event_title text,
  event_description text,
  venue_name text,
  dress_code text,
  category text,
  is_lifestyle boolean,
  event_status text,
  invite_status text,
  invited_by_name text,
  created_at timestamptz
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  select nullif(lower(trim(u.email)), '')
    into v_email
  from auth.users u
  where u.id = v_uid;

  return query
  select
    ei.id as invitation_id,
    e.id as event_id,
    e.title as event_title,
    e.description as event_description,
    e.venue_name as venue_name,
    e.dress_code as dress_code,
    e.category as category,
    (e.is_lifestyle or e.category = 'Lifestyle') as is_lifestyle,
    e.status::text as event_status,
    ei.status as invite_status,
    coalesce(nullif(trim(hp.default_display_name), ''), 'Event Host') as invited_by_name,
    ei.created_at as created_at
  from public.event_invitations ei
  join public.events e on e.id = ei.event_id
  left join public.profiles hp on hp.id = ei.invited_by
  where ei.status in ('pending', 'accepted')
    and e.status in ('scheduled', 'active')
    and (
      ei.accepted_by_user_id = v_uid
      or (v_email is not null and ei.invited_email = v_email)
    )
    and e.owner_id <> v_uid
    and not exists (
      select 1 from public.event_hosts eh
      where eh.event_id = e.id and eh.user_id = v_uid
    )
    and not exists (
      select 1 from public.event_attendees ea
      where ea.event_id = e.id
        and ea.user_id = v_uid
        and ea.is_checked_in = true
        and ea.is_removed = false
    )
  order by ei.created_at desc;
end;
$$;

revoke all on function public.get_my_event_invitations() from public, anon;
grant execute on function public.get_my_event_invitations() to authenticated;

create or replace function public.get_event_checkin_info(
  p_event_id uuid,
  p_invite_code text default null
)
returns jsonb
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_event record;
  v_is_lifestyle boolean;
  v_is_host boolean;
  v_is_checked_in boolean;
  v_opted_in boolean := false;
  v_code_matches boolean := false;
  v_email_invited boolean := false;
  v_has_valid_invite boolean := false;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_event_id is null then
    return null;
  end if;

  select e.*
    into v_event
  from public.events e
  where e.id = p_event_id
    and e.status in ('scheduled', 'active');

  if not found then
    return null;
  end if;

  select nullif(lower(trim(u.email)), '')
    into v_email
  from auth.users u
  where u.id = v_uid;

  select coalesce(p.swingset_opted_in, false)
    into v_opted_in
  from public.profiles p
  where p.id = v_uid;
  v_opted_in := coalesce(v_opted_in, false);

  v_is_lifestyle := (v_event.is_lifestyle or v_event.category = 'Lifestyle');

  v_is_host := (
    v_event.owner_id = v_uid
    or exists (
      select 1 from public.event_hosts eh
      where eh.event_id = v_event.id and eh.user_id = v_uid
    )
  );

  v_is_checked_in := exists (
    select 1 from public.event_attendees ea
    where ea.event_id = v_event.id
      and ea.user_id = v_uid
      and ea.is_checked_in = true
      and ea.is_removed = false
  );

  v_code_matches := (
    p_invite_code is not null
    and upper(trim(p_invite_code)) <> ''
    and upper(trim(p_invite_code)) = upper(trim(v_event.invite_code))
  );

  v_email_invited := exists (
    select 1 from public.event_invitations ei
    where ei.event_id = v_event.id
      and ei.status in ('pending', 'accepted')
      and (
        ei.accepted_by_user_id = v_uid
        or (v_email is not null and ei.invited_email = v_email)
      )
  );

  v_has_valid_invite := (
    v_is_host
    or v_is_checked_in
    or v_code_matches
    or v_email_invited
  );

  if not ((v_event.is_public = true and not v_is_lifestyle) or v_has_valid_invite) then
    return null;
  end if;

  return jsonb_build_object(
    'event_id', v_event.id,
    'title', v_event.title,
    'description', v_event.description,
    'venue_name', v_event.venue_name,
    'dress_code', v_event.dress_code,
    'category', v_event.category,
    'is_lifestyle', v_is_lifestyle,
    'is_public', v_event.is_public,
    'status', v_event.status::text,
    'is_host', v_is_host,
    'is_checked_in', v_is_checked_in,
    'has_valid_invite', v_has_valid_invite,
    'swingset_opted_in', v_opted_in,
    'requires_swingset_gate', (v_is_lifestyle and not v_is_host and not v_opted_in)
  );
end;
$$;

revoke all on function public.get_event_checkin_info(uuid, text) from public, anon;
grant execute on function public.get_event_checkin_info(uuid, text) to authenticated;

create or replace function public.accept_swingset_gate(
  p_event_id uuid,
  p_invite_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_fallback_name text;
  v_event record;
  v_is_lifestyle boolean;
  v_code_matches boolean := false;
  v_email_invited boolean := false;
  v_already_opted_in boolean := false;
  v_via text;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if p_event_id is null then
    raise exception 'A valid Lifestyle event invitation is required to enter SwingSet.';
  end if;

  select e.*
    into v_event
  from public.events e
  where e.id = p_event_id
    and e.status in ('scheduled', 'active');

  if not found then
    raise exception 'A valid Lifestyle event invitation is required to enter SwingSet.';
  end if;

  v_is_lifestyle := (v_event.is_lifestyle or v_event.category = 'Lifestyle');
  if not v_is_lifestyle then
    raise exception 'A valid Lifestyle event invitation is required to enter SwingSet.';
  end if;

  select
    nullif(lower(trim(u.email)), ''),
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''),
      nullif(trim(u.raw_user_meta_data ->> 'name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Guest'
    )
    into v_email, v_fallback_name
  from auth.users u
  where u.id = v_uid;

  select coalesce(p.swingset_opted_in, false)
    into v_already_opted_in
  from public.profiles p
  where p.id = v_uid;
  v_already_opted_in := coalesce(v_already_opted_in, false);

  v_code_matches := (
    p_invite_code is not null
    and upper(trim(p_invite_code)) <> ''
    and upper(trim(p_invite_code)) = upper(trim(v_event.invite_code))
  );

  v_email_invited := exists (
    select 1 from public.event_invitations ei
    where ei.event_id = v_event.id
      and ei.status in ('pending', 'accepted')
      and (
        ei.accepted_by_user_id = v_uid
        or (v_email is not null and ei.invited_email = v_email)
      )
  );

  if not (v_code_matches or v_email_invited or v_already_opted_in) then
    raise exception 'A valid Lifestyle event invitation is required to enter SwingSet.';
  end if;

  v_via := case
    when v_email_invited then 'email_invite'
    when v_code_matches then 'invite_code'
    else 'legacy'
  end;

  perform set_config('app.allow_swingset_unlock', 'true', true);

  insert into public.profiles (
    id,
    default_display_name,
    contact_email,
    swingset_opted_in,
    swingset_accepted_at,
    swingset_invited_event_id,
    swingset_invited_via
  )
  values (
    v_uid,
    coalesce(v_fallback_name, 'Guest'),
    v_email,
    true,
    now(),
    v_event.id,
    v_via
  )
  on conflict (id) do update
    set swingset_opted_in = true,
        swingset_accepted_at = coalesce(public.profiles.swingset_accepted_at, now()),
        swingset_invited_event_id = coalesce(public.profiles.swingset_invited_event_id, v_event.id),
        swingset_invited_via = coalesce(public.profiles.swingset_invited_via, v_via),
        updated_at = now();

  if v_email_invited then
    update public.event_invitations
    set status = 'accepted',
        accepted_by_user_id = v_uid,
        accepted_at = coalesce(accepted_at, now())
    where event_id = v_event.id
      and status = 'pending'
      and (
        accepted_by_user_id = v_uid
        or (v_email is not null and invited_email = v_email)
      );
  end if;

  perform set_config('app.allow_swingset_unlock', '', true);

  return jsonb_build_object(
    'unlocked', true,
    'event_id', v_event.id,
    'event_title', v_event.title,
    'invited_via', v_via
  );
end;
$$;

revoke all on function public.accept_swingset_gate(uuid, text) from public, anon;
grant execute on function public.accept_swingset_gate(uuid, text) to authenticated;

create or replace function public.checkin_to_event(
  p_event_id uuid,
  p_door_pin text,
  p_display_name text,
  p_bucket_type text default 'single',
  p_gender text default 'man',
  p_interested_in text[] default array['everyone'],
  p_invite_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_email text;
  v_clean_name text := trim(coalesce(p_display_name, ''));
  v_bucket_text text := coalesce(nullif(trim(p_bucket_type), ''), 'single');
  v_gender_text text := coalesce(nullif(trim(p_gender), ''), 'man');
  v_interested_in text[] := case
    when p_interested_in is null or cardinality(p_interested_in) = 0 then array['everyone']::text[]
    else p_interested_in
  end;
  v_event record;
  v_is_lifestyle boolean;
  v_is_host boolean;
  v_already_attendee boolean;
  v_code_matches boolean := false;
  v_email_invited boolean := false;
  v_opted_in boolean := false;
  v_shared_keys jsonb;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  if v_clean_name = '' then
    raise exception 'Display name is required.';
  end if;

  if v_bucket_text not in ('single', 'couple', 'group') then
    v_bucket_text := 'single';
  end if;

  if v_gender_text not in ('man', 'woman', 'non_binary') then
    v_gender_text := 'man';
  end if;

  select e.*
    into v_event
  from public.events e
  where e.id = p_event_id
    and e.status in ('active', 'scheduled');

  if not found then
    raise exception 'Event not found.';
  end if;

  select nullif(lower(trim(u.email)), '')
    into v_email
  from auth.users u
  where u.id = v_uid;

  select coalesce(p.swingset_opted_in, false)
    into v_opted_in
  from public.profiles p
  where p.id = v_uid;
  v_opted_in := coalesce(v_opted_in, false);

  v_is_lifestyle := (v_event.is_lifestyle or v_event.category = 'Lifestyle');

  v_is_host := (
    v_event.owner_id = v_uid
    or exists (
      select 1 from public.event_hosts eh
      where eh.event_id = v_event.id and eh.user_id = v_uid
    )
  );

  v_already_attendee := exists (
    select 1 from public.event_attendees ea
    where ea.event_id = v_event.id
      and ea.user_id = v_uid
      and ea.is_removed = false
  );

  v_code_matches := (
    p_invite_code is not null
    and upper(trim(p_invite_code)) <> ''
    and upper(trim(p_invite_code)) = upper(trim(v_event.invite_code))
  );

  v_email_invited := exists (
    select 1 from public.event_invitations ei
    where ei.event_id = v_event.id
      and ei.status in ('pending', 'accepted')
      and (
        ei.accepted_by_user_id = v_uid
        or (v_email is not null and ei.invited_email = v_email)
      )
  );

  if not v_event.is_public
     and not (v_is_host or v_already_attendee or v_code_matches or v_email_invited) then
    raise exception 'An invitation is required for this private event.';
  end if;

  if v_is_lifestyle and not v_is_host and not v_opted_in then
    raise exception 'SWINGSET_GATE_REQUIRED';
  end if;

  if trim(v_event.checkin_pin_6) <> trim(coalesce(p_door_pin, '')) then
    raise exception 'Incorrect Door PIN.';
  end if;

  insert into public.profiles (
    id,
    default_display_name,
    contact_email,
    swingset_opted_in
  )
  values (
    v_uid,
    v_clean_name,
    v_email,
    false
  )
  on conflict (id) do nothing;

  v_shared_keys := case
    when v_is_lifestyle then '["phone","instagram","sls","club_account"]'::jsonb
    else '["phone","instagram"]'::jsonb
  end;

  insert into public.event_attendees (
    event_id,
    user_id,
    display_name,
    bucket_type,
    gender,
    interested_in,
    is_checked_in,
    is_removed,
    removed_at,
    removed_by,
    checked_in_at,
    shared_field_keys
  )
  values (
    v_event.id,
    v_uid,
    v_clean_name,
    v_bucket_text::public.attendee_bucket_type,
    v_gender_text::public.gender_type,
    v_interested_in,
    true,
    false,
    null,
    null,
    now(),
    v_shared_keys
  )
  on conflict (event_id, user_id) do update
    set display_name = excluded.display_name,
        bucket_type = excluded.bucket_type,
        gender = excluded.gender,
        interested_in = excluded.interested_in,
        is_checked_in = true,
        is_removed = false,
        removed_at = null,
        removed_by = null,
        checked_in_at = now(),
        shared_field_keys = excluded.shared_field_keys;

  if v_email_invited then
    update public.event_invitations
    set status = 'accepted',
        accepted_by_user_id = v_uid,
        accepted_at = coalesce(accepted_at, now())
    where event_id = v_event.id
      and status = 'pending'
      and (
        accepted_by_user_id = v_uid
        or (v_email is not null and invited_email = v_email)
      );
  end if;

  return jsonb_build_object(
    'success', true,
    'event_id', v_event.id,
    'title', v_event.title,
    'is_lifestyle', v_is_lifestyle
  );
end;
$$;

revoke all on function public.checkin_to_event(uuid, text, text, text, text, text[], text) from public, anon;
grant execute on function public.checkin_to_event(uuid, text, text, text, text, text[], text) to authenticated;
