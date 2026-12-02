import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { ChipGroup } from '@/components/common/Chips';
import { spacing, useTheme } from '@/theme';

import { TextInput } from './TextInput';

export interface DateRange {
  from?: string;
  to?: string;
}

const DATE_RE = /^(\d{2})\.(\d{2})\.(\d{4})$/;

/** ДД.ММ.ГГГГ → ISO (YYYY-MM-DD) или undefined. */
export function parseRuDate(value: string): string | undefined {
  const m = DATE_RE.exec(value.trim());
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2]}-${m[1]}`;
  return Number.isNaN(new Date(iso).getTime()) ? undefined : iso;
}

/** ISO → ДД.ММ.ГГГГ */
export function toRuDate(iso?: string) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/** Локальная дата → YYYY-MM-DD. */
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

type Preset = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'all' | 'custom';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Сегодня' },
  { value: 'week', label: '7 дней' },
  { value: 'month', label: 'Этот месяц' },
  { value: 'quarter', label: 'Квартал' },
  { value: 'year', label: 'Этот год' },
  { value: 'all', label: 'Всё время' },
  { value: 'custom', label: 'Свой период' },
];

export function presetRange(p: Exclude<Preset, 'custom'>): DateRange {
  const now = new Date();
  const today = iso(now);
  switch (p) {
    case 'today':
      return { from: today, to: today };
    case 'week':
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)), to: today };
    case 'month':
      return { from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: today };
    case 'quarter':
      return { from: iso(new Date(now.getFullYear(), Math.floor(now.getMonth() / 3) * 3, 1)), to: today };
    case 'year':
      return { from: iso(new Date(now.getFullYear(), 0, 1)), to: today };
    case 'all':
      return {};
  }
}

/** Человекочитаемое описание периода для заголовков и PDF. */
export function describeRange(r: DateRange) {
  if (!r.from && !r.to) return 'за всё время';
  if (r.from && r.from === r.to) return `за ${toRuDate(r.from)}`;
  return [r.from ? `с ${toRuDate(r.from)}` : '', r.to ? `по ${toRuDate(r.to)}` : ''].filter(Boolean).join(' ');
}

/**
 * Выбор периода: быстрые варианты + свой период вводом дат
 * (без нативных модулей — совместим с Expo Go).
 */
export function DateRangePicker({
  value,
  onChange,
  initialPreset = 'all',
}: {
  value: DateRange;
  onChange: (v: DateRange) => void;
  initialPreset?: Preset;
}) {
  const { colors } = useTheme();
  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [from, setFrom] = useState(toRuDate(value.from));
  const [to, setTo] = useState(toRuDate(value.to));
  const fromErr = from && !parseRuDate(from);
  const toErr = to && !parseRuDate(to);

  const selectPreset = (p: Preset) => {
    setPreset(p);
    if (p === 'custom') {
      onChange({ from: parseRuDate(from), to: parseRuDate(to) });
      return;
    }
    const r = presetRange(p);
    setFrom(toRuDate(r.from));
    setTo(toRuDate(r.to));
    onChange(r);
  };

  const commit = (f: string, t: string) => onChange({ from: parseRuDate(f), to: parseRuDate(t) });

  return (
    <View style={{ gap: spacing.sm }}>
      <AppText variant="caption" secondary bold>
        Период
      </AppText>
      <ChipGroup options={PRESETS} value={preset} onChange={(v) => v && selectPreset(v)} allowEmpty={false} wrap />
      {preset === 'custom' ? (
        <>
          <View style={styles.row}>
            <View style={styles.flex}>
              <TextInput
                placeholder="с ДД.ММ.ГГГГ"
                value={from}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                onChangeText={(v) => {
                  setFrom(v);
                  commit(v, to);
                }}
              />
            </View>
            <AppText secondary>—</AppText>
            <View style={styles.flex}>
              <TextInput
                placeholder="по ДД.ММ.ГГГГ"
                value={to}
                keyboardType="numbers-and-punctuation"
                maxLength={10}
                onChangeText={(v) => {
                  setTo(v);
                  commit(from, v);
                }}
              />
            </View>
          </View>
          {fromErr || toErr ? (
            <AppText variant="caption" color={colors.danger}>
              Дата в формате ДД.ММ.ГГГГ
            </AppText>
          ) : null}
        </>
      ) : (
        <AppText variant="caption" secondary>
          {describeRange(value)}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
});
