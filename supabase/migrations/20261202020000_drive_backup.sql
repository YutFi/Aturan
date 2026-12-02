-- Phase 6: Google Drive backups, 60-day retention and verified cleanup.
--
-- Safety design (spec section 21): the database itself refuses to delete an expense unless a
-- *verified* archive entry exists for that exact version of the row. The application cannot
-- skip that check, because the only way to delete old expenses on behalf of the cleanup job is
-- public.purge_archived_expenses(), which joins against private.archived_expenses.
--
-- Run once on each Supabase project (dev, then production) after the earlier migrations.

-- ---------------------------------------------------------------------------
-- Google connection (one per user). The refresh token is encrypted by the server before it
-- is stored and is only readable by the service role. Never exposed through the Data API.
-- ---------------------------------------------------------------------------

create table private.google_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  refresh_token_enc text not null,
  google_email text,
  scope text not null,
  status text not null default 'connected' check (status in ('connected', 'reconnect_required')),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  connected_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table private.google_connections enable row level security;

-- Archive entries only mean something for the Google account they were uploaded to. When the
-- account is disconnected or replaced, they are forgotten and every month must be verified again,
-- so cleanup can never rely on a Drive the user no longer has connected.
create or replace function private.forget_archive_trust(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from private.archived_expenses where user_id = p_user_id;
  update public.backup_runs
     set status = 'failed', error = left(p_reason, 500), finished_at = now()
   where user_id = p_user_id and status = 'verified';
end;
$$;

create or replace function public.save_google_connection(
  p_user_id uuid, p_refresh_token_enc text, p_email text, p_scope text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old text;
  v_had boolean;
begin
  select c.google_email, true into v_old, v_had from private.google_connections c where c.user_id = p_user_id;
  if coalesce(v_had, false) and v_old is distinct from p_email then
    perform private.forget_archive_trust(p_user_id, 'Connected to a different Google account; backups will be checked again.');
  end if;

  insert into private.google_connections as c (user_id, refresh_token_enc, google_email, scope)
  values (p_user_id, p_refresh_token_enc, p_email, p_scope)
  on conflict (user_id) do update
    set refresh_token_enc = excluded.refresh_token_enc,
        google_email = excluded.google_email,
        scope = excluded.scope,
        status = 'connected',
        last_error = null,
        connected_at = now(),
        updated_at = now();
end;
$$;

create or replace function public.get_google_connection(p_user_id uuid)
returns table (refresh_token_enc text, status text, google_email text)
language sql
stable
security definer
set search_path = ''
as $$
  select c.refresh_token_enc, c.status, c.google_email
    from private.google_connections c
   where c.user_id = p_user_id
$$;

create or replace function public.set_google_connection_status(p_user_id uuid, p_status text, p_error text)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.google_connections
     set status = p_status, last_error = left(p_error, 500), updated_at = now()
   where user_id = p_user_id
$$;

create or replace function public.delete_google_connection(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.forget_archive_trust(p_user_id, 'Google Drive was disconnected; backups will be checked again after reconnecting.');
  delete from private.google_connections where user_id = p_user_id;
end;
$$;

-- Users whose Drive is connected and healthy (used by the scheduled job).
create or replace function public.list_connected_drive_users()
returns table (user_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select c.user_id from private.google_connections c where c.status = 'connected'
$$;

-- Non-secret status for the Settings page (never returns the token).
create or replace function public.drive_connection_status()
returns table (is_connected boolean, status text, google_email text, connected_at timestamptz, last_error text)
language sql
stable
security definer
set search_path = ''
as $$
  select true, c.status, c.google_email, c.connected_at, c.last_error
    from private.google_connections c
   where c.user_id = auth.uid()
  union all
  select false, null, null, null, null
   where not exists (select 1 from private.google_connections c where c.user_id = auth.uid())
$$;

-- ---------------------------------------------------------------------------
-- Backup runs: one row per user per month, so repeating a backup updates the same row
-- and the same Drive files instead of creating duplicates (idempotent).
-- ---------------------------------------------------------------------------

create table public.backup_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period text not null check (period ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  status text not null default 'running' check (status in ('running', 'verified', 'failed')),
  expense_count integer not null default 0,
  files jsonb not null default '{}'::jsonb,     -- { pdf|csv|json: { id, name, md5, bytes } }
  json_sha256 text,
  summary jsonb not null default '{}'::jsonb,    -- { CUR: total spend in cents }, for later comparisons
  error text check (error is null or char_length(error) <= 500),
  attempts integer not null default 0,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  verified_at timestamptz,
  unique (user_id, period)
);
create index backup_runs_user_idx on public.backup_runs (user_id, period desc);

alter table public.backup_runs enable row level security;
revoke all on public.backup_runs from anon, authenticated;
grant select on public.backup_runs to authenticated;
create policy "backup_runs: read own" on public.backup_runs
  for select to authenticated using ((select auth.uid()) = user_id);

-- Atomically claims a month for backup. Returns false when another run for the same month is
-- already in progress (started in the last 10 minutes), so two overlapping runs cannot race.
create or replace function public.claim_backup_run(p_user_id uuid, p_period text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.backup_runs as r (user_id, period, status, attempts, started_at, finished_at, error)
  values (p_user_id, p_period, 'running', 1, now(), null, null)
  on conflict (user_id, period) do update
    set status = 'running',
        attempts = r.attempts + 1,
        started_at = now(),
        finished_at = null,
        error = null
    where r.status <> 'running' or r.started_at < now() - interval '10 minutes'
  returning r.id into v_id;
  return v_id is not null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Verified archive register. A row here means: "this exact version of this expense (identified
-- by id + updated_at) was found inside the JSON file downloaded back from Google Drive".
-- ---------------------------------------------------------------------------

create table private.archived_expenses (
  user_id uuid not null references auth.users (id) on delete cascade,
  expense_id uuid not null,
  updated_at timestamptz not null,           -- version of the expense that was archived
  period text not null,
  archived_at timestamptz not null default now(),
  primary key (user_id, expense_id)
);
create index archived_expenses_period_idx on private.archived_expenses (user_id, period);
alter table private.archived_expenses enable row level security;

-- Registers archive entries for a month. Only allowed when the month's backup run is verified,
-- and only for expenses that still exist unchanged (same id, owner and updated_at).
-- p_items: [{ "id": "...", "updated_at": "..." }, ...] taken from the JSON read back from Drive.
create or replace function public.register_verified_archive(p_user_id uuid, p_period text, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if not exists (
    select 1 from public.backup_runs r
     where r.user_id = p_user_id and r.period = p_period and r.status = 'verified'
  ) then
    raise exception 'backup for % is not verified', p_period using errcode = 'P0001';
  end if;

  insert into private.archived_expenses as a (user_id, expense_id, updated_at, period, archived_at)
  select e.user_id, e.id, e.updated_at, p_period, now()
    from jsonb_to_recordset(p_items) as i(id uuid, updated_at timestamptz)
    join public.expenses e
      on e.id = i.id and e.user_id = p_user_id and e.updated_at = i.updated_at
  on conflict (user_id, expense_id) do update
    set updated_at = excluded.updated_at, period = excluded.period, archived_at = excluded.archived_at;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cleanup log (what was archived and deleted, and why a cleanup was skipped).
-- ---------------------------------------------------------------------------

create table public.cleanup_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  period text not null,
  archived_count integer not null default 0,
  backup_status text not null,
  backup_verified_at timestamptz,
  deleted_count integer not null default 0,
  status text not null check (status in ('deleted', 'skipped', 'failed', 'dry_run')),
  detail text check (detail is null or char_length(detail) <= 500),
  created_at timestamptz not null default now()
);
create index cleanup_log_user_idx on public.cleanup_log (user_id, created_at desc);

alter table public.cleanup_log enable row level security;
revoke all on public.cleanup_log from anon, authenticated;
grant select on public.cleanup_log to authenticated;
create policy "cleanup_log: read own" on public.cleanup_log
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Cleanup. The ONLY path that deletes expenses for retention. It deletes a row only if:
--   * it is older than 60 days, by transaction date and by when it was added to Aturan
--     (so a record restored from a backup stays for 60 days; p_older_than can only lengthen the window),
--   * a verified archive entry exists for the same id, owner and updated_at, and
--   * that month's backup run is still marked verified.
-- Anything else is left untouched. With p_dry_run it only counts.
-- Safe to run twice: the second run finds nothing left to delete.
-- ---------------------------------------------------------------------------

create or replace function public.purge_archived_expenses(
  p_user_id uuid,
  p_older_than timestamptz default null,
  p_dry_run boolean default false
)
returns table (period text, affected integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := least(coalesce(p_older_than, now() - interval '60 days'), now() - interval '60 days');
begin
  if p_dry_run then
    return query
      select a.period, count(*)::integer
        from public.expenses e
        join private.archived_expenses a
          on a.user_id = e.user_id and a.expense_id = e.id and a.updated_at = e.updated_at
        join public.backup_runs r
          on r.user_id = a.user_id and r.period = a.period and r.status = 'verified'
       where e.user_id = p_user_id and e.transaction_date < v_cutoff and e.created_at < v_cutoff
       group by a.period
       order by a.period;
    return;
  end if;

  return query
    with doomed as (
      select e.id, a.period
        from public.expenses e
        join private.archived_expenses a
          on a.user_id = e.user_id and a.expense_id = e.id and a.updated_at = e.updated_at
        join public.backup_runs r
          on r.user_id = a.user_id and r.period = a.period and r.status = 'verified'
       where e.user_id = p_user_id and e.transaction_date < v_cutoff and e.created_at < v_cutoff
       for update of e
    ),
    gone as (
      delete from public.expenses x using doomed d where x.id = d.id returning d.period
    )
    select g.period, count(*)::integer from gone g group by g.period order by g.period;
end;
$$;

-- What is waiting for archival (for the Settings dashboard). Read-only, caller's own data.
create or replace function public.retention_summary()
returns table (total_count integer, old_count integer, old_archived_count integer, archived_months integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.expenses e where e.user_id = auth.uid()),
    (select count(*)::integer from public.expenses e
      where e.user_id = auth.uid() and e.transaction_date < now() - interval '60 days' and e.created_at < now() - interval '60 days'),
    (select count(*)::integer from public.expenses e
       join private.archived_expenses a
         on a.user_id = e.user_id and a.expense_id = e.id and a.updated_at = e.updated_at
      where e.user_id = auth.uid() and e.transaction_date < now() - interval '60 days' and e.created_at < now() - interval '60 days'),
    (select count(*)::integer from public.backup_runs r
      where r.user_id = auth.uid() and r.status = 'verified')
$$;

-- Months (in the user's time zone) that end before p_before and still need attention:
-- how many expenses they hold, and how many of those are older than 60 days but not yet
-- covered by a verified archive entry.
create or replace function public.backup_candidate_months(p_user_id uuid, p_timezone text, p_before timestamptz)
returns table (period text, expense_count integer, unarchived_old integer)
language sql
stable
security definer
set search_path = ''
as $$
  select to_char(e.transaction_date at time zone p_timezone, 'YYYY-MM') as period,
         count(*)::integer,
         (count(*) filter (where e.transaction_date < now() - interval '60 days' and e.created_at < now() - interval '60 days' and a.expense_id is null))::integer
    from public.expenses e
    left join private.archived_expenses a
      on a.user_id = e.user_id and a.expense_id = e.id and a.updated_at = e.updated_at
   where e.user_id = p_user_id and e.transaction_date < p_before
   group by 1
   order by 1
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------

revoke all on function public.save_google_connection(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.get_google_connection(uuid) from public, anon, authenticated;
revoke all on function public.set_google_connection_status(uuid, text, text) from public, anon, authenticated;
revoke all on function public.delete_google_connection(uuid) from public, anon, authenticated;
revoke all on function public.list_connected_drive_users() from public, anon, authenticated;
revoke all on function public.claim_backup_run(uuid, text) from public, anon, authenticated;
revoke all on function public.register_verified_archive(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public.purge_archived_expenses(uuid, timestamptz, boolean) from public, anon, authenticated;
revoke all on function public.backup_candidate_months(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.drive_connection_status() from public, anon;
revoke all on function public.retention_summary() from public, anon;

grant execute on function public.save_google_connection(uuid, text, text, text) to service_role;
grant execute on function public.get_google_connection(uuid) to service_role;
grant execute on function public.set_google_connection_status(uuid, text, text) to service_role;
grant execute on function public.delete_google_connection(uuid) to service_role;
grant execute on function public.list_connected_drive_users() to service_role;
grant execute on function public.claim_backup_run(uuid, text) to service_role;
grant execute on function public.register_verified_archive(uuid, text, jsonb) to service_role;
grant execute on function public.purge_archived_expenses(uuid, timestamptz, boolean) to service_role;
grant execute on function public.backup_candidate_months(uuid, text, timestamptz) to service_role;
grant execute on function public.drive_connection_status() to authenticated;
grant execute on function public.retention_summary() to authenticated;
