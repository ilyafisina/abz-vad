import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, PackageCheck, Send, Truck, XCircle } from 'lucide-react-native';

import { transfersApi } from '@/api/transfers.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section, StatusBadge } from '@/components/common';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { TextInput } from '@/components/forms/TextInput';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { can } from '@/constants/permissions';
import { TRANSFER_STATUS } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import { useCurrentUser } from '@/store/auth.store';
import { spacing, useTheme } from '@/theme';
import type { Transfer } from '@/types';
import { formatDateTime, formatQty } from '@/utils/format';

type Dialog = null | 'submit' | 'approve' | 'reject' | 'ship' | 'cancel';

export default function TransferDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const transferId = Number(id);
  const user = useCurrentUser();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [receiving, setReceiving] = useState(false);

  const q = useQuery({ queryKey: queryKeys.transfer(transferId), queryFn: () => transfersApi.byId(transferId) });

  const invalidate = async () => {
    await qc.invalidateQueries({ queryKey: ['transfers'] });
    await qc.invalidateQueries({ queryKey: ['stocks'] });
    await qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  // Переходы статусов выполняет сервер с проверкой полномочий (ТЗ, п. 6.5).
  const action = useMutation({
    mutationFn: async ({ kind, reason }: { kind: Exclude<Dialog, null | 'ship'>; reason?: string }) => {
      switch (kind) {
        case 'submit': return transfersApi.submit(transferId);
        case 'approve': return transfersApi.approve(transferId);
        case 'reject': return transfersApi.reject(transferId, reason ?? '');
        case 'cancel': return transfersApi.cancel(transferId, reason);
      }
    },
    onSuccess: async () => {
      setDialog(null);
      await invalidate();
    },
  });
  const ship = useIdempotentMutation((_: void, key) => transfersApi.ship(transferId, key), [['transfers'], ['stocks']]);

  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const t = q.data;
  const s = TRANSFER_STATUS[t.status];

  const myWarehouses = new Set(user?.warehouses.map((w) => w.id));
  const isCreator = t.createdBy.id === user?.id;
  const atSource = myWarehouses.has(t.sourceWarehouseId);
  const atDestination = myWarehouses.has(t.destinationWarehouseId);

  const actions = {
    submit: t.status === 'DRAFT' && isCreator,
    approve: t.status === 'PENDING_APPROVAL' && can(user?.role, 'transfer.approve'),
    ship: t.status === 'APPROVED' && can(user?.role, 'transfer.ship') && atSource,
    receive: (t.status === 'IN_TRANSIT' || t.status === 'RECEIVING') && can(user?.role, 'transfer.receive') && atDestination,
    cancel:
      ['DRAFT', 'PENDING_APPROVAL', 'APPROVED'].includes(t.status) &&
      (isCreator || can(user?.role, 'transfer.approve')),
  };

  if (receiving) {
    return (
      <ReceiveForm
        transfer={t}
        onDone={async () => {
          setReceiving(false);
          await invalidate();
        }}
        onCancel={() => setReceiving(false)}
      />
    );
  }

  return (
    <ScreenContainer refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Card>
        <AppText variant="title">Перемещение № {t.transferNumber}</AppText>
        <StatusBadge label={s.label} tone={s.tone} />
        <InfoRow label="Отправитель" value={t.sourceWarehouse?.name} />
        <InfoRow label="Получатель" value={t.destinationWarehouse?.name} />
        <InfoRow label="Создал" value={t.createdBy.fullName} />
        <InfoRow label="Согласовал" value={t.approvedBy?.fullName} />
        <InfoRow label="Создано" value={formatDateTime(t.createdAt)} />
        <InfoRow label="Одобрено" value={formatDateTime(t.approvedAt)} />
        <InfoRow label="Отправлено" value={formatDateTime(t.shippedAt)} />
        <InfoRow label="Завершено" value={formatDateTime(t.completedAt)} />
        {t.comment ? <InfoRow label="Комментарий" value={t.comment} /> : null}
        {t.cancelReason ? <InfoRow label="Причина отмены" value={t.cancelReason} /> : null}
        {t.receiveComment ? <InfoRow label="При приёмке" value={t.receiveComment} /> : null}
        {t.request ? (
          <Button
            title={`Обеспечивает заявку № ${t.request.requestNumber}`}
            variant="ghost"
            compact
            onPress={() => router.push({ pathname: '/requests/[id]', params: { id: t.request!.id } })}
          />
        ) : null}
      </Card>

      <Section title={`Позиции (${t.items.length})`}>
        {t.items.map((i) => {
          const diff = i.receivedQuantity != null ? Number(i.receivedQuantity) - Number(i.quantity) : 0;
          return (
            <Card key={i.id}>
              <AppText bold>{i.product?.name ?? `Товар #${i.productId}`}</AppText>
              <InfoRow label="Отправлено" value={formatQty(i.quantity, i.product?.unit)} />
              {i.receivedQuantity != null ? <InfoRow label="Принято" value={formatQty(i.receivedQuantity, i.product?.unit)} /> : null}
              {diff !== 0 ? <StatusBadge label={`Расхождение: ${diff > 0 ? '+' : ''}${diff}`} tone="danger" /> : null}
            </Card>
          );
        })}
      </Section>

      <InlineError message={action.error?.message ?? ship.error?.message} />

      <View style={{ gap: spacing.sm }}>
        {actions.submit ? <Button title="Отправить на согласование" icon={Send} onPress={() => setDialog('submit')} /> : null}
        {actions.approve ? (
          <>
            <Button title="Одобрить" icon={CheckCircle2} onPress={() => setDialog('approve')} />
            <Button title="Отклонить" icon={XCircle} variant="danger" onPress={() => setDialog('reject')} />
          </>
        ) : null}
        {actions.ship ? <Button title="Подтвердить отправку" icon={Truck} onPress={() => setDialog('ship')} /> : null}
        {actions.receive ? <Button title="Принять материалы" icon={PackageCheck} onPress={() => setReceiving(true)} /> : null}
        {actions.cancel ? <Button title="Отменить перемещение" variant="secondary" onPress={() => setDialog('cancel')} /> : null}
      </View>

      <ConfirmDialog
        visible={dialog === 'submit' || dialog === 'approve'}
        title={dialog === 'approve' ? 'Одобрить перемещение?' : 'Отправить на согласование?'}
        message={dialog === 'approve' ? 'Количество будет зарезервировано на складе-отправителе.' : undefined}
        loading={action.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => action.mutate({ kind: dialog as 'submit' | 'approve' })}
      />
      <ConfirmDialog
        visible={dialog === 'reject' || dialog === 'cancel'}
        title={dialog === 'reject' ? 'Отклонить перемещение' : 'Отменить перемещение'}
        reasonLabel="Причина"
        destructive
        confirmText={dialog === 'reject' ? 'Отклонить' : 'Отменить перемещение'}
        loading={action.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => action.mutate({ kind: dialog as 'reject' | 'cancel', reason })}
      />
      <ConfirmDialog
        visible={dialog === 'ship'}
        title="Подтвердить отправку?"
        message="Материалы будут списаны со склада-отправителя, статус изменится на «В пути»."
        loading={ship.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => ship.mutate(undefined, { onSuccess: () => setDialog(null) })}
      />
    </ScreenContainer>
  );
}

