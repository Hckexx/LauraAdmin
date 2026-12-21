-- Sync code (shared continue-watching + My List) and shared server health.
-- Run in the Supabase SQL editor after migration_009. Safe to run twice.

-- =====================================================================
-- 1) SYNC: no accounts. A device makes a random 12-character code, other devices enter it.
--    Nothing is readable directly: the tables have no policies, only the functions below can touch them.
-- =====================================================================
create table if not exists public.sync_spaces (
  code text primary key,
  created_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_by uuid
);
create table if not exists public.sync_items (
  code text not null references public.sync_spaces(code) on delete cascade,
  kind text not null check (kind in ('cw', 'list')),
  item_key text not null,
  data jsonb,
  deleted boolean not null default false,
  updated_at bigint not null,                    -- client time (ms), decides which side wins
  server_at timestamptz not null default now(),  -- server time, used as the pull cursor
  primary key (code, kind, item_key)
);
create index if not exists sync_items_pull_idx on public.sync_items (code, server_at);
alter table public.sync_spaces enable row level security;
alter table public.sync_items enable row level security;

create or replace function public.sync_norm(p_code text) returns text language sql immutable as $$
  select upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'))
$$;

-- New space. Limited to 3 new codes per device per day. The code comes from a cryptographically secure source.
create or replace function public.sync_create(p_device uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  idx int[] := array[0,1,2,3,4,5,7,9,10,11,12,13];   -- skips the fixed bits of a v4 uuid
  b bytea; c text; i int; tries int := 0;
begin
  if p_device is null then return null; end if;
  if (select count(*) from public.sync_spaces where created_by = p_device and created_at > now() - interval '1 day') >= 3 then
    return null;
  end if;
  loop
    b := decode(replace(gen_random_uuid()::text, '-', ''), 'hex');
    c := '';
    for i in 1..12 loop
      c := c || substr(alphabet, 1 + (get_byte(b, idx[i]) % length(alphabet)), 1);
    end loop;
    begin
      insert into public.sync_spaces(code, created_by) values (c, p_device);
      return c;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 5 then raise; end if;
    end;
  end loop;
end $$;

create or replace function public.sync_join(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare c text := public.sync_norm(p_code);
begin
  if length(c) <> 12 then return false; end if;
  update public.sync_spaces set last_seen = now() where code = c;
  return found;
end $$;

-- p_items: [{kind:'cw'|'list', key:'tv:123', data:{...}, deleted:false, updated:1700000000000}, ...]
create or replace function public.sync_push(p_code text, p_items jsonb) returns integer
language plpgsql security definer set search_path = public as $$
declare c text := public.sync_norm(p_code); n integer := 0; it jsonb; k text; kd text;
begin
  if length(c) <> 12 or not exists (select 1 from public.sync_spaces where code = c) then return -1; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 150 then return -2; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    kd := it ->> 'kind'; k := left(it ->> 'key', 60);
    continue when kd not in ('cw', 'list') or coalesce(k, '') = '' or (it ->> 'updated') is null;
    continue when length(coalesce((it -> 'data')::text, '')) > 2500;
    continue when (select count(*) from public.sync_items where code = c) >= 700
                  and not exists (select 1 from public.sync_items where code = c and kind = kd and item_key = k);
    insert into public.sync_items(code, kind, item_key, data, deleted, updated_at)
    values (c, kd, k, it -> 'data', coalesce((it ->> 'deleted')::boolean, false), (it ->> 'updated')::bigint)
    on conflict (code, kind, item_key) do update
      set data = excluded.data, deleted = excluded.deleted, updated_at = excluded.updated_at, server_at = now()
      where public.sync_items.updated_at < excluded.updated_at;
    if found then n := n + 1; end if;
  end loop;
  update public.sync_spaces set last_seen = now() where code = c;
  return n;
end $$;

-- Everything that changed on the server after p_since. The returned cursor is the next p_since.
create or replace function public.sync_pull(p_code text, p_since timestamptz default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c text := public.sync_norm(p_code); cur timestamptz := clock_timestamp() - interval '5 seconds'; out_rows jsonb;
begin
  if length(c) <> 12 or not exists (select 1 from public.sync_spaces where code = c) then
    return jsonb_build_object('ok', false);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'key', item_key, 'data', data, 'deleted', deleted, 'updated', updated_at)), '[]'::jsonb)
    into out_rows
    from (select * from public.sync_items where code = c and (p_since is null or server_at > p_since)
          order by server_at limit 800) s;
  update public.sync_spaces set last_seen = now() where code = c;
  return jsonb_build_object('ok', true, 'cursor', cur, 'items', out_rows);
