import React from 'react';
import {
  ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions, type StyleProp, type TextInputProps, type ViewStyle,
} from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { c, mono, radius, serif, toneColor, toneSoft, type Tone } from '@/src/theme';

export type IconName = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export const useWide = () => useWindowDimensions().width >= 900;

export function Page({
  title, subtitle, actions, children, refreshing, onRefresh,
}: {
  title: string; subtitle?: string; actions?: React.ReactNode; children: React.ReactNode;
  refreshing?: boolean; onRefresh?: () => void;
}) {
  const wide = useWide();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={wide ? [] : ['top']}>
      <ScrollView
        contentContainerStyle={[s.pageContent, wide && s.pageWide]}
        showsVerticalScrollIndicator={false}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={c.accent} /> : undefined}
      >
        <View style={s.pageHead}>
          <View style={{ flex: 1 }}>
            <Text style={s.pageTitle}>{title}</Text>
            {subtitle ? <Text style={s.pageSub}>{subtitle}</Text> : null}
          </View>
          {actions}
        </View>
        {children}
      </ScrollView>
    </SafeAreaView>
  );
}

export function Card({ children, style, tone }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tone?: Tone }) {
  return (
    <View style={[s.card, tone && { borderColor: toneColor(tone) + '55', backgroundColor: toneSoft(tone) }, style]}>{children}</View>
  );
}

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={{ marginTop: 26 }}>
      <View style={s.sectionHead}>
        <View style={{ flex: 1 }}>
          <Text style={s.sectionTitle}>{title}</Text>
          {hint ? <Text style={s.hint}>{hint}</Text> : null}
        </View>
        {action}
      </View>
      {children}
    </View>
  );
}

export function Btn({
  label, icon, onPress, kind = 'primary', loading, disabled, small, style,
}: {
  label?: string; icon?: IconName; onPress?: () => void; kind?: 'primary' | 'soft' | 'ghost' | 'danger';
  loading?: boolean; disabled?: boolean; small?: boolean; style?: StyleProp<ViewStyle>;
}) {
  const fg = kind === 'primary' ? c.accentInk : kind === 'danger' ? c.danger : c.ink;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        s.btn, small && s.btnSmall,
        kind === 'primary' && { backgroundColor: c.accent },
        kind === 'soft' && { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, borderBottomWidth: 3 },
        kind === 'danger' && { backgroundColor: c.dangerSoft },
        kind === 'ghost' && { backgroundColor: 'transparent', borderWidth: 1, borderColor: c.lineStrong, borderBottomWidth: 1 },
        (disabled || loading) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator size="small" color={fg} /> : icon ? <MaterialCommunityIcons name={icon} size={small ? 16 : 18} color={fg} /> : null}
      {label ? <Text style={[s.btnText, small && { fontSize: 13 }, { color: fg }]}>{label}</Text> : null}
    </Pressable>
  );
}

export function IconBtn({ icon, onPress, label, tone }: { icon: IconName; onPress: () => void; label: string; tone?: Tone }) {
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} hitSlop={8} style={({ pressed }) => [s.iconBtn, pressed && { opacity: 0.7 }]}>
      <MaterialCommunityIcons name={icon} size={19} color={tone ? toneColor(tone) : c.muted} />
    </Pressable>
  );
}

export function Pill({ label, tone = 'neutral', dot }: { label: string; tone?: Tone; dot?: boolean }) {
  return (
    <View style={[s.pill, { backgroundColor: toneSoft(tone) }]}>
      {dot ? <View style={[s.dot, { backgroundColor: toneColor(tone) }]} /> : null}
      <Text style={[s.pillText, { color: toneColor(tone) }]}>{label}</Text>
    </View>
  );
}

export function Dot({ tone = 'neutral', size = 9 }: { tone?: Tone; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: size, backgroundColor: toneColor(tone), borderWidth: 1, borderColor: 'rgba(0,0,0,0.5)', shadowColor: toneColor(tone), shadowOpacity: 0.9, shadowRadius: 5, shadowOffset: { width: 0, height: 0 }, elevation: 2 }} />;
}

