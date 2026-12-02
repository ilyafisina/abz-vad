import { StyleSheet, View } from 'react-native';
import { ArrowDownToLine, ArrowRight, ArrowUpFromLine, Bell, ClipboardCheck, SlidersHorizontal, Truck } from 'lucide-react-native';

import { AppText, Card, StatusBadge } from '@/components/common';
import { FULFILLMENT_LABELS, OPERATION_STATUS, operationLabel, REQUEST_STATUS, TRANSFER_STATUS } from '@/constants/statuses';
import { spacing, useTheme } from '@/theme';
import type { AppNotification, Product, StockOperation, SupplyRequest, Transfer, WarehouseStock } from '@/types';
import { formatDate, formatDateTime, formatQty, isBelowMin } from '@/utils/format';

export function ProductCard({ product, onPress }: { product: Product; onPress?: () => void }) {
  return (
    <Card onPress={onPress}>
      <AppText bold>{product.name}</AppText>
      <View style={styles.row}>
        <AppText variant="caption" secondary>
          АБПХ: {product.abkhCode}
        </AppText>
        <AppText variant="caption" secondary>
          {product.category?.name ?? ''} · {product.unit}
        </AppText>
      </View>
    </Card>
  );
}

export function StockCard({ stock, onPress, showWarehouse }: { stock: WarehouseStock; onPress?: () => void; showWarehouse?: boolean }) {
  const { colors } = useTheme();
  const p = stock.product;
  const low = isBelowMin(stock.availableQuantity, p?.minStock);
  const hasReserve = Number(stock.reservedQuantity) > 0;
  return (
    <Card onPress={onPress} accent={low ? colors.warning : undefined}>
      <View style={styles.row}>
        <AppText bold style={styles.flex} numberOfLines={2}>
          {p?.name ?? `Товар #${stock.productId}`}
        </AppText>
        {low ? <StatusBadge label="Ниже минимума" tone="warning" /> : null}
      </View>
      <AppText variant="caption" secondary>
        АБПХ: {p?.abkhCode ?? '—'}
        {p?.category ? ` · ${p.category.name}` : ''}
        {showWarehouse && stock.warehouse ? ` · ${stock.warehouse.name}` : ''}
      </AppText>
      <View style={styles.qtyRow}>
        <Qty label="Остаток" value={formatQty(stock.quantity, p?.unit)} />
        {hasReserve ? <Qty label="Резерв" value={formatQty(stock.reservedQuantity, p?.unit)} /> : null}
        <Qty label="Доступно" value={formatQty(stock.availableQuantity, p?.unit)} color={low ? colors.warning : colors.primary} />
        {p?.minStock ? <Qty label="Мин." value={formatQty(p.minStock, p.unit)} /> : null}
      </View>
    </Card>
  );
}

function Qty({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <View>
      <AppText variant="caption" secondary>
        {label}
      </AppText>
      <AppText bold color={color}>
        {value}
      </AppText>
    </View>
  );
}

const OP_ICONS = {
  RECEIPT: ArrowDownToLine,
  EXPENSE: ArrowUpFromLine,
  ADJUSTMENT: SlidersHorizontal,
  INVENTORY: ClipboardCheck,
  TRANSFER: Truck,
};

export function OperationCard({ operation, onPress }: { operation: StockOperation; onPress?: () => void }) {
  const { colors } = useTheme();
  const Icon = OP_ICONS[operation.operationType];
  const color =
    operation.operationType === 'RECEIPT' ? colors.success : operation.operationType === 'EXPENSE' ? colors.danger : colors.info;
  const first = operation.items[0];
  return (
    <Card onPress={onPress}>
      <View style={styles.row}>
        <View style={[styles.row, styles.flex]}>
          <Icon size={18} color={color} />
          <AppText bold style={styles.flex} numberOfLines={1}>
            {operationLabel(operation.operationType, operation.expenseKind)} № {operation.operationNumber}
          </AppText>
        </View>
        {operation.status !== 'COMPLETED' ? (
          <StatusBadge label={OPERATION_STATUS[operation.status].label} tone={OPERATION_STATUS[operation.status].tone} />
        ) : null}
      </View>
      {operation.documentNumber || operation.recipient ? (
        <AppText variant="caption" secondary numberOfLines={1}>
          {operation.documentNumber ? `Накладная № ${operation.documentNumber}${operation.supplier ? `, ${operation.supplier}` : ''}` : `Получатель: ${operation.recipient}`}
        </AppText>
      ) : null}
      {first ? (
        <AppText variant="caption">
          {first.product?.name ?? `Товар #${first.productId}`} — {formatQty(first.quantity, first.unit)}
          {operation.items.length > 1 ? ` и ещё ${operation.items.length - 1}` : ''}
        </AppText>
      ) : null}
      <AppText variant="caption" secondary>
        {operation.warehouse?.name ?? ''} · {operation.user?.fullName ?? ''} · {formatDateTime(operation.createdAt)}
      </AppText>
    </Card>
  );
}

