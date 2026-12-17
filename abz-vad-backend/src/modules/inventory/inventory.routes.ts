import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { runIdempotent } from '../../services/idempotency.service.js';
import type { PushQueue } from '../../services/notification.service.js';
import { ok } from '../../utils/http.js';
import { paginationSchema } from '../../utils/pagination.js';
import * as service from './inventory.service.js';

const nonNegativeQty = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Количество: число, до 3 знаков после запятой');

const createSchema = z.object({
  warehouseId: z.number().int().positive(),
  productIds: z.array(z.number().int().positive()).max(2000).optional(),
  comment: z.string().trim().max(2000).optional(),
});
const countsSchema = z.object({
  items: z.array(z.object({ itemId: z.number().int().positive(), actualQuantity: nonNegativeQty })).max(2000),
});
const listQuery = paginationSchema.extend({ warehouseId: z.coerce.number().int().positive().optional() });

export const inventoryRouter = Router();
inventoryRouter.use(requireRole('WAREHOUSEMAN', 'MANAGER', 'ADMIN'));

inventoryRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const r = await service.list(req.user!, req.valid.query);
  ok(res, r.items, r.meta);
});

inventoryRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.byId(req.user!, req.valid.params.id));
});

inventoryRouter.post('/', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ body: createSchema }), async (req: Request, res: Response) => {
  const r = await runIdempotent(req, 'inventory/create', (tx) => service.create(tx, req.user!, req.valid.body, req.ip));
  ok(res, r.body, undefined, r.status);
});

inventoryRouter.patch('/:id/items', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ params: idParams, body: countsSchema }), async (req: Request, res: Response) => {
  ok(res, await service.saveCounts(req.user!, req.valid.params.id, req.valid.body.items));
});

inventoryRouter.post('/:id/complete', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ params: idParams }), async (req: Request, res: Response) => {
  let push: PushQueue | undefined;
  const r = await runIdempotent(req, `inventory/${req.valid.params.id}/complete`, async (tx) => {
    const result = await service.complete(tx, req.user!, req.valid.params.id, req.ip);
    push = result.push;
    return result.check;
  });
  push?.flush();
  ok(res, r.body, undefined, 200);
});

inventoryRouter.post('/:id/cancel', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.cancel(req.user!, req.valid.params.id, req.ip));
});
