-- SwingSet Migration 014: Harden SECURITY DEFINER Functions, search_path, & Trivia History RLS

create or replace function public.import_trivia_pack(
  p_pack_month text,
  p_set_code text default 'monthly',
  p_questions jsonb default '[]'::jsonb
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  inserted_count int := 0;
begin
  with rows_to_insert as (
    select
      coalesce(nullif(trim(p_set_code), ''), 'monthly') as set_code,
      'active'::text as status,
      q->>'genre' as genre,
      q->>'question' as question,
      q->'options' as options,
      (q->>'correctIndex')::int as correct_index,
      coalesce((q->>'points')::int, 100) as points,
      false as is_custom,
      p_pack_month as pack_month
    from jsonb_array_elements(p_questions) as q
    where jsonb_typeof(q->'options') = 'array'
      and jsonb_array_length(q->'options') = 4
      and (q->>'correctIndex')::int between 0 and 3
  )
  insert into public.trivia_questions (
    set_code, status, genre, question, options, correct_index, points, is_custom, pack_month
  )
  select
    set_code, status, genre, question, options, correct_index, points, is_custom, pack_month
  from rows_to_insert
  on conflict (genre, md5(lower(trim(question)))) do update
    set options = excluded.options,
        correct_index = excluded.correct_index,
        points = excluded.points,
        pack_month = excluded.pack_month,
        status = 'active',
        updated_at = now();

  get diagnostics inserted_count = row_count;
  return inserted_count;
end;
$$;

revoke all on function public.import_trivia_pack(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.import_trivia_pack(text, text, jsonb) to service_role;

create or replace function public.prune_old_trivia_history(p_days int default 30)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  deleted_count int := 0;
begin
  delete from public.trivia_question_history
  where used_at < now() - make_interval(days => greatest(1, p_days));

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.prune_old_trivia_history(integer) from public, anon, authenticated;
grant execute on function public.prune_old_trivia_history(integer) to service_role;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.is_event_host(p_event_id uuid)
returns boolean language sql security definer stable
set search_path = ''
as $$
  select exists (
    select 1 from public.event_hosts
    where event_id = p_event_id and user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.events
    where id = p_event_id and owner_id = (select auth.uid())
  );
$$;

create or replace function public.is_active_attendee(p_event_id uuid)
returns boolean language sql security definer stable
set search_path = ''
as $$
  select exists (
    select 1 from public.event_attendees
    where event_id = p_event_id and user_id = (select auth.uid()) and is_removed = false
  );
$$;

drop policy if exists "Authenticated users read trivia venue history" on public.trivia_question_history;
create policy "Authenticated users read trivia venue history"
  on public.trivia_question_history for select
  to authenticated
  using (true);

drop policy if exists "Hosts log own trivia question history" on public.trivia_question_history;
create policy "Hosts log own trivia question history"
  on public.trivia_question_history for insert
  to authenticated
  with check ((select auth.uid()) = host_user_id);
