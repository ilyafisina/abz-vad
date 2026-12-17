import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../../config/database.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { ok } from '../../utils/http.js';
import { pageArgs, paginationSchema } from '../../utils/pagination.js';

const listQuery = paginationSchema.extend({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const pushTokenSchema = z.object({
  token: z.string().trim().min(10).max(255),
  platform: z.enum(['ios', 'android', 'web']),
});

/** Пользователь видит и меняет только свои уведомления. */
export const notificationsRouter = Router();

notificationsRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof listQuery>;
  const where = { userId: req.user!.id, isRead: q.unreadOnly ? false : undefined };
  const [items, total] = await Promise.all([
    prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.notification.count({ where }),
  ]);
  ok(res, items, { page: q.page, pageSize: q.pageSize, total });
});

notificationsRouter.patch('/read-all', async (req: Request, res: Response) => {
  await prisma.notification.updateMany({ where: { userId: req.user!.id, isRead: false }, data: { isRead: true } });
  ok(res, null);
});

notificationsRouter.patch('/:id/read', validate({ params: idParams }), async (req: Request, res: Response) => {
  await prisma.notification.updateMany({ where: { id: req.valid.params.id, userId: req.user!.id }, data: { isRead: true } });
  ok(res, null);
});

notificationsRouter.post('/push-token', validate({ body: pushTokenSchema }), async (req: Request, res: Response) => {
  const { token, platform } = req.valid.body as z.infer<typeof pushTokenSchema>;
  await prisma.pushToken.upsert({
    where: { token },
    create: { token, platform, userId: req.user!.id },
    update: { platform, userId: req.user!.id },
  });
  ok(res, null);
});
