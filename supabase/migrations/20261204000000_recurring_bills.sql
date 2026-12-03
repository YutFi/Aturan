-- Aturan recurring bills and subscriptions.
-- One row per bill the person confirmed or added by hand, plus rows for repeating payments they said
-- are "not a bill", so Aturan stops suggesting them. Nothing here is sensitive: a name, an amount
-- and a date.

create table public.recurring_bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  -- Lower-case merchant name used to match payments. Null for a bill added by hand with no merchant.
  match_key text check (match_key is null or char_length(match_key) between 1 and 120),
  amount numeric(12, 2) not null check (amount > 0 and amount < 10000000),
  currency text not null default 'MYR' check (currency ~ '^[A-Z]{3}$'),
  category text not null default 'Bills & Utilities' check (category in (
    'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
    'Shopping', 'Entertainment', 'Other')),
  frequency text not null default 'monthly' check (frequency in ('weekly', 'monthly', 'yearly')),
  next_due date not null,
  remind_days smallint not null default 3 check (remind_days between 0 and 14),
  -- 'active' = a bill to track. 'dismissed' = "not a bill", only kept so it is not suggested again.
  status text not null default 'active' check (status in ('active', 'dismissed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index recurring_bills_user_idx on public.recurring_bills (user_id, next_due);
create unique index recurring_bills_match_unique
  on public.recurring_bills (user_id, match_key, currency) where match_key is not null;

create trigger recurring_bills_set_updated_at
  before update on public.recurring_bills
  for each row execute function public.set_updated_at();

alter table public.recurring_bills enable row level security;

revoke all on public.recurring_bills from anon, authenticated;
grant select, insert, delete on public.recurring_bills to authenticated;
-- Column-level grant: nobody can move a bill to another user.
grant update (name, match_key, amount, currency, category, frequency, next_due, remind_days, status)
  on public.recurring_bills to authenticated;

create policy "bills: read own" on public.recurring_bills
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "bills: insert own" on public.recurring_bills
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "bills: update own" on public.recurring_bills
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "bills: delete own" on public.recurring_bills
  for delete to authenticated using ((select auth.uid()) = user_id);
