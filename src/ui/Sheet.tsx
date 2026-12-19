import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { c, radius } from '@/src/theme';
import { IconBtn } from './Primitives';

/** A bottom sheet on phones, a centred dialog on wide screens. */
export function Sheet({ visible, onClose, title, children, footer }: { visible: boolean; onClose: () => void; title: string; children: React.ReactNode; footer?: React.ReactNode }) {
  const { width, height } = useWindowDimensions();
  const big = width >= 700;
  return (
    <Modal transparent visible={visible} animationType={big ? 'fade' : 'slide'} onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <Pressable style={[s.backdrop, big && { justifyContent: 'center', alignItems: 'center', padding: 24 }]} onPress={onClose}>
          <Pressable
            onPress={() => {}}
            style={[s.sheet, big ? { width: '100%', maxWidth: 600, borderRadius: radius.lg, maxHeight: height * 0.9 } : { maxHeight: height * 0.92 }]}
          >
            {!big ? <View style={s.handle} /> : null}
            <View style={s.head}>
              <Text style={s.title}>{title}</Text>
              <IconBtn icon="close" label="Close" onPress={onClose} />
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 12 }}>{children}</ScrollView>
            {footer ? <View style={s.footer}>{footer}</View> : null}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: c.surface, borderTopLeftRadius: 26, borderTopRightRadius: 26, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 18, borderWidth: 1, borderColor: c.lineStrong },
  handle: { alignSelf: 'center', width: 38, height: 4, borderRadius: 2, backgroundColor: c.lineStrong, marginBottom: 8 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  title: { color: c.ink, fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  footer: { paddingTop: 12, borderTopWidth: 1, borderTopColor: c.line },
});
