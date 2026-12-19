import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useLocalSearchParams } from 'expo-router';
import { supabase } from '@/src/lib/supabase';
import { c, radius, toneColor, toneSoft, type Tone } from '@/src/theme';
import { Btn, Card, Chips, Empty, Field, IconBtn, Page, Pill, Seg, Spinner, Toggle } from '@/src/ui/Primitives';
import { Sheet } from '@/src/ui/Sheet';
import { useFeedback } from '@/src/ui/feedback';
import {
  AUDIENCE_LABEL, fetchAnnouncements, fromLocalInput, inMinutes, phaseOf, scheduleText, toLocalInput, tomorrowAt, useLoad,
  type Announcement, type Audience, type Phase,
} from '@/src/lib/data';

type Kind = Announcement['type'];
type Draft = {
  id: string | null; title: string; message: string; type: Kind; audience: Audience;
  maintenance: boolean; active: boolean; starts: string; ends: string;
};
const blank = (): Draft => ({ id: null, title: '', message: '', type: 'info', audience: 'all', maintenance: false, active: true, starts: '', ends: '' });

const PHASE_TONE: Record<Phase, Tone> = { live: 'good', scheduled: 'info', ended: 'neutral', off: 'neutral' };
const PHASE_LABEL: Record<Phase, string> = { live: 'Live', scheduled: 'Scheduled', ended: 'Ended', off: 'Off' };
const KIND_TONE: Record<Kind, Tone> = { info: 'info', warning: 'warn', maintenance: 'danger' };

function Preview({ d }: { d: Draft }) {
  const tone: Tone = d.maintenance ? 'danger' : KIND_TONE[d.type];
  const icon = d.maintenance ? 'wrench-outline' : d.type === 'warning' ? 'alert-outline' : 'information-outline';
  return (
    <View style={[s.preview, { borderColor: toneColor(tone) + '66', backgroundColor: toneSoft(tone) }]}>
      <MaterialCommunityIcons name={icon} size={22} color={toneColor(tone)} />
      <View style={{ flex: 1 }}>
        <Text style={s.previewTitle}>{d.title.trim() || 'Your title'}</Text>
        <Text style={s.previewText}>{d.message.trim() || 'Your message shows up here.'}</Text>
      </View>
    </View>
  );
}

