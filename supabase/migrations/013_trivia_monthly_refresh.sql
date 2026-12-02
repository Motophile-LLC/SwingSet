-- SwingSet Migration 013: Monthly Trivia Pack Rotation & Easy JSON Import

alter table public.trivia_questions
  add column if not exists pack_month text,
  add column if not exists updated_at timestamptz not null default now();

-- Prevent duplicate questions within the same genre when importing monthly packs
create unique index if not exists idx_trivia_questions_genre_question_unique
  on public.trivia_questions (genre, md5(lower(trim(question))));

-- Bulk-import or update a monthly trivia pack from a simple JSON array:
-- [{"genre": "General Knowledge", "question": "...", "options": ["A","B","C","D"], "correctIndex": 0, "points": 100}]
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

-- Automatically expire trivia history older than N days (default 30 days)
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
