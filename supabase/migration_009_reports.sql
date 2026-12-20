-- "Report a problem" from the apps. Run in the Supabase SQL editor. Safe to run twice.

create table if not exists public.app_reports (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  device_id uuid,
  platform text not null default 'android',
  version_code integer,
  title text not null,
  subtitle text,
  media_type text,
  media_id text,
  server text,
  reason text not null,
  message text,
  status text not null default 'new' check (status in ('new','seen','fixed'))
);
create index if not exists app_reports_created_idx on public.app_reports (created_at desc);
create index if not exists app_reports_device_idx on public.app_reports (device_id, created_at desc);

alter table public.app_reports enable row level security;
drop policy if exists "owner can read reports" on public.app_reports;
create policy "owner can read reports" on public.app_reports for select to authenticated using (public.is_laura_admin());
drop policy if exists "owner can update reports" on public.app_reports;
create policy "owner can update reports" on public.app_reports for update to authenticated using (public.is_laura_admin()) with check (public.is_laura_admin());
drop policy if exists "owner can delete reports" on public.app_reports;
create policy "owner can delete reports" on public.app_reports for delete to authenticated using (public.is_laura_admin());
-- No insert policy on purpose: the apps go through app_report() below, which limits abuse.

-- Apps call this. Returns 'ok' or 'limited' (max 5 reports per device per hour).
create or replace function public.app_report(
  p_device uuid, p_platform text, p_version integer, p_title text, p_subtitle text,
  p_media_type text, p_media_id text, p_server text, p_reason text, p_message text
) returns text language plpgsql security definer set search_path = public as $$
begin
  if p_device is null or coalesce(trim(p_title), '') = '' or coalesce(trim(p_reason), '') = '' then
    return 'invalid';
  end if;
  if (select count(*) from public.app_reports where device_id = p_device and created_at > now() - interval '1 hour') >= 5 then
    return 'limited';
  end if;
  insert into public.app_reports(device_id, platform, version_code, title, subtitle, media_type, media_id, server, reason, message)
  values (p_device, left(coalesce(p_platform,'android'), 16), p_version, left(p_title, 160), left(coalesce(p_subtitle,''), 160),
          left(coalesce(p_media_type,''), 16), left(coalesce(p_media_id,''), 32), left(coalesce(p_server,''), 40),
          left(p_reason, 40), left(coalesce(p_message,''), 500));
  return 'ok';
end; $$;
revoke all on function public.app_report(uuid,text,integer,text,text,text,text,text,text,text) from public;
grant execute on function public.app_report(uuid,text,integer,text,text,text,text,text,text,text) to anon, authenticated;
