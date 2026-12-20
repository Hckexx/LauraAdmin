import React from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Slot, router, usePathname } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { supabase } from '@/src/lib/supabase';
import { c, radius } from '@/src/theme';
import { Spinner, useWide, type IconName } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';

const NAV: { name: string; label: string; icon: IconName }[] = [
  { name: 'overview', label: 'Overview', icon: 'view-dashboard-outline' },
  { name: 'broadcast', label: 'Broadcast', icon: 'bullhorn-outline' },
  { name: 'releases', label: 'Releases', icon: 'package-variant-closed' },
  { name: 'servers', label: 'Servers', icon: 'server-network-outline' },
  { name: 'reports', label: 'Reports', icon: 'flag-outline' },
  { name: 'activity', label: 'Activity', icon: 'history' },
  { name: 'settings', label: 'Settings', icon: 'cog-outline' },
];

const go = (name: string) => router.replace(`/${name}` as never);

export default function ConsoleLayout() {
  const wide = useWide();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { toast } = useFeedback();
  const [email, setEmail] = React.useState<string | null>(null);

  React.useEffect(() => {
    let alive = true;
    (async () => {
      const { data } = await supabase.auth.getSession();
      if (!alive) return;
      if (!data.session) { router.replace('/'); return; }
      const ok = await supabase.rpc('is_laura_admin');
      if (!alive) return;
      if (ok.error || ok.data !== true) {
        await supabase.auth.signOut();
        toast('This account is not on the owner list.', 'danger');
        router.replace('/');
        return;
      }
      setEmail(data.session.user.email ?? '');
    })();
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { if (!session) router.replace('/'); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [toast]);

  if (email === null) return <View style={{ flex: 1, backgroundColor: c.bg, justifyContent: 'center' }}><Spinner /></View>;

  const active = (name: string) => path === `/${name}` || path.startsWith(`/${name}/`);
  const signOut = async () => { await supabase.auth.signOut(); router.replace('/'); };

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: c.bg }}>
        <View style={s.sidebar}>
          <View style={s.brand}>
            <Image source={require('../../assets/icon.png')} style={s.brandLogo} />
            <View>
              <Text style={s.brandName}>LauraAdmin</Text>
              <Text style={s.brandSub}>Owner console</Text>
            </View>
          </View>
          <View style={{ gap: 4, marginTop: 28 }}>
            {NAV.map((n) => (
              <Pressable key={n.name} onPress={() => go(n.name)} accessibilityRole="button" style={(state) => [s.navItem, active(n.name) && s.navOn, (state as { hovered?: boolean }).hovered && !active(n.name) && { backgroundColor: 'rgba(255,255,255,0.04)' }]}>
                <MaterialCommunityIcons name={n.icon} size={20} color={active(n.name) ? c.accent : c.muted} />
                <Text style={[s.navText, active(n.name) && { color: c.ink }]}>{n.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flex: 1 }} />
          <Text style={s.email} numberOfLines={1}>{email}</Text>
          <Pressable onPress={signOut} style={s.signOut}><MaterialCommunityIcons name="logout-variant" size={18} color={c.muted} /><Text style={s.navText}>Sign out</Text></Pressable>
        </View>
        <View style={{ flex: 1 }}><Slot /></View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: c.bg }}>
      <Slot />
      <View style={[s.dock, { bottom: Math.max(insets.bottom, 10) }]}>
        {NAV.map((n) => (
          <Pressable key={n.name} onPress={() => go(n.name)} accessibilityRole="button" accessibilityLabel={n.label} style={[s.dockItem, active(n.name) && s.dockOn]}>
            <MaterialCommunityIcons name={n.icon} size={22} color={active(n.name) ? c.accent : c.muted} />
            <Text style={[s.dockText, active(n.name) && { color: c.accent }]} numberOfLines={1}>{n.label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  sidebar: { width: 248, borderRightWidth: 1, borderRightColor: c.line, paddingHorizontal: 16, paddingTop: 28, paddingBottom: 20, backgroundColor: '#0b0d10' },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6 },
  brandLogo: { width: 40, height: 40, borderRadius: 11 },
  brandName: { color: c.ink, fontSize: 17, fontWeight: '800', letterSpacing: -0.3 },
  brandSub: { color: c.faint, fontSize: 12.5, marginTop: 1 },
  navItem: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 44, paddingHorizontal: 12, borderRadius: radius.md },
  navOn: { backgroundColor: c.accentSoft },
  navText: { color: c.muted, fontSize: 14.5, fontWeight: '600' },
  email: { color: c.faint, fontSize: 12.5, paddingHorizontal: 12, marginBottom: 8 },
  signOut: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 42, paddingHorizontal: 12 },
  dock: { position: 'absolute', left: 10, right: 10, flexDirection: 'row', backgroundColor: 'rgba(20,23,28,0.97)', borderRadius: 26, padding: 5, borderWidth: 1, borderColor: c.lineStrong, maxWidth: 560, alignSelf: 'center', width: '100%', elevation: 12 },
  dockItem: { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 7, borderRadius: 21 },
  dockOn: { backgroundColor: c.accentSoft },
  dockText: { color: c.muted, fontSize: 10, fontWeight: '700' },
});
