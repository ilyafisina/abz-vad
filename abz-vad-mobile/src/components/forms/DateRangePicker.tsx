import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/common/AppText';
import { spacing } from '@/theme';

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

function toRu(iso?: string) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}

/**
 * Простой выбор периода вводом дат (без нативных модулей — совместим с Expo Go).
 * При необходимости заменяется на нативный календарь в development build.
 */
export function DateRangePicker({ value, onChange }: { value: DateRange; onChange: (v: DateRange) => void }) {
  const [from, setFrom] = useState(toRu(value.from));
  const [to, setTo] = useState(toRu(value.to));
  const fromErr = from && !parseRuDate(from) ? 'ДД.ММ.ГГГГ' : undefined;
  const toErr = to && !parseRuDate(to) ? 'ДД.ММ.ГГГГ' : undefined;

  const commit = (f: string, t: string) => onChange({ from: parseRuDate(f), to: parseRuDate(t) });

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="caption" secondary bold>
        Период
      </AppText>
      <View style={styles.row}>
        <View style={styles.flex}>
          <TextInput
            placeholder="с ДД.ММ.ГГГГ"
            value={from}
            keyboardType="numbers-and-punctuation"
            onChangeText={(v) => {
              setFrom(v);
              commit(v, to);
            }}
            error={fromErr}
          />
        </View>
        <View style={styles.flex}>
          <TextInput
            placeholder="по ДД.ММ.ГГГГ"
            value={to}
            keyboardType="numbers-and-punctuation"
            onChangeText={(v) => {
              setTo(v);
              commit(from, v);
            }}
            error={toErr}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
});
