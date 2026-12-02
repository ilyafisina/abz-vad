import { prisma, type Tx } from '../../config/database.js';
import type { Prisma, RequestStatus } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess, hasWarehouseAccess, warehouseScope } from '../../middleware/warehouse-access.middleware.js';
import { audit } from '../../services/audit.service.js';
import { mapRequest, requestInclude } from '../../services/mappers.js';
import { adminIds, approversFor, PushQueue, usersForWarehouse, type NotificationInput } from '../../services/notification.service.js';
import { DOC_PREFIX, nextNumber } from '../../services/numbering.service.js';
import type { AuthUser } from '../../types/express.js';
import { dec, qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { pageArgs } from '../../utils/pagination.js';
import { assertActiveWarehouse, loadProducts, postReceipt, toDate } from '../operations/operations.service.js';
import * as transfers from '../transfers/transfers.service.js';

/**
 * Заявка на обеспечение склада материалами (см. docs/PROCESSES.md мобильного проекта).
 *
 *  DRAFT ─submit─► PENDING_APPROVAL ─approve─────────► APPROVED ─order (админ)──► IN_PROGRESS ─receive─► PARTIALLY_RECEIVED ─► DONE
 *    ▲  (кладовщик)   │  (менеджер склада;               (передана в снабжение)     (заказано)       (по накладным кладовщиком)
 *    │                │   нет менеджера → админ)
 *    │                ├─fulfil-transfer──────────────────────────────────────► IN_PROGRESS ─ приёмка перемещения ─► DONE
 *    └──return────────┤  (вернуть на доработку)
 *                     └─reject ─► REJECTED            Менеджер/админ создают заявку → submit сразу в APPROVED.
 *
 * Новые позиции (itemName без productId) админ привязывает к карточке товара перед заказом.
 */

export interface RequestItemInput {
  productId?: number;
  itemName?: string;
  unit?: string;
  quantity: string;
  comment?: string;
}

export interface RequestInput {
  warehouseId: number;
  items: RequestItemInput[];
  reason: string;
  comment?: string;
}

const isApprover = (u: AuthUser) => u.role === 'MANAGER' || u.role === 'ADMIN';

/** Фильтр «требуют моего действия» по роли. */
export function inboxFilter(user: AuthUser): Prisma.RequestWhereInput {
  const mine = warehouseScope(user);
  switch (user.role) {
    case 'WAREHOUSEMAN':
      return {
        OR: [
          { createdById: user.id, status: 'DRAFT' },
          { warehouseId: mine, fulfillment: 'PURCHASE', status: { in: ['IN_PROGRESS', 'PARTIALLY_RECEIVED'] } },
        ],
      };
    case 'MANAGER':
      return { warehouseId: mine, status: 'PENDING_APPROVAL' };
    case 'ADMIN':
      return {
        OR: [
          { status: 'APPROVED' },
          // склад без менеджера — согласует администратор
          { status: 'PENDING_APPROVAL', warehouse: { users: { none: { user: { isActive: true, role: { name: 'MANAGER' } } } } } },
          { createdById: user.id, status: 'DRAFT' },
        ],
      };
  }
}

export async function list(
  user: AuthUser,
  q: { page: number; pageSize: number; status?: RequestStatus; warehouseId?: number; search?: string; inbox?: boolean },
) {
  if (q.warehouseId) assertWarehouseAccess(user, q.warehouseId);
  const where: Prisma.RequestWhereInput = {
    AND: [
      { status: q.status, warehouseId: q.warehouseId ?? warehouseScope(user) },
      // Чужие черновики не показываем — они ещё не отправлены.
      { NOT: { status: 'DRAFT', createdById: { not: user.id } } },
      q.inbox ? inboxFilter(user) : {},
      q.search
        ? { OR: [{ requestNumber: { contains: q.search } }, { reason: { contains: q.search } }, { supplier: { contains: q.search } }, { orderNumber: { contains: q.search } }] }
        : {},
    ],
  };
  const [items, total] = await Promise.all([
    prisma.request.findMany({ where, include: requestInclude, orderBy: { updatedAt: 'desc' }, ...pageArgs(q) }),
    prisma.request.count({ where }),
  ]);
  return { items: items.map(mapRequest), meta: { page: q.page, pageSize: q.pageSize, total } };
}

export async function byId(user: AuthUser, id: number) {
  const r = await prisma.request.findUnique({ where: { id }, include: requestInclude });
  if (!r) throw errors.notFound('Заявка');
  assertWarehouseAccess(user, r.warehouseId);
  if (r.status === 'DRAFT' && r.createdById !== user.id) throw errors.notFound('Заявка');
  return mapRequest(r);
}

async function lockRequest(tx: Tx, id: number, allowed: RequestStatus[]) {
  await tx.$queryRaw`SELECT id FROM requests WHERE id = ${id} FOR UPDATE`;
  const r = await tx.request.findUnique({ where: { id }, include: { warehouse: true, items: true } });
  if (!r) throw errors.notFound('Заявка');
  if (!allowed.includes(r.status)) throw errors.invalidState(`Действие недоступно: заявка ${r.requestNumber} в статусе «${r.status}»`);
  return r;
}

async function load(tx: Tx, id: number) {
  return mapRequest(await tx.request.findUniqueOrThrow({ where: { id }, include: requestInclude }));
}

/** Строки заявки: товар из справочника или новая позиция текстом. */
async function buildItems(tx: Tx, items: RequestItemInput[]) {
  const ids = items.filter((i) => i.productId).map((i) => i.productId!);
  if (new Set(ids).size !== ids.length) throw errors.badRequest('Товары в позициях не должны повторяться');
  const products = ids.length ? await loadProducts(tx, ids) : new Map();
  return items.map((i) => {
    if (i.productId) {
      return { productId: i.productId, itemName: null, unit: products.get(i.productId)!.unit as string, quantity: i.quantity, comment: i.comment || null };
    }
    if (!i.itemName || !i.unit) throw errors.badRequest('Для новой позиции укажите наименование и единицу измерения');
    return { productId: null, itemName: i.itemName, unit: i.unit, quantity: i.quantity, comment: i.comment || null };
  });
}

export async function create(tx: Tx, actor: AuthUser, input: RequestInput, ip?: string) {
  assertWarehouseAccess(actor, input.warehouseId);
  await assertActiveWarehouse(tx, input.warehouseId);
  const r = await tx.request.create({
    data: {
      requestNumber: await nextNumber(tx, DOC_PREFIX.REQUEST),
      warehouseId: input.warehouseId,
      createdById: actor.id,
      status: 'DRAFT',
      reason: input.reason,
      comment: input.comment || null,
      items: { create: await buildItems(tx, input.items) },
      history: { create: { status: 'DRAFT', userId: actor.id } },
    },
  });
  await audit(tx, { userId: actor.id, action: 'REQUEST_CREATED', entityType: 'REQUEST', entityId: r.id, newValues: input, ipAddress: ip });
  return load(tx, r.id);
}

/** Правка черновика (в т.ч. после возврата на доработку) — только автор. */
export async function update(actor: AuthUser, id: number, input: RequestInput, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRequest(tx, id, ['DRAFT']);
    if (r.createdById !== actor.id) throw errors.forbidden('Изменять черновик может только автор');
    assertWarehouseAccess(actor, input.warehouseId);
    await tx.requestItem.deleteMany({ where: { requestId: id } });
    await tx.request.update({
      where: { id },
      data: { warehouseId: input.warehouseId, reason: input.reason, comment: input.comment || null, items: { create: await buildItems(tx, input.items) } },
    });
    await audit(tx, { userId: actor.id, action: 'REQUEST_UPDATED', entityType: 'REQUEST', entityId: id, newValues: input, ipAddress: ip });
    return load(tx, id);
  });
}

