import { prisma, type Tx } from '../../config/database.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess, warehouseScope } from '../../middleware/warehouse-access.middleware.js';
import { audit } from '../../services/audit.service.js';
import { inventoryInclude, mapInventory } from '../../services/mappers.js';
import { PushQueue, usersForWarehouse } from '../../services/notification.service.js';
import { DOC_PREFIX, nextNumber } from '../../services/numbering.service.js';
import * as stock from '../../services/stock.service.js';
import type { AuthUser } from '../../types/express.js';
import { dec, qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { pageArgs } from '../../utils/pagination.js';
import { assertActiveWarehouse, loadProducts, productUnits } from '../operations/operations.service.js';

/**
 * Инвентаризация (ТЗ, п. 6.7):
 *  1. create — фиксируется перечень позиций и предварительные учётные остатки;
 *  2. saveCounts — ввод фактических количеств (остатки НЕ меняются);
 *  3. complete — подтверждение: под блокировкой строк остатков пересчитываются
 *     учётные значения, расхождения проводятся одной операцией INVENTORY.
 */

export async function list(user: AuthUser, q: { page: number; pageSize: number; warehouseId?: number }) {
  if (q.warehouseId) assertWarehouseAccess(user, q.warehouseId);
  const where = { warehouseId: q.warehouseId ?? warehouseScope(user) };
  const [items, total] = await Promise.all([
    prisma.inventoryCheck.findMany({ where, include: inventoryInclude, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.inventoryCheck.count({ where }),
  ]);
  return { items: items.map(mapInventory), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function byId(user: AuthUser, id: number) {
  const c = await prisma.inventoryCheck.findUnique({ where: { id }, include: inventoryInclude });
  if (!c) throw errors.notFound('Инвентаризация');
  assertWarehouseAccess(user, c.warehouseId);
  return mapInventory(c);
}

export async function create(tx: Tx, actor: AuthUser, input: { warehouseId: number; productIds?: number[]; comment?: string }, ip?: string) {
  assertWarehouseAccess(actor, input.warehouseId);
  await assertActiveWarehouse(tx, input.warehouseId);

  const open = await tx.inventoryCheck.count({ where: { warehouseId: input.warehouseId, status: { in: ['DRAFT', 'IN_PROGRESS'] } } });
  if (open) throw errors.conflict('На складе уже идёт инвентаризация. Завершите или отмените её.');

  let productIds = input.productIds;
  if (productIds?.length) await loadProducts(tx, productIds);
  else {
    // Все товары с ненулевым остатком на складе.
    const stocks = await tx.warehouseStock.findMany({
      where: { warehouseId: input.warehouseId, quantity: { gt: 0 }, product: { isActive: true } },
      select: { productId: true },
    });
    productIds = stocks.map((s) => s.productId);
  }
  if (!productIds.length) throw errors.badRequest('На складе нет позиций для инвентаризации. Выберите товары вручную.');

  const stocks = await tx.warehouseStock.findMany({ where: { warehouseId: input.warehouseId, productId: { in: productIds } } });
  const qtyByProduct = new Map(stocks.map((s) => [s.productId, s.quantity]));

  const check = await tx.inventoryCheck.create({
    data: {
      warehouseId: input.warehouseId,
      createdById: actor.id,
      status: 'IN_PROGRESS',
      comment: input.comment || null,
      items: { create: productIds.map((productId) => ({ productId, systemQuantity: qtyByProduct.get(productId) ?? 0 })) },
    },
  });
  await audit(tx, { userId: actor.id, action: 'INVENTORY_CREATED', entityType: 'INVENTORY_CHECK', entityId: check.id, newValues: { warehouseId: input.warehouseId, positions: productIds.length }, ipAddress: ip });
  return mapInventory(await tx.inventoryCheck.findUniqueOrThrow({ where: { id: check.id }, include: inventoryInclude }));
}

export async function saveCounts(actor: AuthUser, id: number, items: { itemId: number; actualQuantity: string }[]) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM inventory_checks WHERE id = ${id} FOR UPDATE`;
    const check = await tx.inventoryCheck.findUnique({ where: { id }, include: { items: true } });
    if (!check) throw errors.notFound('Инвентаризация');
    assertWarehouseAccess(actor, check.warehouseId);
    if (check.status !== 'IN_PROGRESS' && check.status !== 'DRAFT') throw errors.invalidState('Инвентаризация уже закрыта');

    const own = new Map(check.items.map((i) => [i.id, i]));
    for (const it of items) {
      const row = own.get(it.itemId);
      if (!row) throw errors.badRequest('Позиция не относится к этой инвентаризации');
      const actual = dec(it.actualQuantity);
      await tx.inventoryCheckItem.update({
        where: { id: row.id },
        data: { actualQuantity: actual, difference: actual.minus(row.systemQuantity) },
      });
    }
    return mapInventory(await tx.inventoryCheck.findUniqueOrThrow({ where: { id }, include: inventoryInclude }));
  });
}

export async function complete(tx: Tx, actor: AuthUser, id: number, ip?: string) {
  const push = new PushQueue();
  await tx.$queryRaw`SELECT id FROM inventory_checks WHERE id = ${id} FOR UPDATE`;
  const check = await tx.inventoryCheck.findUnique({ where: { id }, include: { items: true, warehouse: true } });
  if (!check) throw errors.notFound('Инвентаризация');
  assertWarehouseAccess(actor, check.warehouseId);
  if (check.status !== 'IN_PROGRESS' && check.status !== 'DRAFT') throw errors.invalidState('Инвентаризация уже закрыта');
  if (check.items.some((i) => i.actualQuantity === null)) throw errors.badRequest('Укажите фактическое количество по всем позициям');

  const units = await productUnits(tx, check.items.map((i) => i.productId));
  const diffs: { productId: number; delta: Prisma.Decimal }[] = [];

  for (const item of [...check.items].sort((a, b) => a.productId - b.productId)) {
    // Учётный остаток берём под блокировкой — с момента создания он мог измениться.
    const current = await stock.lockStock(tx, check.warehouseId, item.productId);
    const actual = item.actualQuantity!;
    if (actual.lessThan(current.reserved)) {
      throw errors.conflict(
        `Факт по товару #${item.productId} (${qty(actual)}) меньше зарезервированного под перемещения (${qty(current.reserved)}). Сначала отмените или отгрузите перемещения.`,
      );
    }
    const delta = actual.minus(current.quantity);
    await tx.inventoryCheckItem.update({ where: { id: item.id }, data: { systemQuantity: current.quantity, difference: delta } });
    if (!delta.isZero()) {
      await stock.adjustStock(tx, check.warehouseId, item.productId, delta);
      diffs.push({ productId: item.productId, delta });
    }
  }

  const now = new Date();
  if (diffs.length) {
    await tx.stockOperation.create({
      data: {
        operationNumber: await nextNumber(tx, DOC_PREFIX.INVENTORY),
        operationType: 'INVENTORY',
        warehouseId: check.warehouseId,
        userId: actor.id,
        status: 'COMPLETED',
        basis: `Результаты инвентаризации #${check.id}`,
        comment: check.comment,
        inventoryCheckId: check.id,
        completedAt: now,
        items: { create: diffs.map((d) => ({ productId: d.productId, quantity: d.delta, unit: units.get(d.productId) ?? '' })) },
      },
    });
    const managers = await usersForWarehouse(tx, [check.warehouseId], ['MANAGER', 'ADMIN'], actor.id);
    await push.notify(tx, managers, {
      title: 'Расхождения при инвентаризации',
      message: `Склад «${check.warehouse.name}»: расхождений — ${diffs.length}. Остатки скорректированы.`,
      type: 'INVENTORY_DISCREPANCY',
      entityType: 'INVENTORY_CHECK',
      entityId: check.id,
    });
  }

  await tx.inventoryCheck.update({ where: { id }, data: { status: 'COMPLETED', completedAt: now } });
  await audit(tx, {
    userId: actor.id,
    action: 'INVENTORY_COMPLETED',
    entityType: 'INVENTORY_CHECK',
    entityId: id,
    newValues: { discrepancies: diffs.map((d) => ({ productId: d.productId, delta: qty(d.delta) })) },
    ipAddress: ip,
  });
  return { check: mapInventory(await tx.inventoryCheck.findUniqueOrThrow({ where: { id }, include: inventoryInclude })), push };
}

export async function cancel(actor: AuthUser, id: number, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const check = await tx.inventoryCheck.findUnique({ where: { id } });
    if (!check) throw errors.notFound('Инвентаризация');
    assertWarehouseAccess(actor, check.warehouseId);
    if (check.status === 'COMPLETED' || check.status === 'CANCELLED') throw errors.invalidState('Инвентаризация уже закрыта');
    await tx.inventoryCheck.update({ where: { id }, data: { status: 'CANCELLED', completedAt: new Date() } });
    await audit(tx, { userId: actor.id, action: 'INVENTORY_CANCELLED', entityType: 'INVENTORY_CHECK', entityId: id, ipAddress: ip });
    return mapInventory(await tx.inventoryCheck.findUniqueOrThrow({ where: { id }, include: inventoryInclude }));
  });
}
