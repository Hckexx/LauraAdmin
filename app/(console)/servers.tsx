import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/src/lib/supabase';
import { c } from '@/src/theme';
import { Btn, Card, Divider, Field, IconBtn, Page, Pill, Section, Seg, Stat, Toggle } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';
import { duration, useLoad } from '@/src/lib/data';
import { checkHealth, IBRAX_ORIGIN, runDiagnostics, wake, type HealthResult, type Probe } from '@/src/lib/ibrax';
import { loadConfig, providersOf, saveConfig, type ConfigKey } from '@/src/lib/config-store';
import { PROVIDER_CATALOG } from '@/src/catalog';

export default function Servers() {
  const { toast, confirm } = useFeedback();
  const [health, setHealth] = React.useState<HealthResult | null>(null);
  const [busy, setBusy] = React.useState<'check' | 'wake' | 'diag' | 'restart' | 'deploy' | null>(null);
  const [elapsed, setElapsed] = React.useState(0);
  const [probes, setProbes] = React.useState<Probe[] | null>(null);
  const cancel = React.useRef({ cancelled: false });
  const cfg = useLoad(loadConfig);
  const [target, setTarget] = React.useState<'web' | 'app' | 'tv'>('web');
  const [order, setOrder] = React.useState<Record<'web' | 'app' | 'tv', string[]>>({ web: [], app: [], tv: [] });
  const [disabled, setDisabled] = React.useState<Record<'web' | 'app' | 'tv', string[]>>({ web: [], app: [], tv: [] });
  const [dirty, setDirty] = React.useState(false);
  const [adOn, setAdOn] = React.useState(true);
  const [adHosts, setAdHosts] = React.useState('');
  const [adSelectors, setAdSelectors] = React.useState('');
  const [adDirty, setAdDirty] = React.useState(false);
  const [adSaving, setAdSaving] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const check = React.useCallback(async () => {
    setBusy('check');
    setHealth(await checkHealth());
    setBusy(null);
  }, []);
  React.useEffect(() => { void check(); return () => { cancel.current.cancelled = true; }; }, [check]);

  React.useEffect(() => {
    const conf = cfg.data?.config;
    if (!conf) return;
    const w = providersOf(conf.web);
    const a = providersOf(conf.app);
    const t = providersOf(conf.tv);
    setOrder({ web: w.order, app: a.order, tv: t.order });
    setDisabled({ web: w.disabled, app: a.disabled, tv: t.disabled });
    setDirty(false);
    const ab = (conf.app.adblock ?? {}) as { enabled?: boolean; hosts?: string[]; selectors?: string[] };
    setAdOn(ab.enabled !== false);
    setAdHosts((ab.hosts ?? []).join('\n'));
    setAdSelectors((ab.selectors ?? []).join('\n'));
    setAdDirty(false);
  }, [cfg.data]);

  async function doWake() {
    cancel.current = { cancelled: false };
    setBusy('wake');
    setElapsed(0);
    const r = await wake(setElapsed, cancel.current, 120);
    setHealth(r);
    setBusy(null);
    toast(r.ok ? `Awake after ${r.ms}ms response.` : 'Still not answering. Render can take up to 2 minutes; try again.', r.ok ? 'good' : 'warn');
  }

  async function diag() {
    setBusy('diag');
    setProbes(await runDiagnostics());
    setBusy(null);
  }

  async function control(action: 'restart' | 'deploy') {
    const ok = await confirm({
      title: action === 'restart' ? 'Restart ibrax?' : 'Redeploy ibrax?',
      message: action === 'restart' ? 'The server will be down for about a minute.' : 'This rebuilds from the latest commit and takes a few minutes.',
      confirmLabel: action === 'restart' ? 'Restart' : 'Redeploy',
      danger: true,
    });
    if (!ok) return;
    setBusy(action);
    const { error } = await supabase.functions.invoke('ibrax-control', { body: { action } });
    setBusy(null);
    if (error) {
      toast('Could not reach the control function. Deploy supabase/functions/ibrax-control first (see README).', 'danger');
      return;
    }
    toast(action === 'restart' ? 'Restart requested.' : 'Redeploy started.');
  }

  const keepalive = !!cfg.data?.config.global.keepalive;
  async function setKeepalive(v: boolean) {
    const err = await saveConfig('global', { keepalive: v });
    if (err) { toast(err, 'danger'); return; }
    toast(v ? 'Keep-alive on. Needs migration 007 to ping.' : 'Keep-alive off.');
    void cfg.reload();
  }

  // Players: known servers first in saved order, then the rest.
  const list = React.useMemo(() => {
    const saved = order[target];
    const known = PROVIDER_CATALOG.map((p) => p.id);
    const ids = [...saved.filter((id) => known.includes(id)), ...known.filter((id) => !saved.includes(id))];
    return ids.map((id) => PROVIDER_CATALOG.find((p) => p.id === id)!);
  }, [order, target]);

  const move = (id: string, dir: -1 | 1) => {
    const ids = list.map((p) => p.id);
    const i = ids.indexOf(id);
    const j = i + dir;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    setOrder((o) => ({ ...o, [target]: ids }));
    setDirty(true);
  };
  const toggleProvider = (id: string, on: boolean) => {
    setDisabled((d) => ({ ...d, [target]: on ? d[target].filter((x) => x !== id) : [...d[target], id] }));
    setDirty(true);
  };
  async function savePlayers() {
    setSaving(true);
    const key: ConfigKey = target;
    const err = await saveConfig(key, { providers: { order: list.map((p) => p.id), disabled: disabled[target] } });
    setSaving(false);
    if (err) { toast(err, 'danger'); return; }
    toast(target === 'web' ? 'Website players saved.' : target === 'tv' ? 'Saved. The TV app applies this the next time it opens.' : 'Saved. The Android app applies this the next time it opens.');
    setDirty(false);
    void cfg.reload();
  }

  async function saveAdblock() {
    setAdSaving(true);
    const lines = (t: string) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
    const err = await saveConfig('app', { adblock: { enabled: adOn, hosts: lines(adHosts), selectors: lines(adSelectors) } });
    setAdSaving(false);
    if (err) { toast(err, 'danger'); return; }
    toast('Ad blocking saved. The app picks it up the next time it opens.');
    setAdDirty(false);
    void cfg.reload();
  }

  const h = health?.data;
  const tone = health ? (health.ok ? 'good' : 'danger') : 'neutral';

  return (
    <Page title="Servers" subtitle="The ibrax media server and the players on the website and app." onRefresh={() => { void check(); void cfg.reload(); }}>
      <Card tone={health?.ok ? 'good' : health ? 'danger' : undefined} style={{ marginTop: 16 }}>
        <View style={s.row}>
          <Pill label={health ? (health.ok ? 'Online' : 'Offline or asleep') : 'Checking'} tone={tone} dot />
          {health?.ok ? <Pill label={`${health.ms} ms`} tone="neutral" /> : null}
          <View style={{ flex: 1 }} />
          <IconBtn icon="refresh" label="Check now" onPress={() => void check()} />
        </View>
        <Text style={s.host} numberOfLines={1}>{IBRAX_ORIGIN}</Text>
        {health && !health.ok ? <Text style={s.hint}>{health.error}. Render's free tier sleeps after about 15 minutes of quiet. Use Wake up.</Text> : null}
        {h ? (
          <View style={[s.row, { marginTop: 14, flexWrap: 'wrap', gap: 18 }]}>
            <Stat label="Version" value={h.version ?? '?'} />
            <Stat label="Up for" value={h.uptimeSeconds != null ? duration(h.uptimeSeconds) : '?'} />
            <Stat label="Cached" value={h.cacheEntries ?? 0} />
            <Stat label="TMDB key" value={h.tmdbTokenConfigured ? 'Set' : 'Missing'} tone={h.tmdbTokenConfigured ? 'good' : 'danger'} />
          </View>
        ) : null}
        <Divider />
        <View style={[s.row, { flexWrap: 'wrap' }]}>
          <Btn label={busy === 'wake' ? `Waking… ${elapsed}s` : 'Wake up'} icon="power" loading={busy === 'wake'} onPress={() => void doWake()} />
          <Btn kind="soft" label="Diagnostics" icon="stethoscope" loading={busy === 'diag'} onPress={() => void diag()} />
          <Btn kind="ghost" label="Restart" icon="restart" loading={busy === 'restart'} onPress={() => void control('restart')} />
          <Btn kind="ghost" label="Redeploy" icon="rocket-launch-outline" loading={busy === 'deploy'} onPress={() => void control('deploy')} />
        </View>
        <Text style={[s.hint, { marginTop: 10 }]}>Restart and Redeploy use a Supabase Edge Function that holds your Render key. Wake up works with no setup.</Text>
      </Card>

      {probes ? (
        <Section title="Diagnostics">
          <Card>
            {probes.map((p, i) => (
              <View key={p.path}>
                {i ? <Divider /> : null}
                <View style={s.row}>
                  <Pill label={p.ok ? 'OK' : 'Fail'} tone={p.ok ? 'good' : 'danger'} dot />
                  <Text style={s.probe}>{p.label}</Text>
                  <View style={{ flex: 1 }} />
                  <Text style={s.hint}>{p.ms} ms</Text>
                </View>
                {p.detail ? <Text style={[s.hint, { color: c.danger, marginTop: 4 }]}>{p.detail}</Text> : null}
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      <Section title="Keep awake" hint="Pings the server every 10 minutes so Render never puts it to sleep.">
        <Card>
          <Toggle label="Keep-alive" hint="Needs migration 007 (pg_cron). Free, runs inside Supabase." value={keepalive} onChange={(v) => void setKeepalive(v)} disabled={!cfg.data || cfg.data.missing} />
        </Card>
      </Section>

      <Section title="Players" hint="Switch servers off or change their order. Saved settings reach people on their next load.">
        <Card>
          {cfg.data?.missing ? <Text style={[s.hint, { color: c.warn, marginBottom: 12 }]}>Run migration 005 to enable remote settings.</Text> : null}
          <Seg<'web' | 'app' | 'tv'> value={target} onChange={setTarget} options={[{ id: 'web', label: 'Website' }, { id: 'app', label: 'Phone app' }, { id: 'tv', label: 'TV app' }]} />
          <View style={{ marginTop: 8 }}>
            {list.map((p, i) => {
              const on = !disabled[target].includes(p.id);
              return (
                <View key={p.id}>
                  {i ? <Divider /> : null}
                  <View style={s.row}>
                    <Text style={s.rank}>{i + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={[s.probe, !on && { color: c.faint }]}>{p.name}</Text>
                      {p.note ? <Text style={s.hint}>{p.note}</Text> : null}
                    </View>
                    <IconBtn icon="chevron-up" label="Move up" onPress={() => move(p.id, -1)} />
                    <IconBtn icon="chevron-down" label="Move down" onPress={() => move(p.id, 1)} />
                    <Toggle label="" value={on} onChange={(v) => toggleProvider(p.id, v)} />
                  </View>
                </View>
              );
            })}
          </View>
          <Btn label="Save players" icon="content-save-outline" loading={saving} disabled={!dirty || !!cfg.data?.missing} onPress={() => void savePlayers()} style={{ marginTop: 16 }} />
        </Card>
      </Section>
      <Section title="Ad blocking (Android app)" hint="Hides pop-ups and invisible click traps in players. Never touches the video.">
        <Card>
          <Toggle label="Block ads for everyone" hint="Turn off if a server stops playing. People can also switch it off in their Profile." value={adOn} onChange={(v) => { setAdOn(v); setAdDirty(true); }} disabled={!cfg.data || cfg.data.missing} />
          <Divider />
          <Field label="Extra ad domains" hint="One per line, e.g. annoying-ads.com. Requests and frames from these are dropped." mono multiline value={adHosts} onChangeText={(t) => { setAdHosts(t); setAdDirty(true); }} autoCapitalize="none" autoCorrect={false} />
          <View style={{ height: 12 }} />
          <Field label="Extra elements to hide (CSS selectors)" hint="One per line, e.g. .banner-overlay or #promo" mono multiline value={adSelectors} onChangeText={(t) => { setAdSelectors(t); setAdDirty(true); }} autoCapitalize="none" autoCorrect={false} />
          <Btn label="Save ad blocking" icon="content-save-outline" loading={adSaving} disabled={!adDirty || !!cfg.data?.missing} onPress={() => void saveAdblock()} style={{ marginTop: 16 }} />
        </Card>
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  host: { color: c.muted, fontSize: 13, marginTop: 10, fontFamily: 'monospace' },
  hint: { color: c.faint, fontSize: 12.5, lineHeight: 18, marginTop: 6 },
  probe: { color: c.ink, fontSize: 15, fontWeight: '600' },
  rank: { color: c.faint, width: 18, fontSize: 13, fontWeight: '700' },
});
