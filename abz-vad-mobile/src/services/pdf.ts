import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/**
 * Формирование PDF на устройстве: HTML → PDF (expo-print) → «Поделиться» (expo-sharing).
 * Работает в Expo Go, кириллица и таблицы отображаются корректно.
 */

export interface PdfColumn {
  key: string;
  title: string;
  /** Числовая колонка: выравнивание вправо, моноширинные цифры. */
  numeric?: boolean;
  /** Подсветка знака: «+» зелёным, «−» красным. */
  signed?: boolean;
  width?: string;
}

export interface PdfTable {
  columns: PdfColumn[];
  rows: Record<string, string | number | null | undefined>[];
  /** Итоговая строка (значения по ключам колонок). */
  totals?: Record<string, string | number | null | undefined>;
}

export interface PdfDocument {
  title: string;
  subtitle?: string;
  /** Пары «подпись — значение» в шапке документа. */
  meta: { label: string; value: string }[];
  /** Плитки с ключевыми показателями над таблицей. */
  summary?: { label: string; value: string; tone?: 'in' | 'out' | 'accent' }[];
  sections: { title?: string; table: PdfTable; empty?: string }[];
  /** Подписи ответственных внизу. */
  signatures?: string[];
  landscape?: boolean;
}

const esc = (v: unknown) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** «1234567.5» → «1 234 567,5» */
export function pdfNumber(v: unknown): string {
  if (v === null || v === undefined || v === '') return '—';
  const s = String(v);
  if (!/^-?\d+(\.\d+)?$/.test(s)) return s;
  const neg = s.startsWith('-');
  const [i, f] = s.replace('-', '').split('.');
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const frac = f?.replace(/0+$/, '');
  return `${neg ? '−' : ''}${grouped}${frac ? `,${frac}` : ''}`;
}

function cell(col: PdfColumn, value: unknown) {
  if (!col.numeric) return `<td>${esc(value ?? '—') || '—'}</td>`;
  const text = pdfNumber(value);
  const n = Number(value);
  const cls = col.signed && !Number.isNaN(n) && n !== 0 ? (n > 0 ? 'num in' : 'num out') : 'num';
  const sign = col.signed && n > 0 ? '+' : '';
  return `<td class="${cls}">${sign}${esc(text)}</td>`;
}

