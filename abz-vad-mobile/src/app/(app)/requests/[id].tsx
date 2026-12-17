import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  CornerUpLeft,
  FilePlus2,
  PackageCheck,
  Pencil,
  Send,
  ShoppingCart,
  Truck,
  XCircle,
} from 'lucide-react-native';

import { requestsApi, type OrderInput } from '@/api/requests.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section, StatusBadge } from '@/components/common';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { parseRuDate } from '@/components/forms/DateRangePicker';
import { SelectInput } from '@/components/forms/SelectInput';
import { TextInput } from '@/components/forms/TextInput';
import { BottomSheet } from '@/components/modals/BottomSheet';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { can } from '@/constants/permissions';
import { FULFILLMENT_LABELS, REQUEST_STATUS, TRANSFER_STATUS } from '@/constants/statuses';
import { queryKeys, useProductOptions, useWarehouseOptions } from '@/hooks/queries';
import { useCurrentUser } from '@/store/auth.store';
import { spacing, useTheme } from '@/theme';
import type { RequestItem, SupplyRequest } from '@/types';
import { formatDate, formatDateTime, formatQty } from '@/utils/format';

type Dialog = 'submit' | 'approve' | 'reject' | 'return' | 'cancel' | 'close' | 'order' | 'transfer' | null;

