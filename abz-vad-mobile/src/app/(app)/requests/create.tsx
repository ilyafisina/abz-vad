import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';

import { requestsApi } from '@/api/requests.api';
import { AppText, Button, Card, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { RequestItemsEditor } from '@/components/forms/RequestItemsEditor';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import { requestSchema, type RequestForm, type RequestInput } from '@/schemas/request.schema';
import { useRole } from '@/store/auth.store';
import type { SupplyRequest } from '@/types';

/** Создание заявки или правка черновика (?editId=). */
export default function CreateRequestScreen() {
  const { editId, productId } = useLocalSearchParams<{ editId?: string; productId?: string }>();
  const id = editId ? Number(editId) : undefined;
  const existing = useQuery({ queryKey: queryKeys.request(id ?? 0), queryFn: () => requestsApi.byId(id!), enabled: !!id });

  return (
    <RoleGuard permission="request.create">
      {id && existing.isLoading ? (
        <LoadingState />
      ) : id && !existing.data ? (
        <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />
      ) : (
        <RequestFormScreen key={id ?? 'new'} existing={existing.data} initialProductId={productId ? Number(productId) : undefined} />
      )}
    </RoleGuard>
  );
}

function RequestFormScreen({ existing, initialProductId }: { existing?: SupplyRequest; initialProductId?: number }) {
  const role = useRole();
  const warehouseOptions = useWarehouseOptions();
  const productOptions = useProductOptions();

  const { control, handleSubmit, formState: { errors } } = useForm<RequestForm, unknown, RequestInput>({
    resolver: zodResolver(requestSchema),
    defaultValues: existing
      ? {
          warehouseId: existing.warehouseId,
          reason: existing.reason ?? '',
          comment: existing.comment ?? '',
          items: existing.items.map((i) => ({
            isNew: !i.productId,
            productId: i.productId ?? 0,
            itemName: i.itemName ?? '',
            unit: i.productId ? '' : i.unit,
            quantity: i.quantity,
          })),
        }
      : {
          warehouseId: warehouseOptions.length === 1 ? warehouseOptions[0].value : (undefined as unknown as number),
          items: [{ isNew: false, productId: initialProductId ?? 0, itemName: '', unit: '', quantity: '' }],
          reason: '',
          comment: '',
        },
  });

  const save = useIdempotentMutation(
    async ({ input, submit }: { input: RequestInput; submit: boolean }, key) => {
      const saved = existing ? await requestsApi.update(existing.id, input) : await requestsApi.create(input, key);
      return submit ? requestsApi.submit(saved.id) : saved;
    },
    [queryKeys.requests()],
  );

  const run = (submit: boolean) =>
    handleSubmit((input) =>
      save.mutate({ input, submit }, { onSuccess: (r) => router.replace({ pathname: '/requests/[id]', params: { id: r.id } }) }),
    )();

  const submitTitle = role === 'WAREHOUSEMAN' ? 'Отправить на согласование' : 'Отправить в снабжение';

  return (
    <ScreenContainer
      footer={
        <>
          <Button title={submitTitle} onPress={() => run(true)} loading={save.isPending} />
          <Button title="Сохранить черновик" variant="secondary" onPress={() => run(false)} disabled={save.isPending} />
        </>
      }
    >
      {existing ? (
        <Card>
          <AppText bold>Заявка № {existing.requestNumber}</AppText>
          {existing.history?.at(-1)?.reason ? (
            <AppText variant="caption" secondary>
              Комментарий при возврате: {existing.history.at(-1)!.reason}
            </AppText>
          ) : null}
        </Card>
      ) : null}
      <Controller
        control={control}
        name="warehouseId"
        render={({ field }) => (
          <SelectInput label="Для какого склада" options={warehouseOptions} value={field.value} onChange={field.onChange} error={errors.warehouseId?.message} />
        )}
      />
      <Section title="Что требуется">
        <RequestItemsEditor control={control} errors={errors} productOptions={productOptions} />
      </Section>
      <Controller
        control={control}
        name="reason"
        render={({ field }) => (
          <TextInput
            label="Обоснование потребности"
            multiline
            value={field.value}
            onChangeText={field.onChange}
            error={errors.reason?.message}
            hint="Зачем и к какому сроку нужно (план выпуска, ремонт, остаток ниже нормы)"
          />
        )}
      />
      <Controller
        control={control}
        name="comment"
        render={({ field }) => <TextInput label="Комментарий для снабжения" value={field.value} onChangeText={field.onChange} />}
      />
      <InlineError message={save.error?.message} />
    </ScreenContainer>
  );
}
