import { useMemo, useState } from 'react';
import { Linking, ScrollView, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Download, FileSpreadsheet } from 'lucide-react-native';

import { reportsApi, type ReportKind, type ReportParams } from '@/api/reports.api';
import { AppText, Button, Card, ChipGroup, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { EmptyState, ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { DateRangePicker, type DateRange } from '@/components/forms/DateRangePicker';
import { SelectInput } from '@/components/forms/SelectInput';
import { queryKeys, useCategories, useWarehouseOptions } from '@/hooks/queries';
import { spacing, useTheme } from '@/theme';

const REPORTS: { value: ReportKind; label: string }[] = [
  { value: 'stocks', label: 'Остатки' },
  { value: 'operations', label: 'Движение / приход / расход' },
  { value: 'transfers', label: 'Перемещения' },
  { value: 'requests', label: 'Заявки' },
  { value: 'inventory', label: 'Инвентаризация' },
];

export default function ReportsScreen() {
  const { colors } = useTheme();
  const [kind, setKind] = useState<ReportKind>('stocks');
  const [period, setPeriod] = useState<DateRange>({});
  const [warehouseId, setWarehouseId] = useState<number>(0);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [submitted, setSubmitted] = useState<ReportParams | null>(null);

  const warehouseOptions = useWarehouseOptions();
  const { data: categories } = useCategories();
  const categoryOptions = useMemo(() => [{ value: 0, label: 'Все категории' }, ...(categories ?? []).map((c) => ({ value: c.id, label: c.name }))], [categories]);

  const params: ReportParams = {
    dateFrom: period.from,
    dateTo: period.to,
    warehouseId: warehouseId || undefined,
    categoryId: categoryId || undefined,
  };

  const report = useQuery({
    queryKey: queryKeys.report(kind, submitted ?? {}),
    queryFn: () => reportsApi.get(kind, submitted ?? {}),
    enabled: !!submitted,
  });

  const exportMut = useMutation({
    mutationFn: (format: 'csv' | 'xlsx' | 'pdf') => reportsApi.export(kind, params, format),
    onSuccess: ({ url }) => void Linking.openURL(url),
  });

  return (
    <RoleGuard permission="reports.view">
      <ScreenContainer>
        <ChipGroup options={REPORTS} value={kind} onChange={(v) => { if (v) { setKind(v); setSubmitted(null); } }} allowEmpty={false} />
        <DateRangePicker value={period} onChange={setPeriod} />
        <SelectInput label="Склад" options={[{ value: 0, label: 'Все доступные склады' }, ...warehouseOptions]} value={warehouseId} onChange={setWarehouseId} />
        <SelectInput label="Категория" options={categoryOptions} value={categoryId} onChange={setCategoryId} />
        <Button title="Сформировать" icon={FileSpreadsheet} onPress={() => setSubmitted(params)} />

        {submitted ? (
          <Section title="Результат">
            {report.isLoading ? <LoadingState /> : null}
            {report.error ? <ErrorState error={report.error} onRetry={() => void report.refetch()} /> : null}
            {report.data && !report.data.rows.length ? <EmptyState message="Нет данных за выбранный период" /> : null}
            {report.data && report.data.rows.length ? (
              <Card style={{ padding: 0 }}>
                <ScrollView horizontal>
                  <View>
                    <View style={[styles.row, { borderBottomColor: colors.border }]}>
                      {report.data.columns.map((c) => (
                        <AppText key={c.key} variant="caption" bold style={styles.cell}>
                          {c.title}
                        </AppText>
                      ))}
                    </View>
                    {report.data.rows.map((r, idx) => (
                      <View key={idx} style={[styles.row, { borderBottomColor: colors.border }]}>
                        {report.data!.columns.map((c) => (
                          <AppText key={c.key} variant="caption" style={styles.cell}>
                            {r[c.key] ?? '—'}
                          </AppText>
                        ))}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              </Card>
            ) : null}
            <View style={styles.exportRow}>
              {(['csv', 'xlsx', 'pdf'] as const).map((f) => (
                <View key={f} style={{ flex: 1 }}>
                  <Button title={f.toUpperCase()} icon={Download} variant="secondary" compact loading={exportMut.isPending && exportMut.variables === f} onPress={() => exportMut.mutate(f)} />
                </View>
              ))}
            </View>
            <InlineError message={exportMut.error?.message} />
          </Section>
        ) : null}
      </ScreenContainer>
    </RoleGuard>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth },
  cell: { width: 140, padding: spacing.sm },
  exportRow: { flexDirection: 'row', gap: spacing.sm },
});
