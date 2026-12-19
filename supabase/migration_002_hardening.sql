-- LauraAdmin hardening. Safe to run more than once, in the Supabase SQL editor.

-- 1) Lock down the owner allow-list. Without RLS, anyone holding the public
--    anon key could insert themselves as owner.
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated;
grant select on public.admin_users to authenticated;

drop policy if exists "admins can read own row" on public.admin_users;
create policy "admins can read own row"
on public.admin_users for select to authenticated
using (user_id = auth.uid());
-- No insert/update/delete policies: add owners only from the SQL editor.

-- 2) Only one active release per platform, enforced by the database.
--    (Deactivates extra active rows first so the index can be created.)
with ranked as (
  select id, row_number() over (partition by platform order by version_code desc, created_at desc) rn
  from public.app_releases where is_active
)
update public.app_releases r set is_active = false from ranked
where r.id = ranked.id and ranked.rn > 1;

create unique index if not exists one_active_release_per_platform
on public.app_releases(platform) where is_active;

create unique index if not exists unique_version_code_per_platform
on public.app_releases(platform, version_code);

-- 3) Atomic activation: deactivate the others and activate this one in a
--    single transaction, owner only.
create or replace function public.activate_release(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_platform text;
begin
  if not public.is_laura_admin() then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select platform into v_platform from public.app_releases where id = p_id;
  if v_platform is null then
    raise exception 'release not found';
  end if;
  update public.app_releases set is_active = false
    where platform = v_platform and is_active and id <> p_id;
  update public.app_releases
    set is_active = true, published_at = coalesce(published_at, now())
    where id = p_id;
end;
$$;
revoke all on function public.activate_release(uuid) from public;
grant execute on function public.activate_release(uuid) to authenticated;
