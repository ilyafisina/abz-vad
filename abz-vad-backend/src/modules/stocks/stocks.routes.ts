import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../../config/database.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess, requireWarehouseParam } from '../../middleware/warehouse-access.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import { mapStock, stockInclude } from '../../services/mappers.js';
import type { AuthUser } from '../../types/express.js';
import { ok } from '../../utils/http.js';
import { isoDate, paginationSchema } from '../../utils/pagination.js';
import { productMovements } from './movements.service.js';

const listQuery = paginationSchema.extend({
  warehouseId: z.coerce.number().int().positive().optional(),
  categoryId: z.coerce.number().int().positive().optional(),
  sort: z.enum(['name', 'quantity', 'available']).default('name'),
  lowStock: z
    .enum(['true', 'false', '1', '0'])
    .optional()
    .transform((v) => v === 'true' || v === '1'),
});
type ListQuery = z.infer<typeof listQuery>;

/**
 * Список остатков. Сортировка «по доступному» и фильтр «ниже минимума»
 * зависят от вычисляемых значений, поэтому id выбираются SQL-запросом,
 * а сами записи — через Prisma.
 */
async function listStocks(user: AuthUser, q: ListQuery) {
  if (q.warehouseId) assertWarehouseAccess(user, q.warehouseId);

  const conditions: Prisma.Sql[] = [Prisma.sql`p.is_active = 1`, Prisma.sql`w.is_active = 1`];
  if (q.warehouseId) conditions.push(Prisma.sql`s.warehouse_id = ${q.warehouseId}`);
  else if (user.warehouseIds !== null) {
    if (!user.warehouseIds.length) return { items: [], total: 0 };
    conditions.push(Prisma.sql`s.warehouse_id IN (${Prisma.join(user.warehouseIds)})`);
  }
  if (q.categoryId) conditions.push(Prisma.sql`p.category_id = ${q.categoryId}`);
  if (q.search) {
    const like = `%${q.search}%`;
    conditions.push(Prisma.sql`(p.name LIKE ${like} OR p.abkh_code LIKE ${like} OR p.barcode = ${q.search})`);
  }
  if (q.lowStock) conditions.push(Prisma.sql`p.min_stock IS NOT NULL AND (s.quantity - s.reserved_quantity) <= p.min_stock`);

  const where = Prisma.join(conditions, ' AND ');
  const order =
    q.sort === 'available'
      ? Prisma.sql`(s.quantity - s.reserved_quantity) DESC, p.name ASC`
      : q.sort === 'quantity'
        ? Prisma.sql`s.quantity DESC, p.name ASC`
        : Prisma.sql`p.name ASC, w.name ASC`;

  const offset = (q.page - 1) * q.pageSize;
  const [ids, count] = await Promise.all([
    prisma.$queryRaw<{ id: number }[]>`
      SELECT s.id FROM warehouse_stocks s
        JOIN products p ON p.id = s.product_id
        JOIN warehouses w ON w.id = s.warehouse_id
       WHERE ${where}
       ORDER BY ${order}
       LIMIT ${q.pageSize} OFFSET ${offset}`,
    prisma.$queryRaw<{ total: bigint }[]>`
      SELECT COUNT(*) AS total FROM warehouse_stocks s
        JOIN products p ON p.id = s.product_id
        JOIN warehouses w ON w.id = s.warehouse_id
       WHERE ${where}`,
  ]);

  const idList = ids.map((r) => Number(r.id));
  const rows = await prisma.warehouseStock.findMany({ where: { id: { in: idList } }, include: stockInclude });
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    items: idList.map((id) => byId.get(id)!).filter(Boolean).map(mapStock),
    total: Number(count[0]?.total ?? 0),
  };
}

export const stocksRouter = Router();

stocksRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const q = req.valid.query as ListQuery;
  const r = await listStocks(req.user!, q);
  ok(res, r.items, { page: q.page, pageSize: q.pageSize, total: r.total });
});

stocksRouter.get('/product/:productId', async (req: Request, res: Response) => {
  const productId = Number(req.params.productId);
  const user = req.user!;
  const rows = await prisma.warehouseStock.findMany({
    where: { productId, warehouseId: user.warehouseIds === null ? undefined : { in: user.warehouseIds } },
    include: stockInclude,
    orderBy: { warehouseId: 'asc' },
  });
  ok(res, rows.map(mapStock));
});

const movementQuery = z.object({
  warehouseId: z.coerce.number().int().positive().optional(),
  dateFrom: isoDate.optional(),
  dateTo: isoDate.optional(),
});
const productParams = z.object({ productId: z.coerce.number().int().positive() });

/** Карточка движения товара за период (с нарастающим остатком). */
stocksRouter.get('/product/:productId/movements', validate({ params: productParams, query: movementQuery }), async (req: Request, res: Response) => {
  ok(res, await productMovements(req.user!, req.valid.params.productId, req.valid.query));
});

stocksRouter.get('/:warehouseId', requireWarehouseParam(), validate({ query: listQuery }), async (req: Request, res: Response) => {
  const q = { ...(req.valid.query as ListQuery), warehouseId: Number(req.params.warehouseId) };
  const r = await listStocks(req.user!, q);
  ok(res, r.items, { page: q.page, pageSize: q.pageSize, total: r.total });
});
