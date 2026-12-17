import { useCallback, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDownToLine, ExternalLink, Link2, Pencil, ScanLine } from 'lucide-react-native';

import { productsApi, type ProductInput } from '@/api/products.api';
import { requestsApi } from '@/api/requests.api';
import { AppText, Button, Card, Chip, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { useExistingProductByCode, useSimilarProducts } from '@/features/inventory/useProductDuplicates';
import { queryKeys, useCategories } from '@/hooks/queries';
import { useScanStore } from '@/store/scan.store';
import { spacing, useTheme } from '@/theme';
import type { Product } from '@/types';
import { formatQty } from '@/utils/format';

const SCAN_TARGET = { abkhCode: 'product-form-abkh', barcode: 'product-form-barcode' } as const;

/** Создание и редактирование карточки товара (только администратор). */
export default function ProductFormScreen() {
  const { editId, code, requestId, itemId, name, unit } = useLocalSearchParams<{
    editId?: string;
    code?: string;
    /** Создание карточки для новой позиции заявки (снабжение). */
    requestId?: string;
    itemId?: string;
    name?: string;
    unit?: string;
  }>();
  const id = editId ? Number(editId) : undefined;
  const link = requestId && itemId ? { requestId: Number(requestId), itemId: Number(itemId), name, unit } : undefined;
  const existing = useQuery({
    queryKey: queryKeys.product(id ?? 0),
    queryFn: () => productsApi.byId(id!),
    enabled: !!id,
  });

  return (
    <RoleGuard permission="product.edit">
      {id && existing.isLoading ? (
        <LoadingState />
      ) : id && (existing.error || !existing.data) ? (
        <ErrorState error={existing.error} onRetry={() => void existing.refetch()} />
      ) : (
        // key — чтобы при переходе к другому товару форма инициализировалась заново.
        <ProductForm key={id ?? 'new'} product={existing.data ?? null} scannedCode={code} link={link} />
      )}
    </RoleGuard>
  );
}

interface RequestLink {
  requestId: number;
  itemId: number;
  name?: string;
  unit?: string;
}

/** Привязывает карточку к позиции заявки и возвращает на заявку. */
async function linkAndReturn(qc: ReturnType<typeof useQueryClient>, link: RequestLink, productId: number) {
  const r = await requestsApi.linkItem(link.requestId, link.itemId, productId);
  qc.setQueryData(queryKeys.request(link.requestId), r);
  await qc.invalidateQueries({ queryKey: ['requests'] });
  router.back();
}

function ProductForm({ product, scannedCode, link }: { product: Product | null; scannedCode?: string; link?: RequestLink }) {
  const qc = useQueryClient();
  const { data: categories } = useCategories();
  const categoryOptions = useMemo(() => (categories ?? []).map((c) => ({ value: c.id, label: c.name })), [categories]);
  const consume = useScanStore((s) => s.consume);

  const [form, setForm] = useState({
    name: product?.name ?? link?.name ?? '',
    categoryId: product?.categoryId ?? 0,
    abkhCode: product?.abkhCode ?? '',
    // Код, отсканированный на экране сканера, обычно штрихкод производителя.
    barcode: product?.barcode ?? scannedCode ?? '',
    unit: product?.unit ?? link?.unit ?? '',
    description: product?.description ?? '',
    minStock: product?.minStock ?? '',
    isActive: product?.isActive ?? true,
  });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  // Код со сканера подставляется в поле, из которого открывали сканер.
  useFocusEffect(
    useCallback(() => {
      const abkh = consume(SCAN_TARGET.abkhCode);
      if (abkh) setForm((f) => ({ ...f, abkhCode: abkh.code }));
      const bar = consume(SCAN_TARGET.barcode);
      if (bar) setForm((f) => ({ ...f, barcode: bar.code }));
    }, [consume]),
  );

  const byAbkh = useExistingProductByCode(form.abkhCode, product?.id);
  const byBarcode = useExistingProductByCode(form.barcode, product?.id);
  const duplicate = byAbkh.found ?? byBarcode.found;
  const similar = useSimilarProducts(product ? '' : form.name, product?.id).filter((p) => p.id !== duplicate?.id);

  const save = useMutation({
    mutationFn: async () => {
      if (!form.name.trim() || !form.abkhCode.trim() || !form.unit.trim() || !form.categoryId) {
        throw new Error('Заполните наименование, категорию, код АБПХ и единицу измерения');
      }
      const minStock = form.minStock ? form.minStock.replace(',', '.') : null;
      if (minStock && !/^\d+(\.\d{1,3})?$/.test(minStock)) throw new Error('Минимальный остаток — число');
      const input: ProductInput = {
        name: form.name.trim(),
        categoryId: form.categoryId,
        abkhCode: form.abkhCode.trim(),
        barcode: form.barcode.trim() || null,
        unit: form.unit.trim(),
        description: form.description.trim() || null,
        minStock,
        isActive: form.isActive,
      };
      return product ? productsApi.update(product.id, input) : productsApi.create(input);
    },
    onSuccess: async (saved) => {
      await qc.invalidateQueries({ queryKey: ['products'] });
      await qc.invalidateQueries({ queryKey: ['stocks'] });
      if (link) await linkAndReturn(qc, link, saved.id);
      else router.replace({ pathname: '/inventory/[id]', params: { id: saved.id } });
    },
  });

  const scanInto = (target: string) => router.push({ pathname: '/scanner', params: { returnTo: target, mode: 'raw' } });
  const checking = byAbkh.checking || byBarcode.checking;

  return (
    <ScreenContainer
      footer={
        <Button
          title={product ? 'Сохранить изменения' : 'Создать товар'}
          loading={save.isPending}
          disabled={!!duplicate || checking}
          onPress={() => save.mutate()}
        />
      }
    >
      <View style={styles.codeRow}>
        <View style={styles.flex}>
          <TextInput
            label="Код АБПХ"
            autoCapitalize="characters"
            autoCorrect={false}
            value={form.abkhCode}
            onChangeText={set('abkhCode')}
            error={byAbkh.found ? 'Этот код уже занят' : undefined}
          />
        </View>
        <Button title="" icon={ScanLine} variant="secondary" onPress={() => scanInto(SCAN_TARGET.abkhCode)} />
      </View>
      <View style={styles.codeRow}>
        <View style={styles.flex}>
          <TextInput
            label="Штрихкод / QR (необязательно)"
            autoCorrect={false}
            value={form.barcode}
            onChangeText={set('barcode')}
            error={byBarcode.found ? 'Этот код уже занят' : undefined}
          />
        </View>
        <Button title="" icon={ScanLine} variant="secondary" onPress={() => scanInto(SCAN_TARGET.barcode)} />
      </View>

      {link ? (
        <Card>
          <AppText variant="caption" secondary>
            Карточка для позиции заявки. После сохранения она будет привязана к заявке автоматически.
          </AppText>
        </Card>
      ) : null}

      {duplicate ? <DuplicateCard product={duplicate} link={link} /> : null}

      <TextInput label="Наименование" value={form.name} onChangeText={set('name')} />
      {similar.length && !duplicate ? <SimilarList products={similar} /> : null}

      <SelectInput
        label="Категория"
        options={categoryOptions}
        value={form.categoryId || null}
        onChange={(v) => setForm((f) => ({ ...f, categoryId: v }))}
      />
      <TextInput label="Единица измерения (т, м³, кг, шт…)" value={form.unit} onChangeText={set('unit')} />
      <TextInput label="Минимальный остаток" keyboardType="decimal-pad" value={form.minStock} onChangeText={set('minStock')} />
      <TextInput label="Описание" multiline value={form.description} onChangeText={set('description')} />

      {product ? (
        <Section title="Статус">
          <View style={styles.chips}>
            <Chip label="Активен" active={form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: true }))} />
            <Chip label="Выведен из номенклатуры" active={!form.isActive} onPress={() => setForm((f) => ({ ...f, isActive: false }))} />
          </View>
        </Section>
      ) : null}

      <InlineError message={save.error?.message} />
    </ScreenContainer>
  );
}