end $$;

-- Owner tool: forget spaces nobody used for 6 months. Run it by hand now and then.
create or replace function public.admin_sync_cleanup() returns integer
language plpgsql security definer set search_path = public as $$
declare n integer;
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  delete from public.sync_spaces where last_seen < now() - interval '180 days';
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.sync_create(uuid) from public;
revoke all on function public.sync_join(text) from public;
revoke all on function public.sync_push(text, jsonb) from public;
revoke all on function public.sync_pull(text, timestamptz) from public;
revoke all on function public.admin_sync_cleanup() from public;
grant execute on function public.sync_create(uuid) to anon, authenticated;
grant execute on function public.sync_join(text) to anon, authenticated;
grant execute on function public.sync_push(text, jsonb) to anon, authenticated;
grant execute on function public.sync_pull(text, timestamptz) to anon, authenticated;
grant execute on function public.admin_sync_cleanup() to authenticated;

-- =====================================================================
-- 2) SHARED SERVER HEALTH: apps report "this server loaded / failed", everyone reads the last hours' summary.
-- =====================================================================
create table if not exists public.server_health_events (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  device_id uuid not null,
  platform text not null default 'web',
  server text not null,
  ok boolean not null,
  ms integer
);
create index if not exists server_health_created_idx on public.server_health_events (created_at desc);
create index if not exists server_health_server_idx on public.server_health_events (server, created_at desc);
alter table public.server_health_events enable row level security;
drop policy if exists "owner can read health events" on public.server_health_events;
create policy "owner can read health events" on public.server_health_events for select to authenticated using (public.is_laura_admin());

-- Max 120 reports per device per hour. Old events are cleaned up by the function itself now and then.
create or replace function public.health_report(p_device uuid, p_platform text, p_server text, p_ok boolean, p_ms integer)
returns text language plpgsql security definer set search_path = public as $$
begin
  if p_device is null or coalesce(trim(p_server), '') = '' or p_ok is null then return 'invalid'; end if;
  if (select count(*) from public.server_health_events where device_id = p_device and created_at > now() - interval '1 hour') >= 120 then
    return 'limited';
  end if;
  insert into public.server_health_events(device_id, platform, server, ok, ms)
  values (p_device, left(coalesce(p_platform, 'web'), 16), left(p_server, 40), p_ok, case when p_ms between 0 and 120000 then p_ms end);
  if random() < 0.02 then
    delete from public.server_health_events where created_at < now() - interval '3 days';
  end if;
  return 'ok';
end $$;

-- Per server over the last p_hours: how many reports, how many different devices, success rate, median load time.
create or replace function public.health_summary(p_hours integer default 6)
returns table(server text, total integer, devices integer, ok_rate numeric, p50_ms integer)
language sql stable security definer set search_path = public as $$
  select e.server,
         count(*)::integer,
         count(distinct e.device_id)::integer,
         round(avg(case when e.ok then 1 else 0 end)::numeric, 3),
         (percentile_cont(0.5) within group (order by e.ms) filter (where e.ok and e.ms is not null))::integer
  from public.server_health_events e
  where e.created_at > now() - make_interval(hours => least(greatest(p_hours, 1), 48))
  group by e.server
$$;

revoke all on function public.health_report(uuid, text, text, boolean, integer) from public;
revoke all on function public.health_summary(integer) from public;
grant execute on function public.health_report(uuid, text, text, boolean, integer) to anon, authenticated;
grant execute on function public.health_summary(integer) to anon, authenticated;

-- =====================================================================
-- 3) Reports by server (for the LauraAdmin charts)
-- =====================================================================
create or replace function public.admin_report_stats(p_days integer default 14)
returns table(server text, reports integer)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_laura_admin() then raise exception 'not allowed' using errcode = '42501'; end if;
  return query
    select coalesce(nullif(r.server, ''), 'unknown'), count(*)::integer
    from public.app_reports r
    where r.created_at > now() - make_interval(days => least(greatest(p_days, 1), 90))
    group by 1 order by 2 desc limit 12;
end $$;
revoke all on function public.admin_report_stats(integer) from public;
grant execute on function public.admin_report_stats(integer) to authenticated;
