import type { ComponentType } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ChartNoAxesColumn,
  ChevronRight,
  ClipboardList,
  PackageCheck,
  Pencil,
  Trash2,
  type LucideProps,
} from 'lucide-react-native';

import { operationsApi } from '@/api/operations.api';
import { productsApi } from '@/api/products.api';
import { stocksApi } from '@/api/warehouses.api';
import { OperationCard } from '@/components/cards';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section, StatusBadge } from '@/components/common';
import { ErrorState, LoadingState } from '@/components/feedback/States';
import { can, type Permission } from '@/constants/permissions';
import { queryKeys } from '@/hooks/queries';
import { useRole } from '@/store/auth.store';
import { spacing, useTheme } from '@/theme';
import { formatDate, formatQty, isBelowMin } from '@/utils/format';

const todayIso = () => new Date().toISOString().slice(0, 10);

interface Action {
  title: string;
  icon: ComponentType<LucideProps>;
  permission: Permission;
  go: () => void;
}

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const role = useRole();
  const { colors } = useTheme();

  const product = useQuery({ queryKey: queryKeys.product(productId), queryFn: () => productsApi.byId(productId) });
  const stocks = useQuery({ queryKey: queryKeys.productStocks(productId), queryFn: () => stocksApi.byProduct(productId) });
  // Ожидаемые поступления (заказано / в пути): берём из карточки движения за сегодня — это лёгкий запрос.
  const incoming = useQuery({
    queryKey: queryKeys.productMovements(productId, { expectedOnly: true }),
    queryFn: () => stocksApi.movements(productId, { dateFrom: todayIso(), dateTo: todayIso() }),
  });
  const history = useQuery({
    queryKey: queryKeys.operations({ productId, preview: true }),
    queryFn: () => operationsApi.list({ productId, pageSize: 5 }),
  });

  if (product.isLoading) return <LoadingState />;
  if (product.error || !product.data) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  const p = product.data;

  const refresh = () => {
    void product.refetch();
    void stocks.refetch();
    void incoming.refetch();
    void history.refetch();
  };

  const rows = stocks.data ?? [];
  const total = rows.reduce((s, r) => s + Number(r.quantity), 0);
  const available = rows.reduce((s, r) => s + Number(r.availableQuantity), 0);
  const reserved = rows.reduce((s, r) => s + Number(r.reservedQuantity), 0);
  const low = isBelowMin(String(available), p.minStock);
  const expected = incoming.data?.expected ?? [];
  const goMovements = (warehouseId?: number) =>
    router.push({ pathname: '/inventory/movements/[id]', params: warehouseId ? { id: productId, warehouseId } : { id: productId } });

  const allActions: Action[] = [
    { title: 'Выдача', icon: ArrowUpFromLine, permission: 'operation.expense', go: () => router.push({ pathname: '/operations/expense', params: { productId } }) },
    { title: 'Приход', icon: ArrowDownToLine, permission: 'operation.receipt', go: () => router.push({ pathname: '/operations/receipt', params: { productId } }) },
    { title: 'Заявка', icon: ClipboardList, permission: 'request.create', go: () => router.push({ pathname: '/requests/create', params: { productId } }) },
    { title: 'Списание', icon: Trash2, permission: 'operation.expense', go: () => router.push({ pathname: '/operations/expense', params: { productId, kind: 'writeoff' } }) },
  ];
  const actions = allActions.filter((a) => can(role, a.permission));

  return (
    <ScreenContainer refreshing={product.isRefetching} onRefresh={refresh}>
      <Card accent={!p.isActive ? colors.danger : low ? colors.warning : undefined}>
        <AppText variant="title">{p.name}</AppText>
        <View style={styles.badges}>
          {!p.isActive ? <StatusBadge label="Выведен из номенклатуры" tone="danger" /> : null}
          {low && p.isActive ? <StatusBadge label="Ниже минимума" tone="warning" /> : null}
          {expected.length ? <StatusBadge label="Ожидается поступление" tone="info" /> : null}
        </View>
        <InfoRow label="Код АБПХ" value={p.abkhCode} />
        <InfoRow label="Категория" value={p.category?.name} />
        <InfoRow label="Штрихкод / QR" value={p.barcode} />
        <InfoRow label="Ед. измерения" value={p.unit} />
        <InfoRow label="Минимальный остаток" value={p.minStock ? formatQty(p.minStock, p.unit) : null} />
        {p.description ? <AppText variant="caption" secondary>{p.description}</AppText> : null}
      </Card>

      {/* Итог по доступным складам */}
      <View style={styles.totals}>
        <Total label="Остаток" value={formatQty(String(total), p.unit)} />
        <Total label="Резерв" value={formatQty(String(reserved), p.unit)} muted={!reserved} />
        <Total label="Доступно" value={formatQty(String(available), p.unit)} color={low ? colors.warning : colors.primary} />
      </View>

      <Button title="Движение товара" icon={ChartNoAxesColumn} onPress={() => goMovements()} />

      {actions.length ? (
        <View style={styles.actions}>
          {actions.map((a) => (
            <View key={a.title} style={styles.action}>
              <Button title={a.title} icon={a.icon} variant="secondary" compact onPress={a.go} />
            </View>
          ))}
        </View>
      ) : null}

      {/* Остатки только для просмотра — изменяются исключительно операциями (ТЗ, п. 4.1). */}
      <Section title="По складам">
        {stocks.isLoading ? <LoadingState /> : null}
        {rows.map((s) => {
          const lowHere = isBelowMin(s.availableQuantity, p.minStock);
          return (
            <Card key={s.id} accent={lowHere ? colors.warning : undefined} onPress={() => goMovements(s.warehouseId)}>
              <View style={styles.rowBetween}>
                <AppText bold style={{ flex: 1 }}>
                  {s.warehouse?.name ?? `Склад #${s.warehouseId}`}
                </AppText>
                <ChevronRight size={18} color={colors.textSecondary} />
              </View>
              <InfoRow label="Остаток" value={formatQty(s.quantity, p.unit)} />
              {Number(s.reservedQuantity) ? <InfoRow label="Зарезервировано" value={formatQty(s.reservedQuantity, p.unit)} /> : null}
              <InfoRow label="Доступно" value={formatQty(s.availableQuantity, p.unit)} />
            </Card>
          );
        })}
        {stocks.data && !rows.length ? <AppText secondary>Нет остатков на доступных складах</AppText> : null}
      </Section>

      {expected.length ? (
        <Section title="Ожидается поступление">
          {expected.map((e) => (
            <Card
              key={`${e.kind}-${e.id}`}
              accent={colors.info}
              onPress={() =>
                router.push(e.kind === 'REQUEST' ? { pathname: '/requests/[id]', params: { id: e.id } } : { pathname: '/transfers/[id]', params: { id: e.id } })
              }
            >
              <View style={styles.rowBetween}>
                <View style={[styles.rowBetween, { flex: 1, justifyContent: 'flex-start' }]}>
                  <PackageCheck size={18} color={colors.info} />
                  <AppText bold>{e.kind === 'REQUEST' ? `Заявка № ${e.number}` : `Перемещение № ${e.number}`}</AppText>
                </View>
                <AppText bold color={colors.info}>
                  +{formatQty(e.quantity, p.unit)}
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

      <Section title="Последние операции" action={<Button title="Всё движение" variant="ghost" compact onPress={() => goMovements()} />}>
        {(history.data?.items ?? []).map((op) => (
          <OperationCard key={op.id} operation={op} onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: op.id } })} />
        ))}
        {history.data && !history.data.items.length ? <AppText secondary>Операций по товару нет</AppText> : null}
      </Section>

      {can(role, 'product.edit') ? (
        <Button title="Редактировать карточку" icon={Pencil} variant="ghost" onPress={() => router.push({ pathname: '/admin/product-form', params: { editId: productId } })} />
      ) : null}
    </ScreenContainer>
  );
}

function Total({ label, value, color, muted }: { label: string; value: string; color?: string; muted?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.total, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <AppText variant="caption" secondary>
        {label}
      </AppText>
      <AppText bold color={muted ? colors.textSecondary : color} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  totals: { flexDirection: 'row', gap: spacing.sm },
  total: { flex: 1, borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: spacing.md, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { flexBasis: '47%', flexGrow: 1 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