export default function RequestDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const requestId = Number(id);
  const user = useCurrentUser();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);

  const q = useQuery({ queryKey: queryKeys.request(requestId), queryFn: () => requestsApi.byId(requestId) });

  const refresh = async (r?: SupplyRequest) => {
    if (r) qc.setQueryData(queryKeys.request(requestId), r);
    setDialog(null);
    await Promise.all(['requests', 'dashboard', 'transfers', 'notifications'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
  };

  const action = useMutation({
    mutationFn: ({ kind, reason }: { kind: Exclude<Dialog, 'order' | 'transfer' | null>; reason?: string }) => {
      switch (kind) {
        case 'submit': return requestsApi.submit(requestId);
        case 'approve': return requestsApi.approve(requestId);
        case 'reject': return requestsApi.reject(requestId, reason ?? '');
        case 'return': return requestsApi.return(requestId, reason ?? '');
        case 'cancel': return requestsApi.cancel(requestId);
        case 'close': return requestsApi.close(requestId, reason ?? '');
      }
    },
    onSuccess: refresh,
  });

  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const r = q.data;
  const s = REQUEST_STATUS[r.status];
  const role = user?.role;
  const isAuthor = r.createdBy.id === user?.id;
  const isApprover = can(role, 'request.approve') && (!isAuthor || role === 'ADMIN');
  const unlinked = r.items.filter((i) => !i.productId);
  const awaitingDelivery = r.fulfillment === 'PURCHASE' && (r.status === 'IN_PROGRESS' || r.status === 'PARTIALLY_RECEIVED');
  const canLink = can(role, 'request.procure') && (r.status === 'PENDING_APPROVAL' || r.status === 'APPROVED');

  return (
    <ScreenContainer refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Card>
        <AppText variant="title">Заявка № {r.requestNumber}</AppText>
        <StatusBadge label={s.label} tone={s.tone} />
        <AppText variant="caption" secondary>
          {s.hint}
        </AppText>
        <InfoRow label="Склад" value={r.warehouse?.name} />
        <InfoRow label="Автор" value={r.createdBy.fullName} />
        <InfoRow label="Создана" value={formatDateTime(r.createdAt)} />
        {r.approvedBy ? <InfoRow label="Согласовал" value={r.approvedBy.fullName} /> : null}
        {r.fulfillment ? <InfoRow label="Обеспечение" value={FULFILLMENT_LABELS[r.fulfillment]} /> : null}
        <InfoRow label="Обоснование" value={r.reason} />
        {r.comment ? <InfoRow label="Комментарий" value={r.comment} /> : null}
      </Card>

      {r.supplier ? (
        <Card accent={awaitingDelivery ? colors.info : undefined}>
          <AppText bold>Закупка</AppText>
          <InfoRow label="Поставщик" value={r.supplier} />
          {r.orderNumber ? <InfoRow label="Счёт / заказ" value={r.orderNumber} /> : null}
          {r.expectedDate ? <InfoRow label="Ожидается" value={formatDate(r.expectedDate)} /> : null}
          {r.orderedBy ? <InfoRow label="Заказал" value={`${r.orderedBy.fullName}, ${formatDate(r.orderedAt)}`} /> : null}
          {r.closeReason ? <InfoRow label="Закрыта с недопоставкой" value={r.closeReason} /> : null}
        </Card>
      ) : null}

      <Section title={`Позиции (${r.items.length})`}>
        {canLink && unlinked.length ? (
          <Card accent={colors.warning}>
            <AppText variant="caption">
              Новых позиций без карточки: {unlinked.length}. Перед заказом выберите товар из справочника или создайте карточку.
            </AppText>
          </Card>
        ) : null}
        {r.items.map((i) => (
          <ItemCard key={i.id} item={i} request={r} canLink={canLink} onLinked={refresh} />
        ))}
      </Section>

      {r.operations?.length ? (
        <Section title="Поступления по накладным">
          {r.operations.map((o) => (
            <Card key={o.id} onPress={() => router.push({ pathname: '/operations/details/[id]', params: { id: o.id } })}>
              <AppText bold>Приход № {o.operationNumber}</AppText>
              <AppText variant="caption" secondary>
                Накладная № {o.documentNumber ?? '—'} от {formatDate(o.documentDate)} · {formatDateTime(o.createdAt)}
              </AppText>
            </Card>
          ))}
        </Section>
      ) : null}

      {r.transfers?.length ? (
        <Section title="Перемещения">
          {r.transfers.map((t) => (
            <Card key={t.id} onPress={() => router.push({ pathname: '/transfers/[id]', params: { id: t.id } })}>
              <AppText bold>Перемещение № {t.transferNumber}</AppText>
              <StatusBadge label={TRANSFER_STATUS[t.status].label} tone={TRANSFER_STATUS[t.status].tone} />
            </Card>
          ))}
        </Section>
      ) : null}

      <InlineError message={action.error?.message} />

      <View style={{ gap: spacing.sm }}>
        {/* Автор */}
        {r.status === 'DRAFT' && isAuthor ? (
          <>
            <Button title={role === 'WAREHOUSEMAN' ? 'Отправить на согласование' : 'Отправить в снабжение'} icon={Send} onPress={() => setDialog('submit')} />
            <Button title="Редактировать" icon={Pencil} variant="secondary" onPress={() => router.push({ pathname: '/requests/create', params: { editId: r.id } })} />
          </>
        ) : null}

        {/* Менеджер склада: решение по заявке */}
        {r.status === 'PENDING_APPROVAL' && isApprover ? (
          <>
            <Button title="Согласовать закупку" icon={CheckCircle2} onPress={() => setDialog('approve')} />
            <Button title="Обеспечить с другого склада" icon={Truck} variant="secondary" onPress={() => setDialog('transfer')} />
            <Button title="Вернуть на доработку" icon={CornerUpLeft} variant="secondary" onPress={() => setDialog('return')} />
            <Button title="Отклонить" icon={XCircle} variant="danger" onPress={() => setDialog('reject')} />
          </>
        ) : null}

        {/* Снабжение */}
        {r.status === 'APPROVED' && can(role, 'request.procure') ? (
          <>
            <Button title="Оформить заказ поставщику" icon={ShoppingCart} disabled={unlinked.length > 0} onPress={() => setDialog('order')} />
            <Button title="Обеспечить с другого склада" icon={Truck} variant="secondary" disabled={unlinked.length > 0} onPress={() => setDialog('transfer')} />
            <Button title="Вернуть на доработку" icon={CornerUpLeft} variant="secondary" onPress={() => setDialog('return')} />
            <Button title="Отклонить" icon={XCircle} variant="danger" onPress={() => setDialog('reject')} />
          </>
        ) : null}

        {/* Склад: приёмка поставки */}
        {awaitingDelivery && can(role, 'request.receive') ? (
          <Button title="Принять по накладной" icon={PackageCheck} onPress={() => router.push({ pathname: '/requests/receive/[id]', params: { id: r.id } })} />
        ) : null}
        {awaitingDelivery && isApprover ? (
          <Button title="Закрыть с недопоставкой" variant="secondary" onPress={() => setDialog('close')} />
        ) : null}

        {(r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') && isAuthor ? (
          <Button title="Отменить заявку" variant="ghost" onPress={() => setDialog('cancel')} />
        ) : null}
      </View>

      {r.history?.length ? (
        <Section title="История">
          <Card>
            {r.history.map((h) => (
              <View key={h.id} style={{ gap: 2 }}>
                <InfoRow label={formatDateTime(h.createdAt)} value={REQUEST_STATUS[h.status].label} />
                <AppText variant="caption" secondary>
                  {h.user.fullName}
                  {h.reason ? ` — ${h.reason}` : ''}
                </AppText>
              </View>
            ))}
          </Card>
        </Section>
      ) : null}

      <ConfirmDialog
        visible={dialog === 'submit' || dialog === 'approve' || dialog === 'cancel'}
        title={
          dialog === 'approve'
            ? 'Согласовать закупку?'
            : dialog === 'cancel'
              ? 'Отменить заявку?'
              : role === 'WAREHOUSEMAN'
                ? 'Отправить на согласование?'
                : 'Отправить в снабжение?'
        }
        message={dialog === 'approve' ? 'Заявка будет передана в снабжение (администратору) для закупки.' : undefined}
        destructive={dialog === 'cancel'}
        loading={action.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => action.mutate({ kind: dialog as 'submit' | 'approve' | 'cancel' })}
      />
      <ConfirmDialog
        visible={dialog === 'reject' || dialog === 'return' || dialog === 'close'}
        title={dialog === 'reject' ? 'Отклонить заявку' : dialog === 'return' ? 'Вернуть на доработку' : 'Закрыть с недопоставкой'}
        reasonLabel={dialog === 'return' ? 'Что исправить' : 'Причина'}
        destructive={dialog === 'reject'}
        confirmText={dialog === 'reject' ? 'Отклонить' : dialog === 'return' ? 'Вернуть' : 'Закрыть заявку'}
        loading={action.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => action.mutate({ kind: dialog as 'reject' | 'return' | 'close', reason })}
      />
      {dialog === 'order' ? <OrderSheet request={r} onClose={() => setDialog(null)} onDone={refresh} /> : null}
      {dialog === 'transfer' ? <TransferSheet request={r} onClose={() => setDialog(null)} onDone={refresh} /> : null}
    </ScreenContainer>
  );
}

function ItemCard({ item, request, canLink, onLinked }: { item: RequestItem; request: SupplyRequest; canLink: boolean; onLinked: (r: SupplyRequest) => void }) {
  const { colors } = useTheme();
  const productOptions = useProductOptions();
  const options = useMemo(
    () => productOptions.filter((o) => o.value === item.productId || !request.items.some((i) => i.productId === o.value)),
    [productOptions, item.productId, request.items],
  );
  const link = useMutation({ mutationFn: (productId: number) => requestsApi.linkItem(request.id, item.id, productId), onSuccess: onLinked });
  const received = Number(item.receivedQuantity);
  const showProgress = ['IN_PROGRESS', 'PARTIALLY_RECEIVED', 'DONE'].includes(request.status);
  const isNew = !item.productId;

  return (
    <Card accent={isNew ? colors.warning : undefined} onPress={item.productId ? () => router.push({ pathname: '/inventory/[id]', params: { id: item.productId! } }) : undefined}>
      <AppText bold>{item.product?.name ?? item.itemName}</AppText>
      {isNew ? (
        <AppText variant="caption" color={colors.warning}>
          Новая позиция — нет карточки в справочнике
        </AppText>
      ) : (
        <AppText variant="caption" secondary>
          АБПХ: {item.product?.abkhCode}
        </AppText>
      )}
      <InfoRow label="Требуется" value={formatQty(item.quantity, item.unit)} />
      {showProgress ? (
        <InfoRow label="Получено" value={`${formatQty(item.receivedQuantity, item.unit)}${received >= Number(item.quantity) ? ' ✓' : ''}`} />
      ) : null}
      {item.comment ? <AppText variant="caption" secondary>{item.comment}</AppText> : null}
      {canLink && isNew ? (
        <View style={styles.linkBox}>
          <SelectInput label="Выбрать из справочника" searchable options={options} value={null} onChange={(v) => link.mutate(v)} />
          <Button
            title="Создать карточку товара"
            icon={FilePlus2}
            variant="secondary"
            compact
            onPress={() =>
              router.push({
                pathname: '/admin/product-form',
                params: { requestId: request.id, itemId: item.id, name: item.itemName ?? '', unit: item.unit },
              })
            }
          />
          <InlineError message={link.error?.message} />
        </View>
      ) : null}
    </Card>
  );
}

function OrderSheet({ request, onClose, onDone }: { request: SupplyRequest; onClose: () => void; onDone: (r: SupplyRequest) => void }) {
  const [form, setForm] = useState({ supplier: request.supplier ?? '', orderNumber: '', expectedDate: '', comment: '' });
  const set = (k: keyof typeof form) => (v: string) => setForm((f) => ({ ...f, [k]: v }));
  const dateError = form.expectedDate && !parseRuDate(form.expectedDate) ? 'ДД.ММ.ГГГГ' : undefined;
  const order = useMutation({
    mutationFn: () => {
      if (form.supplier.trim().length < 2) throw new Error('Укажите поставщика');
      if (dateError) throw new Error('Дата поставки — в формате ДД.ММ.ГГГГ');
      const input: OrderInput = {
        supplier: form.supplier.trim(),
        orderNumber: form.orderNumber.trim() || undefined,
        expectedDate: parseRuDate(form.expectedDate),
        comment: form.comment.trim() || undefined,
      };
      return requestsApi.order(request.id, input);
    },
    onSuccess: onDone,
  });
  return (
    <BottomSheet visible onClose={onClose} title="Заказ поставщику">
      <AppText variant="caption" secondary>
        После оформления склад получит уведомление «Ожидается поставка» и сможет принять товар по накладной.
      </AppText>
      <TextInput label="Поставщик" value={form.supplier} onChangeText={set('supplier')} />
      <TextInput label="№ счёта / заказа (необязательно)" value={form.orderNumber} onChangeText={set('orderNumber')} />
      <TextInput label="Ожидаемая дата поставки" placeholder="ДД.ММ.ГГГГ" keyboardType="numbers-and-punctuation" value={form.expectedDate} onChangeText={set('expectedDate')} error={dateError} />
      <TextInput label="Комментарий" value={form.comment} onChangeText={set('comment')} />
      <InlineError message={order.error?.message} />
      <Button title="Заказано" icon={ShoppingCart} loading={order.isPending} onPress={() => order.mutate()} />
    </BottomSheet>
  );
}

function TransferSheet({ request, onClose, onDone }: { request: SupplyRequest; onClose: () => void; onDone: (r: SupplyRequest) => void }) {
  const options = useWarehouseOptions().filter((o) => o.value !== request.warehouseId);
  const [source, setSource] = useState<number | null>(null);
  const run = useMutation({
    mutationFn: () => requestsApi.fulfilByTransfer(request.id, source!),
    onSuccess: onDone,
  });
  return (
    <BottomSheet visible onClose={onClose} title="Обеспечить перемещением">
      <AppText variant="caption" secondary>
        Будет создано одобренное перемещение: количество зарезервируется на складе-отправителе, кладовщик отправит материалы,
        а заявка закроется после приёмки на складе «{request.warehouse?.name}».
      </AppText>
      <SelectInput label="Склад-отправитель" options={options} value={source} onChange={setSource} />
      <InlineError message={run.error?.message} />
      <Button title="Создать перемещение" icon={Truck} disabled={!source} loading={run.isPending} onPress={() => run.mutate()} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  linkBox: { gap: spacing.sm, marginTop: spacing.xs },
});