/** Предупреждение: товар с таким кодом уже есть — предлагаем приход вместо дубля. */
function DuplicateCard({ product, link }: { product: Product; link?: RequestLink }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const attach = useMutation({ mutationFn: () => linkAndReturn(qc, link!, product.id) });
  return (
    <Card accent={colors.warning}>
      <AppText bold color={colors.warning}>
        Такой товар уже есть в справочнике
      </AppText>
      <AppText bold>{product.name}</AppText>
      <AppText variant="caption" secondary>
        АБПХ: {product.abkhCode}
        {product.barcode ? ` · штрихкод: ${product.barcode}` : ''} · {product.category?.name ?? ''} · {product.unit}
        {product.minStock ? ` · мин. ${formatQty(product.minStock, product.unit)}` : ''}
      </AppText>
      {!product.isActive ? (
        <AppText variant="caption" color={colors.warning}>
          Товар выведен из номенклатуры. Откройте его и верните в статус «Активен», вместо того чтобы создавать новый.
        </AppText>
      ) : (
        <AppText variant="caption" secondary>
          {link
            ? 'Создавать дубль не нужно — привяжите позицию заявки к этому товару.'
            : 'Создавать дубль не нужно — оформите поступление на существующий товар.'}
        </AppText>
      )}
      {product.isActive && link ? (
        <>
          <Button title="Привязать к позиции заявки" icon={Link2} loading={attach.isPending} onPress={() => attach.mutate()} />
          <InlineError message={attach.error?.message} />
        </>
      ) : null}
      {product.isActive && !link ? (
        <Button
          title="Оформить приход этого товара"
          icon={ArrowDownToLine}
          onPress={() => router.replace({ pathname: '/operations/receipt', params: { productId: product.id } })}
        />
      ) : null}
      <View style={styles.chips}>
        <View style={styles.flex}>
          <Button title="Карточка" icon={ExternalLink} variant="secondary" compact onPress={() => router.push({ pathname: '/inventory/[id]', params: { id: product.id } })} />
        </View>
        <View style={styles.flex}>
          <Button title="Изменить" icon={Pencil} variant="secondary" compact onPress={() => router.replace({ pathname: '/admin/product-form', params: { editId: product.id } })} />
        </View>
      </View>
    </Card>
  );
}

function SimilarList({ products }: { products: Product[] }) {
  return (
    <Card>
      <AppText variant="caption" secondary bold>
        Похожие товары — проверьте, что это не дубль:
      </AppText>
      {products.map((p) => (
        <Button
          key={p.id}
          title={`${p.name} (${p.abkhCode})`}
          variant="ghost"
          compact
          onPress={() => router.push({ pathname: '/inventory/[id]', params: { id: p.id } })}
        />
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  codeRow: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
