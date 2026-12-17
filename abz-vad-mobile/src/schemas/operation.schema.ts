import { z } from 'zod';

import { idSchema, itemSchema } from './common';

/** ДД.ММ.ГГГГ → YYYY-MM-DD (пусто → undefined, сервер подставит сегодня). */
export const ruDateSchema = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || /^\d{2}\.\d{2}\.\d{4}$/.test(v), 'Формат ДД.ММ.ГГГГ')
  .transform((v) => (v ? v.split('.').reverse().join('-') : undefined));

const items = z.array(itemSchema).min(1, 'Добавьте хотя бы одну позицию');

/** Приход по накладной поставщика. */
export const receiptSchema = z.object({
  warehouseId: idSchema,
  items,
  documentNumber: z.string().trim().min(1, 'Укажите номер накладной').max(64),
  documentDate: ruDateSchema,
  supplier: z.string().trim().min(2, 'Укажите поставщика').max(255),
  comment: z.string().trim().max(1000).optional(),
});

export const EXPENSE_KINDS = ['PRODUCTION', 'REPAIR', 'EMPLOYEE', 'WRITE_OFF', 'OTHER'] as const;

/** Выдача со склада. Списание — с причиной, уходит на согласование. */
export const expenseSchema = z
  .object({
    warehouseId: idSchema,
    items,
    expenseKind: z.enum(EXPENSE_KINDS),
    recipient: z.string().trim().max(255).optional(),
    basis: z.string().trim().max(255).optional(),
    comment: z.string().trim().max(1000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.expenseKind !== 'WRITE_OFF' && (!v.recipient || v.recipient.length < 2)) {
      ctx.addIssue({ code: 'custom', path: ['recipient'], message: 'Укажите получателя' });
    }
    if ((v.expenseKind === 'WRITE_OFF' || v.expenseKind === 'OTHER') && (!v.basis || v.basis.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['basis'], message: 'Укажите причину' });
    }
  });

export type ReceiptForm = z.input<typeof receiptSchema>;
export type ReceiptInput = z.output<typeof receiptSchema>;
export type ExpenseForm = z.input<typeof expenseSchema>;
export type ExpenseInput = z.output<typeof expenseSchema>;
