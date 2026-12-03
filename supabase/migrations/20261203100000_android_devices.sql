-- Aturan AutoTrack for Android: connected phones and replay-safe uploads.
-- The Android app signs in with the person's normal Aturan account (Supabase Auth). Each phone
-- is a row here so it can be disconnected on its own, and so the web wizard can check that the
-- notification listener is really connected. No notification text is stored in these tables.
-- Safe to run more than once.

-- ---------------------------------------------------------------------------
-- Connected Android phones
-- ---------------------------------------------------------------------------

create table if not exists public.android_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  -- Random id the app makes on first launch. Not a hardware id.
  install_id text not null check (install_id ~ '^[A-Za-z0-9-]{16,64}$'),
  device_name text check (device_name is null or char_length(device_name) <= 60),
  os_version text check (os_version is null or char_length(os_version) <= 20),
  app_version text check (app_version is null or char_length(app_version) <= 20),
  -- Last state the phone reported. Only the app's own report; the server cannot see the phone.
  notification_access boolean not null default false,
  listener_connected boolean not null default false,
  monitoring_enabled boolean not null default false,
  pending_count integer not null default 0 check (pending_count between 0 and 100000),
  synced_count integer not null default 0,
  last_seen_at timestamptz,
  last_sync_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, install_id)
);

drop trigger if exists android_devices_set_updated_at on public.android_devices;
create trigger android_devices_set_updated_at
  before update on public.android_devices
  for each row execute function public.set_updated_at();

create index if not exists android_devices_user_idx on public.android_devices (user_id) where revoked_at is null;

alter table public.android_devices enable row level security;

-- People can see their own phones. All writes go through the server (service role), which has
-- already checked the sign-in token, so the browser cannot fake a "connected" phone.
revoke all on public.android_devices from anon, authenticated;
grant select on public.android_devices to authenticated;

drop policy if exists "android devices: read own" on public.android_devices;
create policy "android devices: read own" on public.android_devices
  for select to authenticated using ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------------------
-- Idempotency keys. The phone gives every captured payment a key. If an upload is retried
-- (lost connection, app restarted), the same key returns the first answer instead of saving
-- the payment twice. Kept for 30 days.
-- ---------------------------------------------------------------------------

create table if not exists private.android_ingest_keys (
  user_id uuid not null references auth.users (id) on delete cascade,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'),
  result_status text not null check (result_status in ('created', 'duplicate')),
  expense_id uuid,
  created_at timestamptz not null default now(),
  primary key (user_id, idempotency_key)
);
alter table private.android_ingest_keys enable row level security;

-- ---------------------------------------------------------------------------
-- Register (or re-connect) a phone after a successful sign-in. Keeps at most 5 connected phones
-- per person by disconnecting the one seen least recently.
-- ---------------------------------------------------------------------------

create or replace function public.android_register_device(
  p_user_id uuid,
  p_install_id text,
  p_device_name text,
  p_os_version text,
  p_app_version text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.android_devices as d (user_id, install_id, device_name, os_version, app_version, last_seen_at)
  values (p_user_id, p_install_id, p_device_name, p_os_version, p_app_version, now())
  on conflict (user_id, install_id) do update
    set device_name = excluded.device_name,
        os_version = excluded.os_version,
        app_version = excluded.app_version,
        last_seen_at = now(),
        revoked_at = null
  returning d.id into v_id;

  update public.android_devices
     set revoked_at = now(), listener_connected = false
   where id in (
     select id from public.android_devices
      where user_id = p_user_id and revoked_at is null and id <> v_id
      order by coalesce(last_seen_at, created_at) desc
      offset 4
   );

  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Replay-safe save. Wraps ingest_expense (same duplicate rules as the iPhone Shortcut) and
-- remembers the key. "replayed_*" means this exact upload was already handled.
-- ---------------------------------------------------------------------------

create or replace function public.android_ingest(
  p_user_id uuid,
  p_device_id uuid,
  p_idempotency_key text,
  p_amount numeric,
  p_currency text,
  p_merchant text,
  p_category text,
  p_payment_method text,
  p_raw_text text,
  p_source text,
  p_transaction_date timestamptz,
  p_entry_type text default 'expense',
  p_from_account text default null,
  p_to_account text default null
)
returns table (result_status text, expense_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev_status text;
  v_prev_id uuid;
  v_status text;
  v_id uuid;
begin
  if not exists (
    select 1 from public.android_devices
     where id = p_device_id and user_id = p_user_id and revoked_at is null
  ) then
    raise exception 'device is not connected' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('android|' || p_user_id::text || '|' || p_idempotency_key, 0));

  if random() < 0.02 then
    delete from private.android_ingest_keys where created_at < now() - interval '30 days';
  end if;

  select k.result_status, k.expense_id into v_prev_status, v_prev_id
    from private.android_ingest_keys k
   where k.user_id = p_user_id and k.idempotency_key = p_idempotency_key;
  if v_prev_status is not null then
    return query select ('replayed_' || v_prev_status)::text, v_prev_id;
    return;
  end if;

  select r.result_status, r.expense_id into v_status, v_id
    from public.ingest_expense(
      p_user_id, p_amount, p_currency, p_merchant, p_category, p_payment_method,
      p_raw_text, p_source, p_transaction_date, p_entry_type, p_from_account, p_to_account
    ) r;

  insert into private.android_ingest_keys (user_id, idempotency_key, result_status, expense_id)
  values (p_user_id, p_idempotency_key, v_status, v_id);

  update public.android_devices
     set last_sync_at = now(),
         last_seen_at = now(),
         synced_count = synced_count + case when v_status = 'created' then 1 else 0 end
   where id = p_device_id;

  return query select v_status, v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- For the web AutoTrack wizard: the most recently seen connected phone of the signed-in person.
-- ---------------------------------------------------------------------------

create or replace function public.android_connection_status()
returns table (
  device_id uuid,
  device_name text,
  app_version text,
  notification_access boolean,
  listener_connected boolean,
  monitoring_enabled boolean,
  pending_count integer,
  synced_count integer,
  last_seen_at timestamptz,
  last_sync_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select d.id, d.device_name, d.app_version, d.notification_access, d.listener_connected,
         d.monitoring_enabled, d.pending_count, d.synced_count, d.last_seen_at, d.last_sync_at
    from public.android_devices d
   where d.user_id = auth.uid() and d.revoked_at is null
   order by coalesce(d.last_seen_at, d.created_at) desc
   limit 1;
$$;

revoke all on function public.android_register_device(uuid, text, text, text, text) from public, anon, authenticated;
revoke all on function public.android_ingest(uuid, uuid, text, numeric, text, text, text, text, text, text, timestamptz, text, text, text) from public, anon, authenticated;
revoke all on function public.android_connection_status() from public, anon;
grant execute on function public.android_register_device(uuid, text, text, text, text) to service_role;
grant execute on function public.android_ingest(uuid, uuid, text, numeric, text, text, text, text, text, text, timestamptz, text, text, text) to service_role;
grant execute on function public.android_connection_status() to authenticated;
grant select, insert, update, delete on public.android_devices to service_role;
