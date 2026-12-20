import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/src/lib/supabase';
import { c } from '@/src/theme';
import type { Tone } from '@/src/theme';
import { Btn, Card, Empty, Page, Pill, Seg, Spinner } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';
import { ago, useLoad } from '@/src/lib/data';

type Report = {
  id: string; created_at: string; platform: string; version_code: number | null; title: string; subtitle: string | null;
  media_type: string | null; media_id: string | null; server: string | null; reason: string; message: string | null;
  status: 'new' | 'seen' | 'fixed';
};
type Filter = 'new' | 'all';

const STATUS_TONE: Record<Report['status'], Tone> = { new: 'warn', seen: 'info', fixed: 'good' };
const PLATFORM: Record<string, string> = { android: 'Phone app', tv: 'TV app', web: 'Website' };

async function fetchReports(): Promise<{ rows: Report[]; missing: boolean }> {
  const { data, error } = await supabase.from('app_reports').select('*').order('created_at', { ascending: false }).limit(150);
  if (error) return { rows: [], missing: true };
  return { rows: (data ?? []) as Report[], missing: false };
}

export default function Reports() {
  const { toast, confirm } = useFeedback();
  const q = useLoad(fetchReports, { interval: 60_000 });
  const [filter, setFilter] = React.useState<Filter>('new');

  const all = q.data?.rows ?? [];
  const rows = filter === 'new' ? all.filter((r) => r.status === 'new') : all;

  // "Which server fails most" at a glance
  const byServer = React.useMemo(() => {
    const m = new Map<string, number>();
    for (const r of all.filter((x) => x.status !== 'fixed')) m.set(r.server || 'unknown', (m.get(r.server || 'unknown') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [all]);

  async function setStatus(r: Report, status: Report['status']) {
    const { error } = await supabase.from('app_reports').update({ status }).eq('id', r.id);
    if (error) { toast(error.message, 'danger'); return; }
    void q.reload();
  }
  async function remove(r: Report) {
    const ok = await confirm({ title: 'Delete this report?', message: r.title, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('app_reports').delete().eq('id', r.id);
    if (error) { toast(error.message, 'danger'); return; }
    void q.reload();
  }

  return (
    <Page title="Reports" subtitle="Problems people report from the player. Mark them as seen or fixed." onRefresh={() => void q.reload()}>
      <View style={{ marginTop: 16, gap: 12 }}>
        <Seg<Filter> value={filter} onChange={setFilter} options={[{ id: 'new', label: 'New' }, { id: 'all', label: 'All' }]} />
        {byServer.length > 0 ? (
          <Card>
            <Text style={s.hint}>Open reports by server</Text>
            <View style={[s.row, { marginTop: 8 }]}>
              {byServer.map(([name, n]) => <Pill key={name} label={`${name} · ${n}`} tone="warn" />)}
            </View>
          </Card>
        ) : null}
        {q.loading ? <Spinner /> : null}
        {q.data?.missing ? (
          <Card tone="warn"><Text style={s.warn}>Run migration 009 in the Supabase SQL editor to start receiving reports.</Text></Card>
        ) : null}
        {!q.loading && !q.data?.missing && !rows.length ? <Empty icon="flag-outline" title="No reports" text={filter === 'new' ? 'Nothing new. All clear.' : 'Reports will show up here.'} /> : null}
        {rows.map((r) => (
          <Card key={r.id}>
            <View style={s.row}>
              <Pill label={r.status} tone={STATUS_TONE[r.status]} dot />
              <Pill label={PLATFORM[r.platform] ?? r.platform} tone="neutral" />
              <View style={{ flex: 1 }} />
              <Text style={s.time}>{ago(r.created_at)}</Text>
            </View>
            <Text style={s.title}>{r.title}{r.subtitle ? ` · ${r.subtitle}` : ''}</Text>
            <Text style={s.meta}>{r.reason} · {r.server || 'unknown server'}{r.version_code ? ` · build ${r.version_code}` : ''}</Text>
            {r.message ? <Text style={s.message}>{r.message}</Text> : null}
            <View style={[s.row, { marginTop: 12 }]}>
              {r.status === 'new' ? <Btn small kind="soft" label="Seen" icon="eye-outline" onPress={() => void setStatus(r, 'seen')} /> : null}
              {r.status !== 'fixed' ? <Btn small label="Fixed" icon="check" onPress={() => void setStatus(r, 'fixed')} /> : null}
              <View style={{ flex: 1 }} />
              <Btn small kind="soft" label="Delete" icon="trash-can-outline" onPress={() => void remove(r)} />
            </View>
          </Card>
        ))}
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { color: c.ink, fontSize: 16, fontWeight: '700', marginTop: 10 },
  meta: { color: c.muted, fontSize: 13, marginTop: 4 },
  message: { color: c.ink, fontSize: 14, lineHeight: 20, marginTop: 8 },
  time: { color: c.faint, fontSize: 12.5 },
  hint: { color: c.faint, fontSize: 12.5 },
  warn: { color: c.warn, fontSize: 14, lineHeight: 20 },
});
