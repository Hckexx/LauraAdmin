import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/src/lib/supabase';
import { c } from '@/src/theme';
import { Card, Empty, Page, Pill, Spinner } from '@/src/ui/Primitives';
import { ago, useLoad, type AuditRow } from '@/src/lib/data';
import type { Tone } from '@/src/theme';

const TABLE: Record<string, string> = { app_announcements: 'Broadcast', app_releases: 'Release', app_config: 'Settings' };
const ACTION_TONE: Record<string, Tone> = { INSERT: 'good', UPDATE: 'info', DELETE: 'danger' };
const ACTION_LABEL: Record<string, string> = { INSERT: 'Added', UPDATE: 'Changed', DELETE: 'Deleted' };

async function fetchAudit(): Promise<{ rows: AuditRow[]; missing: boolean }> {
  const { data, error } = await supabase.from('admin_audit').select('*').order('at', { ascending: false }).limit(100);
  if (error) return { rows: [], missing: true };
  return { rows: (data ?? []) as AuditRow[], missing: false };
}

export default function Activity() {
  const q = useLoad(fetchAudit, { interval: 60_000 });
  const rows = q.data?.rows ?? [];
  return (
    <Page title="Activity" subtitle="Everything changed from the console, newest first." onRefresh={() => void q.reload()}>
      <View style={{ marginTop: 16, gap: 10 }}>
        {q.loading ? <Spinner /> : null}
        {q.data?.missing ? (
          <Card tone="warn"><Text style={s.warn}>Run migration 006 in the Supabase SQL editor to start recording activity.</Text></Card>
        ) : null}
        {!q.loading && !q.data?.missing && !rows.length ? <Empty icon="history" title="Nothing yet" text="Changes you make will show up here." /> : null}
        {rows.map((r) => (
          <Card key={r.id} style={{ paddingVertical: 14 }}>
            <View style={s.row}>
              <Pill label={ACTION_LABEL[r.action] ?? r.action} tone={ACTION_TONE[r.action] ?? 'neutral'} dot />
              <Pill label={TABLE[r.table_name] ?? r.table_name} tone="neutral" />
              <View style={{ flex: 1 }} />
              <Text style={s.time}>{ago(r.at)}</Text>
            </View>
            {r.summary ? <Text style={s.summary} numberOfLines={2}>{r.summary}</Text> : null}
          </Card>
        ))}
      </View>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  summary: { color: c.ink, fontSize: 14.5, marginTop: 10 },
  time: { color: c.faint, fontSize: 12.5 },
  warn: { color: c.warn, fontSize: 14, lineHeight: 20 },
});
