import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { Check, ChevronDown } from 'lucide-react-native';

import { AppText } from '@/components/common/AppText';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { radius, spacing, touchTarget, useTheme } from '@/theme';

import { SearchInput } from './TextInput';

export interface SelectOption<T> {
  value: T;
  label: string;
  description?: string;
}

interface Props<T> {
  label?: string;
  placeholder?: string;
  value: T | null | undefined;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  error?: string;
  searchable?: boolean;
  disabled?: boolean;
}

export function SelectInput<T extends string | number>({
  label,
  placeholder = 'Выберите…',
  value,
  options,
  onChange,
  error,
  searchable,
  disabled,
}: Props<T>) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const selected = options.find((o) => o.value === value);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (o) => o.label.toLowerCase().includes(q) || o.description?.toLowerCase().includes(q),
    );
  }, [options, query]);

  return (
    <View style={{ gap: spacing.xs }}>
      {label ? (
        <AppText variant="caption" secondary bold>
          {label}
        </AppText>
      ) : null}
      <Pressable
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={[
          styles.field,
          {
            backgroundColor: colors.inputBackground,
            borderColor: error ? colors.danger : colors.border,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        <AppText style={{ flex: 1 }} color={selected ? colors.text : colors.textSecondary} numberOfLines={1}>
          {selected?.label ?? placeholder}
        </AppText>
        <ChevronDown size={20} color={colors.textSecondary} />
      </Pressable>
      {error ? (
        <AppText variant="caption" color={colors.danger}>
          {error}
        </AppText>
      ) : null}

      <BottomSheet visible={open} onClose={() => setOpen(false)} title={label ?? placeholder} scroll={false}>
        {searchable ? <SearchInput value={query} onChangeText={setQuery} placeholder="Поиск" /> : null}
        <FlatList
          style={styles.list}
          data={filtered}
          keyExtractor={(o) => String(o.value)}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={20}
          ListEmptyComponent={<AppText secondary>Ничего не найдено</AppText>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => {
                onChange(item.value);
                setOpen(false);
                setQuery('');
              }}
              style={[styles.option, { borderBottomColor: colors.border }]}
            >
              <View style={{ flex: 1 }}>
                <AppText>{item.label}</AppText>
                {item.description ? (
                  <AppText variant="caption" secondary>
                    {item.description}
                  </AppText>
                ) : null}
              </View>
              {item.value === value ? <Check size={20} color={colors.primary} /> : null}
            </Pressable>
          )}
        />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  // Список ужимается внутри панели и прокручивается сам.
  list: { flexGrow: 0, flexShrink: 1 },
  field: {
    minHeight: touchTarget,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  option: {
    minHeight: touchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: spacing.sm,
  },
});