type Locked = Awaited<ReturnType<typeof lockRequest>>;

/** Общая обёртка перехода статуса: блокировка, проверки, история, аудит, уведомления. */
async function transition(
  actor: AuthUser,
  id: number,
  from: RequestStatus[],
  fn: (tx: Tx, r: Locked, push: PushQueue) => Promise<{ to: RequestStatus; action: string; reason?: string; data?: Prisma.RequestUpdateInput }>,
  ip?: string,
) {
  const push = new PushQueue();
  const result = await prisma.$transaction(
    async (tx) => {
      const r = await lockRequest(tx, id, from);
      assertWarehouseAccess(actor, r.warehouseId);
      const t = await fn(tx, r, push);
      await tx.request.update({
        where: { id },
        data: { ...t.data, status: t.to, history: { create: { status: t.to, userId: actor.id, reason: t.reason ?? null } } },
      });
      await audit(tx, { userId: actor.id, action: t.action, entityType: 'REQUEST', entityId: id, oldValues: { status: r.status }, newValues: { status: t.to, reason: t.reason }, ipAddress: ip });
      return load(tx, id);
    },
    { timeout: 20_000 },
  );
  push.flush();
  return result;
}

const note = (r: Locked, title: string, message: string, type: string): NotificationInput => ({
  title,
  message: `${r.requestNumber}, склад «${r.warehouse.name}»: ${message}`,
  type,
  entityType: 'REQUEST',
  entityId: r.id,
});

