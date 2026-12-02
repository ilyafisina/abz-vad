import type { ReactNode } from 'react';
import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';

import { fontSize, useTheme } from '@/theme';

type Variant = 'title' | 'subtitle' | 'body' | 'caption' | 'label';

interface Props extends TextProps {
  children: ReactNode;
  variant?: Variant;
  color?: string;
  secondary?: boolean;
  bold?: boolean;
  style?: TextStyle | TextStyle[];
}

export function AppText({ children, variant = 'body', color, secondary, bold, style, ...rest }: Props) {
  const { colors } = useTheme();
  return (
    <Text
      {...rest}
      style={[
        styles[variant],
        { color: color ?? (secondary ? colors.textSecondary : colors.text) },
        bold ? { fontWeight: '700' } : null,
        style,
      ]}
    >
      {children}
    </Text>
  );
}

const styles = StyleSheet.create({
  title: { fontSize: fontSize.xl, fontWeight: '700' },
  subtitle: { fontSize: fontSize.lg, fontWeight: '600' },
  body: { fontSize: fontSize.md },
  caption: { fontSize: fontSize.sm },
  label: { fontSize: fontSize.xs, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.5 },
});
