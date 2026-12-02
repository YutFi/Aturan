-- Aturan Phase 8: Malaysian categories, and money received / wallet top-ups next to spending.
-- Safe to run more than once. Existing records stay exactly as they are (they become "expense").

-- 1. New categories: Fuel (Setel, Petronas...) and Tolls & Parking (Touch 'n Go, parking apps).
alter table public.expenses drop constraint if exists expenses_category_check;
alter table public.expenses add constraint expenses_category_check check (category in (
  'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
  'Shopping', 'Entertainment', 'Other'));

alter table public.budgets drop constraint if exists budgets_category_check;
alter table public.budgets add constraint budgets_category_check check (category in (
  'Overall', 'Food & Drink', 'Transport', 'Fuel', 'Tolls & Parking', 'Groceries', 'Bills & Utilities',
  'Shopping', 'Entertainment', 'Other'));

-- 2. What kind of entry it is, and where the money came from / went to.
--    expense = money you spent, income = money you received, topup = money moved into your own
--    wallet (for example bank -> Touch 'n Go eWallet). Only "expense" counts as spending.
alter table public.expenses add column if not exists entry_type text not null default 'expense';
alter table public.expenses add column if not exists from_account text;
alter table public.expenses add column if not exists to_account text;

alter table public.expenses drop constraint if exists expenses_entry_type_check;
alter table public.expenses add constraint expenses_entry_type_check check (entry_type in ('expense', 'income', 'topup'));
alter table public.expenses drop constraint if exists expenses_from_account_check;
alter table public.expenses add constraint expenses_from_account_check check (from_account is null or char_length(from_account) <= 100);
alter table public.expenses drop constraint if exists expenses_to_account_check;
alter table public.expenses add constraint expenses_to_account_check check (to_account is null or char_length(to_account) <= 100);

grant update (entry_type, from_account, to_account) on public.expenses to authenticated;

-- 3. Duplicate-safe insert from the iPhone Shortcut now carries the new fields.
drop function if exists public.ingest_expense(uuid, numeric, text, text, text, text, text, text, timestamptz);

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
     and e.amount = p_amount
     and e.currency = p_currency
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
