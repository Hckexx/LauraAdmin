import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import Constants from 'expo-constants';
import { supabase } from '@/src/lib/supabase';
import { c } from '@/src/theme';
import { Btn, Card, Divider, Page, Section, Toggle } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';
import { useLoad } from '@/src/lib/data';
import { loadConfig, saveConfig } from '@/src/lib/config-store';
import { IBRAX_API } from '@/src/lib/ibrax';

function host(url: string | undefined) {
  try { return url ? new URL(url).host : 'not set'; } catch { return 'invalid'; }
}

export default function Settings() {
  const { toast, confirm } = useFeedback();
  const cfg = useLoad(loadConfig);
  const [email, setEmail] = React.useState('');
  React.useEffect(() => { void supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? '')); }, []);

  const guard = cfg.data?.config.web.devtools_guard !== false;
  async function setGuard(v: boolean) {
    const err = await saveConfig('web', { devtools_guard: v });
    if (err) { toast(err, 'danger'); return; }
    toast(v ? 'Dev-tools guard is on.' : 'Dev-tools guard is off.');
    void cfg.reload();
  }

  async function signOut() {
    const ok = await confirm({ title: 'Sign out?', confirmLabel: 'Sign out' });
    if (!ok) return;
    await supabase.auth.signOut();
    router.replace('/');
  }

  const version = Constants.expoConfig?.version ?? '1.4.0';

  return (
    <Page title="Settings" subtitle="Website behaviour, your account and a few facts about this setup.">
      <Section title="Website">
        <Card>
          <Toggle
            label="Dev-tools guard"
            hint="Sends visitors who open developer tools to a joke page. It is a deterrent only: your data is protected by Supabase rules, not by this."
            value={guard}
            onChange={(v) => void setGuard(v)}
            disabled={!cfg.data || cfg.data.missing}
          />
          {cfg.data?.missing ? <Text style={s.warn}>Run migration 005 to enable remote settings.</Text> : null}
        </Card>
      </Section>

      <Section title="Account">
        <Card>
          <Text style={s.label}>Signed in as</Text>
          <Text style={s.value}>{email || '…'}</Text>
          <Divider />
          <Text style={[s.hint, { marginBottom: 12 }]}>Tip: turn off public sign-ups in Supabase (Authentication, Providers, Email) so only your account exists.</Text>
          <Btn kind="danger" label="Sign out" icon="logout" onPress={() => void signOut()} />
        </Card>
      </Section>

      <Section title="About">
        <Card>
          <Text style={s.label}>LauraAdmin</Text>
          <Text style={s.value}>v{version}</Text>
          <Divider />
          <Text style={s.label}>Supabase</Text>
          <Text style={s.value}>{host(process.env.EXPO_PUBLIC_SUPABASE_URL)}</Text>
          <Divider />
          <Text style={s.label}>ibrax API</Text>
          <Text style={s.value}>{IBRAX_API}</Text>
        </Card>
      </Section>
    </Page>
  );
}

const s = StyleSheet.create({
  label: { color: c.faint, fontSize: 12.5, fontWeight: '600' },
  value: { color: c.ink, fontSize: 15, marginTop: 4 },
  hint: { color: c.faint, fontSize: 12.5, lineHeight: 18 },
  warn: { color: c.warn, fontSize: 12.5, marginTop: 6 },
});