export function Seg<T extends string>({ options, value, onChange }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View style={s.seg}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} accessibilityRole="button" accessibilityState={{ selected: on }} style={[s.segItem, on && s.segOn]}>
            <Text style={[s.segText, on && { color: c.ink }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Chips({ options, value, onChange }: { options: { id: string; label: string }[]; value: string; onChange: (v: string) => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable key={o.id} onPress={() => onChange(o.id)} style={[s.chip, on && { backgroundColor: c.accent }]}>
            <Text style={[s.chipText, on && { color: c.accentInk, fontWeight: '700' }]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Toggle({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={[s.toggleRow, disabled && { opacity: 0.5 }]}>
      <View style={{ flex: 1 }}>
        <Text style={s.toggleLabel}>{label}</Text>
        {hint ? <Text style={s.hint}>{hint}</Text> : null}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ false: '#2f2920', true: c.accent }} thumbColor={value ? '#f4ead2' : '#a89d88'} />
    </View>
  );
}

export function Field({ label, hint, mono, ...rest }: { label: string; hint?: string; mono?: boolean } & TextInputProps) {
  return (
    <View style={{ marginTop: 14 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        placeholderTextColor={c.faint}
        {...rest}
        style={[s.input, rest.multiline && { minHeight: 92, textAlignVertical: 'top' }, mono && { fontFamily: 'monospace', fontSize: 13 }]}
      />
      {hint ? <Text style={[s.hint, { marginTop: 6 }]}>{hint}</Text> : null}
    </View>
  );
}

export function Empty({ icon, title, text, action }: { icon: IconName; title: string; text?: string; action?: React.ReactNode }) {
  return (
    <View style={s.empty}>
      <MaterialCommunityIcons name={icon} size={30} color={c.faint} />
      <Text style={s.emptyTitle}>{title}</Text>
      {text ? <Text style={[s.hint, { textAlign: 'center', maxWidth: 340 }]}>{text}</Text> : null}
      {action}
    </View>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: string | number; sub?: string; tone?: Tone }) {
  return (
    <View style={{ flexGrow: 1, flexBasis: 80, minWidth: 80 }}>
      <Text style={[s.statValue, tone && { color: toneColor(tone) }]}>{value}</Text>
      <Text style={s.statLabel}>{label}</Text>
      {sub ? <Text style={s.hint}>{sub}</Text> : null}
    </View>
  );
}

export const Divider = () => <View style={{ height: 1, backgroundColor: c.line, marginVertical: 14 }} />;
export const Spinner = () => <ActivityIndicator color={c.accent} style={{ marginVertical: 24 }} />;

const s = StyleSheet.create({
  pageContent: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 120 },
  pageWide: { maxWidth: 1100, width: '100%', alignSelf: 'center', paddingHorizontal: 32, paddingTop: 36 },
  pageHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 6 },
  pageTitle: { color: c.ink, fontSize: 30, fontWeight: '700', letterSpacing: -0.3, fontFamily: serif },
  pageSub: { color: c.muted, fontSize: 12.5, marginTop: 5, lineHeight: 18, fontFamily: mono, letterSpacing: 0.3 },
  card: { backgroundColor: c.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: c.line, borderTopColor: 'rgba(214,190,150,0.28)', borderBottomColor: 'rgba(0,0,0,0.5)', padding: 18 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  sectionTitle: { color: c.accent, fontSize: 12.5, fontWeight: '700', letterSpacing: 2, textTransform: 'uppercase', fontFamily: mono },
  hint: { color: c.faint, fontSize: 12, lineHeight: 17, fontFamily: mono },
  btn: { minHeight: 44, borderRadius: radius.md, borderBottomWidth: 3, borderBottomColor: 'rgba(0,0,0,0.45)', paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnSmall: { minHeight: 34, paddingHorizontal: 12, borderRadius: radius.sm },
  btnText: { fontSize: 13, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', fontFamily: mono },
  iconBtn: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 9, paddingVertical: 3, borderRadius: radius.sm, alignSelf: 'flex-start' },
  pillText: { fontSize: 10.5, fontWeight: '800', letterSpacing: 1, textTransform: 'uppercase', fontFamily: mono },
  dot: { width: 6, height: 6, borderRadius: 3 },
  seg: { flexDirection: 'row', backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 1, borderColor: c.line, borderRadius: radius.md, padding: 3 },
  segItem: { flex: 1, minHeight: 36, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, paddingHorizontal: 10 },
  segOn: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.lineStrong },
  segText: { color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: mono },
  chip: { height: 34, paddingHorizontal: 14, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  chipText: { color: c.muted, fontSize: 12, fontWeight: '700', letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: mono },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  toggleLabel: { color: c.ink, fontSize: 15, fontWeight: '600' },
  fieldLabel: { color: c.muted, fontSize: 11, fontWeight: '700', letterSpacing: 1.5, textTransform: 'uppercase', fontFamily: mono, marginBottom: 7 },
  input: { backgroundColor: 'rgba(0,0,0,0.35)', borderWidth: 1, borderColor: c.lineStrong, borderTopColor: 'rgba(0,0,0,0.6)', borderRadius: radius.md, color: c.ink, fontSize: 15, paddingHorizontal: 14, paddingVertical: 12 },
  empty: { alignItems: 'center', gap: 8, paddingVertical: 36 },
  emptyTitle: { color: c.ink, fontSize: 16, fontWeight: '700', marginTop: 4, fontFamily: serif },
  statValue: { color: c.ink, fontSize: 26, fontWeight: '700', letterSpacing: 0, fontFamily: mono },
  statLabel: { color: c.muted, fontSize: 10.5, marginTop: 3, letterSpacing: 1.5, textTransform: 'uppercase', fontFamily: mono },
});
