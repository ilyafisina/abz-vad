import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { AlertTriangle, Inbox } from 'lucide-react-native';

import { Button } from '@/components/common/Button';
import { AppText } from '@/components/common/AppText';
import { spacing, useTheme } from '@/theme';

export function LoadingState({ message = 'Загрузка…' }: { message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <ActivityIndicator size="large" color={colors.primary} />
      <AppText secondary>{message}</AppText>
    </View>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { colors } = useTheme();
  const message = error instanceof Error ? error.message : 'Не удалось загрузить данные';
  return (
    <View style={styles.center}>
      <AlertTriangle size={40} color={colors.danger} />
      <AppText style={styles.text}>{message}</AppText>
      {onRetry ? <Button title="Повторить" variant="secondary" onPress={onRetry} compact /> : null}
    </View>
  );
}

export function EmptyState({ title = 'Нет данных', message }: { title?: string; message?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.center}>
      <Inbox size={40} color={colors.textSecondary} />
      <AppText bold>{title}</AppText>
      {message ? (
        <AppText secondary style={styles.text}>
          {message}
        </AppText>
      ) : null}
    </View>
  );
}

/** Встроенное сообщение об ошибке в формах. */
export function InlineError({ message }: { message?: string | null }) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <View style={[styles.inline, { backgroundColor: `${colors.danger}1A`, borderColor: colors.danger }]}>
      <AlertTriangle size={18} color={colors.danger} />
      <AppText variant="caption" color={colors.danger} style={{ flex: 1 }}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md, padding: spacing.xl, minHeight: 200 },
  text: { textAlign: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: 10, borderWidth: 1 },
});
