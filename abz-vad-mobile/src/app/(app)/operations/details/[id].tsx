import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, XCircle } from 'lucide-react-native';

import { operationsApi } from '@/api/operations.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section, StatusBadge } from '@/components/common';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { can } from '@/constants/permissions';
import { OPERATION_STATUS, operationLabel } from '@/constants/statuses';
import { queryKeys } from '@/hooks/queries';
import { useCurrentUser } from '@/store/auth.store';
import { useTheme } from '@/theme';
import { formatDate, formatDateTime, formatQty } from '@/utils/format';

export default function OperationDetailsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const opId = Number(id);
  const user = useCurrentUser();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [dialog, setDialog] = useState<'approve' | 'reject' | null>(null);
  const q = useQuery({ queryKey: queryKeys.operation(opId), queryFn: () => operationsApi.byId(opId) });

  const decide = useMutation({
    mutationFn: ({ approve, reason }: { approve: boolean; reason?: string }) =>
      approve ? operationsApi.approveWriteOff(opId) : operationsApi.rejectWriteOff(opId, reason ?? ''),
    onSuccess: async () => {
      setDialog(null);
      await Promise.all(['operations', 'stocks', 'dashboard'].map((k) => qc.invalidateQueries({ queryKey: [k] })));
    },
  });

  if (q.isLoading) return <LoadingState />;
  if (q.error || !q.data) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  const op = q.data;
  const status = OPERATION_STATUS[op.status];
  const canDecide =
    op.status === 'PENDING_APPROVAL' && can(user?.role, 'writeoff.approve') && (op.userId !== user?.id || user?.role === 'ADMIN');

  return (
    <ScreenContainer refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
      <Card accent={op.status === 'PENDING_APPROVAL' ? colors.warning : undefined}>
        <AppText variant="title">
          {operationLabel(op.operationType, op.expenseKind)} № {op.operationNumber}
        </AppText>
        <StatusBadge label={status.label} tone={status.tone} />
        <InfoRow label="Склад" value={op.warehouse?.name} />
        {op.documentNumber ? <InfoRow label="Накладная" value={`№ ${op.documentNumber} от ${formatDate(op.documentDate)}`} /> : null}
        {op.supplier ? <InfoRow label="Поставщик" value={op.supplier} /> : null}
        {op.recipient ? <InfoRow label="Получатель" value={op.recipient} /> : null}
        <InfoRow label={op.expenseKind === 'WRITE_OFF' ? 'Причина' : 'Основание'} value={op.basis} />
        <InfoRow label="Оформил" value={op.user?.fullName} />
        <InfoRow label="Создана" value={formatDateTime(op.createdAt)} />
        {op.approvedBy ? <InfoRow label={op.status === 'REJECTED' ? 'Отклонил' : 'Утвердил'} value={`${op.approvedBy.fullName}, ${formatDateTime(op.approvedAt)}`} /> : null}
        {op.rejectReason ? <InfoRow label="Причина отказа" value={op.rejectReason} /> : null}
        {op.completedAt ? <InfoRow label="Проведена" value={formatDateTime(op.completedAt)} /> : null}
        {op.comment ? <InfoRow label="Комментарий" value={op.comment} /> : null}
        {op.request ? (
          <Button title={`Заявка № ${op.request.requestNumber}`} variant="ghost" compact onPress={() => router.push({ pathname: '/requests/[id]', params: { id: op.request!.id } })} />
        ) : null}
        {op.transfer ? (
          <Button title={`Перемещение № ${op.transfer.transferNumber}`} variant="ghost" compact onPress={() => router.push({ pathname: '/transfers/[id]', params: { id: op.transfer!.id } })} />
        ) : null}
      </Card>

      <Section title={`Позиции (${op.items.length})`}>
        {op.items.map((i) => (
          <Card key={i.id} onPress={() => router.push({ pathname: '/inventory/[id]', params: { id: i.productId } })}>
            <AppText bold>{i.product?.name ?? `Товар #${i.productId}`}</AppText>
            <InfoRow label="Код АБПХ" value={i.product?.abkhCode} />
            <InfoRow label="Количество" value={formatQty(i.quantity, i.unit)} />
          </Card>
        ))}
      </Section>

      {canDecide ? (
        <>
          <Button title="Утвердить списание" icon={CheckCircle2} onPress={() => setDialog('approve')} />
          <Button title="Отклонить" icon={XCircle} variant="danger" onPress={() => setDialog('reject')} />
        </>
      ) : op.status === 'PENDING_APPROVAL' ? (
        <AppText variant="caption" secondary>
          Ожидает утверждения менеджером склада. Количество зарезервировано.
        </AppText>
      ) : (
        <AppText variant="caption" secondary>
          Проведённые операции не удаляются. Исправления выполняются корректирующей операцией.
        </AppText>
      )}
      <InlineError message={decide.error?.message} />

      <ConfirmDialog
        visible={dialog === 'approve'}
        title="Утвердить списание?"
        message="Остатки будут списаны со склада."
        confirmText="Утвердить"
        loading={decide.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => decide.mutate({ approve: true })}
      />
      <ConfirmDialog
        visible={dialog === 'reject'}
        title="Отклонить списание"
        reasonLabel="Причина отказа"
        destructive
        confirmText="Отклонить"
        loading={decide.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={(reason) => decide.mutate({ approve: false, reason })}
      />
    </ScreenContainer>
  );
}
