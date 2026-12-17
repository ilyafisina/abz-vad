import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { runIdempotent } from '../../services/idempotency.service.js';
import type { PushQueue } from '../../services/notification.service.js';
import { ok } from '../../utils/http.js';
import { isoDate, paginationSchema } from '../../utils/pagination.js';
import { nonNegativeQty, positiveQty } from '../operations/operations.schema.js';
import * as service from './requests.service.js';

const itemSchema = z
  .object({
    productId: z.number().int().positive().optional(),
    itemName: z.string().trim().min(2).max(200).optional(),
    unit: z.string().trim().min(1).max(16).optional(),
    quantity: positiveQty,
    comment: z.string().trim().max(500).optional(),
  })
  .refine((i) => i.productId || (i.itemName && i.unit), 'Выберите товар или укажите наименование и единицу новой позиции');

const bodySchema = z.object({
  warehouseId: z.number().int().positive(),
  items: z.array(itemSchema).min(1, 'Добавьте хотя бы одну позицию').max(200),
  reason: z.string().trim().min(3, 'Укажите обоснование').max(2000),
  comment: z.string().trim().max(2000).optional(),
});

const reasonSchema = z.object({ reason: z.string().trim().min(3, 'Укажите причину').max(2000) });
const transferSchema = z.object({ sourceWarehouseId: z.number().int().positive() });
const linkSchema = z.object({ productId: z.number().int().positive() });
const linkParams = z.object({ id: z.coerce.number().int().positive(), itemId: z.coerce.number().int().positive() });
const orderSchema = z.object({
  supplier: z.string().trim().min(2, 'Укажите поставщика').max(255),
  orderNumber: z.string().trim().max(64).optional(),
  expectedDate: isoDate.optional(),
  comment: z.string().trim().max(1000).optional(),
});
const receiveSchema = z.object({
  documentNumber: z.string().trim().min(1, 'Укажите номер накладной').max(64),
  documentDate: isoDate.optional(),
  supplier: z.string().trim().max(255).optional(),
  comment: z.string().trim().max(2000).optional(),
  items: z.array(z.object({ itemId: z.number().int().positive(), quantity: nonNegativeQty })).min(1).max(200),
});

const listQuery = paginationSchema.extend({
  status: z.enum(['DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_PROGRESS', 'PARTIALLY_RECEIVED', 'DONE', 'REJECTED', 'CANCELLED']).optional(),
  warehouseId: z.coerce.number().int().positive().optional(),
  inbox: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

export const requestsRouter = Router();

requestsRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const r = await service.list(req.user!, req.valid.query);
  ok(res, r.items, r.meta);
});

requestsRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.byId(req.user!, req.valid.params.id));
});

requestsRouter.post('/', validate({ body: bodySchema }), async (req: Request, res: Response) => {
  const r = await runIdempotent(req, 'requests/create', (tx) => service.create(tx, req.user!, req.valid.body, req.ip));
  ok(res, r.body, undefined, r.status);
});

requestsRouter.put('/:id', validate({ params: idParams, body: bodySchema }), async (req: Request, res: Response) => {
  ok(res, await service.update(req.user!, req.valid.params.id, req.valid.body, req.ip));
});

const id = (req: Request) => req.valid.params.id as number;

requestsRouter.post('/:id/submit', validate({ params: idParams }), async (req, res) => ok(res, await service.submit(req.user!, id(req), req.ip)));
requestsRouter.post('/:id/cancel', validate({ params: idParams }), async (req, res) => ok(res, await service.cancel(req.user!, id(req), req.ip)));

const approver = requireRole('MANAGER', 'ADMIN');
requestsRouter.post('/:id/approve', approver, validate({ params: idParams }), async (req, res) => ok(res, await service.approve(req.user!, id(req), req.ip)));
requestsRouter.post('/:id/fulfil-transfer', approver, validate({ params: idParams, body: transferSchema }), async (req, res) =>
  ok(res, await service.fulfilByTransfer(req.user!, id(req), req.valid.body.sourceWarehouseId, req.ip)),
);
requestsRouter.post('/:id/return', approver, validate({ params: idParams, body: reasonSchema }), async (req, res) =>
  ok(res, await service.returnForRework(req.user!, id(req), req.valid.body.reason, req.ip)),
);
requestsRouter.post('/:id/reject', approver, validate({ params: idParams, body: reasonSchema }), async (req, res) =>
  ok(res, await service.reject(req.user!, id(req), req.valid.body.reason, req.ip)),
);
requestsRouter.post('/:id/close', approver, validate({ params: idParams, body: reasonSchema }), async (req, res) =>
  ok(res, await service.close(req.user!, id(req), req.valid.body.reason, req.ip)),
);

// Снабжение — администратор.
requestsRouter.patch('/:id/items/:itemId/link', requireRole('ADMIN'), validate({ params: linkParams, body: linkSchema }), async (req, res) =>
  ok(res, await service.linkItem(req.user!, req.valid.params.id, req.valid.params.itemId, req.valid.body.productId, req.ip)),
);
requestsRouter.post('/:id/order', requireRole('ADMIN'), validate({ params: idParams, body: orderSchema }), async (req, res) =>
  ok(res, await service.order(req.user!, id(req), req.valid.body, req.ip)),
);

// Поступление по накладной — кладовщик склада или админ.
requestsRouter.post('/:id/receive', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ params: idParams, body: receiveSchema }), async (req, res) => {
  let push: PushQueue | undefined;
  const r = await runIdempotent(req, `requests/${id(req)}/receive`, async (tx) => {
    const result = await service.receive(tx, req.user!, id(req), req.valid.body, req.ip);
    push = result.push;
    return result.request;
  });
  push?.flush();
  ok(res, r.body);
});
