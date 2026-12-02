import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../../config/database.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { assertWarehouseAccess, warehouseScope } from '../../middleware/warehouse-access.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { audit } from '../../services/audit.service.js';
import { warehouseInclude } from '../../services/mappers.js';
import { created, errors, ok } from '../../utils/http.js';

const listQuery = z.object({
  /** destinations — справочник всех активных складов для выбора получателя перемещения */
  scope: z.enum(['mine', 'destinations']).default('mine'),
});

const createSchema = z.object({
  siteId: z.number().int().positive(),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(2000).nullish(),
});

const updateSchema = z.object({
  name: z.string().trim().min(2).max(150).optional(),
  description: z.string().trim().max(2000).nullish(),
  isActive: z.boolean().optional(),
});

const siteSchema = z.object({
  name: z.string().trim().min(2).max(150),
  address: z.string().trim().max(255).nullish(),
  description: z.string().trim().max(2000).nullish(),
});

export const warehousesRouter = Router();

warehousesRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const user = req.user!;
  const warehouses =
    req.valid.query.scope === 'destinations'
      ? await prisma.warehouse.findMany({
          where: { isActive: true },
          // Для чужих складов отдаём только справочные поля, без остатков.
          include: warehouseInclude,
          orderBy: [{ siteId: 'asc' }, { name: 'asc' }],
        })
      : await prisma.warehouse.findMany({
          where: { id: warehouseScope(user) },
          include: warehouseInclude,
          orderBy: [{ siteId: 'asc' }, { name: 'asc' }],
        });
  ok(res, warehouses);
});

warehousesRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  assertWarehouseAccess(req.user!, req.valid.params.id);
  const w = await prisma.warehouse.findUnique({ where: { id: req.valid.params.id }, include: warehouseInclude });
  if (!w) throw errors.notFound('Склад');
  ok(res, w);
});

warehousesRouter.post('/', requireRole('ADMIN'), validate({ body: createSchema }), async (req: Request, res: Response) => {
  const body = req.valid.body as z.infer<typeof createSchema>;
  const result = await prisma.$transaction(async (tx) => {
    const w = await tx.warehouse.create({ data: { siteId: body.siteId, name: body.name, description: body.description ?? null }, include: warehouseInclude });
    await audit(tx, { userId: req.user!.id, action: 'WAREHOUSE_CREATED', entityType: 'WAREHOUSE', entityId: w.id, newValues: body, ipAddress: req.ip });
    return w;
  });
  created(res, result);
});

warehousesRouter.patch('/:id', requireRole('ADMIN'), validate({ params: idParams, body: updateSchema }), async (req: Request, res: Response) => {
  const id = req.valid.params.id as number;
  const body = req.valid.body as z.infer<typeof updateSchema>;
  const result = await prisma.$transaction(async (tx) => {
    const before = await tx.warehouse.findUnique({ where: { id } });
    if (!before) throw errors.notFound('Склад');
    if (body.isActive === false) {
      const hasStock = await tx.warehouseStock.count({ where: { warehouseId: id, OR: [{ quantity: { gt: 0 } }, { reservedQuantity: { gt: 0 } }] } });
      if (hasStock) throw errors.conflict('Нельзя деактивировать склад с ненулевыми остатками или резервами');
    }
    const w = await tx.warehouse.update({ where: { id }, data: body, include: warehouseInclude });
    await audit(tx, { userId: req.user!.id, action: 'WAREHOUSE_UPDATED', entityType: 'WAREHOUSE', entityId: id, oldValues: before, newValues: body, ipAddress: req.ip });
    return w;
  });
  ok(res, result);
});

export const sitesRouter = Router();

sitesRouter.get('/', async (req: Request, res: Response) => {
  const user = req.user!;
  const sites = await prisma.site.findMany({
    where: user.warehouseIds === null ? {} : { warehouses: { some: { id: { in: user.warehouseIds } } } },
    orderBy: { name: 'asc' },
  });
  ok(res, sites);
});

sitesRouter.post('/', requireRole('ADMIN'), validate({ body: siteSchema }), async (req: Request, res: Response) => {
  const body = req.valid.body as z.infer<typeof siteSchema>;
  const site = await prisma.$transaction(async (tx) => {
    const s = await tx.site.create({ data: { name: body.name, address: body.address ?? null, description: body.description ?? null } });
    await audit(tx, { userId: req.user!.id, action: 'SITE_CREATED', entityType: 'SITE', entityId: s.id, newValues: body, ipAddress: req.ip });
    return s;
  });
  created(res, site);
});
