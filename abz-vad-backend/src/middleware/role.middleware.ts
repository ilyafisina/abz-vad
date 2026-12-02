import type { NextFunction, Request, Response } from 'express';

import type { RoleName } from '../../generated/prisma/client.js';
import { errors } from '../utils/http.js';

/** Проверка роли пользователя (ТЗ, п. 13.4). */
export function requireRole(...roles: RoleName[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(errors.unauthorized());
    if (!roles.includes(req.user.role)) return next(errors.forbidden());
    next();
  };
}
