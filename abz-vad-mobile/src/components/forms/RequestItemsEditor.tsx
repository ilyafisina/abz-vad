import { useCallback, useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Controller, useFieldArray, useWatch, type Control, type FieldErrors } from 'react-hook-form';
import { Plus, ScanLine, Trash2 } from 'lucide-react-native';

import { AppText, Button, Card, Chip } from '@/components/common';
import { SelectInput, type SelectOption } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import type { RequestForm, RequestInput, RequestItemForm } from '@/schemas/request.schema';
import { useScanStore } from '@/store/scan.store';
import { spacing, useTheme } from '@/theme';

const EMPTY: RequestItemForm = { isNew: false, productId: 0, itemName: '', unit: '', quantity: '' };
const SCAN_TARGET = 'request-items';

interface Props {
  control: Control<RequestForm, unknown, RequestInput>;
  errors?: FieldErrors<RequestForm>;
  productOptions: SelectOption<number>[];
}

/**
 * Позиции заявки. Если нужного товара нет в справочнике — «Новая позиция»:
 * наименование и единица текстом, карточку заведёт снабжение при закупке.
 */
export function RequestItemsEditor({ control, errors, productOptions }: Props) {
  const { colors } = useTheme();
  const { fields, append, remove, update } = useFieldArray({ control, name: 'items' });
  const watched = useWatch({ control, name: 'items' });
  const rows = useMemo(() => watched ?? [], [watched]);
  const consume = useScanStore((s) => s.consume);

  useFocusEffect(
    useCallback(() => {
      const productId = consume(SCAN_TARGET)?.productId;
      if (!productId) return;
      if (rows.some((r) => !r.isNew && r.productId === productId)) return;
      const empty = rows.findIndex((r) => !r.isNew && !r.productId);
      if (empty >= 0) update(empty, { ...EMPTY, productId });
      else append({ ...EMPTY, productId });
    }, [consume, rows, update, append]),
  );

  const itemErrors = errors?.items as unknown as (Record<string, { message?: string }> | undefined)[] | undefined;
  const rootError = (errors?.items as { message?: string } | undefined)?.message;

  return (
    <View style={{ gap: spacing.sm }}>
      {fields.map((f, index) => {
        const row = rows[index] ?? EMPTY;
        const err = itemErrors?.[index];
        const unit = row.isNew ? row.unit : productOptions.find((o) => o.value === row.productId)?.description?.split(' · ')[1];
        return (
          <Card key={f.id}>
            <View style={styles.head}>
              <AppText variant="label" secondary>
                Позиция {index + 1}
              </AppText>
              {fields.length > 1 ? (
                <Pressable onPress={() => remove(index)} hitSlop={12} accessibilityLabel="Удалить позицию">
                  <Trash2 size={18} color={colors.danger} />
                </Pressable>
              ) : null}
            </View>
            <View style={styles.row}>
              <Chip label="Из справочника" active={!row.isNew} onPress={() => update(index, { ...row, isNew: false })} />
              <Chip label="Новая позиция" active={row.isNew} onPress={() => update(index, { ...row, isNew: true, productId: 0 })} />
            </View>

            {row.isNew ? (
              <>
                <Controller
                  control={control}
                  name={`items.${index}.itemName`}
                  render={({ field }) => (
                    <TextInput
                      label="Наименование (как в каталоге поставщика)"
                      value={field.value}
                      onChangeText={field.onChange}
                      error={err?.itemName?.message}
                      hint="Карточку товара заведёт снабжение при закупке"
                    />
                  )}
                />
                <Controller
                  control={control}
                  name={`items.${index}.unit`}
                  render={({ field }) => (
                    <TextInput label="Ед. изм. (т, кг, шт, л…)" value={field.value} onChangeText={field.onChange} error={err?.unit?.message} />
                  )}
                />
              </>
            ) : (
              <Controller
                control={control}
                name={`items.${index}.productId`}
                render={({ field }) => (
                  <SelectInput
                    label="Товар"
                    placeholder="Выберите товар"
                    searchable
                    options={productOptions}
                    value={field.value || null}
                    onChange={field.onChange}
                    error={err?.productId?.message}
                  />
                )}
              />
            )}

            <Controller
              control={control}
              name={`items.${index}.quantity`}
              render={({ field }) => (
                <TextInput
                  label={unit ? `Требуется, ${unit}` : 'Требуется'}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={err?.quantity?.message}
                />
              )}
            />
          </Card>
        );
      })}
      {rootError ? (
        <AppText variant="caption" color={colors.danger}>
          {rootError}
        </AppText>
      ) : null}
      <View style={styles.row}>
        <View style={styles.flex}>
          <Button title="Добавить" icon={Plus} variant="secondary" onPress={() => append(EMPTY)} />
        </View>
        <View style={styles.flex}>
          <Button
            title="Сканировать"
            icon={ScanLine}
            variant="secondary"
            onPress={() => router.push({ pathname: '/scanner', params: { returnTo: SCAN_TARGET } })}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1 },
});
