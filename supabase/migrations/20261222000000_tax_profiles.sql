-- Aturan income tax estimate and reminder.
-- One row per person per Year of Assessment (YA), and only when the person presses "Save". It holds the
-- figures they typed into the tax estimate: income, tax already paid, reliefs. These are private money
-- figures, so the table is readable and writable only by its owner (row level security), and the rows go
-- with the account when it is deleted. Aturan never sends them anywhere.

create table public.tax_profiles (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ya smallint not null check (ya between 2023 and 2100),
  income numeric(14, 2) not null default 0 check (income >= 0 and income < 1000000000),
  tax_paid numeric(14, 2) not null default 0 check (tax_paid >= 0 and tax_paid < 1000000000),
  other_deductions numeric(14, 2) not null default 0 check (other_deductions >= 0 and other_deductions < 1000000000),
  zakat numeric(14, 2) not null default 0 check (zakat >= 0 and zakat < 1000000000),
  spouse boolean not null default false,
  disabled boolean not null default false,
  kids smallint not null default 0 check (kids between 0 and 30),
  kids_ed smallint not null default 0 check (kids_ed between 0 and 30),
  -- Relief amounts the person typed, keyed by relief name, in RM. The app caps each one when it calculates.
  claims jsonb not null default '{}'::jsonb check (jsonb_typeof(claims) = 'object' and pg_column_size(claims) < 4000),
  filing_type text not null default 'employment' check (filing_type in ('employment', 'business')),
  -- The person's own filing date, for when LHDN moves it. Null means LHDN's usual date.
  deadline date,
  reminders_on boolean not null default true,
  filed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, ya)
);

create trigger tax_profiles_set_updated_at
  before update on public.tax_profiles
  for each row execute function public.set_updated_at();

alter table public.tax_profiles enable row level security;

revoke all on public.tax_profiles from anon, authenticated;
grant select, insert, delete on public.tax_profiles to authenticated;
-- Column-level grant: nobody can move a row to another user or year.
grant update (income, tax_paid, other_deductions, zakat, spouse, disabled, kids, kids_ed, claims, filing_type, deadline, reminders_on, filed)
  on public.tax_profiles to authenticated;

create policy "tax: read own" on public.tax_profiles
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "tax: insert own" on public.tax_profiles
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "tax: update own" on public.tax_profiles
  for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tax: delete own" on public.tax_profiles
  for delete to authenticated using ((select auth.uid()) = user_id);
