import React from 'react';
import { Animated, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { c, radius, toneColor, type Tone } from '@/src/theme';
import { Btn } from './Primitives';

type ConfirmOpts = { title: string; message?: string; confirmLabel?: string; danger?: boolean };
type Ctx = {
  toast: (text: string, tone?: Tone) => void;
  confirm: (o: ConfirmOpts) => Promise<boolean>;
};
const FeedbackContext = React.createContext<Ctx>({ toast: () => {}, confirm: async () => false });
export const useFeedback = () => React.useContext(FeedbackContext);

/** In-app toasts and confirmation dialogs. Alert.alert does nothing in a browser, so we draw our own. */
export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toastState, setToast] = React.useState<{ text: string; tone: Tone } | null>(null);
  const [dialog, setDialog] = React.useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null);
  const fade = React.useRef(new Animated.Value(0)).current;
  const timer = React.useRef<ReturnType<typeof setTimeout> | null>(null);

  const toast = React.useCallback((text: string, tone: Tone = 'good') => {
    if (timer.current) clearTimeout(timer.current);
    setToast({ text, tone });
    Animated.timing(fade, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    timer.current = setTimeout(() => {
      Animated.timing(fade, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => setToast(null));
    }, tone === 'danger' ? 5000 : 2600);
  }, [fade]);

  const confirm = React.useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setDialog({ ...o, resolve })), []);
  const close = (v: boolean) => { dialog?.resolve(v); setDialog(null); };

  const value = React.useMemo(() => ({ toast, confirm }), [toast, confirm]);

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      {toastState ? (
        <Animated.View pointerEvents="none" style={[s.toastWrap, { opacity: fade, transform: [{ translateY: fade.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }]}>
          <View style={s.toast}>
            <MaterialCommunityIcons name={toastState.tone === 'danger' ? 'alert-circle-outline' : toastState.tone === 'warn' ? 'alert-outline' : 'check-circle-outline'} size={19} color={toneColor(toastState.tone)} />
            <Text style={s.toastText}>{toastState.text}</Text>
          </View>
        </Animated.View>
      ) : null}
      <Modal transparent visible={!!dialog} animationType="fade" onRequestClose={() => close(false)}>
        <Pressable style={s.backdrop} onPress={() => close(false)}>
          <Pressable style={s.dialog} onPress={() => {}}>
            <Text style={s.dialogTitle}>{dialog?.title}</Text>
            {dialog?.message ? <Text style={s.dialogText}>{dialog.message}</Text> : null}
            <View style={s.dialogActions}>
              <Btn label="Cancel" kind="soft" onPress={() => close(false)} style={{ flex: 1 }} />
              <Btn label={dialog?.confirmLabel ?? 'Confirm'} kind={dialog?.danger ? 'danger' : 'primary'} onPress={() => close(true)} style={{ flex: 1 }} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </FeedbackContext.Provider>
  );
}

const s = StyleSheet.create({
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center', paddingHorizontal: 16, zIndex: 100 },
  toast: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.raised, borderRadius: 99, paddingHorizontal: 16, paddingVertical: 11, borderWidth: 1, borderColor: c.lineStrong, maxWidth: 520 },
  toastText: { color: c.ink, fontSize: 14, fontWeight: '600', flexShrink: 1 },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.7)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 400, backgroundColor: c.surface, borderRadius: radius.lg, padding: 22, borderWidth: 1, borderColor: c.lineStrong },
  dialogTitle: { color: c.ink, fontSize: 18, fontWeight: '800', letterSpacing: -0.3 },
  dialogText: { color: c.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
  dialogActions: { flexDirection: 'row', gap: 10, marginTop: 20 },
});
