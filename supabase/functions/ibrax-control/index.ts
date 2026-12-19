// Restart or redeploy the ibrax server on Render, for the signed-in LauraTV owner only.
// Secrets:  supabase secrets set RENDER_API_KEY=rnd_xxx RENDER_SERVICE_ID=srv-xxx
// Deploy:   supabase functions deploy ibrax-control
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const auth = req.headers.get('Authorization') ?? '';
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: auth } },
    });
    const { data: ok, error } = await supabase.rpc('is_laura_admin');
    if (error || ok !== true) return json({ error: 'Not allowed' }, 403);

    const { action } = await req.json();
    if (action !== 'restart' && action !== 'deploy') return json({ error: 'Unknown action' }, 400);

    const key = Deno.env.get('RENDER_API_KEY');
    const id = Deno.env.get('RENDER_SERVICE_ID');
    if (!key || !id) return json({ error: 'RENDER_API_KEY or RENDER_SERVICE_ID is not set' }, 500);

    const url = `https://api.render.com/v1/services/${id}/${action === 'restart' ? 'restart' : 'deploys'}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json', 'Content-Type': 'application/json' },
      body: action === 'deploy' ? JSON.stringify({ clearCache: 'do_not_clear' }) : undefined,
    });
    if (!res.ok) return json({ error: `Render said ${res.status}` }, 502);
    return json({ ok: true });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : 'Failed' }, 500);
  }
});