const others = (ids: number[], actor: AuthUser) => ids.filter((u) => u !== actor.id);

/** Отправка автором: кладовщик → на согласование менеджеру; менеджер/админ → сразу в снабжение. */
export function submit(actor: AuthUser, id: number, ip?: string) {
  return transition(actor, id, ['DRAFT'], async (tx, r, push) => {
    if (r.createdById !== actor.id) throw errors.forbidden('Отправить может только автор заявки');
    if (!r.items.length) throw errors.badRequest('В заявке нет позиций');
    if (isApprover(actor)) {
      await push.notify(tx, await adminIds(tx, actor.id), note(r, 'Новая заявка в снабжение', r.reason, 'REQUEST_TO_PROCURE'));
      return { to: 'APPROVED', action: 'REQUEST_SUBMITTED_TO_PROCUREMENT', data: { approvedBy: { connect: { id: actor.id } }, fulfillment: 'PURCHASE' } };
    }
    await push.notify(tx, await approversFor(tx, r.warehouseId, actor.id), note(r, 'Заявка на согласование', r.reason, 'REQUEST_PENDING_APPROVAL'));
    return { to: 'PENDING_APPROVAL', action: 'REQUEST_SUBMITTED' };
  }, ip);
}

/** Согласование менеджером: закупка — передача в снабжение. */
export function approve(actor: AuthUser, id: number, ip?: string) {
  return transition(actor, id, ['PENDING_APPROVAL'], async (tx, r, push) => {
    if (!isApprover(actor)) throw errors.forbidden();
    if (r.createdById === actor.id && actor.role !== 'ADMIN') throw errors.forbidden('Нельзя согласовать собственную заявку');
    await push.notify(tx, await adminIds(tx, actor.id), note(r, 'Новая заявка в снабжение', 'согласована, требуется закупка', 'REQUEST_TO_PROCURE'));
    await push.notify(tx, others([r.createdById], actor), note(r, 'Заявка согласована', 'передана в снабжение', 'REQUEST_APPROVED'));
    return { to: 'APPROVED', action: 'REQUEST_APPROVED', data: { approvedBy: { connect: { id: actor.id } }, fulfillment: 'PURCHASE' } };
  }, ip);
}

/** Обеспечение перемещением с другого склада: создаётся одобренное перемещение с резервом. */
export function fulfilByTransfer(actor: AuthUser, id: number, sourceWarehouseId: number, ip?: string) {
  return transition(actor, id, ['PENDING_APPROVAL', 'APPROVED'], async (tx, r, push) => {
    if (!isApprover(actor)) throw errors.forbidden();
    if (r.items.some((i) => !i.productId)) {
      throw errors.badRequest('В заявке есть новые позиции, которых нет на складах. Такие позиции можно только закупить.');
    }
    if (!hasWarehouseAccess(actor, sourceWarehouseId)) throw errors.forbidden('Нет доступа к складу-отправителю');
    const t = await transfers.create(
      tx,
      actor,
      {
        sourceWarehouseId,
        destinationWarehouseId: r.warehouseId,
        items: r.items.map((i) => ({ productId: i.productId!, quantity: i.quantity.toString() })),
        comment: `По заявке ${r.requestNumber}`,
      },
      ip,
      r.id,
    );
    await transfers.approveTx(tx, actor, t.id, push, ['DRAFT'], ip);
    await push.notify(tx, others([r.createdById], actor), note(r, 'Заявка согласована', `будет обеспечена перемещением ${t.transferNumber}`, 'REQUEST_APPROVED'));
    return {
      to: 'IN_PROGRESS',
      action: 'REQUEST_FULFIL_BY_TRANSFER',
      reason: `Перемещение ${t.transferNumber}`,
      data: { approvedBy: { connect: { id: actor.id } }, fulfillment: 'TRANSFER' },
    };
  }, ip);
}

