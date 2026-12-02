import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { radius, spacing, useTheme } from '@/theme';

import { AppText } from './AppText';

export interface ChipOption<T extends string | number> {
  value: T;
  label: string;
}

/** Горизонтальный ряд фильтров-чипов. */
export function ChipGroup<T extends string | number>({
  options,
  value,
  onChange,
  allowEmpty = true,
  emptyLabel = 'Все',
}: {
  options: ChipOption<T>[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
}) {
  const all: (ChipOption<T> | { value: null; label: string })[] = allowEmpty
    ? [{ value: null, label: emptyLabel }, ...options]
    : options;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {all.map((o) => (
        <Chip key={String(o.value)} label={o.label} active={o.value === (value ?? null)} onPress={() => onChange(o.value)} />
      ))}
    </ScrollView>
  );
}

export function Chip({ label, active, onPress }: { label: string; active?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityState={{ selected: !!active }}
      style={[
        styles.chip,
        {
          backgroundColor: active ? colors.primary : colors.card,
          borderColor: active ? colors.primary : colors.border,
        },
      ]}
    >
      <AppText variant="caption" bold color={active ? colors.primaryText : colors.text}>
        {label}
      </AppText>
    </Pressable>
  );
}

/** Сворачиваемый блок (используется для фильтров). */
export function Collapsible({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { colors } = useTheme();
  return (
    <View>
      <Pressable onPress={() => setOpen((v) => !v)} style={styles.collapsibleHead}>
        <AppText variant="caption" color={colors.primary} bold>
          {open ? '▾ ' : '▸ '}
          {title}
        </AppText>
      </Pressable>
      {open ? <View style={{ gap: spacing.sm }}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm, paddingVertical: spacing.xs },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
  },
  collapsibleHead: { paddingVertical: spacing.sm },
});
