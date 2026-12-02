import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import type { LucideProps } from 'lucide-react-native';

import { radius, spacing, useTheme } from '@/theme';

import { AppText } from './AppText';

interface Props {
  label: string;
  value: string | number | undefined;
  icon?: ComponentType<LucideProps>;
  tone?: 'default' | 'warning' | 'danger';
  onPress?: () => void;
}

/** Плитка показателя для главного экрана. */
export function StatTile({ label, value, icon: Icon, tone = 'default', onPress }: Props) {
  const { colors } = useTheme();
  const accent = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.warning : colors.primary;
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.tile,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <View style={styles.head}>
        {Icon ? <Icon size={18} color={accent} /> : null}
        <AppText variant="caption" secondary numberOfLines={2} style={{ flex: 1 }}>
          {label}
        </AppText>
      </View>
      <AppText variant="title" color={accent}>
        {value ?? '—'}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    padding: spacing.md,
    gap: spacing.sm,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
});
