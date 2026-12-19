import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { FeedbackProvider } from '@/src/ui/feedback';
import { c } from '@/src/theme';

export default function Layout() {
  return (
    <SafeAreaProvider>
      <FeedbackProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'fade' }} />
      </FeedbackProvider>
    </SafeAreaProvider>
  );
}
