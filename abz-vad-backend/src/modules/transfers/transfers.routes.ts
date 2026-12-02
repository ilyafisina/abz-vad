import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { runIdempotent } from '../../services/idempotency.service.js';
import type { PushQueue } from '../../services/notification.service.js';
import { ok } from '../../utils/http.js';
import { paginationSchema } from '../../utils/pagination.js';
import { positiveQty } from '../operations/operations.schema.js';
import * as service from './transfers.service.js';

const nonNegativeQty = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Количество: число, до 3 знаков после запятой');

const createSchema = z.object({
  sourceWarehouseId: z.number().int().positive(),
  destinationWarehouseId: z.number().int().positive(),
  items: z
    .array(z.object({ productId: z.number().int().positive(), quantity: positiveQty }))
    .min(1)
    .max(200)
    .refine((l) => new Set(l.map((i) => i.productId)).size === l.length, 'Товары не должны повторяться'),
  comment: z.string().trim().max(2000).optional(),
});

const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Укажите причину').max(2000) });
const cancelSchema = z.object({ reason: z.string().trim().max(2000).optional() });
const receiveSchema = z.object({
  items: z.array(z.object({ itemId: z.number().int().positive(), receivedQuantity: nonNegativeQty })).min(1).max(200),
  comment: z.string().trim().max(2000).optional(),
});
const listQuery = paginationSchema.extend({
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_TRANSIT', 'RECEIVING', 'COMPLETED', 'CANCELLED']).optional(),
  warehouseId: z.coerce.number().int().positive().optional(),
});

export const transfersRouter = Router();

transfersRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const r = await service.list(req.user!, req.valid.query);
  ok(res, r.items, r.meta);
});

transfersRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.byId(req.user!, req.valid.params.id));
});

transfersRouter.post('/', requireRole('WAREHOUSEMAN', 'MANAGER'), validate({ body: createSchema }), async (req: Request, res: Response) => {
  const r = await runIdempotent(req, 'transfers/create', (tx) => service.create(tx, req.user!, req.valid.body, req.ip));
  ok(res, r.body, undefined, r.status);
});

transfersRouter.post('/:id/submit', validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.submit(req.user!, req.valid.params.id, req.ip));
});

transfersRouter.post('/:id/approve', requireRole('MANAGER', 'ADMIN'), validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.approve(req.user!, req.valid.params.id, req.ip));
});

transfersRouter.post('/:id/reject', requireRole('MANAGER', 'ADMIN'), validate({ params: idParams, body: reasonSchema }), async (req: Request, res: Response) => {
  ok(res, await service.reject(req.user!, req.valid.params.id, req.valid.body.reason, req.ip));
});

transfersRouter.post('/:id/ship', requireRole('WAREHOUSEMAN'), validate({ params: idParams }), async (req: Request, res: Response) => {
  let push: PushQueue | undefined;
  const r = await runIdempotent(req, `transfers/${req.valid.params.id}/ship`, async (tx) => {
    const result = await service.ship(tx, req.user!, req.valid.params.id, req.ip);
    push = result.push;
    return result.transfer;
  });
  push?.flush();
  ok(res, r.body, undefined, 200);
});

transfersRouter.post('/:id/receive', requireRole('WAREHOUSEMAN'), validate({ params: idParams, body: receiveSchema }), async (req: Request, res: Response) => {
  let push: PushQueue | undefined;
  const r = await runIdempotent(req, `transfers/${req.valid.params.id}/receive`, async (tx) => {
    const result = await service.receive(tx, req.user!, req.valid.params.id, req.valid.body, req.ip);
    push = result.push;
    return result.transfer;
  });
  push?.flush();
  ok(res, r.body, undefined, 200);
});

transfersRouter.post('/:id/cancel', validate({ params: idParams, body: cancelSchema }), async (req: Request, res: Response) => {
  ok(res, await service.cancel(req.user!, req.valid.params.id, req.valid.body.reason, req.ip));
});
