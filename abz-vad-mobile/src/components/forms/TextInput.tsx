import { useState } from 'react';
import {
  Pressable,
  StyleSheet,
  TextInput as RNTextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { Eye, EyeOff, Search, X } from 'lucide-react-native';

import { AppText } from '@/components/common/AppText';
import { fontSize, radius, spacing, touchTarget, useTheme } from '@/theme';

interface Props extends TextInputProps {
  label?: string;
  error?: string;
  hint?: string;
  secure?: boolean;
}

export function TextInput({ label, error, hint, secure, style, multiline, ...rest }: Props) {
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(true);
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.wrap}>
      {label ? (
        <AppText variant="caption" secondary bold>
          {label}
        </AppText>
      ) : null}
      <View
        style={[
          styles.box,
          {
            backgroundColor: colors.inputBackground,
            borderColor: error ? colors.danger : focused ? colors.primary : colors.border,
            minHeight: multiline ? 96 : touchTarget,
            alignItems: multiline ? 'flex-start' : 'center',
          },
        ]}
      >
        <RNTextInput
          placeholderTextColor={colors.textSecondary}
          secureTextEntry={secure && hidden}
          multiline={multiline}
          {...rest}
          onFocus={(e) => {
            setFocused(true);
            rest.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            rest.onBlur?.(e);
          }}
          style={[styles.input, { color: colors.text, textAlignVertical: multiline ? 'top' : 'center' }, style]}
        />
        {secure ? (
          <Pressable
            accessibilityLabel={hidden ? 'Показать пароль' : 'Скрыть пароль'}
            onPress={() => setHidden((v) => !v)}
            hitSlop={12}
          >
            {hidden ? <Eye size={20} color={colors.textSecondary} /> : <EyeOff size={20} color={colors.textSecondary} />}
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <AppText variant="caption" color={colors.danger}>
          {error}
        </AppText>
      ) : hint ? (
        <AppText variant="caption" secondary>
          {hint}
        </AppText>
      ) : null}
    </View>
  );
}

export function SearchInput({
  value,
  onChangeText,
  placeholder = 'Поиск по названию или коду АБПХ',
  right,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  right?: React.ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.searchRow}>
      <View style={[styles.box, styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <Search size={18} color={colors.textSecondary} />
        <RNTextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textSecondary}
          style={[styles.input, { color: colors.text }]}
          returnKeyType="search"
          autoCorrect={false}
        />
        {value ? (
          <Pressable onPress={() => onChangeText('')} hitSlop={12} accessibilityLabel="Очистить">
            <X size={18} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </View>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  box: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    gap: spacing.sm,
  },
  input: { flex: 1, fontSize: fontSize.md, paddingVertical: spacing.md },
  searchRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  searchBox: { flex: 1, alignItems: 'center', minHeight: 48 },
});
