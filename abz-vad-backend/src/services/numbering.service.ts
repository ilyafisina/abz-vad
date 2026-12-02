import type { Tx } from '../config/database.js';

/** Префиксы номеров документов. */
export const DOC_PREFIX = {
  RECEIPT: 'ПР',
  EXPENSE: 'РС',
  WRITE_OFF: 'СП',
  ADJUSTMENT: 'КР',
  INVENTORY: 'ИН',
  TRANSFER: 'ДВ',
  TRANSFER_DOC: 'ПМ',
  REQUEST: 'ЗВ',
} as const;

/**
 * Следующий номер вида «ПР-2026-000015». Счётчик увеличивается внутри
 * транзакции документа — блокировка строки исключает одинаковые номера.
 */
export async function nextNumber(tx: Tx, prefix: string): Promise<string> {
  const year = new Date().getUTCFullYear();
  const id = `${prefix}-${year}`;
  const counter = await tx.documentCounter.upsert({
    where: { id },
    create: { id, value: 1 },
    update: { value: { increment: 1 } },
  });
  return `${id}-${String(counter.value).padStart(6, '0')}`;
}
