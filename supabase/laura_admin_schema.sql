-- LAURATV: run this in YOUR NEW Supabase project.
-- Do NOT run this against the old/friend's project.

create extension if not exists pgcrypto;

-- Owner allow-list. Insert ONLY your own Supabase Auth user UUID.
create table if not exists public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'owner' check (role = 'owner'),
  created_at timestamptz not null default now()
);

create or replace function public.is_laura_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.admin_users
    where user_id = auth.uid()
      and role = 'owner'
  );
$$;

revoke all on function public.is_laura_admin() from public;
grant execute on function public.is_laura_admin() to authenticated;

create table if not exists public.app_announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  type text not null default 'info' check (type in ('info','warning','maintenance')),
  maintenance_mode boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.app_releases (
  id uuid primary key default gen_random_uuid(),
  platform text not null check (platform in ('android','ios','web')),
  version_name text not null,
  version_code integer not null,
  release_notes text,
  apk_path text,
  published_at timestamptz,
  is_active boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.app_announcements enable row level security;
alter table public.app_releases enable row level security;

-- LauraTV clients may read active announcements/releases.
create policy "public can read active announcements"
on public.app_announcements
for select
to anon, authenticated
using (is_active = true);

create policy "public can read active releases"
on public.app_releases
for select
to anon, authenticated
using (is_active = true);

-- LauraAdmin owner can read everything.
create policy "owner can read announcements"
on public.app_announcements
for select
to authenticated
using (public.is_laura_admin());

create policy "owner can read releases"
on public.app_releases
for select
to authenticated
using (public.is_laura_admin());

-- LauraAdmin owner can manage everything.
create policy "owner can insert announcements"
on public.app_announcements
for insert
to authenticated
with check (public.is_laura_admin());

create policy "owner can update announcements"
on public.app_announcements
for update
to authenticated
using (public.is_laura_admin())
with check (public.is_laura_admin());

create policy "owner can delete announcements"
on public.app_announcements
for delete
to authenticated
using (public.is_laura_admin());

create policy "owner can insert releases"
on public.app_releases
for insert
to authenticated
with check (public.is_laura_admin());

create policy "owner can update releases"
on public.app_releases
for update
to authenticated
using (public.is_laura_admin())
with check (public.is_laura_admin());

create policy "owner can delete releases"
on public.app_releases
for delete
to authenticated
using (public.is_laura_admin());

-- Cowatch persistence used by the LauraTV Render service.
create table if not exists public.cowatch_rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text unique not null,
  share_slug text unique null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  expires_at timestamptz not null,
  media_type text null,
  tmdb_id bigint null,
  season_number integer null,
  episode_number integer null,
  provider_id text null,
  playback_playing boolean not null default false,
  playback_position_seconds double precision not null default 0,
  playback_updated_at timestamptz not null default now()
);

create unique index if not exists idx_cowatch_rooms_room_code
on public.cowatch_rooms(room_code);

create unique index if not exists idx_cowatch_rooms_share_slug
on public.cowatch_rooms(share_slug)
where share_slug is not null;

create index if not exists idx_cowatch_rooms_expires_at
on public.cowatch_rooms(expires_at);

alter table public.cowatch_rooms enable row level security;

-- Cowatch backend uses the service_role key, so no client policy is needed.
revoke all on public.cowatch_rooms from anon, authenticated;
grant all on public.cowatch_rooms to service_role;
grant usage on schema public to service_role;
grant execute on function gen_random_uuid() to service_role;
