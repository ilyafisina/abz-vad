import { z } from 'zod';

import { idSchema, quantitySchema } from './common';

/**
 * Строка заявки: товар из справочника либо новая позиция текстом
 * (наименование + ед. изм.) — снабжение заведёт карточку при закупке.
 */
export const requestItemSchema = z
  .object({
    isNew: z.boolean(),
    productId: z.number(),
    itemName: z.string().trim().max(200),
    unit: z.string().trim().max(16),
    quantity: quantitySchema,
  })
  .superRefine((v, ctx) => {
    if (v.isNew) {
      if (v.itemName.length < 2) ctx.addIssue({ code: 'custom', path: ['itemName'], message: 'Укажите наименование' });
      if (!v.unit) ctx.addIssue({ code: 'custom', path: ['unit'], message: 'Ед. изм.' });
    } else if (!v.productId) {
      ctx.addIssue({ code: 'custom', path: ['productId'], message: 'Выберите товар' });
    }
  })
  .transform((v) =>
    v.isNew ? { itemName: v.itemName, unit: v.unit, quantity: v.quantity } : { productId: v.productId, quantity: v.quantity },
  );

export const requestSchema = z.object({
  warehouseId: idSchema,
  items: z.array(requestItemSchema).min(1, 'Добавьте хотя бы одну позицию'),
  reason: z.string().trim().min(3, 'Укажите обоснование потребности').max(1000),
  comment: z.string().trim().max(1000).optional(),
});

export type RequestItemForm = z.input<typeof requestItemSchema>;
export type RequestForm = z.input<typeof requestSchema>;
export type RequestInput = z.output<typeof requestSchema>;
