import { Router, type Request, type Response } from 'express';
import { z } from 'zod';

import { prisma } from '../../config/database.js';
import { requireRole } from '../../middleware/role.middleware.js';
import { idParams, validate } from '../../middleware/validate.middleware.js';
import { audit } from '../../services/audit.service.js';
import { mapProduct, productInclude } from '../../services/mappers.js';
import { AppError, created, errors, ok } from '../../utils/http.js';
import { pageArgs, paginationSchema } from '../../utils/pagination.js';

const decimalString = z
  .string()
  .trim()
  .transform((v) => v.replace(',', '.'))
  .refine((v) => /^\d{1,12}(\.\d{1,3})?$/.test(v), 'Число, до 3 знаков после запятой');

const productBody = z.object({
  name: z.string().trim().min(2).max(200),
  categoryId: z.number().int().positive(),
  abkhCode: z.string().trim().min(1).max(64),
  barcode: z.string().trim().max(128).nullish().transform((v) => v || null),
  unit: z.string().trim().min(1).max(16),
  description: z.string().trim().max(5000).nullish().transform((v) => v || null),
  minStock: decimalString.nullish().transform((v) => v || null),
  isActive: z.boolean().optional(),
});

const listQuery = paginationSchema.extend({ categoryId: z.coerce.number().int().positive().optional() });

/**
 * Защита от дублей номенклатуры: код АБПХ и штрихкод не должны совпадать
 * ни с кодом АБПХ, ни со штрихкодом другого товара (сканер ищет по обоим полям).
 */
async function assertNoDuplicate(db: Pick<typeof prisma, 'product'>, codes: (string | null | undefined)[], excludeId?: number) {
  const values = codes.filter((c): c is string => !!c);
  if (!values.length) return;
  const existing = await db.product.findFirst({
    where: {
      id: excludeId ? { not: excludeId } : undefined,
      OR: [{ abkhCode: { in: values } }, { barcode: { in: values } }],
    },
    select: { id: true, name: true, abkhCode: true, barcode: true, isActive: true },
  });
  if (existing) {
    throw new AppError(
      409,
      'PRODUCT_EXISTS',
      `Товар с таким кодом уже есть: «${existing.name}» (АБПХ ${existing.abkhCode}). Оформите приход на него вместо создания дубля.`,
      { productId: existing.id, isActive: existing.isActive },
    );
  }
}

export const productsRouter = Router();

productsRouter.get('/', validate({ query: listQuery }), async (req: Request, res: Response) => {
  const q = req.valid.query as z.infer<typeof listQuery>;
  const where = {
    categoryId: q.categoryId,
    // Неактивные товары видит только администратор (для справочника).
    isActive: req.user!.role === 'ADMIN' ? undefined : true,
    ...(q.search ? { OR: [{ name: { contains: q.search } }, { abkhCode: { contains: q.search } }, { barcode: q.search }] } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.product.findMany({ where, include: productInclude, orderBy: { name: 'asc' }, ...pageArgs(q) }),
    prisma.product.count({ where }),
  ]);
  ok(res, items.map(mapProduct), { page: q.page, pageSize: q.pageSize, total });
});

/** Поиск по коду АБПХ, а при отсутствии — по штрихкоду/QR (ТЗ, п. 7). */
productsRouter.get('/code/:code', async (req: Request, res: Response) => {
  const code = String(req.params.code ?? '').trim();
  if (!code || code.length > 128) throw errors.badRequest('Некорректный код');
  const product =
    (await prisma.product.findUnique({ where: { abkhCode: code }, include: productInclude })) ??
    (await prisma.product.findUnique({ where: { barcode: code }, include: productInclude }));
  if (!product || (!product.isActive && req.user!.role !== 'ADMIN')) throw errors.notFound('Товар');
  ok(res, mapProduct(product));
});

productsRouter.get('/:id', validate({ params: idParams }), async (req: Request, res: Response) => {
  const product = await prisma.product.findUnique({ where: { id: req.valid.params.id }, include: productInclude });
  if (!product) throw errors.notFound('Товар');
  ok(res, mapProduct(product));
});

productsRouter.post('/', requireRole('ADMIN'), validate({ body: productBody }), async (req: Request, res: Response) => {
  const body = req.valid.body as z.infer<typeof productBody>;
  const product = await prisma.$transaction(async (tx) => {
    await assertNoDuplicate(tx, [body.abkhCode, body.barcode]);
    const p = await tx.product.create({ data: body, include: productInclude });
    await audit(tx, { userId: req.user!.id, action: 'PRODUCT_CREATED', entityType: 'PRODUCT', entityId: p.id, newValues: body, ipAddress: req.ip });
    return p;
  });
  created(res, mapProduct(product));
});

productsRouter.patch('/:id', requireRole('ADMIN'), validate({ params: idParams, body: productBody.partial() }), async (req: Request, res: Response) => {
  const id = req.valid.params.id as number;
  const body = req.valid.body as Partial<z.infer<typeof productBody>>;
  const product = await prisma.$transaction(async (tx) => {
    const before = await tx.product.findUnique({ where: { id } });
    if (!before) throw errors.notFound('Товар');
    await assertNoDuplicate(tx, [body.abkhCode, body.barcode], id);
    const p = await tx.product.update({ where: { id }, data: body, include: productInclude });
    await audit(tx, { userId: req.user!.id, action: 'PRODUCT_UPDATED', entityType: 'PRODUCT', entityId: id, oldValues: before, newValues: body, ipAddress: req.ip });
    return p;
  });
  ok(res, mapProduct(product));
});

// ───── Категории ─────

const categoryBody = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(255).nullish(),
});

export const categoriesRouter = Router();

categoriesRouter.get('/', async (_req: Request, res: Response) => {
  ok(res, await prisma.category.findMany({ orderBy: { name: 'asc' } }));
});

categoriesRouter.post('/', requireRole('ADMIN'), validate({ body: categoryBody }), async (req: Request, res: Response) => {
  const body = req.valid.body as z.infer<typeof categoryBody>;
  const category = await prisma.$transaction(async (tx) => {
    const c = await tx.category.create({ data: { name: body.name, description: body.description ?? null } });
    await audit(tx, { userId: req.user!.id, action: 'CATEGORY_CREATED', entityType: 'CATEGORY', entityId: c.id, newValues: body, ipAddress: req.ip });
    return c;
  });
  created(res, category);
});
