-- Watch time totals + automatic cleanup so the free Supabase database stays small.
-- Run once in the Supabase SQL editor. Safe to run twice.
-- Only anonymous totals are stored: one small row per day per platform. No titles, no device ids.

-- 1) WATCH TIME (aggregate only)
create table if not exists public.watch_daily (
  day date not null,
  platform text not null,
  seconds bigint not null default 0,
  reports integer not null default 0,
  primary key (day, platform)
);
alter table public.watch_daily enable row level security;
revoke all on public.watch_daily from anon, authenticated;

-- Apps send the seconds they actually played. One report is capped at 30 minutes.
create or replace function public.report_watch(p_platform text, p_seconds integer)
returns void language plpgsql security definer set search_path = public as $$
declare plat text := case when p_platform in ('web','tv','android') then p_platform else 'android' end;
        secs integer := least(greatest(coalesce(p_seconds, 0), 0), 1800);
begin
  if secs < 5 then return; end if;
  insert into public.watch_daily(day, platform, seconds, reports)
  values ((now() at time zone 'Asia/Kolkata')::date, plat, secs, 1)
  on conflict (day, platform) do update
    set seconds = public.watch_daily.seconds + excluded.seconds,
        reports = public.watch_daily.reports + 1;
end $$;
revoke all on function public.report_watch(text, integer) from public;
grant execute on function public.report_watch(text, integer) to anon, authenticated;

create or replace function public.admin_watch_stats(p_days integer default 14)
returns jsonb language plpgsql security definer set search_path = public as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date; r jsonb;
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'total_seconds', coalesce(sum(seconds), 0),
    'today_seconds', coalesce(sum(seconds) filter (where day = today), 0),
    'week_seconds',  coalesce(sum(seconds) filter (where day > today - 7), 0),
    'month_seconds', coalesce(sum(seconds) filter (where day > today - 30), 0),
    'by_platform', coalesce((select jsonb_agg(jsonb_build_object('platform', platform, 'seconds', s) order by s desc)
                    from (select platform, sum(seconds) s from public.watch_daily group by platform) x), '[]'::jsonb),
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', d, 'seconds', s) order by d)
                    from (select day d, sum(seconds) s from public.watch_daily where day > today - greatest(p_days, 1) group by day) y), '[]'::jsonb)
  ) into r from public.watch_daily;
  return r;
end $$;
revoke all on function public.admin_watch_stats(integer) from public;
grant execute on function public.admin_watch_stats(integer) to authenticated;

-- 2) STORAGE: how full is the database (free plan = 500 MB)
create or replace function public.admin_storage()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'limit_bytes', 500 * 1024 * 1024,
    'tables', coalesce((
      select jsonb_agg(jsonb_build_object('name', relname, 'bytes', pg_total_relation_size(c.oid), 'rows', greatest(reltuples, 0)::bigint) order by pg_total_relation_size(c.oid) desc)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r'
    ), '[]'::jsonb)
  );
end $$;
revoke all on function public.admin_storage() from public;
grant execute on function public.admin_storage() to authenticated;

-- 3) AUTOMATIC CLEANUP (runs every night at 03:30 India time = 22:00 UTC)
create or replace function public.purge_old_data()
returns jsonb language plpgsql security definer set search_path = public as $$
declare a bigint; b bigint; c bigint; d bigint; e bigint; f bigint;
begin
  delete from public.server_health_events where created_at < now() - interval '7 days';          get diagnostics a = row_count;
  delete from public.app_presence_daily where day < (now() - interval '90 days')::date;           get diagnostics b = row_count;
  delete from public.app_reports where created_at < now() - interval '60 days' and status = 'fixed'; get diagnostics c = row_count;
  delete from public.app_reports where created_at < now() - interval '120 days';                   get diagnostics d = row_count;
  delete from public.admin_audit where at < now() - interval '90 days';                            get diagnostics e = row_count;
  delete from public.sync_spaces where last_seen < now() - interval '180 days';                    get diagnostics f = row_count;
  delete from public.app_presence where last_seen < now() - interval '180 days';
  return jsonb_build_object('health', a, 'daily', b, 'reports_fixed', c, 'reports_old', d, 'audit', e, 'sync_spaces', f);
end $$;
revoke all on function public.purge_old_data() from public;

-- Owner button in LauraAdmin: run the cleanup right now.
create or replace function public.admin_purge_now()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return public.purge_old_data();
end $$;
revoke all on function public.admin_purge_now() from public;
grant execute on function public.admin_purge_now() to authenticated;

create extension if not exists pg_cron;
do $$ begin perform cron.unschedule('laura-purge'); exception when others then null; end $$;
select cron.schedule('laura-purge', '0 22 * * *', $$select public.purge_old_data()$$);
