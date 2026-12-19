-- Keeps the ibrax server awake. Runs inside Supabase for free.
-- Turn it on or off from LauraAdmin > Servers > Keep-alive (it only pings while that switch is on).
-- Optional: set the server address with  update app_config set value = value || '{"ibrax_url":"https://your-server.onrender.com"}' where key = 'global';

create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function public.ibrax_keepalive()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare cfg jsonb; url text;
begin
  select value into cfg from public.app_config where key = 'global';
  if coalesce((cfg->>'keepalive')::boolean, false) is not true then return; end if;
  url := coalesce(nullif(cfg->>'ibrax_url', ''), 'https://ibrax-server.onrender.com');
  perform net.http_get(url => rtrim(url, '/') || '/health');
end;
$$;
revoke all on function public.ibrax_keepalive() from public;

do $$ begin
  perform cron.unschedule('ibrax-keepalive');
exception when others then null; end $$;

select cron.schedule('ibrax-keepalive', '*/10 * * * *', $$select public.ibrax_keepalive()$$);
