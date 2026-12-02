import type { Response } from 'express';

/**
 * Единый формат ответов API (ТЗ, п. 19.13):
 *   успех:  { success: true, data, meta? }
 *   ошибка: { success: false, error: { code, message, details? } }
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const errors = {
  badRequest: (message: string, details?: unknown) => new AppError(400, 'BAD_REQUEST', message, details),
  validation: (details: unknown) => new AppError(400, 'VALIDATION_ERROR', 'Некорректные данные запроса', details),
  unauthorized: (message = 'Требуется авторизация') => new AppError(401, 'UNAUTHORIZED', message),
  forbidden: (message = 'Недостаточно прав для выполнения действия') => new AppError(403, 'FORBIDDEN', message),
  notFound: (what = 'Объект') => new AppError(404, 'NOT_FOUND', `${what} не найден(а)`),
  conflict: (message: string, code = 'CONFLICT') => new AppError(409, code, message),
  insufficientStock: (message: string, details?: unknown) => new AppError(409, 'INSUFFICIENT_STOCK', message, details),
  invalidState: (message: string) => new AppError(409, 'INVALID_STATE', message),
};

export interface PageMeta {
  page: number;
  pageSize: number;
  total: number;
}

export function ok<T>(res: Response, data: T, meta?: PageMeta, status = 200) {
  return res.status(status).json(meta ? { success: true, data, meta } : { success: true, data });
}

export function created<T>(res: Response, data: T) {
  return ok(res, data, undefined, 201);
}
