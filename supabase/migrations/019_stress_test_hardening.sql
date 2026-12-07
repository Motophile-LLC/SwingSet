-- Ludivic Migration 019: Pre-Stress-Test Hardening (event_taps RLS, SECURITY DEFINER Grants, Covering Indexes)

-- ==========================================
-- 1. FIX event_taps RLS FOR HOST ARBITER & UPSERTS
-- ==========================================
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'event_taps'
      and policyname = 'Hosts manage event taps'
  ) then
    create policy "Hosts manage event taps"
      on public.event_taps for all
      to authenticated
      using (public.is_event_host(event_id))
      with check (public.is_event_host(event_id));
  end if;

  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'event_taps'
      and policyname = 'Attendees update own verified taps'
  ) then
    create policy "Attendees update own verified taps"
      on public.event_taps for update
      to authenticated
      using (
        exists (
          select 1
          from public.event_attendees me
          where me.user_id = (select auth.uid())
            and me.is_removed = false
            and (me.id = event_taps.attendee_a_id or me.id = event_taps.attendee_b_id)
        )
      )
      with check (
        exists (
          select 1
          from public.event_attendees me
          where me.user_id = (select auth.uid())
            and me.is_removed = false
            and (me.id = event_taps.attendee_a_id or me.id = event_taps.attendee_b_id)
        )
      );
  end if;
end $$;

-- ==========================================
-- 2. REVOKE anon/public EXECUTE ON SECURITY DEFINER HELPERS
-- ==========================================
revoke execute on function public.has_accepted_exchange_with(uuid) from public, anon;
grant execute on function public.has_accepted_exchange_with(uuid) to authenticated;

revoke execute on function public.has_tapped_attendee(uuid) from public, anon;
grant execute on function public.has_tapped_attendee(uuid) to authenticated;

revoke execute on function public.is_active_attendee(uuid) from public, anon;
grant execute on function public.is_active_attendee(uuid) to authenticated;

revoke execute on function public.is_event_host(uuid) from public, anon;
grant execute on function public.is_event_host(uuid) to authenticated;

-- ==========================================
-- 3. HIGH-TRAFFIC COVERING INDEXES
-- ==========================================
create index if not exists idx_event_attendees_user_id
  on public.event_attendees (user_id);

create index if not exists idx_event_taps_attendee_a_id
  on public.event_taps (attendee_a_id);

create index if not exists idx_event_taps_attendee_b_id
  on public.event_taps (attendee_b_id);

create index if not exists idx_event_photo_submissions_event_created
  on public.event_photo_submissions (event_id, created_at);

create index if not exists idx_timeline_blocks_event_sort
  on public.timeline_blocks (event_id, sort_order);
