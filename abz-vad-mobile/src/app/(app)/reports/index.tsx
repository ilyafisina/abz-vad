import { useMemo, useState, type ComponentType } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  ArrowLeftRight,
  Boxes,
  ClipboardCheck,
  ClipboardList,
  FileSpreadsheet,
  FileText,
  History,
  RefreshCw,
  type LucideProps,
} from 'lucide-react-native';

import { reportsApi, type ReportKind, type ReportParams, type ReportResult } from '@/api/reports.api';
import { AppText, Button, Card, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { EmptyState, ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { DateRangePicker, describeRange, presetRange, type DateRange } from '@/components/forms/DateRangePicker';
import { SelectInput } from '@/components/forms/SelectInput';
import { queryKeys, useCategories, useWarehouseOptions } from '@/hooks/queries';
import { sharePdf, type PdfColumn } from '@/services/pdf';
import { useCurrentUser } from '@/store/auth.store';
import { radius, spacing, useTheme } from '@/theme';
import { formatQty } from '@/utils/format';

interface ReportDef {
  value: ReportKind;
  title: string;
  description: string;
  icon: ComponentType<LucideProps>;
  /** Отчёт на текущий момент — период не применяется. */
  snapshot?: boolean;
  byCategory?: boolean;
  landscape?: boolean;
}

const REPORTS: ReportDef[] = [
  { value: 'stocks', title: 'Остатки', description: 'Остаток, резерв и доступно на текущий момент', icon: Boxes, snapshot: true, byCategory: true, landscape: true },
  { value: 'operations', title: 'Движение', description: 'Приход, выдача, списание, перемещения за период', icon: History, byCategory: true, landscape: true },
  { value: 'transfers', title: 'Перемещения', description: 'Между складами, статусы и расхождения', icon: ArrowLeftRight, landscape: true },
  { value: 'requests', title: 'Заявки', description: 'Потребности, согласование и поставки', icon: ClipboardList, landscape: true },
  { value: 'inventory', title: 'Инвентаризация', description: 'Учёт, факт и расхождения', icon: ClipboardCheck, byCategory: true },
];

/** Колонки с количествами — по правому краю; difference — со знаком. */
const NUMERIC = new Set(['quantity', 'reserved', 'available', 'minStock', 'positions', 'discrepancies', 'received', 'system', 'actual', 'difference']);
const SIGNED = new Set(['difference']);

export default function ReportsScreen() {
  const { colors } = useTheme();
  const user = useCurrentUser();
  const [kind, setKind] = useState<ReportKind>('stocks');
  const [period, setPeriod] = useState<DateRange>(presetRange('month'));
  const [warehouseId, setWarehouseId] = useState<number>(0);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [built, setBuilt] = useState(false);

  const def = REPORTS.find((r) => r.value === kind)!;
  const warehouseOptions = useWarehouseOptions();
  const { data: categories } = useCategories();
  const categoryOptions = useMemo(
    () => [{ value: 0, label: 'Все категории' }, ...(categories ?? []).map((c) => ({ value: c.id, label: c.name }))],
    [categories],
  );

  const params: ReportParams = {
    dateFrom: def.snapshot ? undefined : period.from,
    dateTo: def.snapshot ? undefined : period.to,
    warehouseId: warehouseId || undefined,
    categoryId: def.byCategory && categoryId ? categoryId : undefined,
  };

  // После первого «Сформировать» отчёт пересчитывается при смене фильтров.
  const report = useQuery({
    queryKey: queryKeys.report(kind, params),
    queryFn: () => reportsApi.get(kind, params),
    enabled: built,
  });

  const warehouseName = warehouseOptions.find((w) => w.value === warehouseId)?.label ?? 'Все доступные склады';
  const categoryName = categoryOptions.find((c) => c.value === categoryId)?.label ?? 'Все категории';

  const exportFile = useMutation({
    mutationFn: async (format: 'pdf' | 'xlsx' | 'csv') => {
      if (format !== 'pdf') {
        const { url } = await reportsApi.export(kind, params, format);
        await Linking.openURL(url);
        return;
      }
      const data = report.data;
      if (!data) throw new Error('Сначала сформируйте отчёт');
      const columns: PdfColumn[] = data.columns.map((c) => ({ key: c.key, title: c.title, numeric: NUMERIC.has(c.key), signed: SIGNED.has(c.key) }));
      await sharePdf(
        {
          title: `Отчёт: ${def.title.toLowerCase()}`,
          subtitle: def.snapshot ? 'На текущий момент' : `Период ${describeRange(period)}`,
          landscape: def.landscape,
          meta: [
            { label: 'Склад', value: warehouseName },
            ...(def.byCategory ? [{ label: 'Категория', value: categoryName }] : []),
            { label: 'Записей', value: String(data.rows.length) },
            { label: 'Сформировал', value: user?.fullName ?? '' },
          ],
          sections: [{ table: { columns, rows: data.rows } }],
          signatures: ['Кладовщик', 'Менеджер'],
        },
        `Отчёт «${def.title}»`,
      );
    },
  });

  return (
    <RoleGuard permission="reports.view">
      <ScreenContainer>
        <Section title="Отчёт">
          <View style={styles.grid}>
            {REPORTS.map((r) => {
              const active = r.value === kind;
              const Icon = r.icon;
              return (
                <Pressable
                  key={r.value}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  onPress={() => setKind(r.value)}
                  style={[
                    styles.tile,
                    { backgroundColor: active ? `${colors.primary}1F` : colors.card, borderColor: active ? colors.primary : colors.border },
                  ]}
                >
                  <Icon size={22} color={active ? colors.primary : colors.textSecondary} />
                  <AppText bold color={active ? colors.primary : colors.text}>
                    {r.title}
                  </AppText>
                  <AppText variant="caption" secondary numberOfLines={2}>
                    {r.description}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </Section>

        <Section title="Параметры">
          <Card>
            {def.snapshot ? (
              <AppText variant="caption" secondary>
                Остатки показываются на текущий момент — период не применяется.
              </AppText>
            ) : (
              <DateRangePicker value={period} onChange={setPeriod} initialPreset="month" />
            )}
            <SelectInput label="Склад" options={[{ value: 0, label: 'Все доступные склады' }, ...warehouseOptions]} value={warehouseId} onChange={setWarehouseId} />
            {def.byCategory ? <SelectInput label="Категория" options={categoryOptions} value={categoryId} onChange={setCategoryId} searchable /> : null}
          </Card>
          {!built ? <Button title="Сформировать" icon={FileSpreadsheet} onPress={() => setBuilt(true)} /> : null}
        </Section>

        {built ? (
          <Section
            title="Результат"
            action={<Button title="" icon={RefreshCw} variant="ghost" compact onPress={() => void report.refetch()} />}
          >
            {report.isLoading ? <LoadingState message="Формирование отчёта…" /> : null}
            {report.error ? <ErrorState error={report.error} onRetry={() => void report.refetch()} /> : null}
            {report.data ? (
              <>
                <AppText variant="caption" secondary>
                  {def.title} · {def.snapshot ? 'на текущий момент' : describeRange(period)} · {warehouseName} · записей: {report.data.rows.length}
                </AppText>
                <View style={styles.exportRow}>
                  <View style={styles.flex}>
                    <Button title="PDF" icon={FileText} compact disabled={!report.data.rows.length} loading={exportFile.isPending && exportFile.variables === 'pdf'} onPress={() => exportFile.mutate('pdf')} />
                  </View>
                  <View style={styles.flex}>
                    <Button title="Excel" icon={FileSpreadsheet} variant="secondary" compact loading={exportFile.isPending && exportFile.variables === 'xlsx'} onPress={() => exportFile.mutate('xlsx')} />
                  </View>
                  <View style={styles.flex}>
                    <Button title="CSV" variant="secondary" compact loading={exportFile.isPending && exportFile.variables === 'csv'} onPress={() => exportFile.mutate('csv')} />
                  </View>
                </View>
                <InlineError message={exportFile.error?.message} />
                {report.data.rows.length ? <ReportTable data={report.data} /> : <EmptyState title="Нет данных" message="Измените период или фильтры" />}
              </>
            ) : null}
          </Section>
        ) : null}
      </ScreenContainer>
    </RoleGuard>
  );
}

/** Таблица результата с горизонтальной прокруткой и фиксированной шириной колонок. */
function ReportTable({ data }: { data: ReportResult }) {
  const { colors } = useTheme();
  const width = (key: string) => (NUMERIC.has(key) ? 96 : key === 'product' ? 200 : 140);
  return (
    <View style={[styles.table, { borderColor: colors.border }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View>
          <View style={[styles.tr, { backgroundColor: colors.primaryFill }]}>
            {data.columns.map((c) => (
              <AppText key={c.key} variant="caption" bold color="#FFFFFF" style={[styles.td, { width: width(c.key), textAlign: NUMERIC.has(c.key) ? 'right' : 'left' }]}>
                {c.title}
              </AppText>
            ))}
          </View>
          {data.rows.map((r, idx) => (
            <View key={idx} style={[styles.tr, { backgroundColor: idx % 2 ? colors.background : colors.card, borderTopColor: colors.border }]}>
              {data.columns.map((c) => {
                const v = r[c.key];
                const numeric = NUMERIC.has(c.key);
                const n = Number(v);
                const color = SIGNED.has(c.key) && n ? (n > 0 ? colors.success : colors.danger) : undefined;
                return (
                  <AppText key={c.key} variant="caption" color={color} style={[styles.td, { width: width(c.key), textAlign: numeric ? 'right' : 'left' }]}>
                    {v === null || v === undefined || v === '' ? '—' : numeric ? formatQty(String(v)) : String(v)}
                  </AppText>
                );
              })}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  tile: {
    flexBasis: '48%',
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    gap: spacing.xs,
    minHeight: 104,
  },
  exportRow: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.md, overflow: 'hidden' },
  tr: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'transparent' },
  td: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
});
