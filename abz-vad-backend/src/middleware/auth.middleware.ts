import type { NextFunction, Request, Response } from 'express';

import { prisma } from '../config/database.js';
import { verifyAccessToken } from '../config/jwt.js';
import { errors } from '../utils/http.js';

/**
 * Проверка JWT. Роль и склады НЕ берутся из токена или запроса клиента —
 * они читаются из БД при каждом запросе (ТЗ, п. 13), поэтому блокировка
 * пользователя или смена роли действуют сразу.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next(errors.unauthorized());

  const userId = verifyAccessToken(token);
  if (!userId) return next(errors.unauthorized('Сессия истекла. Войдите снова.'));

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, fullName: true, isActive: true, role: { select: { name: true } }, warehouses: { select: { warehouseId: true } } },
  });
  if (!user || !user.isActive) return next(errors.unauthorized('Учётная запись недоступна'));

  req.user = {
    id: user.id,
    fullName: user.fullName,
    role: user.role.name,
    warehouseIds: user.role.name === 'ADMIN' ? null : user.warehouses.map((w) => w.warehouseId),
  };
  next();
}
