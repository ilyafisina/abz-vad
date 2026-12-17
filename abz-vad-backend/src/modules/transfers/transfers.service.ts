import { prisma, type Tx } from '../../config/database.js';
import type { Prisma, TransferStatus } from '../../../generated/prisma/client.js';
import { hasWarehouseAccess, assertWarehouseAccess } from '../../middleware/warehouse-access.middleware.js';
import { audit } from '../../services/audit.service.js';
import { mapTransfer, transferInclude } from '../../services/mappers.js';
import { approversFor, PushQueue, usersForWarehouse } from '../../services/notification.service.js';
import { DOC_PREFIX, nextNumber } from '../../services/numbering.service.js';
import * as stock from '../../services/stock.service.js';
import type { AuthUser } from '../../types/express.js';
import { dec, qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { pageArgs } from '../../utils/pagination.js';
import { assertActiveWarehouse, checkLowStock, loadProducts, productUnits } from '../operations/operations.service.js';

/**
 * Жизненный цикл перемещения (ТЗ, п. 6.5):
 *
 *   DRAFT ──submit──► PENDING_APPROVAL ──approve──► APPROVED ──ship──► IN_TRANSIT ──receive──► COMPLETED
 *     │                   │  (резерв у отправителя)    │  (списание у отправителя)   (приход у получателя,
 *     └──cancel──┐        └──reject──┐                 └──cancel (снятие резерва)    фиксация расхождений)
 *                ▼                   ▼                         ▼
 *            CANCELLED           CANCELLED                 CANCELLED
 *
 * Каждый переход — одна транзакция с блокировкой строки перемещения
 * (SELECT … FOR UPDATE) и проверкой текущего статуса, поэтому повторное
 * одобрение/отгрузка/приёмка одного и того же перемещения невозможны.
 */

export interface TransferInput {
  sourceWarehouseId: number;
  destinationWarehouseId: number;
  items: { productId: number; quantity: string }[];
  comment?: string;
}

export async function list(user: AuthUser, q: { page: number; pageSize: number; status?: TransferStatus; warehouseId?: number; search?: string }) {
  if (q.warehouseId) assertWarehouseAccess(user, q.warehouseId);
  const scope = q.warehouseId ? [q.warehouseId] : user.warehouseIds;
  const where: Prisma.TransferWhereInput = {
    status: q.status,
    ...(scope === null ? {} : { OR: [{ sourceWarehouseId: { in: scope } }, { destinationWarehouseId: { in: scope } }] }),
    ...(q.search ? { transferNumber: { contains: q.search } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.transfer.findMany({ where, include: transferInclude, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
    prisma.transfer.count({ where }),
  ]);
  return { items: items.map(mapTransfer), meta: { page: q.page, pageSize: q.pageSize, total } };
}

function canSee(user: AuthUser, t: { sourceWarehouseId: number; destinationWarehouseId: number }) {
  return hasWarehouseAccess(user, t.sourceWarehouseId) || hasWarehouseAccess(user, t.destinationWarehouseId);
}

export async function byId(user: AuthUser, id: number) {
  const t = await prisma.transfer.findUnique({ where: { id }, include: transferInclude });
  if (!t || !canSee(user, t)) throw errors.notFound('Перемещение');
  return mapTransfer(t);
}

/** Блокирует строку перемещения до конца транзакции и проверяет статус. */
async function lockTransfer(tx: Tx, id: number, allowed: TransferStatus[]) {
  await tx.$queryRaw`SELECT id FROM transfers WHERE id = ${id} FOR UPDATE`;
  const t = await tx.transfer.findUnique({ where: { id }, include: { items: true, sourceWarehouse: true, destinationWarehouse: true } });
  if (!t) throw errors.notFound('Перемещение');
  if (!allowed.includes(t.status)) {
    throw errors.invalidState(`Действие недоступно: перемещение ${t.transferNumber} в статусе «${t.status}»`);
  }
  return t;
}

async function load(tx: Tx, id: number) {
  return mapTransfer(await tx.transfer.findUniqueOrThrow({ where: { id }, include: transferInclude }));
}

const sortedItems = <T extends { productId: number }>(items: T[]) => [...items].sort((a, b) => a.productId - b.productId);

export async function create(tx: Tx, actor: AuthUser, input: TransferInput, ip?: string, requestId?: number) {
  if (input.sourceWarehouseId === input.destinationWarehouseId) {
    throw errors.badRequest('Склад-получатель должен отличаться от отправителя');
  }
  // Создать перемещение можно только со своего склада.
  assertWarehouseAccess(actor, input.sourceWarehouseId);
  await assertActiveWarehouse(tx, input.sourceWarehouseId);
  await assertActiveWarehouse(tx, input.destinationWarehouseId);
  await loadProducts(tx, input.items.map((i) => i.productId));

  const t = await tx.transfer.create({
    data: {
      transferNumber: await nextNumber(tx, DOC_PREFIX.TRANSFER_DOC),
      sourceWarehouseId: input.sourceWarehouseId,
      destinationWarehouseId: input.destinationWarehouseId,
      createdById: actor.id,
      status: 'DRAFT',
      comment: input.comment || null,
      requestId: requestId ?? null,
      items: { create: input.items.map((i) => ({ productId: i.productId, quantity: i.quantity })) },
    },
  });
  await audit(tx, { userId: actor.id, action: 'TRANSFER_CREATED', entityType: 'TRANSFER', entityId: t.id, newValues: { ...input, requestId }, ipAddress: ip });
  return load(tx, t.id);
}

/**
 * Если перемещение обеспечивало заявку и было отменено/отклонено —
 * заявка возвращается на согласование, чтобы выбрать другой способ обеспечения.
 */
async function returnRequestToApproval(tx: Tx, t: { requestId: number | null; transferNumber: string }, actor: AuthUser, reason: string | undefined, push: PushQueue) {
  if (!t.requestId) return;
  const r = await tx.request.findUnique({ where: { id: t.requestId } });
  if (!r || r.status !== 'IN_PROGRESS') return;
  await tx.request.update({
    where: { id: r.id },
    data: {
      status: 'PENDING_APPROVAL',
      fulfillment: null,
      history: { create: { status: 'PENDING_APPROVAL', userId: actor.id, reason: `Перемещение ${t.transferNumber} отменено${reason ? `: ${reason}` : ''}` } },
    },
  });
  await audit(tx, { userId: actor.id, action: 'REQUEST_RETURNED_TO_APPROVAL', entityType: 'REQUEST', entityId: r.id, newValues: { transfer: t.transferNumber, reason } });
  await push.notify(tx, await approversFor(tx, r.warehouseId, actor.id), {
    title: 'Заявка снова требует решения',
    message: `${r.requestNumber}: перемещение ${t.transferNumber} отменено. Выберите другой способ обеспечения.`,
    type: 'REQUEST_PENDING_APPROVAL',
    entityType: 'REQUEST',
    entityId: r.id,
  });
}

/** При завершении перемещения закрывает заявку, которую оно обеспечивало, по факту приёмки. */
async function closeRequestOnReceive(
  tx: Tx,
  t: { requestId: number | null; transferNumber: string; items: { id: number; productId: number }[] },
  received: Map<number, Prisma.Decimal>,
  actor: AuthUser,
  push: PushQueue,
) {
  if (!t.requestId) return;
  const r = await tx.request.findUnique({ where: { id: t.requestId }, include: { items: true } });
  if (!r || r.status !== 'IN_PROGRESS') return;
  const byProduct = new Map(t.items.map((i) => [i.productId, received.get(i.id)!]));
  let full = true;
  for (const ri of r.items) {
    const got = ri.productId ? byProduct.get(ri.productId) : undefined;
    const total = got ? ri.receivedQuantity.plus(got) : ri.receivedQuantity;
    if (total.lessThan(ri.quantity)) full = false;
    if (got) await tx.requestItem.update({ where: { id: ri.id }, data: { receivedQuantity: total } });
  }
  const closeReason = full ? null : `Перемещение ${t.transferNumber} принято с расхождением`;
  await tx.request.update({
    where: { id: r.id },
    data: { status: 'DONE', closeReason, history: { create: { status: 'DONE', userId: actor.id, reason: closeReason ?? `Обеспечена перемещением ${t.transferNumber}` } } },
  });
  await audit(tx, { userId: actor.id, action: 'REQUEST_DONE', entityType: 'REQUEST', entityId: r.id, newValues: { transfer: t.transferNumber, full } });
  await push.notify(tx, [r.createdById], {
    title: 'Заявка выполнена',
    message: `${r.requestNumber}: материалы получены перемещением ${t.transferNumber}${full ? '' : ' (с расхождением)'}`,
    type: 'REQUEST_DONE',
    entityType: 'REQUEST',
    entityId: r.id,
  });
}

export async function submit(actor: AuthUser, id: number, ip?: string) {
  const push = new PushQueue();
  const result = await prisma.$transaction(async (tx) => {
    const t = await lockTransfer(tx, id, ['DRAFT']);
    if (t.createdById !== actor.id && actor.role !== 'ADMIN') throw errors.forbidden('Отправить на согласование может только автор');
    await tx.transfer.update({ where: { id }, data: { status: 'PENDING_APPROVAL' } });
    await audit(tx, { userId: actor.id, action: 'TRANSFER_SUBMITTED', entityType: 'TRANSFER', entityId: id, oldValues: { status: t.status }, newValues: { status: 'PENDING_APPROVAL' }, ipAddress: ip });
    const managers = await usersForWarehouse(tx, [t.sourceWarehouseId, t.destinationWarehouseId], ['MANAGER'], actor.id);
    await push.notify(tx, managers, {
      title: 'Перемещение на согласование',
      message: `${t.transferNumber}: ${t.sourceWarehouse.name} → ${t.destinationWarehouse.name}`,
      type: 'TRANSFER_PENDING_APPROVAL',
      entityType: 'TRANSFER',
      entityId: id,
    });
    return load(tx, id);
  });
  push.flush();
  return result;
}

/** Одобрение внутри транзакции: резервирование количества на складе-отправителе. */
export async function approveTx(tx: Tx, actor: AuthUser, id: number, push: PushQueue, allowed: TransferStatus[] = ['PENDING_APPROVAL'], ip?: string) {
  const t = await lockTransfer(tx, id, allowed);
  if (!canSee(actor, t)) throw errors.forbidden('Нет доступа к складам перемещения');
  for (const item of sortedItems(t.items)) {
    await stock.reserve(tx, t.sourceWarehouseId, item.productId, item.quantity);
  }
  await tx.transfer.update({ where: { id }, data: { status: 'APPROVED', approvedById: actor.id, approvedAt: new Date() } });
  await audit(tx, { userId: actor.id, action: 'TRANSFER_APPROVED', entityType: 'TRANSFER', entityId: id, oldValues: { status: t.status }, newValues: { status: 'APPROVED' }, ipAddress: ip });
  const users = await usersForWarehouse(tx, [t.sourceWarehouseId], ['WAREHOUSEMAN'], actor.id);
  await push.notify(tx, [...users, t.createdById].filter((u) => u !== actor.id), {
    title: 'Перемещение одобрено',
    message: `${t.transferNumber} одобрено. Подготовьте отправку со склада «${t.sourceWarehouse.name}» на «${t.destinationWarehouse.name}».`,
    type: 'TRANSFER_APPROVED',
    entityType: 'TRANSFER',
    entityId: id,
  });
  return load(tx, id);
}

export async function approve(actor: AuthUser, id: number, ip?: string) {
  const push = new PushQueue();
  const result = await prisma.$transaction((tx) => approveTx(tx, actor, id, push, ['PENDING_APPROVAL'], ip));
  push.flush();
  return result;
}

export async function reject(actor: AuthUser, id: number, reason: string, ip?: string) {
  const push = new PushQueue();
  const result = await prisma.$transaction(async (tx) => {
    const t = await lockTransfer(tx, id, ['PENDING_APPROVAL']);
    if (!canSee(actor, t)) throw errors.forbidden('Нет доступа к складам перемещения');
    await tx.transfer.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason, approvedById: actor.id } });
    await audit(tx, { userId: actor.id, action: 'TRANSFER_REJECTED', entityType: 'TRANSFER', entityId: id, oldValues: { status: t.status }, newValues: { status: 'CANCELLED', reason }, ipAddress: ip });
    await push.notify(tx, [t.createdById], {
      title: 'Перемещение отклонено',
      message: `${t.transferNumber}: ${reason}`,
      type: 'TRANSFER_REJECTED',
      entityType: 'TRANSFER',
      entityId: id,
    });
    await returnRequestToApproval(tx, t, actor, reason, push);
    return load(tx, id);
  });
  push.flush();
  return result;
}

/** Отгрузка: списание зарезервированного у отправителя, статус «В пути». */
export async function ship(tx: Tx, actor: AuthUser, id: number, ip?: string) {
  const push = new PushQueue();
  const t = await lockTransfer(tx, id, ['APPROVED']);
  assertWarehouseAccess(actor, t.sourceWarehouseId);
  const units = await productUnits(tx, t.items.map((i) => i.productId));

  for (const item of sortedItems(t.items)) {
    await stock.shipReserved(tx, t.sourceWarehouseId, item.productId, item.quantity);
  }
  const now = new Date();
  await tx.stockOperation.create({
    data: {
      operationNumber: await nextNumber(tx, DOC_PREFIX.TRANSFER),
      operationType: 'TRANSFER',
      warehouseId: t.sourceWarehouseId,
      userId: actor.id,
      status: 'COMPLETED',
      basis: `Отправка по перемещению ${t.transferNumber} → ${t.destinationWarehouse.name}`,
      transferId: t.id,
      completedAt: now,
      items: {
        create: t.items.map((i) => ({
          productId: i.productId,
          // Расход по перемещению хранится со знаком «−»
          quantity: i.quantity.negated(),
          unit: units.get(i.productId) ?? '',
        })),
      },
    },
  });
  await tx.transfer.update({ where: { id }, data: { status: 'IN_TRANSIT', shippedAt: now } });
  await audit(tx, { userId: actor.id, action: 'TRANSFER_SHIPPED', entityType: 'TRANSFER', entityId: id, oldValues: { status: t.status }, newValues: { status: 'IN_TRANSIT' }, ipAddress: ip });

  const receivers = await usersForWarehouse(tx, [t.destinationWarehouseId], ['WAREHOUSEMAN', 'MANAGER'], actor.id);
  await push.notify(tx, receivers, {
    title: 'Ожидается приёмка',
    message: `${t.transferNumber}: материалы отправлены со склада «${t.sourceWarehouse.name}»`,
    type: 'TRANSFER_SHIPPED',
    entityType: 'TRANSFER',
    entityId: id,
  });
  await checkLowStock(tx, push, t.sourceWarehouseId, t.items.map((i) => i.productId), actor.id);
  return { transfer: await load(tx, id), push };
}

/**
 * Приёмка с фактическими количествами (частичная приёмка допускается).
 * Получатель получает фактически принятое; расхождения фиксируются
 * в received_quantity, аудите и уведомлениях.
 */
export async function receive(
  tx: Tx,
  actor: AuthUser,
  id: number,
  input: { items: { itemId: number; receivedQuantity: string }[]; comment?: string },
  ip?: string,
) {
  const push = new PushQueue();
  const t = await lockTransfer(tx, id, ['IN_TRANSIT', 'RECEIVING']);
  assertWarehouseAccess(actor, t.destinationWarehouseId);

  const byItem = new Map(input.items.map((i) => [i.itemId, dec(i.receivedQuantity)]));
  if (byItem.size !== t.items.length || t.items.some((i) => !byItem.has(i.id))) {
    throw errors.badRequest('Укажите фактическое количество для каждой позиции перемещения');
  }

  const discrepancies: { productId: number; shipped: string; received: string }[] = [];
  for (const item of t.items) {
    const received = byItem.get(item.id)!;
    if (received.greaterThan(item.quantity)) {
      throw errors.badRequest('Принятое количество не может превышать отправленное. Излишки оформляются приходом.');
    }
    if (!received.equals(item.quantity)) {
      discrepancies.push({ productId: item.productId, shipped: qty(item.quantity)!, received: qty(received)! });
    }
  }
  if (discrepancies.length && (!input.comment || input.comment.trim().length < 3)) {
    throw errors.badRequest('При расхождениях укажите комментарий');
  }

  const units = await productUnits(tx, t.items.map((i) => i.productId));
  for (const item of sortedItems(t.items)) {
    const received = byItem.get(item.id)!;
    if (received.greaterThan(0)) await stock.increaseStock(tx, t.destinationWarehouseId, item.productId, received);
    await tx.transferItem.update({ where: { id: item.id }, data: { receivedQuantity: received } });
  }

  const now = new Date();
  const receivedItems = t.items.filter((i) => byItem.get(i.id)!.greaterThan(0));
  if (receivedItems.length) {
    await tx.stockOperation.create({
      data: {
        operationNumber: await nextNumber(tx, DOC_PREFIX.TRANSFER),
        operationType: 'TRANSFER',
        warehouseId: t.destinationWarehouseId,
        userId: actor.id,
        status: 'COMPLETED',
        basis: `Приёмка по перемещению ${t.transferNumber} ← ${t.sourceWarehouse.name}`,
        comment: input.comment || null,
        transferId: t.id,
        completedAt: now,
        items: {
          create: receivedItems.map((i) => ({ productId: i.productId, quantity: byItem.get(i.id)!, unit: units.get(i.productId) ?? '' })),
        },
      },
    });
  }

  await tx.transfer.update({ where: { id }, data: { status: 'COMPLETED', completedAt: now, receiveComment: input.comment || null } });
  await audit(tx, {
    userId: actor.id,
    action: discrepancies.length ? 'TRANSFER_RECEIVED_WITH_DISCREPANCY' : 'TRANSFER_RECEIVED',
    entityType: 'TRANSFER',
    entityId: id,
    oldValues: { status: t.status },
    newValues: { status: 'COMPLETED', discrepancies, comment: input.comment },
    ipAddress: ip,
  });

  const managers = await usersForWarehouse(tx, [t.sourceWarehouseId, t.destinationWarehouseId], ['MANAGER'], actor.id);
  await push.notify(tx, [...managers, t.createdById], {
    title: discrepancies.length ? 'Перемещение завершено с расхождениями' : 'Перемещение завершено',
    message: discrepancies.length
      ? `${t.transferNumber}: расхождений — ${discrepancies.length}. ${input.comment ?? ''}`.trim()
      : `${t.transferNumber}: материалы приняты на складе «${t.destinationWarehouse.name}»`,
    type: discrepancies.length ? 'TRANSFER_DISCREPANCY' : 'TRANSFER_COMPLETED',
    entityType: 'TRANSFER',
    entityId: id,
  });
  await closeRequestOnReceive(tx, t, byItem, actor, push);
  return { transfer: await load(tx, id), push };
}

export async function cancel(actor: AuthUser, id: number, reason: string | undefined, ip?: string) {
  const push = new PushQueue();
  const result = await prisma.$transaction(async (tx) => {
    const t = await lockTransfer(tx, id, ['DRAFT', 'PENDING_APPROVAL', 'APPROVED']);
    const isManager = actor.role === 'MANAGER' || actor.role === 'ADMIN';
    if (t.createdById !== actor.id && !(isManager && canSee(actor, t))) throw errors.forbidden('Отменить может автор или менеджер');
    if (t.status === 'APPROVED') {
      for (const item of sortedItems(t.items)) await stock.releaseReserve(tx, t.sourceWarehouseId, item.productId, item.quantity);
    }
    await tx.transfer.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason ?? null } });
    await audit(tx, { userId: actor.id, action: 'TRANSFER_CANCELLED', entityType: 'TRANSFER', entityId: id, oldValues: { status: t.status }, newValues: { status: 'CANCELLED', reason }, ipAddress: ip });
    if (t.createdById !== actor.id) {
      await push.notify(tx, [t.createdById], {
        title: 'Перемещение отменено',
        message: `${t.transferNumber}${reason ? `: ${reason}` : ''}`,
        type: 'TRANSFER_CANCELLED',
        entityType: 'TRANSFER',
        entityId: id,
      });
    }
    await returnRequestToApproval(tx, t, actor, reason, push);
    return load(tx, id);
  });
  push.flush();
  return result;
}
