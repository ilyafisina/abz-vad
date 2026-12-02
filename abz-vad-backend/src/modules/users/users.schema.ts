import { z } from 'zod';

import { passwordPolicy } from '../auth/auth.schema.js';

const role = z.enum(['ADMIN', 'MANAGER', 'WAREHOUSEMAN']);
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : null));

export const createUserSchema = z.object({
  fullName: z.string().trim().min(3).max(150),
  username: z
    .string()
    .trim()
    .min(3)
    .max(64)
    .regex(/^[A-Za-z0-9._-]+$/, 'Логин: латиница, цифры, точка, дефис, подчёркивание'),
  password: passwordPolicy,
  role,
  phone: optionalText(32),
  email: z.union([z.literal(''), z.email().max(150)]).optional().transform((v) => (v ? v : null)),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(3).max(150).optional(),
  password: passwordPolicy.optional().or(z.literal('').transform(() => undefined)),
  phone: optionalText(32),
  email: z.union([z.literal(''), z.email().max(150)]).optional().transform((v) => (v ? v : null)),
});

export const statusSchema = z.object({ isActive: z.boolean() });
export const roleSchema = z.object({ role });
export const warehousesSchema = z.object({ warehouseIds: z.array(z.number().int().positive()).max(200) });
