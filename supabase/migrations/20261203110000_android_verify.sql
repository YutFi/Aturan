-- Aturan AutoTrack for Android: let the web wizard mark the setup as connected once the phone
-- has proved it is working. Safe to run more than once.
--
-- "Connected" needs all of: the app signed in on a connected phone, Notification Access on, the
-- listener running and monitoring on, all reported by the phone itself (through the server,
-- which checked its sign-in token) within the last 10 minutes.

create or replace function public.autotrack_verify_android()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_ok boolean;
begin
  if v_user is null then
    return false;
  end if;
  select exists (
    select 1 from public.android_devices d
     where d.user_id = v_user
       and d.revoked_at is null
       and d.notification_access
       and d.listener_connected
       and d.monitoring_enabled
       and d.last_seen_at > now() - interval '10 minutes'
  ) into v_ok;
  if v_ok then
    insert into public.autotrack_setups as s (user_id, platform, verified_at, verify_failed)
    values (v_user, 'android', now(), false)
    on conflict (user_id) do update
      set platform = 'android', verified_at = now(), verify_failed = false,
          -- the iPhone test code doesn't apply to an Android setup
          test_code = null, test_started_at = null;
  end if;
  return v_ok;
end;
$$;

revoke all on function public.autotrack_verify_android() from public, anon;
grant execute on function public.autotrack_verify_android() to authenticated;