export function returnForRework(actor: AuthUser, id: number, reason: string, ip?: string) {
  return transition(actor, id, ['PENDING_APPROVAL', 'APPROVED'], async (tx, r, push) => {
    if (!isApprover(actor)) throw errors.forbidden();
    await push.notify(tx, others([r.createdById], actor), note(r, 'Заявка возвращена на доработку', reason, 'REQUEST_RETURNED'));
    return { to: 'DRAFT', action: 'REQUEST_RETURNED', reason, data: { fulfillment: null } };
  }, ip);
}

export function reject(actor: AuthUser, id: number, reason: string, ip?: string) {
  return transition(actor, id, ['PENDING_APPROVAL', 'APPROVED'], async (tx, r, push) => {
    if (!isApprover(actor)) throw errors.forbidden();
    if (r.status === 'APPROVED' && actor.role !== 'ADMIN') throw errors.forbidden('Заявку в снабжении может отклонить только администратор');
    await push.notify(tx, others([r.createdById], actor), note(r, 'Заявка отклонена', reason, 'REQUEST_REJECTED'));
    return { to: 'REJECTED', action: 'REQUEST_REJECTED', reason };
  }, ip);
}

export function cancel(actor: AuthUser, id: number, ip?: string) {
  return transition(actor, id, ['DRAFT', 'PENDING_APPROVAL'], async (_tx, r) => {
    if (r.createdById !== actor.id) throw errors.forbidden('Отменить может только автор заявки');
    return { to: 'CANCELLED', action: 'REQUEST_CANCELLED' };
  }, ip);
}

/** Снабжение: привязка позиции заявки к карточке товара (существующей или только что созданной). */
export async function linkItem(actor: AuthUser, id: number, itemId: number, productId: number, ip?: string) {
  return prisma.$transaction(async (tx) => {
    const r = await lockRequest(tx, id, ['PENDING_APPROVAL', 'APPROVED']);
    assertWarehouseAccess(actor, r.warehouseId);
    const item = r.items.find((i) => i.id === itemId);
    if (!item) throw errors.notFound('Позиция заявки');
    if (r.items.some((i) => i.id !== itemId && i.productId === productId)) throw errors.conflict('Этот товар уже есть в другой позиции заявки');
    const product = (await loadProducts(tx, [productId])).get(productId)!;
    await tx.requestItem.update({ where: { id: itemId }, data: { productId, unit: product.unit } });
    await audit(tx, { userId: actor.id, action: 'REQUEST_ITEM_LINKED', entityType: 'REQUEST', entityId: id, oldValues: { itemName: item.itemName, productId: item.productId }, newValues: { itemId, productId }, ipAddress: ip });
    return load(tx, id);
  });
}

/** Снабжение оформило заказ у поставщика — склад ждёт поставку. */
export function order(actor: AuthUser, id: number, input: { supplier: string; orderNumber?: string; expectedDate?: string; comment?: string }, ip?: string) {
  return transition(actor, id, ['APPROVED'], async (tx, r, push) => {
    const unlinked = r.items.filter((i) => !i.productId);
    if (unlinked.length) {
      throw errors.badRequest(`Привяжите к карточкам товаров новые позиции: ${unlinked.map((i) => i.itemName).join(', ')}`);
    }
    const expected = input.expectedDate ? ` Ожидается ${input.expectedDate.split('-').reverse().join('.')}.` : '';
    const receivers = await usersForWarehouse(tx, [r.warehouseId], ['WAREHOUSEMAN'], actor.id);
    await push.notify(tx, others([...receivers, r.createdById], actor), note(r, 'Ожидается поставка', `заказано у «${input.supplier}».${expected}`, 'REQUEST_ORDERED'));
    return {
      to: 'IN_PROGRESS',
      action: 'REQUEST_ORDERED',
      reason: `Заказ${input.orderNumber ? ` № ${input.orderNumber}` : ''} у «${input.supplier}»${input.comment ? `. ${input.comment}` : ''}`,
      data: {
        fulfillment: 'PURCHASE',
        supplier: input.supplier,
        orderNumber: input.orderNumber || null,
        expectedDate: input.expectedDate ? toDate(input.expectedDate) : null,
        orderedAt: new Date(),
        orderedBy: { connect: { id: actor.id } },
      },
    };
  }, ip);
}

