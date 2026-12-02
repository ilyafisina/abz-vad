import type {
  ExpenseKind,
  Fulfillment,
  InventoryCheckStatus,
  OperationStatus,
  OperationType,
  RequestStatus,
  Role,
  TransferStatus,
} from '@/types';

export type StatusTone = 'neutral' | 'info' | 'warning' | 'success' | 'danger';

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: 'Администратор (снабжение)',
  MANAGER: 'Менеджер (диспетчер)',
  WAREHOUSEMAN: 'Кладовщик',
};

export const OPERATION_TYPE_LABELS: Record<OperationType, string> = {
  RECEIPT: 'Приход',
  EXPENSE: 'Расход',
  ADJUSTMENT: 'Корректировка',
  INVENTORY: 'Инвентаризация',
  TRANSFER: 'Перемещение',
};

export const OPERATION_STATUS: Record<OperationStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  PENDING_APPROVAL: { label: 'На согласовании', tone: 'warning' },
  COMPLETED: { label: 'Проведена', tone: 'success' },
  REJECTED: { label: 'Отклонена', tone: 'danger' },
  CANCELLED: { label: 'Отменена', tone: 'danger' },
};

export const EXPENSE_KIND: Record<ExpenseKind, { label: string; recipientLabel: string; recipientHint: string }> = {
  PRODUCTION: { label: 'В производство', recipientLabel: 'Участок / установка', recipientHint: 'Например: АБС-1, смена 2' },
  REPAIR: { label: 'На ремонт техники', recipientLabel: 'Техника (марка, гос. №)', recipientHint: 'Например: JCB 3CX, А123ВС' },
  EMPLOYEE: { label: 'Сотруднику', recipientLabel: 'ФИО сотрудника', recipientHint: 'Кому выдано (спецодежда, инструмент)' },
  WRITE_OFF: { label: 'Списание', recipientLabel: 'Получатель', recipientHint: '' },
  OTHER: { label: 'Прочее', recipientLabel: 'Получатель', recipientHint: 'Кому / куда выдано' },
};

/** Подпись операции с учётом вида выдачи. */
export function operationLabel(type: OperationType, kind?: ExpenseKind | null) {
  if (type === 'EXPENSE' && kind === 'WRITE_OFF') return 'Списание';
  if (type === 'EXPENSE' && kind) return `Выдача: ${EXPENSE_KIND[kind].label.toLowerCase()}`;
  return OPERATION_TYPE_LABELS[type];
}

export const TRANSFER_STATUS: Record<TransferStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  PENDING_APPROVAL: { label: 'На согласовании', tone: 'warning' },
  APPROVED: { label: 'Одобрено', tone: 'info' },
  IN_TRANSIT: { label: 'В пути', tone: 'info' },
  RECEIVING: { label: 'На приёмке', tone: 'warning' },
  COMPLETED: { label: 'Завершено', tone: 'success' },
  CANCELLED: { label: 'Отменено', tone: 'danger' },
};

export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: StatusTone; hint: string }> = {
  DRAFT: { label: 'Черновик', tone: 'neutral', hint: 'Заявка не отправлена. Проверьте позиции и отправьте.' },
  PENDING_APPROVAL: { label: 'На согласовании', tone: 'warning', hint: 'Ждёт решения менеджера склада.' },
  APPROVED: { label: 'В снабжении', tone: 'info', hint: 'Согласована. Снабжение (администратор) оформляет закупку.' },
  IN_PROGRESS: { label: 'В исполнении', tone: 'info', hint: 'Заказано у поставщика или идёт перемещение. Ожидается поступление.' },
  PARTIALLY_RECEIVED: { label: 'Частично получена', tone: 'warning', hint: 'Часть материалов принята. Ожидается остаток поставки.' },
  DONE: { label: 'Выполнена', tone: 'success', hint: 'Материалы получены на склад.' },
  REJECTED: { label: 'Отклонена', tone: 'danger', hint: 'Заявка отклонена.' },
  CANCELLED: { label: 'Отменена', tone: 'danger', hint: 'Заявка отменена автором.' },
};

export const FULFILLMENT_LABELS: Record<Fulfillment, string> = {
  PURCHASE: 'Закупка у поставщика',
  TRANSFER: 'Перемещение с другого склада',
};

export const INVENTORY_STATUS: Record<InventoryCheckStatus, { label: string; tone: StatusTone }> = {
  DRAFT: { label: 'Черновик', tone: 'neutral' },
  IN_PROGRESS: { label: 'В работе', tone: 'warning' },
  COMPLETED: { label: 'Завершена', tone: 'success' },
  CANCELLED: { label: 'Отменена', tone: 'danger' },
};
