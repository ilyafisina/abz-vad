import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';

import { operationsApi, type OperationListParams } from '@/api/operations.api';
import { OperationCard } from '@/components/cards';
import { ChipGroup, Collapsible } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { DateRangePicker, type DateRange } from '@/components/forms/DateRangePicker';
import { SelectInput } from '@/components/forms/SelectInput';
import { SearchInput } from '@/components/forms/TextInput';
import { DataList } from '@/components/lists/DataList';
import { OPERATION_TYPE_LABELS } from '@/constants/statuses';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagedList } from '@/hooks/usePagedList';
import type { OperationStatus, OperationType } from '@/types';

const TYPE_OPTIONS = (Object.keys(OPERATION_TYPE_LABELS) as OperationType[]).map((v) => ({
  value: v,
  label: OPERATION_TYPE_LABELS[v],
}));

const STATUS_OPTIONS = [
  { value: 'PENDING_APPROVAL' as const, label: 'На согласовании' },
  { value: 'COMPLETED' as const, label: 'Проведены' },
  { value: 'REJECTED' as const, label: 'Отклонены' },
];

export default function OperationsHistoryScreen() {
  const params = useLocalSearchParams<{ status?: OperationStatus }>();
  const [status, setStatus] = useState<OperationStatus | null>(params.status ?? null);
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [type, setType] = useState<OperationType | null>(null);
  const [warehouseId, setWarehouseId] = useState<number | null>(null);
  const [productId, setProductId] = useState<number | null>(null);
  const [period, setPeriod] = useState<DateRange>({});
  const warehouseOptions = useWarehouseOptions();
  const productOptions = useProductOptions();

  // Фильтр «сотрудник» передаётся в search: сервер ищет по номеру, основанию и ФИО.
  const filters: OperationListParams = {
    search: debounced || undefined,
    type: type ?? undefined,
    status: status ?? undefined,
    warehouseId: warehouseId ?? undefined,
    productId: productId ?? undefined,
    dateFrom: period.from,
    dateTo: period.to,
  };
  const list = usePagedList(queryKeys.operations(filters), (p) => operationsApi.list({ ...filters, ...p }));

  return (
    <RoleGuard permission="operation.view">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(o) => String(o.id)}
        renderItem={({ item }) => (
          <OperationCard operation={item} onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: item.id } })} />
        )}
        emptyTitle="Операций не найдено"
        header={
          <>
            <SearchInput value={search} onChangeText={setSearch} placeholder="Номер, основание, сотрудник" />
            <ChipGroup options={TYPE_OPTIONS} value={type} onChange={setType} />
            <ChipGroup options={STATUS_OPTIONS} value={status} onChange={setStatus} emptyLabel="Любой статус" />
            <Collapsible title="Дополнительные фильтры">
              <SelectInput label="Склад" options={[{ value: 0, label: 'Все склады' }, ...warehouseOptions]} value={warehouseId ?? 0} onChange={(v) => setWarehouseId(v || null)} />
              <SelectInput label="Товар" searchable options={[{ value: 0, label: 'Все товары' }, ...productOptions]} value={productId ?? 0} onChange={(v) => setProductId(v || null)} />
              <DateRangePicker value={period} onChange={setPeriod} />
            </Collapsible>
          </>
        }
      />
    </RoleGuard>
  );
}
