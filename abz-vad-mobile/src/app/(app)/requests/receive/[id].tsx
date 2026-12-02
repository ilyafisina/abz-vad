import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { requestsApi } from '@/api/requests.api';
import { AppText, Button, Card, InfoRow, ScreenContainer, Section } from '@/components/common';
import { RoleGuard } from '@/components/common/RoleGuard';
import { ErrorState, InlineError, LoadingState } from '@/components/feedback/States';
import { parseRuDate } from '@/components/forms/DateRangePicker';
import { TextInput } from '@/components/forms/TextInput';
import { ConfirmDialog } from '@/components/modals/ConfirmDialog';
import { queryKeys } from '@/hooks/queries';
import { useIdempotentMutation } from '@/hooks/useIdempotentMutation';
import { spacing, useTheme } from '@/theme';
import type { SupplyRequest } from '@/types';
import { formatQty } from '@/utils/format';

const QTY_RE = /^\d+([.,]\d{1,3})?$/;
const remainingOf = (i: SupplyRequest['items'][number]) => Math.max(0, Number(i.quantity) - Number(i.receivedQuantity));
const fmt = (n: number) => String(Number(n.toFixed(3)));

/** Поступление по накладной на заказанную заявку. Частичная поставка допускается. */
export default function RequestReceiveScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const q = useQuery({ queryKey: queryKeys.request(Number(id)), queryFn: () => requestsApi.byId(Number(id)) });
  return (
    <RoleGuard permission="request.receive">
      {q.isLoading ? <LoadingState /> : q.data ? <ReceiveForm request={q.data} /> : <ErrorState error={q.error} onRetry={() => void q.refetch()} />}
    </RoleGuard>
  );
}

function ReceiveForm({ request }: { request: SupplyRequest }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const open = request.items.filter((i) => remainingOf(i) > 0);
  const [qty, setQty] = useState<Record<number, string>>(Object.fromEntries(open.map((i) => [i.id, fmt(remainingOf(i))])));
  const [doc, setDoc] = useState({ number: '', date: new Date().toLocaleDateString('ru-RU'), supplier: request.supplier ?? '', comment: '' });
  const [confirm, setConfirm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const receive = useIdempotentMutation(
    (_: void, key) =>
      requestsApi.receive(
        request.id,
        {
          documentNumber: doc.number.trim(),
          documentDate: parseRuDate(doc.date),
          supplier: doc.supplier.trim() || undefined,
          comment: doc.comment.trim() || undefined,
          items: open.map((i) => ({ itemId: i.id, quantity: (qty[i.id] || '0').replace(',', '.') })),
        },
        key,
      ),
    [['requests'], ['stocks'], ['operations']],
  );

  const validate = () => {
    if (!doc.number.trim()) return 'Укажите номер накладной';
    if (!parseRuDate(doc.date)) return 'Дата накладной — в формате ДД.ММ.ГГГГ';
    for (const i of open) {
      const v = qty[i.id] || '0';
      if (!QTY_RE.test(v)) return `Неверное количество: ${i.product?.name}`;
      if (Number(v.replace(',', '.')) > remainingOf(i) + 1e-9) return `«${i.product?.name}»: больше, чем осталось получить. Излишки оформите отдельным приходом.`;
    }
    if (open.every((i) => Number((qty[i.id] || '0').replace(',', '.')) === 0)) return 'Укажите количество хотя бы по одной позиции';
    return null;
  };

  const partial = open.some((i) => Number((qty[i.id] || '0').replace(',', '.')) < remainingOf(i));

  if (!open.length) {
    return (
      <ScreenContainer>
        <AppText>По заявке всё получено.</AppText>
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer
      footer={
        <Button
          title="Провести поступление"
          loading={receive.isPending}
          onPress={() => {
            const err = validate();
            setFormError(err);
            if (!err) setConfirm(true);
          }}
        />
      }
    >
      <Card>
        <AppText bold>Заявка № {request.requestNumber}</AppText>
        <InfoRow label="Склад" value={request.warehouse?.name} />
        {request.orderNumber ? <InfoRow label="Заказ" value={request.orderNumber} /> : null}
      </Card>

      <Section title="Накладная">
        <TextInput label="Поставщик" value={doc.supplier} onChangeText={(v) => setDoc((d) => ({ ...d, supplier: v }))} />
        <View style={{ flexDirection: 'row', gap: spacing.sm }}>
          <View style={{ flex: 1 }}>
            <TextInput label="№ накладной" value={doc.number} onChangeText={(v) => setDoc((d) => ({ ...d, number: v }))} />
          </View>
          <View style={{ flex: 1 }}>
            <TextInput
              label="Дата"
              placeholder="ДД.ММ.ГГГГ"
              keyboardType="numbers-and-punctuation"
              value={doc.date}
              onChangeText={(v) => setDoc((d) => ({ ...d, date: v }))}
            />
          </View>
        </View>
      </Section>

      <Section title="Фактически принято">
        <AppText variant="caption" secondary>
          Подставлен остаток к получению. Если привезли меньше — исправьте количество, остаток будет ожидаться следующей поставкой.
        </AppText>
        {open.map((i) => {
          const v = qty[i.id] ?? '';
          const less = QTY_RE.test(v) && Number(v.replace(',', '.')) < remainingOf(i);
          return (
            <Card key={i.id} accent={less ? colors.warning : undefined}>
              <AppText bold>{i.product?.name ?? i.itemName}</AppText>
              <InfoRow label="Заказано" value={formatQty(i.quantity, i.unit)} />
              {Number(i.receivedQuantity) > 0 ? <InfoRow label="Уже получено" value={formatQty(i.receivedQuantity, i.unit)} /> : null}
              <TextInput
                label={`Принято, ${i.unit}`}
                keyboardType="decimal-pad"
                value={v}
                onChangeText={(t) => setQty((s) => ({ ...s, [i.id]: t }))}
              />
            </Card>
          );
        })}
      </Section>

      <TextInput label="Комментарий" multiline value={doc.comment} onChangeText={(v) => setDoc((d) => ({ ...d, comment: v }))} />
      <InlineError message={formError ?? receive.error?.message} />

      <ConfirmDialog
        visible={confirm}
        title="Провести поступление?"
        message={
          partial
            ? 'Поставка частичная — остаток по заявке будет ожидаться следующей накладной.'
            : 'Все позиции будут получены, заявка закроется.'
        }
        loading={receive.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={() =>
          receive.mutate(undefined, {
            onSuccess: async (r) => {
              setConfirm(false);
              qc.setQueryData(queryKeys.request(r.id), r);
              router.back();
            },
            onError: () => setConfirm(false),
          })
        }
      />
    </ScreenContainer>
  );
}
