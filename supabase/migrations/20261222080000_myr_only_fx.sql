-- Aturan is ringgit-only. Money in any other currency is converted to MYR when it is saved.
--
-- expenses.amount / expenses.currency are ALWAYS the MYR value (so every total, chart, budget and
-- bill in the app is already in ringgit). When the person paid or received another currency, the
-- original amount and currency are kept next to it, with the rate used, the day that rate is from
-- and where it came from. fx_source = 'fallback' means the rate is a built-in approximate one.

-- ---------------------------------------------------------------------------
-- 1. Daily exchange rates (public data, one row per currency per day)
-- ---------------------------------------------------------------------------

create table if not exists public.fx_rates (
  currency text not null check (currency ~ '^[A-Z]{3}$' and currency <> 'MYR'),
  rate_date date not null,
  -- How many ringgit one unit of `currency` is worth.
  myr_per_unit numeric(20, 10) not null check (myr_per_unit > 0),
  source text not null check (source in ('frankfurter', 'fallback')),
  fetched_at timestamptz not null default now(),
  primary key (currency, rate_date)
);

alter table public.fx_rates enable row level security;
revoke all on public.fx_rates from anon, authenticated;
grant select on public.fx_rates to authenticated;
grant select, insert, update, delete on public.fx_rates to service_role;
drop policy if exists "fx_rates: read" on public.fx_rates;
create policy "fx_rates: read" on public.fx_rates for select to authenticated using (true);

-- Approximate starting rates so a conversion always works, even before the first live fetch or if
-- the rate service is down. They are labelled 'fallback' everywhere and are replaced by live rates
-- (same currency and day) as soon as the daily job runs.
insert into public.fx_rates (currency, rate_date, myr_per_unit, source) values
  ('USD', date '2026-12-22', 4.4000, 'fallback'),
  ('SGD', date '2026-12-22', 3.3000, 'fallback'),
  ('IDR', date '2026-12-22', 0.000270, 'fallback'),
  ('EUR', date '2026-12-22', 5.1500, 'fallback'),
  ('GBP', date '2026-12-22', 5.9000, 'fallback'),
  ('JPY', date '2026-12-22', 0.028500, 'fallback'),
  ('THB', date '2026-12-22', 0.1330, 'fallback'),
  ('AUD', date '2026-12-22', 2.9000, 'fallback'),
  ('CNY', date '2026-12-22', 0.6200, 'fallback'),
  ('HKD', date '2026-12-22', 0.5650, 'fallback'),
  ('KRW', date '2026-12-22', 0.003000, 'fallback'),
  ('INR', date '2026-12-22', 0.0490, 'fallback'),
  ('PHP', date '2026-12-22', 0.0750, 'fallback')
on conflict (currency, rate_date) do nothing;

-- The rate closest to the transaction's day (a live rate wins a tie).
create or replace function public.fx_rate_for(p_currency text, p_at timestamptz)
returns table (myr_per_unit numeric, rate_date date, source text)
language sql
stable
security definer
set search_path = ''
as $$
  select r.myr_per_unit, r.rate_date, r.source
    from public.fx_rates r
   where r.currency = p_currency
   order by abs(r.rate_date - (p_at at time zone 'Asia/Kuala_Lumpur')::date),
            (r.source = 'fallback'),
            r.rate_date desc
   limit 1;
$$;
revoke all on function public.fx_rate_for(text, timestamptz) from public, anon;
grant execute on function public.fx_rate_for(text, timestamptz) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 2. Keep the original next to the ringgit value
-- ---------------------------------------------------------------------------

alter table public.expenses
  add column if not exists original_amount numeric(12, 2) check (original_amount is null or original_amount > 0),
  add column if not exists original_currency text check (original_currency is null or original_currency ~ '^[A-Z]{3}$'),
  add column if not exists fx_rate numeric(20, 10) check (fx_rate is null or fx_rate > 0),
  add column if not exists fx_rate_date date,
  add column if not exists fx_source text check (fx_source is null or fx_source in ('frankfurter', 'fallback'));

-- Converts any non-ringgit row to ringgit on the way in. Works for every way a row can arrive
-- (iPhone Shortcut, Android, the add form, a restored backup), so none of them can skip it.
create or replace function public.expenses_to_myr()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rate numeric;
  v_date date;
  v_source text;
