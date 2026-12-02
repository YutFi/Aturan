-- Phase 3: safe ingestion. Duplicate-protected insert and a small database-backed rate limiter.
-- Both functions are callable only by the service role (the server-side ingestion API).

-- ---------------------------------------------------------------------------
-- Rate limiter (fixed window). Works on any serverless host because the counters
-- live in Postgres, and costs nothing beyond the existing free database.
-- ---------------------------------------------------------------------------

create table private.rate_limits (
  key text primary key,
  window_start timestamptz not null,
  hits integer not null
);
alter table private.rate_limits enable row level security;

-- Returns true when the call is allowed.
--   p_increment = true : counts this call, then checks it.
--   p_increment = false: only checks the current count (used before an expensive step).
create or replace function public.rate_limit_hit(
  p_key text,
  p_limit integer,
  p_window_seconds integer,
  p_increment boolean default true
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  if random() < 0.02 then
    delete from private.rate_limits where window_start < now() - interval '1 day';
  end if;

  if p_increment then
    insert into private.rate_limits as r (key, window_start, hits)
    values (p_key, now(), 1)
    on conflict (key) do update
      set window_start = case
            when r.window_start < now() - make_interval(secs => p_window_seconds) then now()
            else r.window_start end,
          hits = case
            when r.window_start < now() - make_interval(secs => p_window_seconds) then 1
            else r.hits + 1 end
    returning r.hits into v_hits;
    return v_hits <= p_limit;
  end if;

  select case when r.window_start < now() - make_interval(secs => p_window_seconds) then 0 else r.hits end
    into v_hits
    from private.rate_limits r
   where r.key = p_key;
  return coalesce(v_hits, 0) < p_limit;
end;
$$;

-- ---------------------------------------------------------------------------
-- Duplicate-protected insert.
-- A repeat of the same amount, currency and merchant within 60 seconds of the
-- same transaction time is treated as a repeated notification. The same purchase
-- later (outside the window) is a new expense. An advisory lock keyed on the
-- same fields makes concurrent identical requests safe: one inserts, the rest
-- see it and report a duplicate.
-- ---------------------------------------------------------------------------

create or replace function public.ingest_expense(
  p_user_id uuid,
  p_amount numeric,
  p_currency text,
  p_merchant text,
  p_category text,
  p_payment_method text,
  p_raw_text text,
  p_source text,
  p_transaction_date timestamptz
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
    hashtextextended(p_user_id::text || '|' || p_amount::text || '|' || p_currency || '|' || v_norm, 0)
  );

  select e.id into v_existing
    from public.expenses e
   where e.user_id = p_user_id
     and e.amount = p_amount
     and e.currency = p_currency
     and e.merchant_normalized = v_norm
     and e.transaction_date between p_transaction_date - interval '60 seconds'
                                and p_transaction_date + interval '60 seconds'
   order by e.created_at
   limit 1;

  if v_existing is not null then
    return query select 'duplicate'::text, v_existing;
    return;
  end if;

  insert into public.expenses
    (user_id, amount, currency, merchant, category, payment_method, raw_text, source, transaction_date)
  values
    (p_user_id, p_amount, p_currency, p_merchant, p_category, p_payment_method, p_raw_text, p_source, p_transaction_date)
  returning id into v_new;

  return query select 'created'::text, v_new;
end;
$$;

revoke all on function public.rate_limit_hit(text, integer, integer, boolean) from public, anon, authenticated;
revoke all on function public.ingest_expense(uuid, numeric, text, text, text, text, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer, boolean) to service_role;
grant execute on function public.ingest_expense(uuid, numeric, text, text, text, text, text, text, timestamptz) to service_role;
