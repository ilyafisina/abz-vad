import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { CheckCircle2, Clock } from 'lucide-react-native';

import { operationsApi } from '@/api/operations.api';
import { AppText, Button, Card, ChipGroup, InfoRow, ScreenContainer, Section } from '@/components/common';
import { InlineError } from '@/components/feedback/States';
import { ItemsEditor } from '@/components/forms/ItemsEditor';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { EXPENSE_KIND } from '@/constants/statuses';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import {
  EXPENSE_KINDS,
  expenseSchema,
  receiptSchema,
  type ExpenseForm as ExpenseValues,
  type ExpenseInput,
  type ReceiptForm as ReceiptValues,
  type ReceiptInput,
} from '@/schemas/operation.schema';
import { useWarehouseStore } from '@/store/warehouse.store';
import { spacing, useTheme } from '@/theme';
import type { StockOperation } from '@/types';
import { formatQty } from '@/utils/format';

const INVALIDATE = [queryKeys.stocks(), queryKeys.operations(), ['products']];
const today = () => new Date().toLocaleDateString('ru-RU');

function useDefaultWarehouse() {
  const options = useWarehouseOptions();
  const selected = useWarehouseStore((s) => s.selectedWarehouseId);
  return { options, defaultId: (selected ?? (options.length === 1 ? options[0].value : undefined)) as number };
}

