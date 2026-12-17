import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/common/AppText';
import { radius, spacing, useTheme } from '@/theme';

interface Props {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /**
   * Прокрутка содержимого (по умолчанию включена). Отключается, если внутри
   * уже есть собственный список (FlatList) — вложенные списки не прокручиваются.
   */
  scroll?: boolean;
}

/** Нижняя выдвижная панель. Высота ограничена 90% экрана, содержимое прокручивается. */
export function BottomSheet({ visible, onClose, title, children, scroll = true }: Props) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.flex}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Закрыть" />
        <View style={[styles.sheet, { backgroundColor: colors.card, paddingTop: spacing.lg }]}>
          <View style={styles.header}>
            <View style={[styles.handle, { backgroundColor: colors.border }]} />
            {title ? <AppText variant="subtitle">{title}</AppText> : null}
          </View>
          {scroll ? (
            <ScrollView
              style={styles.body}
              contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + spacing.lg }]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator
            >
              {children}
            </ScrollView>
          ) : (
            <View style={[styles.body, styles.content, { paddingBottom: insets.bottom + spacing.lg }]}>{children}</View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: {
    borderTopLeftRadius: radius.lg + 4,
    borderTopRightRadius: radius.lg + 4,
    maxHeight: '90%',
  },
  header: { paddingHorizontal: spacing.lg, gap: spacing.md, paddingBottom: spacing.md },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2 },
  // flexShrink позволяет телу ужаться внутри maxHeight и прокручиваться.
  body: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: spacing.lg, gap: spacing.md },
});
