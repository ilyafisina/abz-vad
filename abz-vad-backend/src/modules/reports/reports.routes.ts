import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { env } from '../../config/env.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { ok } from '../../utils/http.js';
import { isoDate } from '../../utils/pagination.js';
import * as service from './reports.service.js';

const kindParams = z.object({ kind: z.enum(['stocks', 'operations', 'transfers', 'requests', 'inventory']) });
const paramsQuery = z.object({
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
  warehouseId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
});
const exportQuery = paramsQuery.extend({ format: z.enum(['csv', 'xlsx', 'pdf']) });

/** Отчёты — менеджер и администратор, в пределах своих складов (ТЗ, п. 6.9). */
export const reportsRouter = Router();

reportsRouter.get('/:kind', requireRole('MANAGER', 'ADMIN'), validate({ params: kindParams, query: paramsQuery }), async (req: Request, res: Response) => {
  const r = await service.build(req.user!, req.valid.params.kind, req.valid.query);
  ok(res, { columns: r.columns, rows: r.rows });
});

reportsRouter.get('/:kind/export', requireRole('MANAGER', 'ADMIN'), validate({ params: kindParams, query: exportQuery }), async (req: Request, res: Response) => {
  const { format, ...params } = req.valid.query as z.infer<typeof exportQuery>;
  const id = await service.exportReport(req.user!, req.valid.params.kind, params, format);
  ok(res, { url: `${env.PUBLIC_URL}/api/v1/files/${id}` });
});

/** Публичная одноразовая ссылка на сформированный файл (без JWT). */
export const filesRouter = Router();

filesRouter.get('/:id', (req: Request, res: Response) => {
  const file = service.takeFile(String(req.params.id));
  res.setHeader('Content-Type', file.mime);
  res.setHeader('Content-Disposition', `attachment; filename="${file.name}"`);
  res.setHeader('Cache-Control', 'no-store');
  res.send(file.data);
});

export const dashboardRouter = Router();

dashboardRouter.get('/summary', async (req: Request, res: Response) => {
  ok(res, await service.dashboard(req.user!));
});
