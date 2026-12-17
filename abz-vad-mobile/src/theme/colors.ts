/** Палитра из ТЗ, п. 12.1. Смысловые цвета одинаковы для обеих тем. */
const semantic = {
  primary: '#93C5FD',
  primaryFill: '#153a7e',
  primaryText: '#FFFFFF',
  success: '#86EFAC',
  warning: '#F59E0B',
  danger: '#EF4444',
  info: '#3B82F6',
};

export const darkColors = {
  ...semantic,
  background: '#111827',
  card: '#1F2937',
  border: '#374151',
  text: '#F9FAFB',
  textSecondary: '#9CA3AF',
  inputBackground: '#111827',
};

export const lightColors: typeof darkColors = {
  ...semantic,
  primary: '#1a3775',
  primaryFill: '#1a3775',
  success: '#153a7e',
  primaryText: '#FFFFFF',
  background: '#F3F4F6',
  card: '#FFFFFF',
  border: '#E5E7EB',
  text: '#111827',
  textSecondary: '#6B7280',
  inputBackground: '#F9FAFB',
};

export type ThemeColors = typeof darkColors;
