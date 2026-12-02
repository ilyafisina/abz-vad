import { useCallback, useMemo, useState } from 'react';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ScanLine } from 'lucide-react-native';

import { inventoryApi } from '@/api/reports.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, StatusBadge } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { SearchInput, TextInput } from '@/components/forms/TextInput';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { INVENTORY_STATUS } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import { useScanStore } from '@/store/scan.store';
import { useTheme } from '@/theme';
import { formatDateTime, formatQty } from '@/utils/format';

const QTY_RE = /^\d+([.,]\d{1,3})?$/;

export default function InventoryCheckScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const checkId = Number(id);
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [counts, setCounts] = useState<Record<number, string>>({});
  const [filter, setFilter] = useState('');
  const [confirm, setConfirm] = useState(false);
  const consume = useScanStore((s) => s.consume);

  const q = useQuery({ queryKey: queryKeys.inventoryCheck(checkId), queryFn: () => inventoryApi.byId(checkId) });

  // Подставляем сохранённые на сервере значения при каждой новой загрузке данных.
  const [syncedData, setSyncedData] = useState(q.data);
  if (q.data && q.data !== syncedData) {
    setSyncedData(q.data);
    setCounts(Object.fromEntries(q.data.items.filter((i) => i.actualQuantity != null).map((i) => [i.id, String(i.actualQuantity)])));
  }

  // Сканирование: фильтруем список до отсканированного товара.
  useFocusEffect(
    useCallback(() => {
      const scan = consume('inventory-check');
      if (scan) setFilter(scan.code);
    }, [consume]),
  );

  const save = useMutation({
    mutationFn: () =>
      inventoryApi.saveCounts(
        checkId,
        Object.entries(counts)
          .filter(([, v]) => QTY_RE.test(v))
          .map(([itemId, v]) => ({ itemId: Number(itemId), actualQuantity: v.replace(',', '.') })),
      ),
    onSuccess: (data) => qc.setQueryData(queryKeys.inventoryCheck(checkId), data),
  });
  const complete = useIdempotentMutation((_: void, key) => inventoryApi.complete(checkId, key), [['inventory-checks'], ['stocks'], ['operations']]);

  const items = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const all = q.data?.items ?? [];
    if (!f) return all;
    return all.filter((i) => i.product?.name.toLowerCase().includes(f) || i.product?.abkhCode.toLowerCase().includes(f) || i.product?.barcode?.toLowerCase() === f);
  }, [q.data, filter]);

  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const check = q.data;
  const editable = check.status === 'DRAFT' || check.status === 'IN_PROGRESS';
  const filled = check.items.filter((i) => QTY_RE.test(counts[i.id] ?? '')).length;
  const discrepancies = check.items.filter((i) => {
    const v = counts[i.id];
    return v && QTY_RE.test(v) && Number(v.replace(',', '.')) !== Number(i.systemQuantity);
  }).length;

  return (
    <RoleGuard permission="inventory.manage">
      <ScreenContainer
        footer={
          editable ? (
            <>
              <Button title={`Сохранить (${filled}/${check.items.length})`} variant="secondary" onPress={() => save.mutate()} loading={save.isPending} />
              <Button
                title="Подтвердить результаты"
                disabled={filled < check.items.length}
                onPress={() => save.mutate(undefined, { onSuccess: () => setConfirm(true) })}
              />
            </>
          ) : undefined
        }
      >
        <Card>
          <AppText variant="subtitle">Инвентаризация #{check.id}</AppText>
          <StatusBadge label={INVENTORY_STATUS[check.status].label} tone={INVENTORY_STATUS[check.status].tone} />
          <InfoRow label="Склад" value={check.warehouse?.name} />
          <InfoRow label="Создал" value={check.createdBy.fullName} />
          <InfoRow label="Создана" value={formatDateTime(check.createdAt)} />
          <InfoRow label="Завершена" value={formatDateTime(check.completedAt)} />
          <InfoRow label="Расхождений" value={discrepancies} />
        </Card>

        <SearchInput
          value={filter}
          onChangeText={setFilter}
          right={<Button title="" icon={ScanLine} variant="secondary" compact onPress={() => router.push({ pathname: '/scanner', params: { returnTo: 'inventory-check' } })} />}
        />

        {items.map((i) => {
          const v = counts[i.id] ?? '';
          const actual = editable ? v : (i.actualQuantity ?? '');
          const diff = actual && QTY_RE.test(String(actual)) ? Number(String(actual).replace(',', '.')) - Number(i.systemQuantity) : null;
          return (
            <Card key={i.id} accent={diff ? colors.warning : undefined}>
              <AppText bold>{i.product?.name ?? `Товар #${i.productId}`}</AppText>
              <InfoRow label="Код АБПХ" value={i.product?.abkhCode} />
              <InfoRow label="Учётный остаток" value={formatQty(i.systemQuantity, i.product?.unit)} />
              {editable ? (
                <TextInput
                  label="Фактически"
                  keyboardType="decimal-pad"
                  value={v}
                  onChangeText={(text) => setCounts((c) => ({ ...c, [i.id]: text }))}
                  error={v && !QTY_RE.test(v) ? 'Неверный формат' : undefined}
                />
              ) : (
                <InfoRow label="Фактически" value={formatQty(i.actualQuantity, i.product?.unit)} />
              )}
              {diff ? <StatusBadge label={`Расхождение: ${diff > 0 ? '+' : ''}${Number(diff.toFixed(3))}`} tone="danger" /> : null}
            </Card>
          );
        })}

        <InlineError message={save.error?.message ?? complete.error?.message} />

        <ConfirmDialog
          visible={confirm}
          title="Подтвердить результаты?"
          message={
            discrepancies
              ? `Обнаружено расхождений: ${discrepancies}. Будет создана корректирующая операция, остатки приведутся к фактическим.`
              : 'Расхождений нет. Инвентаризация будет закрыта.'
          }
          loading={complete.isPending}
          onCancel={() => setConfirm(false)}
          onConfirm={() => complete.mutate(undefined, { onSuccess: () => setConfirm(false), onError: () => setConfirm(false) })}
        />
      </ScreenContainer>
    </RoleGuard>
  );
}
