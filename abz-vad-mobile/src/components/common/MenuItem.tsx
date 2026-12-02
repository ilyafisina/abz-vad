import type { ComponentType } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { ChevronRight, type LucideProps } from 'lucide-react-native';

import { radius, spacing, touchTarget, useTheme } from '@/theme';

import { AppText } from './AppText';

interface Props {
  title: string;
  subtitle?: string;
  icon?: ComponentType<LucideProps>;
  onPress: () => void;
  badge?: number;
}

/** Пункт меню / быстрого действия. */
export function MenuItem({ title, subtitle, icon: Icon, onPress, badge }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.item,
        { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      {Icon ? (
        <View style={[styles.icon, { backgroundColor: `${colors.primary}22` }]}>
          <Icon size={22} color={colors.primary} />
        </View>
      ) : null}
      <View style={styles.text}>
        <AppText bold>{title}</AppText>
        {subtitle ? (
          <AppText variant="caption" secondary>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {badge ? (
        <View style={[styles.badge, { backgroundColor: colors.danger }]}>
          <AppText variant="caption" color="#fff" bold>
            {badge > 99 ? '99+' : badge}
          </AppText>
        </View>
      ) : null}
      <ChevronRight size={20} color={colors.textSecondary} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  item: {
    minHeight: touchTarget + 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: { width: 40, height: 40, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 2 },
  badge: { minWidth: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
});
