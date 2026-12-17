import type { NextFunction, Request, Response } from 'express';

import { Prisma } from '../../generated/prisma/client.js';
import { AppError } from '../utils/http.js';
import { logger } from '../utils/logger.js';

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Маршрут не найден' } });
}

/** Единая обработка ошибок: клиент получает понятное сообщение без внутренних деталей. */
export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof AppError) {
    return res.status(err.status).json({
      success: false,
      error: { code: err.code, message: err.message, details: err.details },
    });
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return res.status(409).json({
        success: false,
        error: { code: 'DUPLICATE', message: 'Запись с такими данными уже существует', details: err.meta },
      });
    }
    if (err.code === 'P2025') {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Объект не найден' } });
    }
    if (err.code === 'P2003') {
      return res.status(409).json({ success: false, error: { code: 'FK_CONSTRAINT', message: 'Связанный объект не найден или используется' } });
    }
  }

  if (err instanceof SyntaxError && 'body' in err) {
    return res.status(400).json({ success: false, error: { code: 'BAD_JSON', message: 'Некорректный JSON' } });
  }

  logger.error({ err, path: req.path, method: req.method }, 'Необработанная ошибка');
  res.status(500).json({ success: false, error: { code: 'INTERNAL', message: 'Внутренняя ошибка сервера' } });
}
