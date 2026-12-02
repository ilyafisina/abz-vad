import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../../config/database.js';
import type { Prisma } from '../../../generated/prisma/client.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ok } from '../../utils/http.js';
import { isoDate, pageArgs, paginationSchema, periodFilter } from '../../utils/pagination.js';

const listQuery = paginationSchema.extend({
  entityType: z.string().trim().max(32).optional(),
  entityId: z.coerce.number().int().positive().optional(),
  userId: z.coerce.number().int().positive().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
});

/** Глобальный журнал аудита — только администратор (ТЗ, п. 4.3). Записи не изменяются и не удаляются. */
export const auditRouter = Router();

auditRouter.get('/', requireRole('ADMIN'), validate({ query: listQuery }), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof listQuery>;
  const where: Prisma.AuditLogWhereInput = {
    entityType: q.entityType,
    entityId: q.entityId,
    userId: q.userId,
    createdAt: periodFilter(q.dateFrom, q.dateTo),
    ...(q.search
      ? { OR: [{ action: { contains: q.search } }, { entityType: { contains: q.search } }, { user: { fullName: { contains: q.search } } }] }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.auditLog.findMany({ where, include: { user: { select: { id: true, fullName: true } } }, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.auditLog.count({ where }),
  ]);
  ok(res, items, { page: q.page, pageSize: q.pageSize, total });
});
