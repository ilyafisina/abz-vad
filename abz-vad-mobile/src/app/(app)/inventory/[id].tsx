import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowDownToLine, ArrowUpFromLine, Pencil } from 'lucide-react-native';

import { operationsApi } from '@/api/operations.api';
import { productsApi } from '@/api/products.api';
import { stocksApi } from '@/api/warehouses.api';
import { OperationCard } from '@/components/cards';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section } from '@/components/common';
import { ErrorState, LoadingState } from '@/components/feedback/States';
import { can } from '@/constants/permissions';
import { queryKeys } from '@/hooks/queries';
import { useRole } from '@/store/auth.store';
import { spacing, useTheme } from '@/theme';
import { formatQty, isBelowMin } from '@/utils/format';

export default function ProductDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const productId = Number(id);
  const role = useRole();
  const { colors } = useTheme();

  const product = useQuery({ queryKey: queryKeys.product(productId), queryFn: () => productsApi.byId(productId) });
  const stocks = useQuery({ queryKey: queryKeys.productStocks(productId), queryFn: () => stocksApi.byProduct(productId) });
  const history = useQuery({
    queryKey: queryKeys.operations({ productId, preview: true }),
    queryFn: () => operationsApi.list({ productId, pageSize: 10 }),
  });

  if (product.isLoading) return <LoadingState />;
  if (product.error || !product.data) return <ErrorState error={product.error} onRetry={() => void product.refetch()} />;
  const p = product.data;

  const refresh = () => {
    void product.refetch();
    void stocks.refetch();
    void history.refetch();
  };

  return (
    <ScreenContainer refreshing={product.isRefetching} onRefresh={refresh}>
      <Card>
        <AppText variant="title">{p.name}</AppText>
        <InfoRow label="Код АБПХ" value={p.abkhCode} />
        <InfoRow label="Категория" value={p.category?.name} />
        <InfoRow label="Штрихкод / QR" value={p.barcode} />
        <InfoRow label="Ед. измерения" value={p.unit} />
        <InfoRow label="Минимальный остаток" value={p.minStock ? formatQty(p.minStock, p.unit) : null} />
        {p.description ? <AppText variant="caption" secondary>{p.description}</AppText> : null}
      </Card>

      {/* Остатки только для просмотра — изменяются исключительно операциями (ТЗ, п. 4.1). */}
      <Section title="Остатки по складам">
        {stocks.isLoading ? <LoadingState /> : null}
        {(stocks.data ?? []).map((s) => {
          const low = isBelowMin(s.availableQuantity, p.minStock);
          return (
            <Card key={s.id} accent={low ? colors.warning : undefined}>
              <AppText bold>{s.warehouse?.name ?? `Склад #${s.warehouseId}`}</AppText>
              <InfoRow label="Физический остаток" value={formatQty(s.quantity, p.unit)} />
              <InfoRow label="Зарезервировано" value={formatQty(s.reservedQuantity, p.unit)} />
              <InfoRow label="Доступно" value={formatQty(s.availableQuantity, p.unit)} />
            </Card>
          );
        })}
        {stocks.data && !stocks.data.length ? <AppText secondary>Нет остатков на доступных складах</AppText> : null}
      </Section>

      <View style={{ flexDirection: 'row', gap: spacing.sm }}>
        {can(role, 'operation.receipt') ? (
          <View style={{ flex: 1 }}>
            <Button title="Приход" icon={ArrowDownToLine} variant="secondary" onPress={() => router.push({ pathname: '/operations/receipt', params: { productId } })} />
          </View>
        ) : null}
        {can(role, 'operation.expense') ? (
          <View style={{ flex: 1 }}>
            <Button title="Расход" icon={ArrowUpFromLine} variant="secondary" onPress={() => router.push({ pathname: '/operations/expense', params: { productId } })} />
          </View>
        ) : null}
      </View>
      {can(role, 'product.edit') ? (
        <Button title="Редактировать карточку" icon={Pencil} variant="ghost" onPress={() => router.push({ pathname: '/admin/product-form', params: { editId: productId } })} />
      ) : null}

      <Section title="История операций">
        {(history.data?.items ?? []).map((op) => (
          <OperationCard key={op.id} operation={op} onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: op.id } })} />
        ))}
        {history.data && !history.data.items.length ? <AppText secondary>Операций по товару нет</AppText> : null}
      </Section>
    </ScreenContainer>
  );
}
