import { z } from 'zod';

import { idSchema, itemSchema } from './common';

export const transferSchema = z
  .object({
    sourceWarehouseId: idSchema,
    destinationWarehouseId: idSchema,
    items: z.array(itemSchema).min(1, 'Добавьте хотя бы одну позицию'),
    comment: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.sourceWarehouseId !== v.destinationWarehouseId, {
    message: 'Склад-получатель должен отличаться от отправителя',
    path: ['destinationWarehouseId'],
  });

export type TransferForm = z.input<typeof transferSchema>;
export type TransferInput = z.output<typeof transferSchema>;

export const reasonSchema = z.object({
  reason: z.string().trim().min(3, 'Укажите причину (не менее 3 символов)').max(1000),
});
export type ReasonForm = z.infer<typeof reasonSchema>;