/** Приёмка с вводом фактического количества и фиксацией расхождений. */
function ReceiveForm({ transfer, onDone, onCancel }: { transfer: Transfer; onDone: () => void; onCancel: () => void }) {
  const { colors } = useTheme();
  const [values, setValues] = useState<Record<number, string>>(
    Object.fromEntries(transfer.items.map((i) => [i.id, i.receivedQuantity ?? i.quantity])),
  );
  const [comment, setComment] = useState('');
  const [confirm, setConfirm] = useState(false);
  const receive = useIdempotentMutation(
    (_: void, key) =>
      transfersApi.receive(
        transfer.id,
        {
          items: transfer.items.map((i) => ({ itemId: i.id, receivedQuantity: (values[i.id] ?? '0').replace(',', '.') })),
          comment: comment || undefined,
        },
        key,
      ),
    [['transfers'], ['stocks']],
  );

  const invalid = transfer.items.some((i) => !/^\d+([.,]\d{1,3})?$/.test(values[i.id] ?? ''));
  const hasDiscrepancy = transfer.items.some((i) => Number((values[i.id] ?? '').replace(',', '.')) !== Number(i.quantity));
  const needsComment = hasDiscrepancy && comment.trim().length < 3;

  return (
    <ScreenContainer
      footer={
        <>
          <Button title="Подтвердить приёмку" disabled={invalid || needsComment} onPress={() => setConfirm(true)} loading={receive.isPending} />
          <Button title="Назад" variant="secondary" onPress={onCancel} />
        </>
      }
    >
      <AppText secondary>Укажите фактически полученное количество по каждой позиции.</AppText>
      {transfer.items.map((i) => {
        const v = values[i.id] ?? '';
        const differs = Number(v.replace(',', '.')) !== Number(i.quantity);
        return (
          <Card key={i.id} accent={differs ? colors.warning : undefined}>
            <AppText bold>{i.product?.name ?? `Товар #${i.productId}`}</AppText>
            <InfoRow label="Отправлено" value={formatQty(i.quantity, i.product?.unit)} />
            <TextInput
              label="Принято фактически"
              keyboardType="decimal-pad"
              value={v}
              onChangeText={(text) => setValues((s) => ({ ...s, [i.id]: text }))}
            />
          </Card>
        );
      })}
      <TextInput
        label={hasDiscrepancy ? 'Комментарий к расхождению (обязательно)' : 'Комментарий'}
        multiline
        value={comment}
        onChangeText={setComment}
      />
      <InlineError message={receive.error?.message} />
      <ConfirmDialog
        visible={confirm}
        title={hasDiscrepancy ? 'Принять с расхождениями?' : 'Подтвердить приёмку?'}
        message={hasDiscrepancy ? 'Расхождения будут зафиксированы в системе.' : 'Перемещение будет завершено.'}
        loading={receive.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() => {
          receive.mutate(undefined, {
            onSuccess: () => {
              setConfirm(false);
              onDone();
            },
            onError: () => setConfirm(false),
          });
        }}
      />
    </ScreenContainer>
  );
}
