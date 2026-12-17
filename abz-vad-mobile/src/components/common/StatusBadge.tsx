import { StyleSheet, Text, View } from 'react-native';

import type { StatusTone } from '@/constants/statuses';
import { fontSize, radius, spacing, useTheme } from '@/theme';

export function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: StatusTone }) {
  const { colors } = useTheme();
  const color = {
    neutral: colors.textSecondary,
    info: colors.info,
    warning: colors.warning,
    success: colors.success,
    danger: colors.danger,
  }[tone];

  return (
    <View style={[styles.badge, { backgroundColor: `${color}22`, borderColor: color }]}>
      <Text style={[styles.text, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    borderWidth: 1,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 2,
  },
  text: { fontSize: fontSize.xs, fontWeight: '700' },
});
