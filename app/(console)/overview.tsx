import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { supabase } from '@/src/lib/supabase';
import { c, radius } from '@/src/theme';
import { Btn, Card, Dot, Divider, Page, Pill, Section, Stat, useWide } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';
import { duration, fetchAnnouncements, fetchReleases, fetchStats, phaseOf, useLoad } from '@/src/lib/data';
import { checkHealth, IBRAX_ORIGIN, type HealthResult } from '@/src/lib/ibrax';

function Bars({ data }: { data: { label: string; value: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <View style={s.bars}>
      {data.map((d, i) => (
        <View key={d.label + i} style={s.barCol}>
          <Text style={s.barValue}>{d.value || ''}</Text>
          <View style={[s.bar, { height: Math.max(3, (d.value / max) * 70), backgroundColor: i === data.length - 1 ? c.accent : 'rgba(229,184,105,0.35)' }]} />
          <Text style={s.barLabel}>{d.label}</Text>
        </View>
      ))}
    </View>
  );
}

export default function Overview() {
  const wide = useWide();
  const { toast } = useFeedback();
  const ann = useLoad(fetchAnnouncements, { interval: 60_000 });
  const rel = useLoad(fetchReleases, { interval: 120_000 });
  const st = useLoad(fetchStats, { interval: 30_000 });
  const [health, setHealth] = React.useState<HealthResult | null>(null);
  const [checking, setChecking] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);

  const runCheck = React.useCallback(async () => {
    setChecking(true);
    setHealth(await checkHealth());
    setChecking(false);
  }, []);
  React.useEffect(() => { void runCheck(); }, [runCheck]);

  const maintenance = (ann.data ?? []).find((a) => a.maintenance_mode && phaseOf(a) === 'live');
  const liveCount = (ann.data ?? []).filter((a) => phaseOf(a) === 'live').length;
  const current = (rel.data ?? []).find((r) => r.is_active && r.platform === 'android');
  const stats = st.data?.stats;
  const daily = st.data?.daily ?? [];

  async function endMaintenance() {
    if (!maintenance) return;
    const { error } = await supabase.from('app_announcements').update({ is_active: false }).eq('id', maintenance.id);
    if (error) { toast(error.message, 'danger'); return; }
    toast('Maintenance is off. LauraTV is open again.');
    void ann.reload();
  }

  const refresh = async () => { setRefreshing(true); await Promise.all([ann.reload(), rel.reload(), st.reload(), runCheck()]); setRefreshing(false); };

  const statusCard = (
    <Card tone={maintenance ? 'warn' : undefined}>
      <View style={s.row}>
        <View style={[s.iconTile, { backgroundColor: maintenance ? c.warnSoft : c.goodSoft }]}>
          <MaterialCommunityIcons name={maintenance ? 'wrench-clock' : 'check-decagram-outline'} size={24} color={maintenance ? c.warn : c.good} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.bigTitle}>{maintenance ? 'Maintenance is on' : 'LauraTV is live'}</Text>
          <Text style={s.muted}>{maintenance ? `${maintenance.title}. Visitors see the maintenance screen.` : 'The app and the website are open to everyone.'}</Text>
        </View>
      </View>
      <View style={{ marginTop: 16 }}>
        {maintenance
          ? <Btn label="Turn maintenance off" icon="power" onPress={endMaintenance} />
          : <Btn label="Start maintenance" icon="wrench-clock" kind="soft" onPress={() => router.push({ pathname: '/broadcast', params: { new: 'maintenance' } } as never)} />}
      </View>
    </Card>
  );

  const serverCard = (
    <Card>
      <View style={s.row}>
        <Dot tone={checking ? 'neutral' : health?.ok ? 'good' : 'danger'} size={11} />
        <View style={{ flex: 1 }}>
          <Text style={s.cardTitle}>Media server</Text>
          <Text style={s.muted}>{checking ? 'Checking…' : health?.ok ? `Online, answered in ${health.ms} ms` : `${health?.error ?? 'Unknown'}. It may be asleep.`}</Text>
        </View>
      </View>
      {health?.ok && health.data ? (
        <Text style={[s.muted, { marginTop: 10 }]}>
          v{health.data.version ?? '?'} · up {duration(health.data.uptimeSeconds ?? 0)} · {health.data.cacheEntries ?? 0} cached
          {health.data.tmdbTokenConfigured === false ? ' · TMDB key missing' : ''}
        </Text>
      ) : null}
      <View style={[s.row, { marginTop: 14, gap: 10 }]}>
        <Btn label="Check" icon="refresh" kind="soft" small onPress={runCheck} loading={checking} />
        <Btn label="Wake or manage" kind="ghost" small onPress={() => router.replace('/servers' as never)} />
      </View>
      <Text style={[s.hint, { marginTop: 10 }]}>{IBRAX_ORIGIN.replace('https://', '')}</Text>
    </Card>
  );

  const audienceCard = (
    <Card>
      <View style={s.row}>
        <Dot tone="good" />
        <Text style={s.cardTitle}>Audience</Text>
      </View>
      {st.data?.error ? (
        <Text style={[s.muted, { marginTop: 10 }]}>Stats are not available yet. Run migration 003 in Supabase. ({st.data.error})</Text>
      ) : (
        <>
          <Text style={s.huge}>{stats ? stats.online_now : '…'}</Text>
          <Text style={s.muted}>online right now</Text>
          {stats?.by_platform && stats.by_platform.length > 0 ? (
            <View style={[s.row, { marginTop: 16, gap: 10 }]}>
              {stats.by_platform.map((p) => (
                <View key={p.platform} style={s.platform}>
                  <View style={s.row}><MaterialCommunityIcons name={p.platform === 'web' ? 'web' : p.platform === 'tv' ? 'television' : 'android'} size={16} color={p.platform === 'web' ? c.accent : p.platform === 'tv' ? c.accent : c.good} /><Text style={s.muted}>{p.platform === 'web' ? 'Website' : p.platform === 'tv' ? 'TV app' : 'Phone app'}</Text></View>
                  <Text style={s.platformValue}>{p.online_now}</Text>
                  <Text style={s.hint}>{p.today} today · {p.total} total</Text>
                </View>
              ))}
            </View>
          ) : null}
          <Divider />
          <View style={s.row}>
            <Stat label="Today" value={stats?.today ?? '…'} />
            <Stat label="7 days" value={stats?.week ?? '…'} />
            <Stat label="New today" value={stats?.new_today ?? '…'} />
            <Stat label="All time" value={stats?.total ?? '…'} />
          </View>
          {daily.length > 0 ? (
            <>
              <Divider />
              <Text style={s.muted}>Active per day, last 14 days</Text>
              <Bars data={daily.map((d) => ({ label: d.day.slice(8), value: d.users }))} />
            </>
          ) : null}
          {stats && stats.versions.length > 0 ? (
            <>
              <Divider />
              <Text style={s.muted}>Android versions in use, last 7 days</Text>
              {stats.versions.slice(0, 5).map((v) => {
                const max = Math.max(...stats.versions.map((x) => x.users), 1);
                return (
                  <View key={String(v.version_code)} style={[s.row, { marginTop: 10 }]}>
                    <Text style={[s.muted, { width: 64 }]}>code {v.version_code ?? '?'}</Text>
                    <View style={s.track}><View style={[s.fill, { width: `${Math.max(6, (v.users / max) * 100)}%` }]} /></View>
                    <Text style={[s.muted, { width: 32, textAlign: 'right' }]}>{v.users}</Text>
                  </View>
                );
              })}
            </>
          ) : null}
        </>
      )}
    </Card>
  );

  return (
    <Page title="Overview" subtitle="Everything that reaches your viewers, in one place." refreshing={refreshing} onRefresh={refresh}>
      <View style={[{ marginTop: 22, gap: 16 }, wide && { flexDirection: 'row', alignItems: 'flex-start' }]}>
        <View style={[{ gap: 16 }, wide && { width: 380 }]}>
          {statusCard}
          {serverCard}
          <Card>
            <Text style={s.cardTitle}>At a glance</Text>
            <View style={[s.row, { marginTop: 12 }]}>
              <Stat label="Live notices" value={liveCount} />
              <Stat label="Current app" value={current ? `v${current.version_name}` : 'None'} tone={current ? undefined : 'warn'} />
            </View>
          </Card>
        </View>
        <View style={{ flex: 1 }}>{audienceCard}</View>
      </View>
      <Section title="Quick actions">
        <View style={[s.row, { gap: 10, flexWrap: 'wrap' }]}>
          <Btn label="New announcement" icon="bullhorn-outline" kind="soft" onPress={() => router.push({ pathname: '/broadcast', params: { new: '1' } } as never)} />
          <Btn label="New release" icon="package-variant-plus" kind="soft" onPress={() => router.push({ pathname: '/releases', params: { new: '1' } } as never)} />
          <Pill label={`${(ann.data ?? []).length} announcements saved`} />
        </View>
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  iconTile: { width: 46, height: 46, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  bigTitle: { color: c.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  cardTitle: { color: c.ink, fontSize: 16, fontWeight: '700' },
  muted: { color: c.muted, fontSize: 13.5, lineHeight: 19 },
  hint: { color: c.faint, fontSize: 12.5 },
  huge: { color: c.ink, fontSize: 56, fontWeight: '800', letterSpacing: -2, marginTop: 8 },
  platform: { flex: 1, backgroundColor: c.bg, borderRadius: radius.md, borderWidth: 1, borderColor: c.line, padding: 12, gap: 4 },
  platformValue: { color: c.ink, fontSize: 24, fontWeight: '800' },
  bars: { flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 110, marginTop: 10 },
  barCol: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  bar: { width: '100%', borderRadius: 4 },
  barValue: { color: c.faint, fontSize: 10 },
  barLabel: { color: c.faint, fontSize: 10 },
  track: { flex: 1, height: 8, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.07)', overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: c.accent },
});
