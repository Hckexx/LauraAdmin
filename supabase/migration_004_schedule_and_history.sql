-- Scheduled announcements + daily active-user history. Run after migration_003.

-- 1) Announcement schedule. The database enforces it, so LauraTV needs no date logic:
--    outside its window an announcement simply isn't returned to the app.
alter table public.app_announcements
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz;

do $$ begin
  alter table public.app_announcements
    add constraint announcement_window_valid
    check (ends_at is null or starts_at is null or ends_at > starts_at);
exception when duplicate_object then null; end $$;

drop policy if exists "public can read active announcements" on public.app_announcements;
create policy "public can read active announcements"
on public.app_announcements
for select
to anon, authenticated
using (
  is_active = true
  and (starts_at is null or starts_at <= now())
  and (ends_at is null or ends_at > now())
);

-- 2) One row per device per day, for the audience-over-time chart.
create table if not exists public.app_presence_daily (
  day date not null,
  device_id uuid not null,
  primary key (day, device_id)
);
alter table public.app_presence_daily enable row level security;
revoke all on public.app_presence_daily from anon, authenticated;

-- Days are counted in India time (the owner's day), not UTC.
insert into public.app_presence_daily(day, device_id)
select (last_seen at time zone 'Asia/Kolkata')::date, device_id from public.app_presence
on conflict do nothing;

create or replace function public.app_heartbeat(p_device uuid, p_platform text, p_version integer)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.app_presence(device_id, platform, version_code)
  values (p_device, left(coalesce(p_platform,'android'), 16), p_version)
  on conflict (device_id) do update
    set last_seen = now(), version_code = excluded.version_code, platform = excluded.platform;
  insert into public.app_presence_daily(day, device_id)
  values ((now() at time zone 'Asia/Kolkata')::date, p_device)
  on conflict do nothing;
end;
$$;
revoke all on function public.app_heartbeat(uuid, text, integer) from public;
grant execute on function public.app_heartbeat(uuid, text, integer) to anon, authenticated;

create or replace function public.admin_daily_active(p_days integer default 14)
returns table(day date, users integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_laura_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  return query
  select d::date, coalesce(c.n, 0)::integer
  from generate_series(
         (now() at time zone 'Asia/Kolkata')::date - (greatest(least(p_days, 90), 1) - 1),
         (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d
  left join (select pd.day, count(*) n from public.app_presence_daily pd group by pd.day) c on c.day = d::date
  order by d;
end;
$$;
revoke all on function public.admin_daily_active(integer) from public;
grant execute on function public.admin_daily_active(integer) to authenticated;
