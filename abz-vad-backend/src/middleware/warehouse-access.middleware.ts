import type { NextFunction, Request, Response } from 'express';

import type { AuthUser } from '../types/express.js';
import { errors } from '../utils/http.js';

/** Есть ли у пользователя доступ к складу (администратор — ко всем). */
export function hasWarehouseAccess(user: AuthUser, warehouseId: number): boolean {
  return user.warehouseIds === null || user.warehouseIds.includes(warehouseId);
}

/** Бросает 403, если склад не разрешён. Используется в сервисном слое. */
export function assertWarehouseAccess(user: AuthUser, warehouseId: number) {
  if (!hasWarehouseAccess(user, warehouseId)) throw errors.forbidden('Нет доступа к выбранному складу');
}

/** Prisma-фильтр «только мои склады» для списков. */
export function warehouseScope(user: AuthUser): { in: number[] } | undefined {
  return user.warehouseIds === null ? undefined : { in: user.warehouseIds };
}

/**
 * Middleware для маршрутов с :warehouseId в пути (ТЗ, п. 13.5).
 * Для склада в теле запроса проверка выполняется в сервисе.
 */
export function requireWarehouseParam(param = 'warehouseId') {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(errors.unauthorized());
    const id = Number(req.params[param]);
    if (!Number.isInteger(id) || id <= 0) return next(errors.badRequest('Некорректный идентификатор склада'));
    if (!hasWarehouseAccess(req.user, id)) return next(errors.forbidden('Нет доступа к выбранному складу'));
    next();
  };
}