/**
 * Поступление по накладной на заказанную заявку (кладовщик склада или админ).
 * Каждая накладная — отдельная операция прихода, связанная с заявкой.
 * Выполняется внутри идемпотентной транзакции (runIdempotent).
 */
export async function receive(
  tx: Tx,
  actor: AuthUser,
  id: number,
  input: { documentNumber: string; documentDate?: string; supplier?: string; comment?: string; items: { itemId: number; quantity: string }[] },
  ip?: string,
) {
  const push = new PushQueue();
  const r = await lockRequest(tx, id, ['IN_PROGRESS', 'PARTIALLY_RECEIVED']);
  if (r.fulfillment !== 'PURCHASE') throw errors.badRequest('Заявка обеспечивается перемещением — примите перемещение');
  if (actor.role === 'MANAGER') throw errors.forbidden('Поступление оформляет кладовщик склада');
  assertWarehouseAccess(actor, r.warehouseId);

  const byItem = new Map(r.items.map((i) => [i.id, i]));
  const lines: { productId: number; quantity: string; itemId: number }[] = [];
  for (const line of input.items) {
    const item = byItem.get(line.itemId);
    if (!item) throw errors.badRequest('Позиция не относится к этой заявке');
    const q = dec(line.quantity);
    if (q.isZero()) continue;
    const remaining = item.quantity.minus(item.receivedQuantity);
    if (q.greaterThan(remaining)) {
      throw errors.badRequest(`По позиции «${item.itemName ?? item.productId}» осталось получить ${qty(remaining)} ${item.unit}. Излишки оформите отдельным приходом.`);
    }
    lines.push({ productId: item.productId!, quantity: q.toString(), itemId: item.id });
  }
  if (!lines.length) throw errors.badRequest('Укажите полученное количество хотя бы по одной позиции');

  const operation = await postReceipt(
    tx,
    actor,
    {
      warehouseId: r.warehouseId,
      items: lines.map(({ productId, quantity }) => ({ productId, quantity })),
      documentNumber: input.documentNumber,
      documentDate: input.documentDate,
      supplier: input.supplier || r.supplier || 'Не указан',
      comment: input.comment,
      requestId: r.id,
    },
    ip,
  );

  for (const l of lines) await tx.requestItem.update({ where: { id: l.itemId }, data: { receivedQuantity: { increment: l.quantity } } });
  const items = await tx.requestItem.findMany({ where: { requestId: id } });
  const complete = items.every((i) => i.receivedQuantity.greaterThanOrEqualTo(i.quantity));
  const to: RequestStatus = complete ? 'DONE' : 'PARTIALLY_RECEIVED';

  await tx.request.update({
    where: { id },
    data: { status: to, history: { create: { status: to, userId: actor.id, reason: `Накладная № ${input.documentNumber} (${operation.operationNumber})` } } },
  });
  await audit(tx, { userId: actor.id, action: complete ? 'REQUEST_RECEIVED_FULL' : 'REQUEST_RECEIVED_PARTIAL', entityType: 'REQUEST', entityId: id, newValues: { operation: operation.operationNumber, lines }, ipAddress: ip });
  const recipients = [r.createdById, ...(await approversFor(tx, r.warehouseId)), ...(r.orderedById ? [r.orderedById] : [])];
  await push.notify(
    tx,
    others(recipients, actor),
    note(r, complete ? 'Заявка выполнена' : 'Поставка получена частично', `принято по накладной № ${input.documentNumber}`, complete ? 'REQUEST_DONE' : 'REQUEST_PARTIALLY_RECEIVED'),
  );
  return { request: await load(tx, id), push };
}

/** Досрочное закрытие (недопоставка, отказ поставщика) — менеджер или админ, с причиной. */
export function close(actor: AuthUser, id: number, reason: string, ip?: string) {
  return transition(actor, id, ['IN_PROGRESS', 'PARTIALLY_RECEIVED'], async (tx, r, push) => {
    if (!isApprover(actor)) throw errors.forbidden();
    if (r.fulfillment === 'TRANSFER') throw errors.badRequest('Заявка закроется при приёмке перемещения либо вернётся при его отмене');
    await push.notify(tx, others([r.createdById], actor), note(r, 'Заявка закрыта', reason, 'REQUEST_CLOSED'));
    return { to: 'DONE', action: 'REQUEST_CLOSED', reason, data: { closeReason: reason } };
  }, ip);
}
