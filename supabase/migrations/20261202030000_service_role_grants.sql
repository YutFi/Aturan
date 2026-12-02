-- Aturan: make sure the server-side "service_role" can read and write the tables the Drive backup uses.
-- Safe to run more than once. Row Level Security still applies to signed-in users; this only affects
-- the server key (SUPABASE_SECRET_KEY), which is never sent to the browser.

grant usage on schema public to service_role;

grant select, insert, update, delete on public.profiles to service_role;
grant select, insert, update, delete on public.expenses to service_role;
grant select, insert, update, delete on public.budgets to service_role;
grant select, insert, update, delete on public.backup_runs to service_role;
grant select, insert, update, delete on public.cleanup_log to service_role;