export default function Broadcast() {
  const { toast, confirm } = useFeedback();
  const params = useLocalSearchParams<{ new?: string }>();
  const list = useLoad(fetchAnnouncements, { interval: 60_000 });
  const [filter, setFilter] = React.useState('all');
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [saving, setSaving] = React.useState(false);
  const opened = React.useRef<string | null>(null);

  React.useEffect(() => {
    const flag = params.new;
    if (!flag || opened.current === flag) return;
    opened.current = flag;
    setDraft(flag === 'maintenance'
      ? { ...blank(), title: 'Back soon', message: 'We are doing some maintenance. LauraTV will be right back.', type: 'maintenance', maintenance: true }
      : blank());
  }, [params.new]);

  const items = list.data ?? [];
  const shown = items.filter((a) => {
    const p = phaseOf(a);
    if (filter === 'live') return p === 'live';
    if (filter === 'scheduled') return p === 'scheduled';
    if (filter === 'off') return p === 'off' || p === 'ended';
    return true;
  });

  const edit = (a: Announcement) => setDraft({
    id: a.id, title: a.title, message: a.message, type: a.type, audience: a.platform ?? 'all',
    maintenance: a.maintenance_mode, active: a.is_active, starts: toLocalInput(a.starts_at), ends: toLocalInput(a.ends_at),
  });

  async function save() {
    if (!draft) return;
    const title = draft.title.trim();
    const message = draft.message.trim();
    if (!title || !message) { toast('Add a title and a message first.', 'warn'); return; }
    const starts = fromLocalInput(draft.starts);
    const ends = fromLocalInput(draft.ends);
    if (starts === undefined || ends === undefined) { toast('Dates must look like 2026-10-20 18:30.', 'warn'); return; }
    if (starts && ends && new Date(ends) <= new Date(starts)) { toast('The end must be after the start.', 'warn'); return; }

    const base = {
      title, message,
      type: draft.maintenance ? 'maintenance' : draft.type,
      maintenance_mode: draft.maintenance,
      is_active: draft.active,
      starts_at: starts,
      ends_at: ends,
    };
    const write = (row: Record<string, unknown>) => draft.id
      ? supabase.from('app_announcements').update(row).eq('id', draft.id)
      : supabase.from('app_announcements').insert(row);

    setSaving(true);
    let { error } = await write({ ...base, platform: draft.audience });
    let note = '';
    if (error && /platform/i.test(error.message)) {
      ({ error } = await write(base));
      note = draft.audience === 'all' ? '' : ' Run migration 005 so the audience setting works.';
    }
    setSaving(false);
    if (error) { toast(error.message, 'danger'); return; }
    toast((draft.id ? 'Announcement updated.' : 'Announcement published.') + note, note ? 'warn' : 'good');
    setDraft(null);
    void list.reload();
  }

  async function flip(a: Announcement) {
    const { error } = await supabase.from('app_announcements').update({ is_active: !a.is_active }).eq('id', a.id);
    if (error) { toast(error.message, 'danger'); return; }
    toast(a.is_active ? 'Switched off.' : 'Switched on.');
    void list.reload();
  }

  async function remove(a: Announcement) {
    const ok = await confirm({ title: 'Delete announcement?', message: `"${a.title}" will be removed for good.`, confirmLabel: 'Delete', danger: true });
    if (!ok) return;
    const { error } = await supabase.from('app_announcements').delete().eq('id', a.id);
    if (error) { toast(error.message, 'danger'); return; }
    toast('Deleted.');
    void list.reload();
  }

  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const unsafe = !!draft && draft.maintenance && draft.audience === 'web';

  return (
    <Page
      title="Broadcast"
      subtitle="Announcements and maintenance for the website and the Android app."
      refreshing={false}
      onRefresh={() => void list.reload()}
      actions={<Btn label="New" icon="plus" small onPress={() => setDraft(blank())} />}
    >
      <View style={{ marginTop: 14 }}>
        <Chips
          value={filter}
          onChange={setFilter}
          options={[{ id: 'all', label: 'All' }, { id: 'live', label: 'Live' }, { id: 'scheduled', label: 'Scheduled' }, { id: 'off', label: 'Off / ended' }]}
        />
      </View>

      <View style={{ marginTop: 16, gap: 12 }}>
        {list.loading ? <Spinner /> : null}
        {list.error ? <Card tone="danger"><Text style={s.err}>{list.error}</Text></Card> : null}
        {!list.loading && !shown.length ? (
          <Empty icon="bullhorn-outline" title="Nothing here" text="Create an announcement and pick who sees it." action={<Btn label="New announcement" icon="plus" onPress={() => setDraft(blank())} />} />
        ) : null}
        {shown.map((a) => {
          const p = phaseOf(a);
          const sched = scheduleText(a);
          return (
            <Card key={a.id}>
              <View style={s.row}>
                <Pill label={PHASE_LABEL[p]} tone={PHASE_TONE[p]} dot />
                <Pill label={a.maintenance_mode ? 'Maintenance' : a.type === 'warning' ? 'Warning' : 'Info'} tone={a.maintenance_mode ? 'danger' : KIND_TONE[a.type]} />
                <Pill label={AUDIENCE_LABEL[a.platform ?? 'all']} tone="accent" />
              </View>
              <Text style={s.title}>{a.title}</Text>
              <Text style={s.msg} numberOfLines={3}>{a.message}</Text>
              {sched ? <Text style={s.meta}>{sched}</Text> : null}
              <View style={[s.row, { marginTop: 12 }]}>
                <Btn small kind="soft" label={a.is_active ? 'Turn off' : 'Turn on'} icon={a.is_active ? 'pause' : 'play'} onPress={() => void flip(a)} />
                <Btn small kind="soft" label="Edit" icon="pencil-outline" onPress={() => edit(a)} />
                <View style={{ flex: 1 }} />
                <IconBtn icon="trash-can-outline" label="Delete" tone="danger" onPress={() => void remove(a)} />
              </View>
            </Card>
          );
        })}
      </View>

      <Sheet
        visible={!!draft}
        onClose={() => setDraft(null)}
        title={draft?.id ? 'Edit announcement' : 'New announcement'}
        footer={<Btn label={draft?.id ? 'Save changes' : 'Publish'} icon="check" loading={saving} onPress={() => void save()} />}
      >
        {draft ? (
          <View>
            <Preview d={draft} />
            <Field label="Title" value={draft.title} onChangeText={(v) => set({ title: v })} placeholder="Short and clear" maxLength={80} />
            <Field label="Message" value={draft.message} onChangeText={(v) => set({ message: v })} placeholder="What should people know?" multiline maxLength={400} />

            <Text style={s.label}>Show on</Text>
            <Seg<Audience> value={draft.audience} onChange={(v) => set({ audience: v })} options={[{ id: 'all', label: 'Everyone' }, { id: 'android', label: 'Android app' }, { id: 'web', label: 'Website' }, { id: 'tv', label: 'TV app' }]} />

            <Toggle label="Maintenance mode" hint="Blocks the whole app or site with a maintenance screen." value={draft.maintenance} onChange={(v) => set({ maintenance: v, type: v ? 'maintenance' : 'info' })} />
            {unsafe ? <Text style={[s.warnText]}>Heads up: the Android app only understands the audience setting after the app update, so old versions may ignore it.</Text> : null}

            {!draft.maintenance ? (
              <>
                <Text style={s.label}>Style</Text>
                <Seg<Kind> value={draft.type === 'maintenance' ? 'info' : draft.type} onChange={(v) => set({ type: v })} options={[{ id: 'info', label: 'Info' }, { id: 'warning', label: 'Warning' }]} />
              </>
            ) : null}

            <Text style={s.label}>Schedule (optional)</Text>
            <Field label="Starts" value={draft.starts} onChangeText={(v) => set({ starts: v })} placeholder="2026-10-20 18:30 (blank = now)" autoCapitalize="none" />
            <Field label="Ends" value={draft.ends} onChangeText={(v) => set({ ends: v })} placeholder="blank = until you turn it off" autoCapitalize="none" />
            <View style={[s.row, { marginTop: 10, flexWrap: 'wrap' }]}>
              {[{ l: 'Ends in 30 min', v: inMinutes(30) }, { l: 'Ends in 1 h', v: inMinutes(60) }, { l: 'Ends in 2 h', v: inMinutes(120) }, { l: 'Ends tomorrow 6am', v: tomorrowAt(6) }].map((p) => (
                <Pressable key={p.l} onPress={() => set({ ends: p.v })} style={s.preset}><Text style={s.presetText}>{p.l}</Text></Pressable>
              ))}
              <Pressable onPress={() => set({ starts: '', ends: '' })} style={s.preset}><Text style={s.presetText}>Clear</Text></Pressable>
            </View>

            <Toggle label="Active" hint="Off keeps it saved but hidden." value={draft.active} onChange={(v) => set({ active: v })} />
          </View>
        ) : null}
      </Sheet>
    </Page>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { color: c.ink, fontSize: 17, fontWeight: '700', marginTop: 10 },
  msg: { color: c.muted, fontSize: 14, lineHeight: 20, marginTop: 4 },
  meta: { color: c.faint, fontSize: 12.5, marginTop: 8 },
  err: { color: c.danger, fontSize: 14 },
  label: { color: c.muted, fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  preview: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: radius.md, borderWidth: 1, alignItems: 'flex-start' },
  previewTitle: { color: c.ink, fontSize: 15, fontWeight: '700' },
  previewText: { color: c.muted, fontSize: 13.5, lineHeight: 19, marginTop: 3 },
  warnText: { color: c.warn, fontSize: 12.5, lineHeight: 18, marginBottom: 6 },
  preset: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.07)' },
  presetText: { color: c.muted, fontSize: 12.5, fontWeight: '600' },
});
