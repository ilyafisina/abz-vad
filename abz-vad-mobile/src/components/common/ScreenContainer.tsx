import type { ReactNode } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';

import { useKeyboardHeight } from '@/hooks/useKeyboardHeight';
import { spacing, useTheme } from '@/theme';

interface Props {
  children: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  edges?: Edge[];
  refreshing?: boolean;
  onRefresh?: () => void;
  footer?: ReactNode;
  contentStyle?: ViewStyle;
}

export function ScreenContainer({
  children,
  scroll = true,
  padded = true,
  edges = ['bottom'],
  refreshing,
  onRefresh,
  footer,
  contentStyle,
}: Props) {
  const { colors } = useTheme();
  const padding = padded ? spacing.lg : 0;
  const keyboard = useKeyboardHeight();

  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: colors.background }]}>
      {scroll ? (
        <ScrollView
          contentContainerStyle={[
            { padding, gap: spacing.md, flexGrow: 1 },
            contentStyle,
            // Запас снизу на высоту клавиатуры — любое поле можно прокрутить над ней.
            keyboard ? { paddingBottom: padding + keyboard } : null,
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.root, { padding }, contentStyle]}>{children}</View>
      )}
      {footer && !keyboard ? (
        <View style={[styles.footer, { borderTopColor: colors.border, backgroundColor: colors.card }]}>
          {footer}
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  footer: { padding: spacing.lg, borderTopWidth: StyleSheet.hairlineWidth, gap: spacing.sm },
});
