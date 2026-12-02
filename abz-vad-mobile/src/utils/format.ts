const dateTimeFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

export function formatDateTime(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateTimeFormatter.format(d);
}

export function formatDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? '—' : dateFormatter.format(d);
}

/** Форматирует DECIMAL-строку без потери точности (только отображение). */
export function formatQty(value?: string | number | null, unit?: string): string {
  if (value === null || value === undefined || value === '') return '—';
  const [intPart, frac] = String(value).split('.');
  const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const trimmedFrac = frac?.replace(/0+$/, '');
  const num = trimmedFrac ? `${grouped},${trimmedFrac}` : grouped;
  return unit ? `${num} ${unit}` : num;
}

/** Сравнение остатка с минимумом (только для подсветки в UI). */
export function isBelowMin(available?: string | null, min?: string | null): boolean {
  if (!available || !min) return false;
  return Number(available) <= Number(min);
}
