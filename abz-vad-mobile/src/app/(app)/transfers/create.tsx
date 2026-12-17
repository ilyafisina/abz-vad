import { useMemo } from 'react';
import { router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';

import { warehousesApi } from '@/api/warehouses.api';
import { transfersApi } from '@/api/transfers.api';
import { Button, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { InlineError } from '@/components/feedback/States';
import { ItemsEditor } from '@/components/forms/ItemsEditor';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import { transferSchema, type TransferForm, type TransferInput } from '@/schemas/transfer.schema';

export default function CreateTransferScreen() {
  const sourceOptions = useWarehouseOptions();
  const productOptions = useProductOptions();
  // Получателем может быть любой активный склад предприятия — список отдаёт сервер.
  const allWarehouses = useQuery({
    queryKey: [...queryKeys.warehouses, 'destinations'],
    queryFn: warehousesApi.destinations,
  });
  const destinationOptions = useMemo(
    () => (allWarehouses.data ?? []).filter((w) => w.isActive).map((w) => ({ value: w.id, label: w.name, description: w.site?.name })),
    [allWarehouses.data],
  );

  const { control, handleSubmit, formState: { errors } } = useForm<TransferForm, unknown, TransferInput>({
    resolver: zodResolver(transferSchema),
    defaultValues: {
      sourceWarehouseId: sourceOptions.length === 1 ? sourceOptions[0].value : (undefined as unknown as number),
      destinationWarehouseId: undefined as unknown as number,
      items: [{ productId: 0, quantity: '' }],
      comment: '',
    },
  });

  const create = useIdempotentMutation(transfersApi.create, [queryKeys.transfers()]);

  const save = (submitAfter: boolean) =>
    handleSubmit((input) =>
      create.mutate(input, {
        onSuccess: async (t) => {
          if (submitAfter) await transfersApi.submit(t.id).catch(() => undefined);
          router.replace({ pathname: '/transfers/[id]', params: { id: t.id } });
        },
      }),
    )();

  return (
    <RoleGuard permission="transfer.create">
      <ScreenContainer
        footer={
          <>
            <Button title="Отправить на согласование" onPress={() => save(true)} loading={create.isPending} />
            <Button title="Сохранить черновик" variant="secondary" onPress={() => save(false)} disabled={create.isPending} />
          </>
        }
      >
        <Controller
          control={control}
          name="sourceWarehouseId"
          render={({ field }) => (
            <SelectInput label="Склад-отправитель" options={sourceOptions} value={field.value} onChange={field.onChange} error={errors.sourceWarehouseId?.message} />
          )}
        />
        <Controller
          control={control}
          name="destinationWarehouseId"
          render={({ field }) => (
            <SelectInput label="Склад-получатель" searchable options={destinationOptions} value={field.value} onChange={field.onChange} error={errors.destinationWarehouseId?.message} />
          )}
        />
        <Section title="Товары">
          <ItemsEditor control={control} errors={errors} productOptions={productOptions} scanTarget="transfer-create" />
        </Section>
        <Controller
          control={control}
          name="comment"
          render={({ field }) => <TextInput label="Комментарий" multiline value={field.value} onChangeText={field.onChange} />}
        />
        <InlineError message={create.error?.message} />
      </ScreenContainer>
    </RoleGuard>
  );
}
