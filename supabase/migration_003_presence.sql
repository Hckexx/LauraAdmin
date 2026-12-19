-- Anonymous active-user tracking for LauraTV. Run after migration_002.
-- Stores only a random per-install id, platform and app version. No personal data.

create table if not exists public.app_presence (
  device_id uuid primary key,
  platform text not null default 'android',
  version_code integer,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now()
);
create index if not exists idx_app_presence_last_seen on public.app_presence(last_seen);

alter table public.app_presence enable row level security;
revoke all on public.app_presence from anon, authenticated;
-- No policies: nobody reads/writes the table directly, only via the functions below.

-- LauraTV calls this every couple of minutes while the app is open.
create or replace function public.app_heartbeat(p_device uuid, p_platform text, p_version integer)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.app_presence(device_id, platform, version_code)
  values (p_device, left(coalesce(p_platform,'android'), 16), p_version)
  on conflict (device_id) do update
    set last_seen = now(), version_code = excluded.version_code, platform = excluded.platform;
$$;
revoke all on function public.app_heartbeat(uuid, text, integer) from public;
grant execute on function public.app_heartbeat(uuid, text, integer) to anon, authenticated;

-- Owner-only stats for LauraAdmin.
create or replace function public.admin_stats()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare r jsonb;
begin
  if not public.is_laura_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'online_now', count(*) filter (where last_seen > now() - interval '5 minutes'),
    'today',      count(*) filter (where last_seen > now() - interval '1 day'),
    'week',       count(*) filter (where last_seen > now() - interval '7 days'),
    'total',      count(*),
    'new_today',  count(*) filter (where first_seen > now() - interval '1 day'),
    'versions',   coalesce((
      select jsonb_agg(jsonb_build_object('version_code', v, 'users', c) order by v desc)
      from (select version_code v, count(*) c from public.app_presence
            where last_seen > now() - interval '7 days' group by version_code) s
    ), '[]'::jsonb)
  ) into r from public.app_presence;
  return r;
end;
$$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;
