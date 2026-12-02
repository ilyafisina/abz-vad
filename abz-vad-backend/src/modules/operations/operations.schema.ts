import { z } from 'zod';

import { isoDate, paginationSchema } from '../../utils/pagination.js';

/** Положительное количество DECIMAL(15,3) строкой. */
export const positiveQty = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Количество: число, до 3 знаков после запятой')
  .refine((v) => Number(v) > 0, 'Количество должно быть больше нуля');

/** Неотрицательное количество (приёмка, инвентаризация). */
export const nonNegativeQty = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Количество: число, до 3 знаков после запятой');

/** Количество со знаком для корректировок. */
export const signedQty = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^-?\d{1,12}(\.\d{1,3})?$/.test(v), 'Количество: число со знаком, до 3 знаков')
  .refine((v) => Number(v) !== 0, 'Количество не может быть нулём');

const items = <T extends z.ZodType>(qty: T) =>
  z
    .array(z.object({ productId: z.number().int().positive(), quantity: qty }))
    .min(1, 'Добавьте хотя бы одну позицию')
    .max(200)
    .refine((list) => new Set(list.map((i) => i.productId)).size === list.length, 'Товары в позициях не должны повторяться');

const text = (max: number) => z.string().trim().max(max);

/** Внеплановое поступление по накладной поставщика. */
export const receiptSchema = z.object({
  warehouseId: z.number().int().positive(),
  items: items(positiveQty),
  documentNumber: text(64).min(1, 'Укажите номер накладной'),
  documentDate: isoDate.optional(),
  supplier: text(255).min(2, 'Укажите поставщика'),
  comment: text(2000).optional(),
});

export const EXPENSE_KINDS = ['PRODUCTION', 'REPAIR', 'EMPLOYEE', 'WRITE_OFF', 'OTHER'] as const;

/** Выдача со склада. Списание (WRITE_OFF) уходит на согласование менеджеру. */
export const expenseSchema = z
  .object({
    warehouseId: z.number().int().positive(),
    items: items(positiveQty),
    expenseKind: z.enum(EXPENSE_KINDS),
    recipient: text(255).optional(),
    basis: text(255).optional(),
    comment: text(2000).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.expenseKind !== 'WRITE_OFF' && (!v.recipient || v.recipient.length < 2)) {
      ctx.addIssue({ code: 'custom', path: ['recipient'], message: 'Укажите получателя (участок, техника, сотрудник)' });
    }
    if ((v.expenseKind === 'WRITE_OFF' || v.expenseKind === 'OTHER') && (!v.basis || v.basis.length < 3)) {
      ctx.addIssue({ code: 'custom', path: ['basis'], message: 'Укажите причину' });
    }
  });

export const adjustmentSchema = z.object({
  warehouseId: z.number().int().positive(),
  items: items(signedQty),
  basis: text(255).min(3, 'Укажите основание корректировки'),
  comment: text(2000).optional(),
});

export const reasonSchema = z.object({ reason: text(2000).min(3, 'Укажите причину') });

export type ReceiptInput = z.infer<typeof receiptSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
export type AdjustmentInput = z.infer<typeof adjustmentSchema>;

export const listQuery = paginationSchema.extend({
  type: z.enum(['RECEIPT', 'EXPENSE', 'ADJUSTMENT', 'INVENTORY', 'TRANSFER']).optional(),
  status: z.enum(['PENDING_APPROVAL', 'COMPLETED', 'REJECTED']).optional(),
  warehouseId: z.coerce.number().int().positive().optional(),
  productId: z.coerce.number().int().positive().optional(),
  userId: z.coerce.number().int().positive().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
});
