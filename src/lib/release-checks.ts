/** Pre-flight checks for a release row. Pure on purpose, so it is easy to test. */
export type CheckLevel = 'error' | 'warn' | 'ok';
export type Check = { level: CheckLevel; text: string };
type Existing = { id: string; platform: string; version_code: number; version_name: string; is_active: boolean };
type Input = { id: string | null; platform: 'android' | 'tv'; url: string; name: string; code: string; notes: string; mandatory: boolean; current: boolean };

const parts = (v: string) => v.split('.').map((n) => parseInt(n, 10) || 0);
export function cmpVersion(a: string, b: string): number {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] ?? 0) - (y[i] ?? 0); if (d) return d < 0 ? -1 : 1; }
  return 0;
}

export function releaseChecks(d: Input, all: Existing[]): Check[] {
  const out: Check[] = [];
  const label = d.platform === 'tv' ? 'TV' : 'phone';
  const url = d.url.trim();
  const code = Number(d.code);
  const same = all.filter((r) => r.platform === d.platform && r.id !== d.id);
  const top = same.reduce<Existing | null>((m, r) => (!m || r.version_code > m.version_code ? r : m), null);
  const current = same.find((r) => r.is_active) ?? null;
  const isTvFile = /-tv-|lauratv-tv|\btv\b.*\.apk/i.test(url.split('/').pop() ?? '');

  if (!/^https:\/\//i.test(url)) out.push({ level: 'error', text: 'The APK link must start with https://' });
  else if (!/\.apk(\?|#|$)/i.test(url)) out.push({ level: 'warn', text: 'The link does not end in .apk. Check it opens the file itself, not a web page.' });
  if (url && d.platform === 'android' && isTvFile) out.push({ level: 'error', text: 'This file name looks like the TV build, but the platform is Phone app.' });
  if (url && d.platform === 'tv' && !isTvFile && /lauratv\.apk$/i.test(url)) out.push({ level: 'error', text: 'This file name looks like the phone build, but the platform is TV app.' });

  if (!/^\d+\.\d+\.\d+$/.test(d.name.trim())) out.push({ level: 'warn', text: 'Version name is usually like 1.21.0.' });
  if (!Number.isInteger(code) || code <= 0) out.push({ level: 'error', text: 'Version code must be a whole number above 0.' });
  else {
    if (same.some((r) => r.version_code === code)) out.push({ level: 'error', text: `A ${label} release with build ${code} already exists.` });
    else if (top && code < top.version_code) out.push({ level: 'warn', text: `Build ${code} is lower than your newest ${label} build (${top.version_code}). Phones with the newer build will never be offered it.` });
    else if (top && code === top.version_code + 0) out.push({ level: 'ok', text: '' });
    if (current && d.current && code < current.version_code) out.push({ level: 'error', text: `Build ${code} is lower than the current ${label} build (${current.version_code}). That would be a downgrade, and nobody would update.` });
    if (top && code > top.version_code + 5) out.push({ level: 'warn', text: `Build jumps from ${top.version_code} to ${code}. Is that on purpose?` });
  }
  if (current && cmpVersion(d.name.trim(), current.version_name) < 0 && d.current) out.push({ level: 'warn', text: `Version ${d.name.trim()} is older than the current ${current.version_name}.` });
  if (!d.notes.trim()) out.push({ level: 'warn', text: 'No "What\'s new" text. People see an empty update note.' });
  if (d.mandatory && d.current) out.push({ level: 'warn', text: 'Mandatory: everyone on an older build is blocked until they update.' });
  if (d.current && !d.id) out.push({ level: 'ok', text: 'Remember to upload the APK to the release first, then add this row.' });
  return out.filter((c) => c.text);
}
