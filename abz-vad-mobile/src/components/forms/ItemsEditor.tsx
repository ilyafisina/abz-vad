import { useCallback, useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Controller, useFieldArray, type Control, type FieldErrors } from 'react-hook-form';
import { Plus, ScanLine, Trash2 } from 'lucide-react-native';

import { AppText, Button, Card } from '@/components/common';
import { SelectInput, type SelectOption } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { useScanStore } from '@/store/scan.store';
import { spacing, useTheme } from '@/theme';

export interface ItemRow {
  productId: number;
  quantity: string;
}

interface Props {
  /**
   * control формы любого вида, содержащей поле items: ItemRow[].
   * Тип намеренно ослаблен: Control<T> в react-hook-form инвариантен по T.
   */
  control: unknown;
  errors?: FieldErrors<{ items: ItemRow[] }>;
  productOptions: SelectOption<number>[];
  /** Идентификатор формы для получения результата сканирования. */
  scanTarget: string;
  initialProductId?: number;
  qtyLabel?: string;
}

/** Редактор списка позиций «товар + количество» со сканированием кода АБПХ. */
export function ItemsEditor({ control: anyControl, errors, productOptions, scanTarget, initialProductId, qtyLabel = 'Количество' }: Props) {
  const { colors } = useTheme();
  const control = anyControl as Control<{ items: ItemRow[] }>;
  const { fields, append, remove, update } = useFieldArray({ control, name: 'items' });
  const consume = useScanStore((s) => s.consume);

  useEffect(() => {
    if (initialProductId && fields.length === 1 && !(fields[0] as unknown as ItemRow).productId) {
      update(0, { productId: initialProductId, quantity: '' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialProductId]);

  // Результат сканера: заполняем пустую строку или добавляем новую.
  useFocusEffect(
    useCallback(() => {
      const scan = consume(scanTarget);
      const productId = scan?.productId;
      if (!productId) return;
      const rows = fields as unknown as ItemRow[];
      const emptyIdx = rows.findIndex((r) => !r.productId);
      if (rows.some((r) => r.productId === productId)) return; // защита от дублирования
      if (emptyIdx >= 0) update(emptyIdx, { productId, quantity: '' });
      else append({ productId, quantity: '' });
    }, [consume, scanTarget, fields, update, append]),
  );

  const rootError = (errors?.items as { message?: string } | undefined)?.message ?? errors?.items?.root?.message;

  return (
    <View style={{ gap: spacing.sm }}>
      {fields.map((f, index) => {
        const unit = productOptions.find((o) => o.value === (f as unknown as ItemRow).productId)?.description?.split(' · ')[1];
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
                  error={errors?.items?.[index]?.productId?.message}
                />
              )}
            />
            <Controller
              control={control}
              name={`items.${index}.quantity`}
              render={({ field }) => (
                <TextInput
                  label={unit ? `${qtyLabel}, ${unit}` : qtyLabel}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  value={field.value}
                  onChangeText={field.onChange}
                  error={errors?.items?.[index]?.quantity?.message}
                />
              )}
            />
          </Card>
        );
      })}
      {rootError ? <AppText variant="caption" color={colors.danger}>{rootError}</AppText> : null}
      <View style={styles.actions}>
        <View style={{ flex: 1 }}>
          <Button title="Добавить" icon={Plus} variant="secondary" onPress={() => append({ productId: 0, quantity: '' })} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            title="Сканировать"
            icon={ScanLine}
            variant="secondary"
            onPress={() => router.push({ pathname: '/scanner', params: { returnTo: scanTarget } })}
          />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
