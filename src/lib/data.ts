import React from 'react';
import { supabase } from '@/src/lib/supabase';

export type Audience = 'all' | 'android' | 'web' | 'tv';
export const AUDIENCE_LABEL: Record<Audience, string> = { all: 'Everyone', android: 'Android app', web: 'Website', tv: 'TV app' };
export const PLATFORM_LABEL: Record<string, string> = { android: 'Phone app', tv: 'TV app', web: 'Website', ios: 'iOS' };

export type Announcement = {
  id: string; title: string; message: string; type: 'info' | 'warning' | 'maintenance';
  maintenance_mode: boolean; is_active: boolean; starts_at: string | null; ends_at: string | null;
  platform?: Audience; created_at: string;
};
export type Release = {
  id: string; platform: 'android' | 'ios' | 'web' | 'tv'; version_name: string; version_code: number;
  release_notes: string | null; apk_path: string | null; published_at: string | null; is_active: boolean;
  is_mandatory?: boolean; created_at: string;
};
export type PlatformStats = { platform: 'android' | 'web' | 'tv'; online_now: number; today: number; total: number };
export type Stats = {
  online_now: number; today: number; week: number; total: number; new_today: number;
  versions: { version_code: number; users: number }[]; by_platform?: PlatformStats[];
};
export type DailyPoint = { day: string; users: number };
export type AuditRow = { id: number; at: string; table_name: string; action: string; summary: string | null };

export type Phase = 'live' | 'scheduled' | 'ended' | 'off';
export function phaseOf(a: Pick<Announcement, 'is_active' | 'starts_at' | 'ends_at'>): Phase {
  if (!a.is_active) return 'off';
  const now = Date.now();
  if (a.starts_at && new Date(a.starts_at).getTime() > now) return 'scheduled';
  if (a.ends_at && new Date(a.ends_at).getTime() <= now) return 'ended';
  return 'live';
}

const pad2 = (n: number) => String(n).padStart(2, '0');
export function toLocalInput(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}
/** '' -> null (no limit). undefined when the text is not "YYYY-MM-DD HH:MM". */
export function fromLocalInput(value: string): string | null | undefined {
  const v = value.trim();
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(v);
  if (!m) return undefined;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
export const inMinutes = (min: number) => toLocalInput(new Date(Date.now() + min * 60_000).toISOString());
export function tomorrowAt(hour: number): string {
  const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(hour, 0, 0, 0);
  return toLocalInput(d.toISOString());
}
export const fmtDate = (iso: string) => new Date(iso).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export function scheduleText(a: Pick<Announcement, 'starts_at' | 'ends_at'>): string | null {
  if (a.starts_at && a.ends_at) return `Shows ${fmtDate(a.starts_at)} to ${fmtDate(a.ends_at)}`;
  if (a.starts_at) return `Starts ${fmtDate(a.starts_at)}`;
  if (a.ends_at) return `Hides ${fmtDate(a.ends_at)}`;
  return null;
}
export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
export function duration(sec: number): string {
  if (sec < 90) return `${Math.round(sec)}s`;
  if (sec < 5400) return `${Math.round(sec / 60)} min`;
  if (sec < 172800) return `${(sec / 3600).toFixed(1)} h`;
  return `${Math.floor(sec / 86400)} d`;
}

/** Pulls "1.15.0" and 17 out of file names like LauraTV-1.15.0-vc17-release.apk. */
/** A file like LauraTV-TV-1.4.1-vc7-release.apk is the TV build. */
export function looksLikeTv(url: string): boolean {
  return /[-_/.]tv[-_.]/i.test(url.split('?')[0].split('/').pop() ?? '');
}

export function parseApkName(url: string): { name?: string; code?: string } {
  const m = /(\d+(?:\.\d+){1,3})[-_]?vc(\d+)/i.exec(url) ?? /LauraTV[-_](\d+(?:\.\d+){1,3})/i.exec(url);
  return m ? { name: m[1], code: m[2] } : {};
}

/** Loads data once, optionally refreshes on an interval, and exposes reload(). Errors never throw. */
export function useLoad<T>(fn: () => Promise<T>, opts: { interval?: number; deps?: React.DependencyList } = {}) {
  const [data, setData] = React.useState<T | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);
  const fnRef = React.useRef(fn);
  fnRef.current = fn;
  const alive = React.useRef(true);

  const reload = React.useCallback(async () => {
    try {
      const v = await fnRef.current();
      if (alive.current) { setData(v); setError(null); }
    } catch (e) {
      if (alive.current) setError(e instanceof Error ? e.message : String(e));
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    alive.current = true;
    void reload();
    const t = opts.interval ? setInterval(() => void reload(), opts.interval) : null;
    return () => { alive.current = false; if (t) clearInterval(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, opts.deps ?? []);

  return { data, error, loading, reload };
}

export async function fetchAnnouncements(): Promise<Announcement[]> {
  const { data, error } = await supabase.from('app_announcements').select('*').order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as Announcement[];
}
export async function fetchReleases(): Promise<Release[]> {
  const { data, error } = await supabase.from('app_releases').select('*').order('version_code', { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as Release[];
}
export async function fetchStats(): Promise<{ stats: Stats | null; daily: DailyPoint[]; error: string | null }> {
  const [s, d] = await Promise.all([supabase.rpc('admin_stats'), supabase.rpc('admin_daily_active', { p_days: 14 })]);
  return {
    stats: s.error ? null : (s.data as Stats),
    daily: !d.error && Array.isArray(d.data) ? (d.data as DailyPoint[]) : [],
    error: s.error ? s.error.message : null,
  };
}

export type WatchStats = {
  total_seconds: number; today_seconds: number; week_seconds: number; month_seconds: number;
  by_platform: { platform: string; seconds: number }[]; daily: { day: string; seconds: number }[];
};
export async function fetchWatch(): Promise<{ stats: WatchStats | null; error: string | null }> {
  const r = await supabase.rpc('admin_watch_stats', { p_days: 14 });
  return { stats: r.error ? null : (r.data as WatchStats), error: r.error ? r.error.message : null };
}
export type StorageInfo = { db_bytes: number; limit_bytes: number; tables: { name: string; bytes: number; rows: number }[] };
export async function fetchStorage(): Promise<{ info: StorageInfo | null; error: string | null }> {
  const r = await supabase.rpc('admin_storage');
  return { info: r.error ? null : (r.data as StorageInfo), error: r.error ? r.error.message : null };
}
/** "12.5 h", "340 h", "2 min": watch time for people, not for computers. */
export function hoursText(sec: number): string {
  if (sec < 90) return `${Math.round(sec)} s`;
  if (sec < 3600) return `${Math.round(sec / 60)} min`;
  const h = sec / 3600;
  return h < 100 ? `${h.toFixed(1)} h` : `${Math.round(h).toLocaleString()} h`;
}
export function bytesText(b: number): string {
  if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}
