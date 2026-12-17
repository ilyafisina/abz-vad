import { Router, type Request, type Response } from 'express';

import type { Tx } from '../../config/database.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { runIdempotent } from '../../services/idempotency.service.js';
import type { PushQueue } from '../../services/notification.service.js';
import type { AuthUser } from '../../types/express.js';
import { ok } from '../../utils/http.js';
import { adjustmentSchema, expenseSchema, listQuery, reasonSchema, receiptSchema } from './operations.schema.js';
import * as service from './operations.service.js';

export const operationsRouter = Router();

operationsRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const r = await service.list(req.user!, req.valid.query);
  ok(res, r.items, r.meta);
});

operationsRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.byId(req.user!, req.valid.params.id));
});

type Creator = (tx: Tx, actor: AuthUser, input: never, ip?: string) => Promise<{ operation: unknown; push: PushQueue }>;

/** Проведение операции с ключом идемпотентности; push — после коммита транзакции. */
function handler(endpoint: string, create: Creator) {
  return async (req: Request, res: Response) => {
    let push: PushQueue | undefined;
    const result = await runIdempotent(req, `operations/${endpoint}`, async (tx) => {
      const r = await create(tx, req.user!, req.valid.body as never, req.ip);
      push = r.push;
      return r.operation;
    });
    push?.flush();
    ok(res, result.body, undefined, result.status);
  };
}

operationsRouter.post('/receipt', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ body: receiptSchema }), handler('RECEIPT', service.createReceipt as Creator));
operationsRouter.post('/expense', requireRole('WAREHOUSEMAN', 'ADMIN'), validate({ body: expenseSchema }), handler('EXPENSE', service.createExpense as Creator));
/** Корректировка (исправление учёта) — только администратор, с обязательным основанием. */
operationsRouter.post('/adjustment', requireRole('ADMIN'), validate({ body: adjustmentSchema }), handler('ADJUSTMENT', service.createAdjustment as Creator));

/** Утверждение / отклонение списания. */
operationsRouter.post('/:id/approve', requireRole('MANAGER', 'ADMIN'), validate({ params: idParams }), async (req: Request, res: Response) => {
  ok(res, await service.decideWriteOff(req.user!, req.valid.params.id, true, undefined, req.ip));
});
operationsRouter.post('/:id/reject', requireRole('MANAGER', 'ADMIN'), validate({ params: idParams, body: reasonSchema }), async (req: Request, res: Response) => {
  ok(res, await service.decideWriteOff(req.user!, req.valid.params.id, false, req.valid.body.reason, req.ip));
});