/** Экран результата проведения. */
function Done({ op, title, pending, onMore }: { op: StockOperation; title: string; pending?: boolean; onMore: () => void }) {
  const { colors } = useTheme();
  const Icon = pending ? Clock : CheckCircle2;
  return (
    <ScreenContainer contentStyle={{ justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', gap: spacing.md }}>
        <Icon size={64} color={pending ? colors.warning : colors.success} />
        <AppText variant="title" style={{ textAlign: 'center' }}>
          {title}
        </AppText>
        <AppText secondary>№ {op.operationNumber}</AppText>
        {pending ? (
          <AppText secondary style={{ textAlign: 'center' }}>
            Количество зарезервировано. Остаток спишется после утверждения менеджером склада.
          </AppText>
        ) : null}
      </View>
      <Button title="Открыть документ" onPress={() => router.replace({ pathname: '/operations/details/[id]', params: { id: op.id } })} />
      <Button title="Оформить ещё" variant="secondary" onPress={onMore} />
    </ScreenContainer>
  );
}

function Summary({ items, productName, children }: { items: { productId: number; quantity: string }[]; productName: (id: number) => string; children?: ReactNode }) {
  return (
    <Card>
      {children}
      {items.map((i) => (
        <InfoRow key={i.productId} label={productName(i.productId)} value={formatQty(i.quantity)} />
      ))}
    </Card>
  );
}

/**
 * Внеплановый приход по накладной поставщика (ТЗ, п. 6.3).
 * Поступление по заявке оформляется из карточки заявки (requests/receive).
 */
export function ReceiptForm({ initialProductId }: { initialProductId?: number }) {
  const { options: warehouseOptions, defaultId } = useDefaultWarehouse();
  const productOptions = useProductOptions();
  const productName = (id: number) => productOptions.find((o) => o.value === id)?.label ?? `#${id}`;
  const [pending, setPending] = useState<ReceiptInput | null>(null);
  const [result, setResult] = useState<StockOperation | null>(null);

  const { control, handleSubmit, reset, formState: { errors } } = useForm<ReceiptValues, unknown, ReceiptInput>({
    resolver: zodResolver(receiptSchema),
    defaultValues: {
      warehouseId: defaultId,
      items: [{ productId: initialProductId ?? 0, quantity: '' }],
      documentNumber: '',
      documentDate: today(),
      supplier: '',
      comment: '',
    },
  });
  const mutation = useIdempotentMutation((input: ReceiptInput, key) => operationsApi.receipt(input, key), INVALIDATE);

  if (result) return <Done op={result} title="Приход проведён" onMore={() => { setResult(null); reset(); }} />;

  return (
    <ScreenContainer footer={<Button title="Провести приход" onPress={handleSubmit(setPending)} loading={mutation.isPending} />}>
      <Card>
        <AppText variant="caption" secondary>
          Внеплановое поступление по накладной. Если товар заказывали по заявке — откройте заявку и нажмите «Принять по накладной».
        </AppText>
      </Card>
      <Controller
        control={control}
        name="warehouseId"
        render={({ field }) => <SelectInput label="Склад" options={warehouseOptions} value={field.value} onChange={field.onChange} error={errors.warehouseId?.message} />}
      />
      <Section title="Накладная">
        <Controller
          control={control}
          name="supplier"
          render={({ field }) => <TextInput label="Поставщик" value={field.value} onChangeText={field.onChange} error={errors.supplier?.message} />}
        />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <Controller
              control={control}
              name="documentNumber"
              render={({ field }) => <TextInput label="№ накладной" value={field.value} onChangeText={field.onChange} error={errors.documentNumber?.message} />}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Controller
              control={control}
              name="documentDate"
              render={({ field }) => (
                <TextInput label="Дата" keyboardType="numbers-and-punctuation" placeholder="ДД.ММ.ГГГГ" value={field.value} onChangeText={field.onChange} error={errors.documentDate?.message} />
              )}
            />
          </View>
        </View>
      </Section>
      <Section title="Принятые товары">
        <ItemsEditor control={control} errors={errors} productOptions={productOptions} scanTarget="operation-receipt" initialProductId={initialProductId} qtyLabel="Принято" />
      </Section>
      <Controller
        control={control}
        name="comment"
        render={({ field }) => <TextInput label="Комментарий" multiline value={field.value} onChangeText={field.onChange} />}
      />
      <InlineError message={mutation.error?.message} />
      <ConfirmDialog
        visible={!!pending}
        title="Провести приход?"
        confirmText="Провести"
        loading={mutation.isPending}
        onCancel={() => setPending(null)}
        onConfirm={() =>
          pending &&
          mutation.mutate(pending, {
            onSuccess: (op) => {
              setPending(null);
              setResult(op);
            },
            onError: () => setPending(null),
          })
        }
        message={pending ? `${pending.supplier}, накладная № ${pending.documentNumber}` : undefined}
      >
        {pending ? <Summary items={pending.items} productName={productName} /> : null}
      </ConfirmDialog>
    </ScreenContainer>
  );
}

const KIND_OPTIONS = EXPENSE_KINDS.map((k) => ({ value: k, label: EXPENSE_KIND[k].label }));

/** Выдача по видам; списание уходит на согласование (ТЗ, п. 6.4). */
export function ExpenseForm({ initialProductId, writeOff }: { initialProductId?: number; writeOff?: boolean }) {
  const { colors } = useTheme();
  const { options: warehouseOptions, defaultId } = useDefaultWarehouse();
  const productOptions = useProductOptions();
  const productName = (id: number) => productOptions.find((o) => o.value === id)?.label ?? `#${id}`;
  const [pending, setPending] = useState<ExpenseInput | null>(null);
  const [result, setResult] = useState<StockOperation | null>(null);

  const { control, handleSubmit, reset, formState: { errors } } = useForm<ExpenseValues, unknown, ExpenseInput>({
    resolver: zodResolver(expenseSchema),
    defaultValues: {
      warehouseId: defaultId,
      items: [{ productId: initialProductId ?? 0, quantity: '' }],
      expenseKind: writeOff ? 'WRITE_OFF' : 'PRODUCTION',
      recipient: '',
      basis: '',
      comment: '',
    },
  });
  const kind = useWatch({ control, name: 'expenseKind' });
  const isWriteOff = kind === 'WRITE_OFF';
  const mutation = useIdempotentMutation((input: ExpenseInput, key) => operationsApi.expense(input, key), INVALIDATE);

  if (result) {
    return (
      <Done
        op={result}
        pending={result.status === 'PENDING_APPROVAL'}
        title={result.status === 'PENDING_APPROVAL' ? 'Списание отправлено на согласование' : 'Выдача проведена'}
        onMore={() => { setResult(null); reset(); }}
      />
    );
  }

  const submitTitle = isWriteOff ? 'Отправить на согласование' : 'Провести выдачу';

  return (
    <ScreenContainer footer={<Button title={submitTitle} variant={isWriteOff ? 'danger' : 'primary'} onPress={handleSubmit(setPending)} loading={mutation.isPending} />}>
      <Controller
        control={control}
        name="warehouseId"
        render={({ field }) => <SelectInput label="Склад" options={warehouseOptions} value={field.value} onChange={field.onChange} error={errors.warehouseId?.message} />}
      />
      <Section title="Вид расхода">
        <Controller
          control={control}
          name="expenseKind"
          render={({ field }) => <ChipGroup options={KIND_OPTIONS} value={field.value} onChange={(v) => v && field.onChange(v)} allowEmpty={false} />}
        />
        {isWriteOff ? (
          <Card accent={colors.warning}>
            <AppText variant="caption">
              Списание (брак, порча, утрата) требует утверждения менеджером склада. До решения количество будет зарезервировано.
            </AppText>
          </Card>
        ) : (
          <Controller
            control={control}
            name="recipient"
            render={({ field }) => (
              <TextInput
                label={EXPENSE_KIND[kind].recipientLabel}
                placeholder={EXPENSE_KIND[kind].recipientHint}
                value={field.value}
                onChangeText={field.onChange}
                error={errors.recipient?.message}
              />
            )}
          />
        )}
        <Controller
          control={control}
          name="basis"
          render={({ field }) => (
            <TextInput
              label={isWriteOff ? 'Причина списания' : kind === 'OTHER' ? 'Причина' : 'Основание (необязательно)'}
              placeholder={isWriteOff ? 'Брак партии, порча при хранении, акт №…' : 'Требование-накладная, наряд…'}
              value={field.value}
              onChangeText={field.onChange}
              error={errors.basis?.message}
            />
          )}
        />
      </Section>
      <Section title="Товары">
        <ItemsEditor control={control} errors={errors} productOptions={productOptions} scanTarget="operation-expense" initialProductId={initialProductId} qtyLabel={isWriteOff ? 'Списать' : 'Выдать'} />
      </Section>
      <Controller
        control={control}
        name="comment"
        render={({ field }) => <TextInput label="Комментарий" multiline value={field.value} onChangeText={field.onChange} />}
      />
      <InlineError message={mutation.error?.message} />
      <ConfirmDialog
        visible={!!pending}
        title={isWriteOff ? 'Отправить списание на согласование?' : 'Провести выдачу?'}
        confirmText={isWriteOff ? 'Отправить' : 'Провести'}
        destructive={isWriteOff}
        loading={mutation.isPending}
        onCancel={() => setPending(null)}
        onConfirm={() =>
          pending &&
          mutation.mutate(pending, {
            onSuccess: (op) => {
              setPending(null);
              setResult(op);
            },
            onError: () => setPending(null),
          })
        }
        message={pending ? `${EXPENSE_KIND[pending.expenseKind].label}${pending.recipient ? ` → ${pending.recipient}` : ''}` : undefined}
      >
        {pending ? <Summary items={pending.items} productName={productName} /> : null}
      </ConfirmDialog>
    </ScreenContainer>
  );
}
