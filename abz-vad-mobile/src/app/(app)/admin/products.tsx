import { useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Plus } from 'lucide-react-native';

import { productsApi } from '@/api/products.api';
import { ProductCard } from '@/components/cards';
import { Button, ChipGroup } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { SearchInput } from '@/components/forms/TextInput';
import { DataList } from '@/components/lists/DataList';
import { queryKeys, useCategories } from '@/hooks/queries';
import { useDebounce } from '@/hooks/useDebounce';
import { usePagedList } from '@/hooks/usePagedList';

/** Справочник номенклатуры (администратор). Создание и правка — экран admin/product-form. */
export default function ProductsAdminScreen() {
  const [search, setSearch] = useState('');
  const debounced = useDebounce(search);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const { data: categories } = useCategories();
  const categoryOptions = useMemo(() => (categories ?? []).map((c) => ({ value: c.id, label: c.name })), [categories]);

  const filters = { search: debounced || undefined, categoryId: categoryId ?? undefined };
  const list = usePagedList(queryKeys.products(filters), (p) => productsApi.list({ ...filters, ...p }));

  return (
    <RoleGuard permission="product.edit">
      <DataList
        {...list}
        data={list.items}
        onEndReached={list.loadMore}
        keyExtractor={(p) => String(p.id)}
        renderItem={({ item }) => (
          <ProductCard product={item} onPress={() => router.push({ pathname: '/admin/product-form', params: { editId: item.id } })} />
        )}
        emptyTitle="Товары не найдены"
        header={
          <>
            <Button title="Новый товар" icon={Plus} onPress={() => router.push('/admin/product-form')} />
            <SearchInput value={search} onChangeText={setSearch} />
            <ChipGroup options={categoryOptions} value={categoryId} onChange={setCategoryId} emptyLabel="Все категории" />
          </>
        }
      />
    </RoleGuard>
  );
}
