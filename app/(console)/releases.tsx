import React from 'react';
import { releaseChecks } from '@/src/lib/release-checks';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/src/lib/supabase';
import { c } from '@/src/theme';
import { Btn, Card, Empty, Field, IconBtn, Page, Pill, Seg, Spinner, Toggle } from '@/src/ui/Primitives';
import { Sheet } from '@/src/ui/Sheet';
import { useFeedback } from '@/src/ui/feedback';
import { ago, fetchReleases, looksLikeTv, parseApkName, PLATFORM_LABEL, useLoad, type Release } from '@/src/lib/data';

type Plat = 'android' | 'tv';
type Draft = { id: string | null; platform: Plat; url: string; name: string; code: string; notes: string; mandatory: boolean; current: boolean };
const blank = (): Draft => ({ id: null, platform: 'android', url: '', name: '', code: '', notes: '', mandatory: false, current: true });

export default function Releases() {
  const { toast, confirm } = useFeedback();
  const params = useLocalSearchParams<{ new?: string }>();
  const list = useLoad(fetchReleases, { interval: 120_000 });
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const opened = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!params.new || opened.current === params.new) return;
    opened.current = params.new;
    setDraft(blank());
  }, [params.new]);

  const checks = React.useMemo(() => (draft ? releaseChecks(draft, list.data ?? []) : []), [draft, list.data]);
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));

  function onUrl(v: string) {
    setDraft((d) => {
      if (!d) return d;
      const parsed = parseApkName(v);
      return { ...d, url: v, platform: d.id ? d.platform : looksLikeTv(v) ? 'tv' : d.platform, name: d.name || parsed.name || '', code: d.code || parsed.code || '' };
    });
  }

  const edit = (r: Release) => setDraft({
    id: r.id, platform: r.platform === 'tv' ? 'tv' : 'android', url: r.apk_path ?? '', name: r.version_name, code: String(r.version_code),
    notes: r.release_notes ?? '', mandatory: !!r.is_mandatory, current: r.is_active,
  });

  async function save() {
    if (!draft) return;
    const url = draft.url.trim();
    const name = draft.name.trim();
    const code = Number(draft.code);
    if (!/^https?:\/\//i.test(url)) { toast('The APK link must start with https://', 'warn'); return; }
    if (!name) { toast('Add a version name, like 1.15.0.', 'warn'); return; }
    if (!Number.isInteger(code) || code <= 0) { toast('Version code must be a whole number above 0.', 'warn'); return; }

    const blockers = releaseChecks(draft, list.data ?? []).filter((x) => x.level === 'error');
    if (blockers.length) { toast(blockers[0].text, 'warn'); return; }
    const warns = releaseChecks(draft, list.data ?? []).filter((x) => x.level === 'warn');
    if (warns.length && !(await confirm({ title: 'Check before saving', message: warns.map((w) => '• ' + w.text).join('\n'), confirmLabel: 'Save anyway' }))) return;
    if (looksLikeTv(url) && draft.platform !== 'tv') { toast('This looks like the TV build - set the platform to TV app.', 'warn'); return; }
    if (!looksLikeTv(url) && draft.platform === 'tv' && /lauratv\.apk$/i.test(url)) { toast('This looks like the phone build - set the platform to Phone app.', 'warn'); return; }
    const base = { platform: draft.platform, version_name: name, version_code: code, release_notes: draft.notes.trim() || null, apk_path: url };
    setSaving(true);
    let id = draft.id;
    let note = '';

    const write = (row: Record<string, unknown>) => id
      ? supabase.from('app_releases').update(row).eq('id', id).select('id').maybeSingle()
      : supabase.from('app_releases').insert({ ...row, is_active: false }).select('id').maybeSingle();

    let res = await write({ ...base, is_mandatory: draft.mandatory });
    if (res.error && /is_mandatory/i.test(res.error.message)) {
      res = await write(base);
      note = draft.mandatory ? ' Run migration 006 so "mandatory" works.' : '';
    }
    if (res.error) { setSaving(false); toast(res.error.message, 'danger'); return; }
    id = id ?? (res.data?.id as string | undefined) ?? null;

    if (draft.current && id) {
      const rpc = await supabase.rpc('activate_release', { p_id: id });
      if (rpc.error) { setSaving(false); toast('Saved, but could not make it current: ' + rpc.error.message, 'warn'); void list.reload(); return; }
    }
    setSaving(false);
    toast((draft.id ? 'Release updated.' : 'Release added.') + note, note ? 'warn' : 'good');
    setDraft(null);
    void list.reload();
  }

  async function makeCurrent(r: Release) {
    const ok = await confirm({ title: `Make ${r.version_name} current?`, message: `People on older versions of the ${PLATFORM_LABEL[r.platform] ?? 'app'} will be asked to update to this one.`, confirmLabel: 'Make current' });
    if (!ok) return;
    const { error } = await supabase.rpc('activate_release', { p_id: r.id });
    if (error) { toast(error.message, 'danger'); return; }
    toast(`${r.version_name} is now current.`);
    void list.reload();
  }

  async function remove(r: Release) {
    const ok = await confirm({ title: `Delete ${r.version_name}?`, message: r.is_active ? 'This is the current release. Nobody will be asked to update until you make another one current.' : 'It will be removed from the list.', confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('app_releases').delete().eq('id', r.id);
    if (error) { toast(error.message, 'danger'); return; }
    toast('Deleted.');
    void list.reload();
  }

  const [filter, setFilter] = React.useState<'all' | 'android' | 'tv'>('all');
  const items = (list.data ?? []).filter((r) => filter === 'all' || r.platform === filter);

  return (
    <Page
      title="Releases"
      subtitle="The APK people get when you ask them to update. Releases made with the ship tool appear here by themselves. Add one by hand only if you host the file somewhere else."
      onRefresh={() => void list.reload()}
      actions={<Btn label="New" icon="plus" small onPress={() => setDraft(blank())} />}
    >
      <View style={{ marginTop: 16, gap: 12 }}>
        <Seg<'all' | 'android' | 'tv'> value={filter} onChange={setFilter} options={[{ id: 'all', label: 'All' }, { id: 'android', label: 'Phone app' }, { id: 'tv', label: 'TV app' }]} />
        {list.loading ? <Spinner /> : null}
        {list.error ? <Card tone="danger"><Text style={{ color: c.danger }}>{list.error}</Text></Card> : null}
        {!list.loading && !items.length ? (
          <Empty icon="package-variant-closed" title="No releases yet" text="Add the link to your APK to start." action={<Btn label="Add release" icon="plus" onPress={() => setDraft(blank())} />} />
        ) : null}
        {items.map((r) => (
          <Card key={r.id} tone={r.is_active ? 'accent' : undefined}>
            <View style={s.row}>
              <Text style={s.version}>{r.version_name}</Text>
              <Pill label={PLATFORM_LABEL[r.platform] ?? r.platform} tone={r.platform === 'tv' ? 'accent' : undefined} />
              <Text style={s.code}>build {r.version_code}</Text>
              <View style={{ flex: 1 }} />
              {r.is_active ? <Pill label="Current" tone="accent" dot /> : null}
              {r.is_mandatory ? <Pill label="Mandatory" tone="danger" /> : null}
            </View>
            {r.release_notes ? <Text style={s.notes} numberOfLines={4}>{r.release_notes}</Text> : null}
            <Text style={s.meta} numberOfLines={1}>{r.apk_path ?? 'No link'}</Text>
            <Text style={s.meta}>Added {ago(r.published_at ?? r.created_at)}</Text>
            <View style={[s.row, { marginTop: 12 }]}>
              {!r.is_active ? <Btn small label="Make current" icon="check-decagram-outline" onPress={() => void makeCurrent(r)} /> : null}
              <Btn small kind="soft" label="Edit" icon="pencil-outline" onPress={() => edit(r)} />
              {r.apk_path ? <Btn small kind="soft" label="Test link" icon="open-in-new" onPress={() => void Linking.openURL(r.apk_path as string)} /> : null}
              <View style={{ flex: 1 }} />
              <IconBtn icon="trash-can-outline" label="Delete" tone="danger" onPress={() => void remove(r)} />
            </View>
          </Card>
        ))}
      </View>

      <Sheet
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit release' : 'New release'}
        footer={<Btn label={draft?.id ? 'Save changes' : 'Add release'} icon="check" loading={saving} onPress={() => void save()} />}
      >
        {draft ? (
          <View>
            <Text style={{ color: c.muted, fontSize: 13, marginBottom: 6 }}>Which app is this file for?</Text>
            <Seg<Plat> value={draft.platform} onChange={(v) => set({ platform: v })} options={[{ id: 'android', label: 'Phone app' }, { id: 'tv', label: 'TV app' }]} />
            <Field label="APK link" value={draft.url} onChangeText={onUrl} placeholder="https://lauratv-web.vercel.app/downloads/LauraTV.apk" autoCapitalize="none" autoCorrect={false} keyboardType="url" hint="Version name and code fill in from the file name when they can." />
            <View style={s.row2}>
              <View style={{ flex: 1 }}><Field label="Version name" value={draft.name} onChangeText={(v) => set({ name: v })} placeholder="1.15.0" autoCapitalize="none" /></View>
              <View style={{ flex: 1 }}><Field label="Version code" value={draft.code} onChangeText={(v) => set({ code: v.replace(/[^0-9]/g, '') })} placeholder="17" keyboardType="number-pad" /></View>
            </View>
            <Field label="What's new" value={draft.notes} onChangeText={(v) => set({ notes: v })} placeholder="One line per change" multiline />
            <Toggle label="Mandatory update" hint="Off lets people skip it. Needs the Android app update from phase 3 to be honoured." value={draft.mandatory} onChange={(v) => set({ mandatory: v })} />
            <Toggle label="Make this the current release" value={draft.current} onChange={(v) => set({ current: v })} />
            {checks.length ? (
              <View style={{ marginTop: 14, gap: 6 }}>
                <Text style={{ color: c.muted, fontSize: 13 }}>Release checklist</Text>
                {checks.map((k, i) => (
                  <Text key={i} style={{ color: k.level === 'error' ? c.danger : k.level === 'warn' ? c.warn : c.faint, fontSize: 13, lineHeight: 18 }}>
                    {k.level === 'error' ? '✕ ' : k.level === 'warn' ? '! ' : '• '}{k.text}
                  </Text>
                ))}
              </View>
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  row2: { flexDirection: 'row', gap: 12 },
  version: { color: c.ink, fontSize: 22, fontWeight: '800', letterSpacing: -0.5 },
  code: { color: c.faint, fontSize: 13 },
  notes: { color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 10 },
  meta: { color: c.faint, fontSize: 12.5, marginTop: 6 },
});
