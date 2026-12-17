import type { z } from 'zod';

import { prisma, type Tx } from '../../config/database.js';
import type { ExpenseKind, Prisma } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess, warehouseScope } from '../../middleware/warehouse-access.middleware.js';
import { audit } from '../../services/audit.service.js';
import { mapOperation, operationInclude } from '../../services/mappers.js';
import { approversFor, PushQueue, usersForWarehouse } from '../../services/notification.service.js';
import { DOC_PREFIX, nextNumber } from '../../services/numbering.service.js';
import * as stock from '../../services/stock.service.js';
import type { AuthUser } from '../../types/express.js';
import { dec, qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { pageArgs, periodFilter } from '../../utils/pagination.js';
import type { AdjustmentInput, ExpenseInput, listQuery, ReceiptInput } from './operations.schema.js';

/**
 * Складские операции (ТЗ, п. 6.3–6.4, 14):
 *  - ПРИХОД — по накладной поставщика (№, дата, поставщик); внеплановый или по заявке;
 *  - ВЫДАЧА — по виду (в производство, на ремонт, сотруднику, прочее) с получателем, проводится сразу;
 *  - СПИСАНИЕ (брак, порча, утрата) — количество резервируется, документ ждёт утверждения
 *    менеджером склада: утверждено → остаток списан; отклонено → резерв снят;
 *  - КОРРЕКТИРОВКА — только администратор.
 * Каждая операция — одна транзакция: остатки, документ, позиции, аудит, уведомления.
 */

export const EXPENSE_KIND_LABEL: Record<ExpenseKind, string> = {
  PRODUCTION: 'В производство',
  REPAIR: 'На ремонт техники',
  EMPLOYEE: 'Выдача сотруднику',
  WRITE_OFF: 'Списание',
  OTHER: 'Прочий расход',
};

export async function list(user: AuthUser, q: z.infer<typeof listQuery>) {
  if (q.warehouseId) assertWarehouseAccess(user, q.warehouseId);
  const where: Prisma.StockOperationWhereInput = {
    operationType: q.type,
    status: q.status,
    warehouseId: q.warehouseId ?? warehouseScope(user),
    userId: q.userId,
    createdAt: periodFilter(q.dateFrom, q.dateTo),
    items: q.productId ? { some: { productId: q.productId } } : undefined,
    ...(q.search
      ? {
          OR: [
            { operationNumber: { contains: q.search } },
            { basis: { contains: q.search } },
            { documentNumber: { contains: q.search } },
            { recipient: { contains: q.search } },
            { supplier: { contains: q.search } },
            { user: { fullName: { contains: q.search } } },
          ],
        }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.stockOperation.findMany({ where, include: operationInclude, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.stockOperation.count({ where }),
  ]);
  return { items: items.map(mapOperation), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function byId(user: AuthUser, id: number) {
  const op = await prisma.stockOperation.findUnique({ where: { id }, include: operationInclude });
  if (!op) throw errors.notFound('Операция');
  assertWarehouseAccess(user, op.warehouseId);
  return mapOperation(op);
}

/** Проверка: товары существуют и активны. Возвращает их по id. */
export async function loadProducts(tx: Tx, productIds: number[]) {
  const products = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, unit: true, isActive: true, name: true } });
  if (products.length !== new Set(productIds).size) throw errors.badRequest('Некоторые товары не найдены');
  const inactive = products.find((p) => !p.isActive);
  if (inactive) throw errors.badRequest(`Товар «${inactive.name}» выведен из номенклатуры`);
  return new Map(products.map((p) => [p.id, p]));
}

/** Единицы измерения товаров без проверки активности (для уже начатых документов). */
export async function productUnits(tx: Tx, productIds: number[]) {
  const rows = await tx.product.findMany({ where: { id: { in: productIds } }, select: { id: true, unit: true } });
  return new Map(rows.map((p) => [p.id, p.unit]));
}

export async function assertActiveWarehouse(tx: Tx, warehouseId: number) {
  const w = await tx.warehouse.findUnique({ where: { id: warehouseId } });
  if (!w) throw errors.notFound('Склад');
  if (!w.isActive) throw errors.badRequest(`Склад «${w.name}» неактивен`);
  return w;
}

/** Уведомление, если доступный остаток опустился до минимума (ТЗ, п. 6.10). */
export async function checkLowStock(tx: Tx, push: PushQueue, warehouseId: number, productIds: number[], actorId: number) {
  const rows = await tx.warehouseStock.findMany({
    where: { warehouseId, productId: { in: productIds }, product: { minStock: { not: null } } },
    include: { product: true, warehouse: true },
  });
  for (const s of rows) {
    const available = s.quantity.minus(s.reservedQuantity);
    if (s.product.minStock && available.lessThanOrEqualTo(s.product.minStock)) {
      const users = await usersForWarehouse(tx, [warehouseId], ['MANAGER', 'WAREHOUSEMAN'], actorId);
      await push.notify(tx, users, {
        title: 'Остаток достиг минимума',
        message: `«${s.product.name}» на складе «${s.warehouse.name}»: доступно ${qty(available)} ${s.product.unit} (минимум ${qty(s.product.minStock)}). Создайте заявку на пополнение.`,
        type: 'LOW_STOCK',
        entityType: 'PRODUCT',
        entityId: s.productId,
      });
    }
  }
}

const sortByProduct = <T extends { productId: number }>(items: T[]) => [...items].sort((a, b) => a.productId - b.productId);

export const toDate = (iso?: string) => (iso ? new Date(`${iso}T00:00:00.000Z`) : new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00.000Z'));
const ruDate = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('.');

export interface PostReceiptInput {
  warehouseId: number;
  items: { productId: number; quantity: string }[];
  documentNumber: string;
  documentDate?: string;
  supplier: string;
  comment?: string;
  requestId?: number;
}

/**
 * Проведение прихода по накладной. Используется и внеплановым приходом,
 * и приёмкой по заявке (тогда передаётся requestId).
 */
export async function postReceipt(tx: Tx, actor: AuthUser, input: PostReceiptInput, ip?: string) {
  assertWarehouseAccess(actor, input.warehouseId);
  await assertActiveWarehouse(tx, input.warehouseId);
  const products = await loadProducts(tx, input.items.map((i) => i.productId));
  for (const item of sortByProduct(input.items)) {
    await stock.increaseStock(tx, input.warehouseId, item.productId, dec(item.quantity));
  }
  const documentDate = toDate(input.documentDate);
  const now = new Date();
  const op = await tx.stockOperation.create({
    data: {
      operationNumber: await nextNumber(tx, DOC_PREFIX.RECEIPT),
      operationType: 'RECEIPT',
      warehouseId: input.warehouseId,
      userId: actor.id,
      status: 'COMPLETED',
      basis: `Накладная № ${input.documentNumber} от ${ruDate(documentDate)}`,
      documentNumber: input.documentNumber,
      documentDate,
      supplier: input.supplier,
      comment: input.comment || null,
      requestId: input.requestId ?? null,
      completedAt: now,
      items: { create: input.items.map((i) => ({ productId: i.productId, quantity: i.quantity, unit: products.get(i.productId)!.unit })) },
    },
    include: operationInclude,
  });
  await audit(tx, {
    userId: actor.id,
    action: 'OPERATION_RECEIPT',
    entityType: 'OPERATION',
    entityId: op.id,
    newValues: { operationNumber: op.operationNumber, warehouseId: input.warehouseId, items: input.items, documentNumber: input.documentNumber, supplier: input.supplier, requestId: input.requestId },
    ipAddress: ip,
  });
  return mapOperation(op);
}

export async function createReceipt(tx: Tx, actor: AuthUser, input: ReceiptInput, ip?: string) {
  return { operation: await postReceipt(tx, actor, input, ip), push: new PushQueue() };
}

/** Выдача со склада; списание — с резервом и согласованием. */
export async function createExpense(tx: Tx, actor: AuthUser, input: ExpenseInput, ip?: string) {
  assertWarehouseAccess(actor, input.warehouseId);
  const warehouse = await assertActiveWarehouse(tx, input.warehouseId);
  const products = await loadProducts(tx, input.items.map((i) => i.productId));
  const push = new PushQueue();
  const isWriteOff = input.expenseKind === 'WRITE_OFF';

  for (const item of sortByProduct(input.items)) {
    const q = dec(item.quantity);
    if (isWriteOff) await stock.reserve(tx, input.warehouseId, item.productId, q);
    else await stock.decreaseAvailable(tx, input.warehouseId, item.productId, q);
  }

  const now = new Date();
  const basis = input.basis || `${EXPENSE_KIND_LABEL[input.expenseKind]}: ${input.recipient}`;
  const op = await tx.stockOperation.create({
    data: {
      operationNumber: await nextNumber(tx, isWriteOff ? DOC_PREFIX.WRITE_OFF : DOC_PREFIX.EXPENSE),
      operationType: 'EXPENSE',
      warehouseId: input.warehouseId,
      userId: actor.id,
      status: isWriteOff ? 'PENDING_APPROVAL' : 'COMPLETED',
      expenseKind: input.expenseKind,
      recipient: input.recipient || null,
      basis,
      comment: input.comment || null,
      completedAt: isWriteOff ? null : now,
      items: { create: input.items.map((i) => ({ productId: i.productId, quantity: i.quantity, unit: products.get(i.productId)!.unit })) },
    },
    include: operationInclude,
  });
  await audit(tx, {
    userId: actor.id,
    action: isWriteOff ? 'OPERATION_WRITE_OFF_REQUESTED' : 'OPERATION_EXPENSE',
    entityType: 'OPERATION',
    entityId: op.id,
    newValues: { operationNumber: op.operationNumber, warehouseId: input.warehouseId, items: input.items, expenseKind: input.expenseKind, recipient: input.recipient, basis },
    ipAddress: ip,
  });

  if (isWriteOff) {
    await push.notify(tx, await approversFor(tx, input.warehouseId, actor.id), {
      title: 'Списание на согласование',
      message: `${op.operationNumber}, склад «${warehouse.name}»: ${basis}`,
      type: 'WRITE_OFF_PENDING',
      entityType: 'OPERATION',
      entityId: op.id,
    });
  } else {
    await checkLowStock(tx, push, input.warehouseId, input.items.map((i) => i.productId), actor.id);
  }
  return { operation: mapOperation(op), push };
}

export async function createAdjustment(tx: Tx, actor: AuthUser, input: AdjustmentInput, ip?: string) {
  assertWarehouseAccess(actor, input.warehouseId);
  await assertActiveWarehouse(tx, input.warehouseId);
  const products = await loadProducts(tx, input.items.map((i) => i.productId));
  const push = new PushQueue();
  for (const item of sortByProduct(input.items)) await stock.adjustStock(tx, input.warehouseId, item.productId, dec(item.quantity));
  const op = await tx.stockOperation.create({
    data: {
      operationNumber: await nextNumber(tx, DOC_PREFIX.ADJUSTMENT),
      operationType: 'ADJUSTMENT',
      warehouseId: input.warehouseId,
      userId: actor.id,
      status: 'COMPLETED',
      basis: input.basis,
      comment: input.comment || null,
      completedAt: new Date(),
      items: { create: input.items.map((i) => ({ productId: i.productId, quantity: i.quantity, unit: products.get(i.productId)!.unit })) },
    },
    include: operationInclude,
  });
  await audit(tx, { userId: actor.id, action: 'OPERATION_ADJUSTMENT', entityType: 'OPERATION', entityId: op.id, newValues: input, ipAddress: ip });
  await checkLowStock(tx, push, input.warehouseId, input.items.map((i) => i.productId), actor.id);
  return { operation: mapOperation(op), push };
}

/** Утверждение или отклонение списания менеджером (администратором). */
export async function decideWriteOff(actor: AuthUser, id: number, approve: boolean, reason: string | undefined, ip?: string) {
  const push = new PushQueue();
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM stock_operations WHERE id = ${id} FOR UPDATE`;
    const op = await tx.stockOperation.findUnique({ where: { id }, include: { items: true } });
    if (!op || op.expenseKind !== 'WRITE_OFF') throw errors.notFound('Списание');
    assertWarehouseAccess(actor, op.warehouseId);
    if (op.status !== 'PENDING_APPROVAL') throw errors.invalidState(`Списание ${op.operationNumber} уже обработано`);
    if (op.userId === actor.id && actor.role !== 'ADMIN') throw errors.forbidden('Нельзя утверждать собственное списание');

    for (const item of sortByProduct(op.items)) {
      if (approve) await stock.shipReserved(tx, op.warehouseId, item.productId, item.quantity);
      else await stock.releaseReserve(tx, op.warehouseId, item.productId, item.quantity);
    }
    const now = new Date();
    await tx.stockOperation.update({
      where: { id },
      data: approve
        ? { status: 'COMPLETED', approvedById: actor.id, approvedAt: now, completedAt: now }
        : { status: 'REJECTED', approvedById: actor.id, approvedAt: now, rejectReason: reason ?? null },
    });
    await audit(tx, {
      userId: actor.id,
      action: approve ? 'OPERATION_WRITE_OFF_APPROVED' : 'OPERATION_WRITE_OFF_REJECTED',
      entityType: 'OPERATION',
      entityId: id,
      oldValues: { status: op.status },
      newValues: { status: approve ? 'COMPLETED' : 'REJECTED', reason },
      ipAddress: ip,
    });
    await push.notify(tx, [op.userId], {
      title: approve ? 'Списание утверждено' : 'Списание отклонено',
      message: approve ? `${op.operationNumber}: остатки списаны` : `${op.operationNumber}: ${reason ?? ''}`,
      type: approve ? 'WRITE_OFF_APPROVED' : 'WRITE_OFF_REJECTED',
      entityType: 'OPERATION',
      entityId: id,
    });
    if (approve) await checkLowStock(tx, push, op.warehouseId, op.items.map((i) => i.productId), actor.id);
    return mapOperation(await tx.stockOperation.findUniqueOrThrow({ where: { id }, include: operationInclude }));
  });
  push.flush();
  return result;
}
