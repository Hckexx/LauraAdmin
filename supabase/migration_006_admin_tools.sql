-- Mandatory-update flag + an activity log for everything changed from the console. Run after migration 005.

alter table public.app_releases add column if not exists is_mandatory boolean not null default false;

create table if not exists public.admin_audit (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  table_name text not null,
  action text not null,
  summary text
);
alter table public.admin_audit enable row level security;

drop policy if exists "owner can read audit" on public.admin_audit;
create policy "owner can read audit" on public.admin_audit
  for select to authenticated using (public.is_laura_admin());

create or replace function public.log_admin_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare r jsonb; s text;
begin
  r := to_jsonb(case when tg_op = 'DELETE' then old else new end);
  s := case tg_table_name
    when 'app_announcements' then coalesce(r->>'title', '')
    when 'app_releases' then 'v' || coalesce(r->>'version_name', '?') || ' (build ' || coalesce(r->>'version_code', '?') || ')'
    when 'app_config' then 'Settings: ' || coalesce(r->>'key', '')
    else tg_table_name end;
  insert into public.admin_audit (table_name, action, summary) values (tg_table_name, tg_op, s);
  return null;
end;
$$;
revoke all on function public.log_admin_change() from public;

drop trigger if exists audit_announcements on public.app_announcements;
create trigger audit_announcements after insert or update or delete on public.app_announcements
  for each row execute function public.log_admin_change();
drop trigger if exists audit_releases on public.app_releases;
create trigger audit_releases after insert or update or delete on public.app_releases
  for each row execute function public.log_admin_change();
drop trigger if exists audit_config on public.app_config;
create trigger audit_config after insert or update or delete on public.app_config
  for each row execute function public.log_admin_change();
