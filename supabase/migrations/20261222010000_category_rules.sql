-- Aturan learning categoriser.
-- When someone changes a category, Aturan remembers it per shop name ("merchant") or per word of a
-- shop name ("keyword") and applies it to the next transaction. Rules are small, private to the
-- person, and never leave the database. Safe to run more than once.

create table if not exists public.category_rules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind text not null check (kind in ('merchant', 'keyword')),
  -- Lower-case shop name, or one lower-case word of it.
  key text not null check (char_length(key) between 1 and 120),
  category text not null check (category in (
    'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
    'Shopping', 'Entertainment', 'Other')),
  -- How strongly the person has confirmed it (see lib/categoriser.ts).
  hits smallint not null default 1 check (hits between 1 and 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, key)
);

drop trigger if exists category_rules_set_updated_at on public.category_rules;
create trigger category_rules_set_updated_at
  before update on public.category_rules
  for each row execute function public.set_updated_at();

alter table public.category_rules enable row level security;

revoke all on public.category_rules from anon, authenticated;
grant select, insert, delete on public.category_rules to authenticated;
-- The upsert from the app rewrites these columns. RLS keeps every row on its owner.
grant update (kind, key, category, hits) on public.category_rules to authenticated;
-- The iPhone Shortcut and Android endpoints read the rules on the server.
grant select on public.category_rules to service_role;

drop policy if exists "category rules: read own" on public.category_rules;
create policy "category rules: read own" on public.category_rules
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "category rules: insert own" on public.category_rules;
create policy "category rules: insert own" on public.category_rules
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "category rules: update own" on public.category_rules;
create policy "category rules: update own" on public.category_rules
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "category rules: delete own" on public.category_rules;
create policy "category rules: delete own" on public.category_rules
  for delete to authenticated using ((select auth.uid()) = user_id);
