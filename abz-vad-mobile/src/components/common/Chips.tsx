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
  wrap,
}: {
  options: ChipOption<T>[];
  value: T | null | undefined;
  onChange: (v: T | null) => void;
  allowEmpty?: boolean;
  emptyLabel?: string;
  /** Переносить чипы на новые строки вместо горизонтальной прокрутки. */
  wrap?: boolean;
}) {
  const all: (ChipOption<T> | { value: null; label: string })[] = allowEmpty
    ? [{ value: null, label: emptyLabel }, ...options]
    : options;
  const chips = all.map((o) => (
    <Chip key={String(o.value)} label={o.label} active={o.value === (value ?? null)} onPress={() => onChange(o.value)} />
  ));
  if (wrap) return <View style={styles.wrap}>{chips}</View>;
  return (
    // flexGrow: 0 — горизонтальный ScrollView по умолчанию растягивается по высоте
    // внутри прокручиваемого экрана, из-за чего чипы вытягивались и «уезжали».
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll} contentContainerStyle={styles.row}>
      {chips}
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
          backgroundColor: active ? colors.primaryFill : colors.card,
          borderColor: active ? colors.primaryFill : colors.border,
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
  scroll: { flexGrow: 0, flexShrink: 0 },
  row: { gap: spacing.sm, paddingVertical: spacing.xs, alignItems: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  chip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    minHeight: 36,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  collapsibleHead: { paddingVertical: spacing.sm },
});