begin
  if new.currency = 'MYR' then
    if tg_op = 'UPDATE' and new.amount is distinct from old.amount
       and coalesce(current_setting('aturan.fx_reprice', true), '') <> '1' then
      -- Someone typed a new ringgit amount by hand: the old conversion no longer describes it.
      new.original_amount := null;
      new.original_currency := null;
      new.fx_rate := null;
      new.fx_rate_date := null;
      new.fx_source := null;
    end if;
  elsif new.currency ~ '^[A-Z]{3}$' then
    -- (A malformed code is left for the table's own check to reject.)
    select f.myr_per_unit, f.rate_date, f.source into v_rate, v_date, v_source
      from public.fx_rate_for(new.currency, new.transaction_date) f;
    if v_rate is null then
      raise exception 'No exchange rate for %', new.currency using errcode = '22023';
    end if;
    new.original_amount := new.amount;
    new.original_currency := new.currency;
    new.fx_rate := v_rate;
    new.fx_rate_date := v_date;
    new.fx_source := v_source;
    new.amount := greatest(0.01, round(new.original_amount * v_rate, 2));
    new.currency := 'MYR';
  end if;
  return new;
end;
$$;

drop trigger if exists expenses_to_myr on public.expenses;
create trigger expenses_to_myr
  before insert or update on public.expenses
  for each row execute function public.expenses_to_myr();

-- A repeat of the same payment is recognised by what was ORIGINALLY paid, so a USD payment sent
-- twice is still caught after its first copy was stored as ringgit.
create or replace function public.ingest_expense(
  p_user_id uuid,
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
  v_norm text := lower(regexp_replace(p_merchant, '[^a-zA-Z0-9]', '', 'g'));
  v_existing uuid;
  v_new uuid;
begin
  perform pg_advisory_xact_lock(
    hashtextextended(p_user_id::text || '|' || p_amount::text || '|' || p_currency || '|' || v_norm || '|' || p_entry_type, 0)
  );

  select e.id into v_existing
    from public.expenses e
   where e.user_id = p_user_id
     and coalesce(e.original_amount, e.amount) = p_amount
     and coalesce(e.original_currency, e.currency) = p_currency
     and e.merchant_normalized = v_norm
     and e.entry_type = p_entry_type
     and e.transaction_date between p_transaction_date - interval '60 seconds'
                                and p_transaction_date + interval '60 seconds'
   order by e.created_at
   limit 1;

  if v_existing is not null then
    return query select 'duplicate'::text, v_existing;
    return;
  end if;

  insert into public.expenses
    (user_id, amount, currency, merchant, category, payment_method, raw_text, source, transaction_date,
     entry_type, from_account, to_account)
  values
    (p_user_id, p_amount, p_currency, p_merchant, p_category, p_payment_method, p_raw_text, p_source, p_transaction_date,
     p_entry_type, p_from_account, p_to_account)
  returning id into v_new;

  return query select 'created'::text, v_new;
end;
$$;

revoke all on function public.ingest_expense(uuid, numeric, text, text, text, text, text, text, timestamptz, text, text, text) from public, anon, authenticated;
grant execute on function public.ingest_expense(uuid, numeric, text, text, text, text, text, text, timestamptz, text, text, text) to service_role;

-- Re-prices rows that were converted with a built-in fallback rate once a live rate for that
-- day exists. Called by the daily job after it stores new rates. Returns how many rows changed.
create or replace function public.reprice_fallback_expenses()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
begin
  perform set_config('aturan.fx_reprice', '1', true);
  update public.expenses e
     set amount = greatest(0.01, round(e.original_amount * l.myr_per_unit, 2)),
         fx_rate = l.myr_per_unit, fx_rate_date = l.rate_date, fx_source = l.source
    from (
      select x.id, f.myr_per_unit, f.rate_date, f.source
        from public.expenses x
       cross join lateral public.fx_rate_for(x.original_currency, x.transaction_date) f
       where x.fx_source = 'fallback' and x.original_currency is not null and x.original_amount is not null
    ) l
   where e.id = l.id and l.source = 'frankfurter';
  get diagnostics v_count = row_count;
  perform set_config('aturan.fx_reprice', '', true);
  return v_count;
end;
$$;
revoke all on function public.reprice_fallback_expenses() from public, anon, authenticated;
grant execute on function public.reprice_fallback_expenses() to service_role;

-- ---------------------------------------------------------------------------
-- 3. Existing data: convert everything that is not ringgit yet
-- ---------------------------------------------------------------------------

-- Expenses: touching the row runs the conversion trigger, which keeps the original alongside.
update public.expenses set amount = amount where currency <> 'MYR';

-- Budgets are ringgit-only now. A foreign budget that would clash with another budget for the same
-- category is dropped (a ringgit one wins, otherwise the first currency alphabetically); the rest
-- are converted at today's rate.
delete from public.budgets b
 where b.currency <> 'MYR'
   and exists (select 1 from public.budgets m
                where m.user_id = b.user_id and m.category = b.category and m.period = b.period
                  and m.id <> b.id and (m.currency = 'MYR' or m.currency < b.currency));
update public.budgets b
   set amount = greatest(0.01, round(b.amount * (select f.myr_per_unit from public.fx_rate_for(b.currency, now()) f), 2)),
       currency = 'MYR'
 where b.currency <> 'MYR';

-- Recurring bills, same idea (skipped on a database where the bills update has not been run).
do $bills$
begin
  if to_regclass('public.recurring_bills') is not null then
    delete from public.recurring_bills b
     where b.currency <> 'MYR'
       and b.match_key is not null
       and exists (select 1 from public.recurring_bills m
                    where m.user_id = b.user_id and m.match_key = b.match_key
                      and m.id <> b.id and (m.currency = 'MYR' or m.currency < b.currency));
    update public.recurring_bills b
       set amount = greatest(0.01, round(b.amount * (select f.myr_per_unit from public.fx_rate_for(b.currency, now()) f), 2)),
           currency = 'MYR'
     where b.currency <> 'MYR';
  end if;
end
$bills$;

update public.profiles set default_currency = 'MYR' where default_currency <> 'MYR';
