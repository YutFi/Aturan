-- Aturan foundation schema: profiles, private webhook secrets, expenses, budgets, RLS.
-- Safe to run once on a fresh Supabase project (SQL editor or `supabase db push`).

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- Shared helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Profiles (one row per auth user, created automatically on sign-up)
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  default_currency text not null default 'MYR'
    check (default_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Asia/Kuala_Lumpur'
    check (char_length(timezone) between 1 and 64),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email)
  values (new.id, new.email)
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Webhook secrets: private schema, never exposed through the Data API.
-- Only a SHA-256 hash is stored; the plain secret is shown once on rotation.
-- ---------------------------------------------------------------------------

create schema if not exists private;
revoke all on schema private from public;

create table private.webhook_secrets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  secret_hash text not null unique,
  secret_hint text not null,          -- last 4 characters, for display only
  created_at timestamptz not null default now(),
  last_used_at timestamptz
);

alter table private.webhook_secrets enable row level security;
-- No policies on purpose: only security-definer functions and the service role touch it.

-- Generates (or rotates) the caller's secret and returns the plain value once.
create or replace function public.rotate_webhook_secret()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  plain text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;

  plain := 'atr_' || encode(extensions.gen_random_bytes(32), 'hex');

  insert into private.webhook_secrets (user_id, secret_hash, secret_hint, created_at, last_used_at)
  values (uid, encode(extensions.digest(plain, 'sha256'), 'hex'), right(plain, 4), now(), null)
  on conflict (user_id) do update
    set secret_hash = excluded.secret_hash,
        secret_hint = excluded.secret_hint,
        created_at = excluded.created_at,
        last_used_at = null;

  return plain;
end;
$$;

-- Non-secret status for the setup page.
create or replace function public.webhook_secret_status()
returns table (has_secret boolean, secret_hint text, created_at timestamptz, last_used_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select true, s.secret_hint, s.created_at, s.last_used_at
  from private.webhook_secrets s
  where s.user_id = auth.uid()
  union all
  select false, null, null, null
  where not exists (select 1 from private.webhook_secrets s where s.user_id = auth.uid())
$$;

-- Server-side lookup used by the ingestion API (service role only).
create or replace function public.resolve_webhook_secret(p_secret text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid;
begin
  update private.webhook_secrets
     set last_used_at = now()
   where secret_hash = encode(extensions.digest(p_secret, 'sha256'), 'hex')
  returning user_id into uid;
  return uid;
end;
$$;

revoke all on function public.rotate_webhook_secret() from public, anon;
revoke all on function public.webhook_secret_status() from public, anon;
revoke all on function public.resolve_webhook_secret(text) from public, anon, authenticated;
grant execute on function public.rotate_webhook_secret() to authenticated;
grant execute on function public.webhook_secret_status() to authenticated;
grant execute on function public.resolve_webhook_secret(text) to service_role;

-- ---------------------------------------------------------------------------
-- Expenses
-- ---------------------------------------------------------------------------

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  merchant text not null default 'Unknown Merchant'
    check (char_length(merchant) between 1 and 200),
  merchant_normalized text generated always as
    (lower(regexp_replace(merchant, '[^a-zA-Z0-9]', '', 'g'))) stored,
  category text not null default 'Other' check (category in (
    'Food & Drink', 'Transport', 'Groceries', 'Bills & Utilities',
    'Shopping', 'Entertainment', 'Other')),
  payment_method text check (payment_method is null or char_length(payment_method) <= 50),
  raw_text text check (raw_text is null or char_length(raw_text) <= 2000),
  source text not null default 'manual' check (char_length(source) between 1 and 100),
  transaction_date timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index expenses_user_date_idx on public.expenses (user_id, transaction_date desc);
create index expenses_user_category_idx on public.expenses (user_id, category);
create index expenses_dedupe_idx
  on public.expenses (user_id, amount, currency, merchant_normalized, transaction_date);

create trigger expenses_set_updated_at
  before update on public.expenses
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Budgets ('Overall' = whole-month budget across categories)
-- ---------------------------------------------------------------------------

create table public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category text not null check (category in (
    'Overall', 'Food & Drink', 'Transport', 'Groceries', 'Bills & Utilities',
    'Shopping', 'Entertainment', 'Other')),
  amount numeric(12, 2) not null check (amount > 0),
  currency text not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  period text not null default 'monthly' check (period in ('monthly')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, category, currency, period)
);

create index budgets_user_idx on public.budgets (user_id);

create trigger budgets_set_updated_at
  before update on public.budgets
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security and privileges
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.expenses enable row level security;
alter table public.budgets enable row level security;

revoke all on public.profiles, public.expenses, public.budgets from anon;

-- Profiles: read own row, update only preference columns. Created by trigger only.
revoke all on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (default_currency, timezone) on public.profiles to authenticated;

create policy "profiles: read own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
create policy "profiles: update own" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

-- Expenses and budgets: full CRUD on own rows only.
-- Column-level UPDATE grants stop anyone from moving a row to another user_id.
revoke all on public.expenses, public.budgets from authenticated;
grant select, insert, delete on public.expenses, public.budgets to authenticated;
grant update (amount, currency, merchant, category, payment_method, raw_text, source, transaction_date)
  on public.expenses to authenticated;
grant update (category, amount, currency, period) on public.budgets to authenticated;

create policy "expenses: read own" on public.expenses
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "expenses: insert own" on public.expenses
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "expenses: update own" on public.expenses
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "expenses: delete own" on public.expenses
  for delete to authenticated using ((select auth.uid()) = user_id);

create policy "budgets: read own" on public.budgets
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "budgets: insert own" on public.budgets
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "budgets: update own" on public.budgets
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "budgets: delete own" on public.budgets
  for delete to authenticated using ((select auth.uid()) = user_id);
