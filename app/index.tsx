import React from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { supabase } from '@/src/lib/supabase';
import { config } from '@/src/config';
import { c, radius } from '@/src/theme';
import { Btn, Field } from '@/src/ui/Primitives';
import { useFeedback } from '@/src/ui/feedback';

export default function Login() {
  const { toast } = useFeedback();
  const [email, setEmail] = React.useState(config.ownerEmail);
  const [password, setPassword] = React.useState('');
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { if (data.session) router.replace('/overview'); });
  }, []);

  async function signIn() {
    const clean = email.trim().toLowerCase();
    if (config.ownerEmail && clean !== config.ownerEmail) { toast('That account is not the LauraTV owner.', 'danger'); return; }
    if (!password) { toast('Enter your password.', 'warn'); return; }
    setLoading(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email: clean, password });
    setLoading(false);
    if (error || !data.session) { toast(error?.message || 'Unable to sign in.', 'danger'); return; }
    router.replace('/overview');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
          <View style={s.card}>
            <Image source={require('../assets/icon.png')} style={s.logo} />
            <Text style={s.title}>LauraAdmin</Text>
            <Text style={s.sub}>Sign in to manage LauraTV on Android and the web.</Text>
            <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" placeholder="you@example.com" />
            <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" textContentType="password" placeholder="Your password" onSubmitEditing={signIn} returnKeyType="go" />
            <Btn label="Sign in" onPress={signIn} loading={loading} style={{ marginTop: 22 }} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  wrap: { flexGrow: 1, justifyContent: 'center', padding: 22 },
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: c.surface, borderRadius: radius.lg + 6, borderWidth: 1, borderColor: c.line, padding: 26 },
  logo: { width: 64, height: 64, borderRadius: 16, marginBottom: 18 },
  title: { color: c.ink, fontSize: 30, fontWeight: '800', letterSpacing: -0.8 },
  sub: { color: c.muted, fontSize: 14.5, lineHeight: 21, marginTop: 6, marginBottom: 6 },
});
