/** Talks to the ibrax media server directly from the admin (its CORS is open, and /health needs no key). */
const API = (process.env.EXPO_PUBLIC_API_BASE_URL || 'https://ibrax-server.onrender.com/api/v1').replace(/\/+$/, '');
export const IBRAX_API = API;
export const IBRAX_ORIGIN = API.replace(/\/api\/v\d+$/, '');

export type Health = {
  status?: string; version?: string; uptimeSeconds?: number; cacheEntries?: number;
  tmdbTokenConfigured?: boolean; features?: string[]; animeSources?: string[]; animeMap?: Record<string, unknown>;
};
export type HealthResult = { ok: boolean; ms: number; data?: Health; error?: string };

async function timed(url: string, timeoutMs: number): Promise<{ ok: boolean; ms: number; status: number; json?: unknown; error?: string }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const t0 = Date.now();
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } });
    let json: unknown;
    try { json = await res.json(); } catch { /* not JSON */ }
    return { ok: res.ok, ms: Date.now() - t0, status: res.status, json };
  } catch (e) {
    const aborted = e instanceof Error && e.name === 'AbortError';
    return { ok: false, ms: Date.now() - t0, status: 0, error: aborted ? 'No answer (asleep or down)' : 'Could not connect' };
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHealth(timeoutMs = 10_000): Promise<HealthResult> {
  const r = await timed(`${IBRAX_ORIGIN}/health`, timeoutMs);
  if (!r.ok) return { ok: false, ms: r.ms, error: r.error ?? `HTTP ${r.status}` };
  return { ok: true, ms: r.ms, data: (r.json ?? {}) as Health };
}

/** Keeps pinging /health until the server answers, so Render's free tier wakes up. */
export async function wake(onTick: (elapsedSec: number) => void, signal: { cancelled: boolean }, maxSec = 120): Promise<HealthResult> {
  const t0 = Date.now();
  let last: HealthResult = { ok: false, ms: 0, error: 'Timed out' };
  while (!signal.cancelled && (Date.now() - t0) / 1000 < maxSec) {
    onTick(Math.round((Date.now() - t0) / 1000));
    last = await checkHealth(8_000);
    if (last.ok) return last;
    await new Promise((r) => setTimeout(r, 2_000));
  }
  return last;
}

export type Probe = { label: string; path: string; ok: boolean; ms: number; detail?: string };
const PROBES: { label: string; path: string }[] = [
  { label: 'Trending movies', path: '/trending/movies' },
  { label: 'Popular series', path: '/tv/popular' },
  { label: 'Genres', path: '/movies/genres' },
  { label: 'Anime home', path: '/anime/home' },
];

/** Hits a handful of real endpoints so a broken TMDB key or Jikan outage is obvious. */
export async function runDiagnostics(): Promise<Probe[]> {
  return Promise.all(PROBES.map(async (p) => {
    const r = await timed(`${API}${p.path}`, 30_000);
    const body = r.json as { success?: boolean; error?: { message?: string } } | undefined;
    const ok = r.ok && body?.success !== false;
    return { ...p, ok, ms: r.ms, detail: ok ? undefined : body?.error?.message ?? r.error ?? `HTTP ${r.status}` };
  }));
}