export function TransferCard({ transfer, onPress }: { transfer: Transfer; onPress?: () => void }) {
  const { colors } = useTheme();
  const s = TRANSFER_STATUS[transfer.status];
  return (
    <Card onPress={onPress}>
      <View style={styles.row}>
        <AppText bold style={styles.flex}>
          Перемещение № {transfer.transferNumber}
        </AppText>
        <StatusBadge label={s.label} tone={s.tone} />
      </View>
      <View style={[styles.row, { justifyContent: 'flex-start' }]}>
        <AppText variant="caption">{transfer.sourceWarehouse?.name ?? `Склад #${transfer.sourceWarehouseId}`}</AppText>
        <ArrowRight size={14} color={colors.textSecondary} />
        <AppText variant="caption">
          {transfer.destinationWarehouse?.name ?? `Склад #${transfer.destinationWarehouseId}`}
        </AppText>
      </View>
      <AppText variant="caption" secondary>
        Позиций: {transfer.items.length} · {transfer.createdBy.fullName} · {formatDateTime(transfer.createdAt)}
      </AppText>
    </Card>
  );
}

export function RequestCard({ request, onPress }: { request: SupplyRequest; onPress?: () => void }) {
  const s = REQUEST_STATUS[request.status];
  return (
    <Card onPress={onPress}>
      <View style={styles.row}>
        <AppText bold style={styles.flex}>
          Заявка № {request.requestNumber}
        </AppText>
        <StatusBadge label={s.label} tone={s.tone} />
      </View>
      <AppText variant="caption">
        {request.warehouse?.name ?? ''} · позиций: {request.items.length}
        {request.fulfillment ? ` · ${FULFILLMENT_LABELS[request.fulfillment].toLowerCase()}` : ''}
      </AppText>
      <AppText variant="caption" numberOfLines={1}>
        {request.items
          .map((i) => i.product?.name ?? i.itemName ?? '')
          .filter(Boolean)
          .join(', ')}
      </AppText>
      {request.supplier && (request.status === 'IN_PROGRESS' || request.status === 'PARTIALLY_RECEIVED') ? (
        <AppText variant="caption" secondary>
          Поставщик: {request.supplier}
          {request.expectedDate ? ` · ожидается ${formatDate(request.expectedDate)}` : ''}
        </AppText>
      ) : null}
      <AppText variant="caption" secondary>
        {request.createdBy.fullName} · {formatDateTime(request.createdAt)}
      </AppText>
    </Card>
  );
}

export function NotificationItem({ notification, onPress }: { notification: AppNotification; onPress?: () => void }) {
  const { colors } = useTheme();
  return (
    <Card onPress={onPress} accent={notification.isRead ? undefined : colors.primary}>
      <View style={styles.row}>
        <Bell size={16} color={notification.isRead ? colors.textSecondary : colors.primary} />
        <AppText bold style={styles.flex} numberOfLines={1}>
          {notification.title}
        </AppText>
      </View>
      <AppText variant="caption" secondary={notification.isRead}>
        {notification.message}
      </AppText>
      <AppText variant="caption" secondary>
        {formatDateTime(notification.createdAt)}
      </AppText>
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  flex: { flex: 1 },
  qtyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg, marginTop: spacing.xs },
});
