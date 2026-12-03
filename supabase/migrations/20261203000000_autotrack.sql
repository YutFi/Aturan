-- Aturan AutoTrack: per-user onboarding progress and verified connection status.
-- Nothing sensitive is stored: no bank credentials, OTPs or notification text.

create table public.autotrack_setups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  current_step smallint not null default 1 check (current_step between 1 and 6),
  skipped boolean not null default false,
  completed_at timestamptz,
  banks text[] not null default '{}' check (cardinality(banks) <= 20),
  methods text[] not null default '{}' check (cardinality(methods) <= 8),
  platform text not null default 'unknown' check (platform in ('ios', 'android', 'other', 'unknown')),
  os_version text check (os_version is null or char_length(os_version) <= 20),
  test_code text check (test_code is null or test_code ~ '^[A-Z0-9]{6,12}$'),
  test_started_at timestamptz,
  verify_failed boolean not null default false,
  -- Set only by autotrack_verify(), after a real message has been saved by Aturan.
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger autotrack_setups_set_updated_at
  before update on public.autotrack_setups
  for each row execute function public.set_updated_at();

alter table public.autotrack_setups enable row level security;

revoke all on public.autotrack_setups from anon, authenticated;
-- Column-level grants: nobody can write verified_at or move a row to another user.
grant select on public.autotrack_setups to authenticated;
grant insert (user_id, current_step, skipped, completed_at, banks, methods, platform, os_version)
  on public.autotrack_setups to authenticated;
grant update (current_step, skipped, completed_at, banks, methods, platform, os_version, test_code, test_started_at, verify_failed)
  on public.autotrack_setups to authenticated;

create policy "autotrack: read own" on public.autotrack_setups
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "autotrack: insert own" on public.autotrack_setups
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "autotrack: update own" on public.autotrack_setups
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- True (and recorded) only when a message carrying the user's test code was saved by the
-- ingest API after the test started. Manually added expenses do not count.
create or replace function public.autotrack_verify(p_code text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_started timestamptz;
  v_code text;
  v_found boolean;
begin
  if v_user is null then
    return false;
  end if;
  select test_code, test_started_at into v_code, v_started
    from public.autotrack_setups where user_id = v_user;
  if v_code is null or v_started is null or p_code is null or upper(p_code) <> v_code then
    return false;
  end if;
  select exists (
    select 1 from public.expenses e
    where e.user_id = v_user
      and lower(e.source) <> 'manual'
      and e.created_at >= v_started
      and position(v_code in upper(e.merchant)) > 0
  ) into v_found;
  if v_found then
    update public.autotrack_setups
      set verified_at = now(), verify_failed = false
      where user_id = v_user;
  end if;
  return v_found;
end;
$$;

revoke all on function public.autotrack_verify(text) from public, anon;
grant execute on function public.autotrack_verify(text) to authenticated;

-- Numbers for the dashboard: how many payments arrived from the Shortcut, and the latest one.
create or replace function public.autotrack_stats()
returns table (captured_count bigint, last_captured_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select count(*), max(e.created_at)
  from public.expenses e
  where e.user_id = auth.uid() and lower(e.source) <> 'manual';
$$;

revoke all on function public.autotrack_stats() from public, anon;
grant execute on function public.autotrack_stats() to authenticated;
