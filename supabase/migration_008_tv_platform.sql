-- LauraTV for TV: its own release channel, announcement audience and stats. Run in the Supabase SQL editor. Safe to run twice.

-- 1) Releases may now be for 'tv' (Fire TV / Android TV). Each platform keeps its own single active release.
alter table public.app_releases drop constraint if exists app_releases_platform_check;
alter table public.app_releases add constraint app_releases_platform_check check (platform in ('android','ios','web','tv'));

-- 2) Announcements can target TV too.
alter table public.app_announcements drop constraint if exists announcement_platform_valid;
alter table public.app_announcements add constraint announcement_platform_valid check (platform in ('all','android','web','tv'));

-- 3) Repair: a TV APK that was saved as an Android release moves to the TV channel,
--    and the newest phone release becomes current again.
update public.app_releases
   set platform = 'tv', is_active = false
 where platform = 'android' and apk_path ~* '(^|[/_.-])tv([_.-]|$)';

update public.app_releases r
   set is_active = true
 where platform = 'android'
   and not exists (select 1 from public.app_releases x where x.platform = 'android' and x.is_active)
   and r.id = (select id from public.app_releases where platform = 'android' order by version_code desc, created_at desc limit 1);

update public.app_releases r
   set is_active = true
 where platform = 'tv'
   and not exists (select 1 from public.app_releases x where x.platform = 'tv' and x.is_active)
   and r.id = (select id from public.app_releases where platform = 'tv' order by version_code desc, created_at desc limit 1);

-- 4) Stats split: android / tv / web. Version spread only counts phone installs.
create or replace function public.admin_stats()
returns jsonb language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  select jsonb_build_object(
    'online_now', count(*) filter (where last_seen > now() - interval '5 minutes'),
    'today',      count(*) filter (where last_seen > now() - interval '1 day'),
    'week',       count(*) filter (where last_seen > now() - interval '7 days'),
    'total',      count(*),
    'new_today',  count(*) filter (where first_seen > now() - interval '1 day'),
    'versions',   coalesce((
      select jsonb_agg(jsonb_build_object('version_code', v, 'users', c) order by v desc)
      from (select version_code v, count(*) c from public.app_presence
            where last_seen > now() - interval '7 days' and platform not in ('web','tv') group by version_code) s), '[]'::jsonb),
    'by_platform', coalesce((
      select jsonb_agg(jsonb_build_object('platform', p, 'online_now', online, 'today', today, 'total', total) order by p)
      from (select case when platform in ('web','tv') then platform else 'android' end p,
                   count(*) filter (where last_seen > now() - interval '5 minutes') online,
                   count(*) filter (where last_seen > now() - interval '1 day') today,
                   count(*) total
            from public.app_presence group by 1) x), '[]'::jsonb)
  ) into r from public.app_presence;
  return r;
end; $$;
revoke all on function public.admin_stats() from public;
grant execute on function public.admin_stats() to authenticated;

-- 5) The TV app gets its own player list (order / on-off), separate from the phone app.
alter table public.app_config drop constraint if exists app_config_key_check;
alter table public.app_config add constraint app_config_key_check check (key in ('global','web','app','tv'));
insert into public.app_config(key, value) values ('tv', '{"providers": {"order": [], "disabled": []}}')
on conflict (key) do nothing;
