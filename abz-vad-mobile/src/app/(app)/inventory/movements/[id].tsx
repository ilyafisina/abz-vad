import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ClipboardCheck,
  FileText,
  PackageCheck,
  SlidersHorizontal,
  Trash2,
  Truck,
  type LucideProps,
} from 'lucide-react-native';
import type { ComponentType } from 'react';

import { stocksApi } from '@/api/warehouses.api';
import { AppText, Button, Card, ChipGroup, ScreenContainer, Section, StatTile } from '@/components/common';
import { EmptyState, ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { DateRangePicker, describeRange, presetRange, type DateRange } from '@/components/forms/DateRangePicker';
import { queryKeys, useWarehouseOptions } from '@/hooks/queries';
import { sharePdf } from '@/services/pdf';
import { useCurrentUser } from '@/store/auth.store';
import { radius, spacing, useTheme } from '@/theme';
import type { MovementRow, ProductMovements } from '@/types';
import { formatDate, formatQty } from '@/utils/format';

/** Иконки по типу движения (статическая таблица — компоненты не создаются при отрисовке). */
const ICONS: Record<string, ComponentType<LucideProps>> = {
  RECEIPT: ArrowDownToLine,
  EXPENSE: ArrowUpFromLine,
  WRITE_OFF: Trash2,
  TRANSFER: Truck,
  INVENTORY: ClipboardCheck,
  ADJUSTMENT: SlidersHorizontal,
};

function RowIcon({ row, color }: { row: MovementRow; color: string }) {
  const key = row.expenseKind === 'WRITE_OFF' ? 'WRITE_OFF' : row.operationType;
  const Icon = ICONS[key] ?? SlidersHorizontal;
  return <Icon size={18} color={color} />;
}

const signed = (q: string) => (Number(q) > 0 ? `+${formatQty(q)}` : `−${formatQty(q.replace('-', ''))}`);
const time = (iso: string) => new Date(iso).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });

/**
 * Карточка движения товара (аналог карточки складского учёта М-17):
 * остаток на начало периода, все движения с нарастающим остатком, итоги и остаток на конец.
 */
