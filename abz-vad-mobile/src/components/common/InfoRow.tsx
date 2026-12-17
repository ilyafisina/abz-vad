import { StyleSheet, View } from 'react-native';

import { spacing } from '@/theme';

import { AppText } from './AppText';

/** Строка «подпись — значение» для карточек и деталей. */
export function InfoRow({ label, value }: { label: string; value?: string | number | null }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" secondary style={styles.label}>
        {label}
      </AppText>
      <AppText variant="caption" style={styles.value}>
        {value === null || value === undefined || value === '' ? '—' : String(value)}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  label: { flexShrink: 0 },
  value: { flex: 1, textAlign: 'right', fontWeight: '600' },
});