function table({ columns, rows, totals }: PdfTable) {
  const head = columns.map((c) => `<th class="${c.numeric ? 'num' : ''}"${c.width ? ` style="width:${c.width}"` : ''}>${esc(c.title)}</th>`).join('');
  const body = rows.map((r) => `<tr>${columns.map((c) => cell(c, r[c.key])).join('')}</tr>`).join('');
  const foot = totals
    ? `<tfoot><tr>${columns.map((c) => (c.numeric ? `<td class="num">${esc(pdfNumber(totals[c.key]))}</td>` : `<td>${esc(totals[c.key] ?? '')}</td>`)).join('')}</tr></tfoot>`
    : '';
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody>${foot}</table>`;
}

export function buildHtml(doc: PdfDocument) {
  const created = new Date().toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const meta = doc.meta.map((m) => `<div class="meta-row"><span>${esc(m.label)}</span><b>${esc(m.value)}</b></div>`).join('');
  const summary = doc.summary?.length
    ? `<div class="summary">${doc.summary
        .map((s) => `<div class="tile ${s.tone ?? ''}"><div class="tile-label">${esc(s.label)}</div><div class="tile-value">${esc(s.value)}</div></div>`)
        .join('')}</div>`
    : '';
  const sections = doc.sections
    .map(
      (s) =>
        `${s.title ? `<h2>${esc(s.title)}</h2>` : ''}${
          s.table.rows.length ? table(s.table) : `<p class="empty">${esc(s.empty ?? 'Нет данных за выбранный период')}</p>`
        }`,
    )
    .join('');
  const signatures = (doc.signatures ?? ['Ответственный'])
    .map((s) => `<div class="sign"><span>${esc(s)}</span><i></i><small>подпись / расшифровка</small></div>`)
    .join('');

  return `<!DOCTYPE html>
<html lang="ru"><head><meta charset="utf-8" />
<style>
  @page { size: A4 ${doc.landscape ? 'landscape' : 'portrait'}; margin: 14mm 12mm 16mm; }
  * { box-sizing: border-box; }
  body { font-family: -apple-system, Roboto, 'Segoe UI', Arial, sans-serif; color: #111827; font-size: 10.5px; margin: 0; }
  .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #153a7e; padding-bottom: 8px; margin-bottom: 12px; }
  .brand { font-size: 20px; font-weight: 800; color: #153a7e; letter-spacing: .5px; }
  .brand small { display: block; font-size: 9px; font-weight: 500; color: #6B7280; letter-spacing: 0; }
  .created { text-align: right; color: #6B7280; font-size: 9px; }
  h1 { font-size: 17px; margin: 0 0 2px; }
  .subtitle { color: #4B5563; margin-bottom: 10px; font-size: 11px; }
  h2 { font-size: 12.5px; margin: 16px 0 6px; color: #153a7e; }
  .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 3px 24px; margin-bottom: 12px; }
  .meta-row { display: flex; justify-content: space-between; gap: 8px; border-bottom: 1px dotted #D1D5DB; padding: 2px 0; }
  .meta-row span { color: #6B7280; }
  .summary { display: flex; gap: 8px; margin: 4px 0 12px; }
  .tile { flex: 1; border: 1px solid #E5E7EB; border-radius: 6px; padding: 7px 9px; background: #F9FAFB; }
  .tile-label { color: #6B7280; font-size: 9px; text-transform: uppercase; letter-spacing: .3px; }
  .tile-value { font-size: 15px; font-weight: 700; margin-top: 2px; font-variant-numeric: tabular-nums; }
  .tile.in .tile-value { color: #15803D; } .tile.out .tile-value { color: #B91C1C; } .tile.accent { border-color: #153a7e; } .tile.accent .tile-value { color: #153a7e; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; }
  th { background: #153a7e; color: #fff; font-weight: 600; text-align: left; padding: 5px 6px; font-size: 9.5px; border: 1px solid #153a7e; }
  td { padding: 4px 6px; border: 1px solid #E5E7EB; vertical-align: top; white-space: pre-line; }
  tbody tr:nth-child(even) td { background: #F5F7FB; }
  .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  td.in { color: #15803D; font-weight: 600; } td.out { color: #B91C1C; font-weight: 600; }
  tfoot td { font-weight: 700; background: #EEF2FA; border-top: 2px solid #153a7e; }
  .empty { color: #6B7280; font-style: italic; padding: 10px 0; }
  .signs { display: flex; gap: 32px; margin-top: 28px; page-break-inside: avoid; }
  .sign { flex: 1; } .sign span { color: #4B5563; } .sign i { display: block; border-bottom: 1px solid #111827; height: 22px; } .sign small { color: #9CA3AF; font-size: 8px; }
  .footer { margin-top: 18px; color: #9CA3AF; font-size: 8.5px; border-top: 1px solid #E5E7EB; padding-top: 4px; }
</style></head>
<body>
  <div class="header">
    <div class="brand">АБЗ-ВАД<small>Складской учёт асфальтобетонного завода</small></div>
    <div class="created">Сформировано<br/>${esc(created)}</div>
  </div>
  <h1>${esc(doc.title)}</h1>
  ${doc.subtitle ? `<div class="subtitle">${esc(doc.subtitle)}</div>` : ''}
  <div class="meta">${meta}</div>
  ${summary}
  ${sections}
  <div class="signs">${signatures}</div>
  <div class="footer">Документ сформирован в информационной системе АБЗ-ВАД. Данные актуальны на момент формирования.</div>
</body></html>`;
}

/** Сформировать PDF и открыть системное меню «Поделиться» (сохранить, отправить, распечатать). */
export async function sharePdf(doc: PdfDocument, fileTitle: string) {
  const { uri } = await Print.printToFileAsync({
    html: buildHtml(doc),
    width: doc.landscape ? 842 : 595,
    height: doc.landscape ? 595 : 842,
  });
  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('На этом устройстве недоступно меню «Поделиться». PDF сохранён: ' + uri);
  }
  await Sharing.shareAsync(uri, { mimeType: 'application/pdf', UTI: 'com.adobe.pdf', dialogTitle: fileTitle });
}
