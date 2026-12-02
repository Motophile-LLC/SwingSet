-- Ludivic Migration 018: Beta Security Hardening, Attendee Tap Codes & Photo Storage Bucket

-- ==========================================
-- 1. PROTECT PRIVILEGED PROFILE BILLING & GATE COLUMNS
-- ==========================================
create or replace function public.guard_profile_privileged_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Block direct client updates from PostgREST roles while allowing service_role and SECURITY DEFINER RPCs
  if current_user in ('anon', 'authenticated') then
    new.subscription_tier := old.subscription_tier;
    new.subscription_status := old.subscription_status;
    new.subscription_expires_at := old.subscription_expires_at;
    new.can_host_events := old.can_host_events;
    new.swingset_opted_in := old.swingset_opted_in;
    new.swingset_accepted_at := old.swingset_accepted_at;
    new.swingset_invited_event_id := old.swingset_invited_event_id;
  end if;
  return new;
end;
$$;

do $$
begin
  if not exists (
    select 1
    from pg_trigger
    where tgname = 'trg_guard_profile_privileged_columns'
      and tgrelid = 'public.profiles'::regclass
  ) then
    create trigger trg_guard_profile_privileged_columns
      before update on public.profiles
      for each row
      execute function public.guard_profile_privileged_columns();
  end if;
end $$;

-- ==========================================
-- 2. ADD short_code_3 TO event_attendees + BACKFILL
-- ==========================================
alter table public.event_attendees
  add column if not exists short_code_3 text;

update public.event_attendees
   set short_code_3 = upper(substr(md5(id::text || event_id::text), 1, 3))
 where short_code_3 is null
    or trim(short_code_3) = '';

create index if not exists idx_event_attendees_event_short_code
  on public.event_attendees (event_id, short_code_3);

-- ==========================================
-- 3. HARDEN checkin_to_event (PREVENT KICK BYPASS + ASSIGN short_code_3)
-- ==========================================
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
  v_short_code text;
  v_candidate text;
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  i int;
  j int;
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

  -- Prevent guests removed by the host from bypassing removal via re-check-in
  if exists (
    select 1
    from public.event_attendees ea
    where ea.event_id = v_event.id
      and ea.user_id = v_uid
      and ea.is_removed = true
  ) then
    raise exception 'You have been removed from this event by the host.';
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

  select ea.short_code_3
    into v_short_code
  from public.event_attendees ea
  where ea.event_id = v_event.id
    and ea.user_id = v_uid;

  if v_short_code is null or trim(v_short_code) = '' then
    for i in 1..40 loop
      v_candidate := '';
      for j in 1..3 loop
        v_candidate := v_candidate || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::int, 1);
      end loop;
      if not exists (
        select 1 from public.event_attendees ea
        where ea.event_id = v_event.id and ea.short_code_3 = v_candidate
      ) then
        v_short_code := v_candidate;
        exit;
      end if;
    end loop;
    if v_short_code is null then
      v_short_code := upper(substr(md5(v_uid::text || v_event.id::text || clock_timestamp()::text), 1, 3));
    end if;
  end if;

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
    shared_field_keys,
    short_code_3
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
    v_shared_keys,
    v_short_code
  )
  on conflict (event_id, user_id) do update
    set display_name = excluded.display_name,
        bucket_type = excluded.bucket_type,
        gender = excluded.gender,
        interested_in = excluded.interested_in,
        is_checked_in = true,
        checked_in_at = now(),
        shared_field_keys = excluded.shared_field_keys,
        short_code_3 = coalesce(public.event_attendees.short_code_3, excluded.short_code_3);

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
    'is_lifestyle', v_is_lifestyle,
    'short_code_3', v_short_code
  );
end;
$$;

revoke all on function public.checkin_to_event(uuid, text, text, text, text, text[], text) from public, anon;
grant execute on function public.checkin_to_event(uuid, text, text, text, text, text[], text) to authenticated;

-- ==========================================
-- 4. EVENT PHOTOS STORAGE BUCKET & REALTIME
-- ==========================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'event-photos',
  'event-photos',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read access for event-photos'
  ) then
    create policy "Public read access for event-photos"
      on storage.objects for select
      to authenticated, anon
      using (bucket_id = 'event-photos');
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Authenticated upload own event-photos'
  ) then
    create policy "Authenticated upload own event-photos"
      on storage.objects for insert
      to authenticated
      with check (
        bucket_id = 'event-photos'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Authenticated update own event-photos'
  ) then
    create policy "Authenticated update own event-photos"
      on storage.objects for update
      to authenticated
      using (
        bucket_id = 'event-photos'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      )
      with check (
        bucket_id = 'event-photos'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      );
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Authenticated delete own event-photos'
  ) then
    create policy "Authenticated delete own event-photos"
      on storage.objects for delete
      to authenticated
      using (
        bucket_id = 'event-photos'
        and (storage.foldername(name))[2] = (select auth.uid())::text
      );
  end if;
end $$;

do $$
begin
  begin
    alter publication supabase_realtime add table public.event_photo_submissions;
  exception when duplicate_object then null;
  end;
end $$;
