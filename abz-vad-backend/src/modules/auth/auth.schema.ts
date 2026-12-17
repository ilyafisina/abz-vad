import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1).max(64),
  password: z.string().min(1).max(128),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(200),
});

export const logoutSchema = z.object({
  refreshToken: z.string().min(20).max(200).optional(),
});

export const passwordPolicy = z
  .string()
  .min(8, 'Минимум 8 символов')
  .max(128)
  .regex(/[A-Za-zА-Яа-яЁё]/, 'Должна быть хотя бы одна буква')
  .regex(/\d/, 'Должна быть хотя бы одна цифра');

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: passwordPolicy,
});