export default function ProductMovementsScreen() {
  const { id, warehouseId: initialWarehouse } = useLocalSearchParams<{ id: string; warehouseId?: string }>();
  const productId = Number(id);
  const { colors } = useTheme();
  const user = useCurrentUser();
  const warehouseOptions = useWarehouseOptions();
  const [warehouseId, setWarehouseId] = useState<number | null>(initialWarehouse ? Number(initialWarehouse) : null);
  const [period, setPeriod] = useState<DateRange>(presetRange('month'));

  const params = { warehouseId: warehouseId ?? undefined, dateFrom: period.from, dateTo: period.to };
  const q = useQuery({ queryKey: queryKeys.productMovements(productId, params), queryFn: () => stocksApi.movements(productId, params) });

  // Группировка по дням, новые сверху (внутри дня — по времени).
  const days = useMemo(() => {
    const map = new Map<string, MovementRow[]>();
    for (const r of [...(q.data?.rows ?? [])].reverse()) {
      const key = r.date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map.entries()];
  }, [q.data]);

  const pdf = useMutation({ mutationFn: () => exportPdf(q.data!, period, warehouseOptions.find((w) => w.value === warehouseId)?.label, user?.fullName) });

  if (q.isLoading && !q.data) return <LoadingState />;
  if (q.error && !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const d = q.data!;
  const unit = d.product.unit;
  const allWarehouses = !warehouseId;

  return (
    <ScreenContainer refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Card>
        <AppText variant="subtitle">{d.product.name}</AppText>
        <AppText variant="caption" secondary>
          АБПХ: {d.product.abkhCode} · {d.product.category?.name ?? ''} · ед.: {unit}
        </AppText>
      </Card>

      {warehouseOptions.length > 1 ? (
        <ChipGroup options={warehouseOptions} value={warehouseId} onChange={setWarehouseId} emptyLabel="Все склады" />
      ) : null}
      <Card>
        <DateRangePicker value={period} onChange={setPeriod} initialPreset="month" />
      </Card>

      <View style={styles.tiles}>
        <StatTile label="На начало периода" value={formatQty(d.openingBalance, unit)} />
        <StatTile label="Поступило" value={`+${formatQty(d.totalIn, unit)}`} />
        <StatTile label="Израсходовано" value={`−${formatQty(d.totalOut, unit)}`} tone={Number(d.totalOut) ? 'danger' : 'default'} />
        <StatTile label="На конец периода" value={formatQty(d.closingBalance, unit)} />
      </View>
      <AppText variant="caption" secondary>
        Сейчас на {allWarehouses ? 'доступных складах' : 'складе'}: {formatQty(d.currentQuantity, unit)}
        {Number(d.reservedQuantity) ? `, в резерве ${formatQty(d.reservedQuantity, unit)}` : ''}
      </AppText>

      {d.expected.length ? (
        <Section title="Ожидается поступление">
          {d.expected.map((e) => (
            <Card
              key={`${e.kind}-${e.id}`}
              accent={colors.info}
              onPress={() =>
                router.push(e.kind === 'REQUEST' ? { pathname: '/requests/[id]', params: { id: e.id } } : { pathname: '/transfers/[id]', params: { id: e.id } })
              }
            >
              <View style={styles.rowBetween}>
                <View style={styles.rowStart}>
                  <PackageCheck size={18} color={colors.info} />
                  <AppText bold>{e.kind === 'REQUEST' ? `Заявка № ${e.number}` : `Перемещение № ${e.number}`}</AppText>
                </View>
                <AppText bold color={colors.info}>
                  +{formatQty(e.quantity, unit)}
                </AppText>
              </View>
              <AppText variant="caption" secondary>
                {e.kind === 'REQUEST' ? `Поставщик: ${e.source ?? '—'}` : `Со склада: ${e.source}`} → {e.warehouse}
                {e.expectedDate ? ` · ожидается ${formatDate(e.expectedDate)}` : ''}
              </AppText>
            </Card>
          ))}
        </Section>
      ) : null}

      <Section
        title={`Движения ${describeRange(period)} (${d.rows.length})`}
        action={<Button title="PDF" icon={FileText} variant="ghost" compact loading={pdf.isPending} onPress={() => pdf.mutate()} />}
      >
        <InlineError message={pdf.error?.message} />
        {d.truncated ? (
          <AppText variant="caption" secondary>
            Показаны последние {d.rows.length} движений. Итоги рассчитаны по всем.
          </AppText>
        ) : null}
        {!d.rows.length ? <EmptyState title="Движений нет" message="За выбранный период товар не поступал и не расходовался" /> : null}
        {days.map(([day, rows]) => (
          <View key={day} style={{ gap: spacing.xs }}>
            <AppText variant="label" secondary style={{ marginTop: spacing.sm }}>
              {formatDate(day)}
            </AppText>
            <View style={[styles.dayCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {rows.map((r, i) => (
                <MovementItem key={r.id} row={r} unit={unit} showWarehouse={allWarehouses} last={i === rows.length - 1} />
              ))}
            </View>
          </View>
        ))}
      </Section>
    </ScreenContainer>
  );
}

function MovementItem({ row, unit, showWarehouse, last }: { row: MovementRow; unit: string; showWarehouse: boolean; last: boolean }) {
  const { colors } = useTheme();
  const positive = Number(row.quantity) > 0;
  const color = positive ? colors.success : colors.danger;
  const detail = [
    row.documentNumber ? `накл. № ${row.documentNumber}` : null,
    row.counterparty,
    showWarehouse ? row.warehouse.name : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: row.operationId } })}
      style={({ pressed }) => [
        styles.item,
        { borderBottomColor: colors.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={[styles.icon, { backgroundColor: `${color}1F` }]}>
        <RowIcon row={row} color={color} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <AppText bold numberOfLines={1}>
          {row.label}
        </AppText>
        <AppText variant="caption" secondary numberOfLines={2}>
          {time(row.date)} · № {row.operationNumber}
          {detail ? ` · ${detail}` : ''}
        </AppText>
        <AppText variant="caption" secondary numberOfLines={1}>
          {row.user.fullName}
        </AppText>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <AppText bold color={color}>
          {signed(row.quantity)}
        </AppText>
        <AppText variant="caption" secondary>
          ост. {formatQty(row.balance, unit)}
        </AppText>
      </View>
    </Pressable>
  );
}

/** PDF «Карточка учёта движения товара». */
async function exportPdf(d: ProductMovements, period: DateRange, warehouseName: string | undefined, userName?: string) {
  const unit = d.product.unit;
  const allWarehouses = !d.warehouseId;
  const rows = d.rows.map((r) => {
    const q = Number(r.quantity);
    return {
      date: `${formatDate(r.date)} ${time(r.date)}`,
      doc: r.documentNumber ? `${r.operationNumber}\nнакл. № ${r.documentNumber}` : r.operationNumber,
      op: r.label,
      counterparty: r.counterparty ?? r.basis ?? '',
      warehouse: r.warehouse.name,
      in: q > 0 ? r.quantity : '',
      out: q < 0 ? r.quantity.replace('-', '') : '',
      balance: r.balance,
    };
  });
  await sharePdf(
    {
      title: 'Карточка учёта движения товара',
      subtitle: `${d.product.name} · период ${describeRange(period)}`,
      landscape: true,
      meta: [
        { label: 'Код АБПХ', value: d.product.abkhCode },
        { label: 'Категория', value: d.product.category?.name ?? '—' },
        { label: 'Единица измерения', value: unit },
        { label: 'Склад', value: allWarehouses ? 'Все доступные склады' : (warehouseName ?? '') },
        { label: 'Минимальный остаток', value: d.product.minStock ? `${formatQty(d.product.minStock)} ${unit}` : '—' },
        { label: 'Сформировал', value: userName ?? '' },
      ],
      summary: [
        { label: 'На начало периода', value: `${formatQty(d.openingBalance)} ${unit}` },
        { label: 'Поступило', value: `+${formatQty(d.totalIn)} ${unit}`, tone: 'in' },
        { label: 'Израсходовано', value: `−${formatQty(d.totalOut)} ${unit}`, tone: 'out' },
        { label: 'На конец периода', value: `${formatQty(d.closingBalance)} ${unit}`, tone: 'accent' },
      ],
      sections: [
        {
          title: 'Движение',
          empty: 'За выбранный период движений не было',
          table: {
            columns: [
              { key: 'date', title: 'Дата', width: '11%' },
              { key: 'doc', title: 'Документ', width: '15%' },
              { key: 'op', title: 'Операция', width: '13%' },
              { key: 'counterparty', title: 'Поставщик / получатель / основание' },
              ...(allWarehouses ? [{ key: 'warehouse', title: 'Склад', width: '14%' }] : []),
              { key: 'in', title: 'Приход', numeric: true, width: '9%' },
              { key: 'out', title: 'Расход', numeric: true, width: '9%' },
              { key: 'balance', title: 'Остаток', numeric: true, width: '9%' },
            ],
            rows,
            totals: { date: 'Итого', in: d.totalIn, out: d.totalOut, balance: d.closingBalance },
          },
        },
        ...(d.expected.length
          ? [
              {
                title: 'Ожидается поступление',
                table: {
                  columns: [
                    { key: 'doc', title: 'Документ' },
                    { key: 'source', title: 'Поставщик / откуда' },
                    { key: 'warehouse', title: 'Склад' },
                    { key: 'date', title: 'Ожидается' },
                    { key: 'qty', title: 'Количество', numeric: true },
                  ],
                  rows: d.expected.map((e) => ({
                    doc: `${e.kind === 'REQUEST' ? 'Заявка' : 'Перемещение'} № ${e.number}`,
                    source: e.source ?? '—',
                    warehouse: e.warehouse,
                    date: e.expectedDate ? formatDate(e.expectedDate) : '—',
                    qty: e.quantity,
                  })),
                },
              },
            ]
          : []),
      ],
      signatures: ['Кладовщик', 'Проверил'],
    },
    `Движение: ${d.product.name}`,
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  rowStart: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flex: 1 },
  dayCard: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.lg, overflow: 'hidden' },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  icon: { width: 36, height: 36, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center' },
});
