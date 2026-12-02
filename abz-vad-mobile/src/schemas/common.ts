import { z } from 'zod';

/**
 * Положительное количество как строка DECIMAL (до 3 знаков после запятой).
 * Пользователь может вводить запятую — нормализуем в точку.
 */
export const quantitySchema = z
  .string()
  .trim()
  .min(1, 'Укажите количество')
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Неверный формат (до 3 знаков после запятой)')
  .refine((v) => Number(v) > 0, 'Количество должно быть больше нуля');

/** Неотрицательное количество (для инвентаризации и приёмки). */
export const nonNegativeQuantitySchema = z
  .string()
  .trim()
  .min(1, 'Укажите количество')
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Неверный формат');

export const idSchema = z.number({ error: 'Выберите значение' }).int().positive('Выберите значение');

export const itemSchema = z.object({
  productId: idSchema,
  quantity: quantitySchema,
});
