import { useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ScanLine } from 'lucide-react-native';

import { stocksApi, type StockListParams } from '@/api/warehouses.api';
import { StockCard } from '@/components/cards';
import { Button, Chip, ChipGroup, Collapsible } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { SearchInput } from '@/components/forms/TextInput';
import { DataList } from '@/components/lists/DataList';
import { queryKeys, useCategories, useWarehouseOptions } from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagedList } from '@/hooks/usePagedList';
import { useWarehouseStore } from '@/store/warehouse.store';

const SORT_OPTIONS = [
  { value: 'name' as const, label: 'По названию' },
  { value: 'available' as const, label: 'По доступному' },
  { value: 'quantity' as const, label: 'По остатку' },
];

export default function InventoryScreen() {
  const params = useLocalSearchParams<{ lowStock?: string }>();
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [sort, setSort] = useState<StockListParams['sort']>('name');
  const [lowStock, setLowStock] = useState(params.lowStock === '1');
  const warehouseId = useWarehouseStore((s) => s.selectedWarehouseId);
  const setWarehouse = useWarehouseStore((s) => s.setSelectedWarehouse);

  const warehouseOptions = useWarehouseOptions();
  const { data: categories } = useCategories();
  const categoryOptions = useMemo(() => (categories ?? []).map((c) => ({ value: c.id, label: c.name })), [categories]);

  const filters: StockListParams = {
    search: debounced || undefined,
    warehouseId: warehouseId ?? undefined,
    categoryId: categoryId ?? undefined,
    sort,
    lowStock: lowStock || undefined,
  };
  const list = usePagedList(queryKeys.stocks(filters), (p) => stocksApi.list({ ...filters, ...p }));

  return (
    <RoleGuard permission="stock.view">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(s) => String(s.id)}
        renderItem={({ item }) => (
          <StockCard
            stock={item}
            showWarehouse={!warehouseId}
            onPress={() => router.push({ pathname: '/inventory/[id]', params: { id: item.productId } })}
          />
        )}
        emptyTitle="Товары не найдены"
        emptyMessage="Измените условия поиска или фильтры"
        header={
          <>
            <SearchInput
              value={search}
              onChangeText={setSearch}
              right={<Button title="" icon={ScanLine} variant="secondary" compact onPress={() => router.push('/scanner')} />}
            />
            {warehouseOptions.length > 1 ? (
              <ChipGroup options={warehouseOptions} value={warehouseId} onChange={setWarehouse} emptyLabel="Все склады" />
            ) : null}
            <Collapsible title="Фильтры и сортировка">
              <ChipGroup options={categoryOptions} value={categoryId} onChange={setCategoryId} emptyLabel="Все категории" />
              <ChipGroup options={SORT_OPTIONS} value={sort} onChange={(v) => setSort(v ?? 'name')} allowEmpty={false} />
              <Chip label="Только ниже минимума" active={lowStock} onPress={() => setLowStock((v) => !v)} />
            </Collapsible>
          </>
        }
      />
    </RoleGuard>
  );
}
