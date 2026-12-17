import { useState } from 'react';
import { router } from 'expo-router';

import { inventoryApi } from '@/api/reports.api';
import { AppText, Button, Chip, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { InlineError } from '@/components/feedback/States';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';

export default function CreateInventoryCheckScreen() {
  const warehouseOptions = useWarehouseOptions();
  const productOptions = useProductOptions();
  const [warehouseId, setWarehouseId] = useState<number | null>(warehouseOptions.length === 1 ? warehouseOptions[0].value : null);
  const [allProducts, setAllProducts] = useState(true);
  const [productIds, setProductIds] = useState<number[]>([]);
  const [comment, setComment] = useState('');

  const create = useIdempotentMutation(inventoryApi.create, [queryKeys.inventoryChecks()]);

  const submit = () => {
    if (!warehouseId) return;
    create.mutate(
      { warehouseId, productIds: allProducts ? undefined : productIds, comment: comment || undefined },
      { onSuccess: (c) => router.replace({ pathname: '/inventory-check/[id]', params: { id: c.id } }) },
    );
  };

  return (
    <RoleGuard permission="inventory.manage">
      <ScreenContainer
        footer={
          <Button
            title="Создать инвентаризацию"
            onPress={submit}
            loading={create.isPending}
            disabled={!warehouseId || (!allProducts && productIds.length === 0)}
          />
        }
      >
        <SelectInput label="Склад" options={warehouseOptions} value={warehouseId} onChange={setWarehouseId} />
        <Section title="Состав">
          <Chip label="Все товары склада" active={allProducts} onPress={() => setAllProducts(true)} />
          <Chip label="Выбрать позиции" active={!allProducts} onPress={() => setAllProducts(false)} />
          {!allProducts ? (
            <>
              <SelectInput
                label="Добавить товар"
                searchable
                options={productOptions.filter((o) => !productIds.includes(o.value))}
                value={null}
                onChange={(v) => setProductIds((ids) => [...ids, v])}
              />
              {productIds.map((pid) => (
                <Chip
                  key={pid}
                  label={`✕ ${productOptions.find((o) => o.value === pid)?.label ?? pid}`}
                  onPress={() => setProductIds((ids) => ids.filter((x) => x !== pid))}
                />
              ))}
            </>
          ) : null}
        </Section>
        <TextInput label="Комментарий" multiline value={comment} onChangeText={setComment} />
        <AppText variant="caption" secondary>
          Учётные остатки фиксируются сервером в момент создания. Остатки не меняются до подтверждения результатов.
        </AppText>
        <InlineError message={create.error?.message} />
      </ScreenContainer>
    </RoleGuard>
  );
}
