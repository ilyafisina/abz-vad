import { prisma } from '../../config/database.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess } from '../../middleware/warehouse-access.middleware.js';
import { mapProduct, productInclude } from '../../services/mappers.js';
import type { AuthUser } from '../../types/express.js';
import { qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { periodFilter } from '../../utils/pagination.js';
import { EXPENSE_KIND_LABEL } from '../operations/operations.service.js';

/**
 * Карточка движения товара (аналог карточки складского учёта М-17):
 * начальный остаток на начало периода, все проведённые движения за период
 * с нарастающим остатком, итоги прихода/расхода и остаток на конец.
 *
 * Знак количества: приход, приёмка перемещения — «+»; выдача, списание,
 * отгрузка перемещения — «−»; корректировка и инвентаризация — как записано (дельта).
 * Учитываются только проведённые документы (status = COMPLETED);
 * списания на согласовании отражены только в резерве.
 */

const OP_LABEL: Record<string, string> = {
  RECEIPT: 'Приход',
  EXPENSE: 'Расход',
  ADJUSTMENT: 'Корректировка',
  INVENTORY: 'Инвентаризация',
  TRANSFER: 'Перемещение',
};

const MAX_ROWS = 2000;

export interface MovementParams {
  warehouseId?: number;
  dateFrom?: string;
  dateTo?: string;
}

export async function productMovements(user: AuthUser, productId: number, p: MovementParams) {
  if (p.warehouseId) assertWarehouseAccess(user, p.warehouseId);
  const product = await prisma.product.findUnique({ where: { id: productId }, include: productInclude });
  if (!product) throw errors.notFound('Товар');

  const scope = p.warehouseId ? [p.warehouseId] : user.warehouseIds; // null — все склады
  const whIn = scope === null ? undefined : { in: scope };
  const period = periodFilter(p.dateFrom, p.dateTo);

  const items = await prisma.stockOperationItem.findMany({
    where: { productId, operation: { status: 'COMPLETED', warehouseId: whIn } },
    include: {
      operation: {
        include: {
          warehouse: { select: { id: true, name: true } },
          user: { select: { id: true, fullName: true } },
          transfer: { select: { id: true, transferNumber: true, sourceWarehouse: { select: { name: true } }, destinationWarehouse: { select: { name: true } } } },
          request: { select: { id: true, requestNumber: true } },
        },
      },
    },
  });

  const dated = items
    .map((i) => {
      const op = i.operation;
      const signed = op.operationType === 'EXPENSE' ? i.quantity.negated() : i.quantity;
      return { i, op, signed, date: op.completedAt ?? op.createdAt };
    })
    .sort((a, b) => a.date.getTime() - b.date.getTime() || a.op.id - b.op.id);

  const inPeriod = (d: Date) => (!period?.gte || d >= period.gte) && (!period?.lt || d < period.lt);
  let opening = new Prisma.Decimal(0);
  for (const m of dated) if (period?.gte && m.date < period.gte) opening = opening.plus(m.signed);

  let balance = opening;
  let totalIn = new Prisma.Decimal(0);
  let totalOut = new Prisma.Decimal(0);
  const rows = [];
  for (const m of dated.filter((x) => inPeriod(x.date))) {
    balance = balance.plus(m.signed);
    if (m.signed.greaterThan(0)) totalIn = totalIn.plus(m.signed);
    else totalOut = totalOut.plus(m.signed.abs());
    const op = m.op;
    const counterparty =
      op.supplier ??
      op.recipient ??
      (op.transfer
        ? m.signed.greaterThan(0)
          ? `от: ${op.transfer.sourceWarehouse.name}`
          : `в: ${op.transfer.destinationWarehouse.name}`
        : null);
    rows.push({
      id: m.i.id,
      operationId: op.id,
      operationNumber: op.operationNumber,
      operationType: op.operationType,
      expenseKind: op.expenseKind,
      label: op.expenseKind ? EXPENSE_KIND_LABEL[op.expenseKind] : OP_LABEL[op.operationType],
      date: m.date,
      warehouse: op.warehouse,
      quantity: qty(m.signed)!,
      balance: qty(balance)!,
      counterparty,
      documentNumber: op.documentNumber,
      documentDate: op.documentDate,
      basis: op.basis,
      user: op.user,
      request: op.request,
      transfer: op.transfer ? { id: op.transfer.id, transferNumber: op.transfer.transferNumber } : null,
    });
  }
  // Показываем последние движения, если за период их очень много (итоги — по всем).
  const truncated = rows.length > MAX_ROWS;

  const stocks = await prisma.warehouseStock.findMany({
    where: { productId, warehouseId: whIn },
    include: { warehouse: { select: { id: true, name: true } } },
    orderBy: { warehouseId: 'asc' },
  });
  const current = stocks.reduce((s, x) => s.plus(x.quantity), new Prisma.Decimal(0));
  const reserved = stocks.reduce((s, x) => s.plus(x.reservedQuantity), new Prisma.Decimal(0));

  // Ожидаемые поступления: заказанные заявки и перемещения в пути.
  const [requestItems, transferItems] = await Promise.all([
    prisma.requestItem.findMany({
      where: {
        productId,
        request: { warehouseId: whIn, fulfillment: 'PURCHASE', status: { in: ['IN_PROGRESS', 'PARTIALLY_RECEIVED'] } },
      },
      include: { request: { select: { id: true, requestNumber: true, supplier: true, expectedDate: true, warehouse: { select: { name: true } } } } },
    }),
    prisma.transferItem.findMany({
      where: { productId, transfer: { destinationWarehouseId: whIn, status: { in: ['APPROVED', 'IN_TRANSIT', 'RECEIVING'] } } },
      include: { transfer: { select: { id: true, transferNumber: true, status: true, sourceWarehouse: { select: { name: true } }, destinationWarehouse: { select: { name: true } } } } },
    }),
  ]);
  const expected = [
    ...requestItems
      .filter((ri) => ri.quantity.greaterThan(ri.receivedQuantity))
      .map((ri) => ({
        kind: 'REQUEST' as const,
        id: ri.request.id,
        number: ri.request.requestNumber,
        quantity: qty(ri.quantity.minus(ri.receivedQuantity))!,
        warehouse: ri.request.warehouse.name,
        source: ri.request.supplier,
        expectedDate: ri.request.expectedDate,
      })),
    ...transferItems.map((ti) => ({
      kind: 'TRANSFER' as const,
      id: ti.transfer.id,
      number: ti.transfer.transferNumber,
      quantity: qty(ti.quantity)!,
      warehouse: ti.transfer.destinationWarehouse.name,
      source: ti.transfer.sourceWarehouse.name,
      expectedDate: null,
    })),
  ];

  return {
    product: mapProduct(product),
    period: { dateFrom: p.dateFrom ?? null, dateTo: p.dateTo ?? null },
    warehouseId: p.warehouseId ?? null,
    openingBalance: qty(opening)!,
    totalIn: qty(totalIn)!,
    totalOut: qty(totalOut)!,
    closingBalance: qty(balance)!,
    currentQuantity: qty(current)!,
    reservedQuantity: qty(reserved)!,
    stocks: stocks.map((s) => ({
      warehouse: s.warehouse,
      quantity: qty(s.quantity)!,
      reservedQuantity: qty(s.reservedQuantity)!,
      availableQuantity: qty(s.quantity.minus(s.reservedQuantity))!,
    })),
    expected,
    truncated,
    rows: truncated ? rows.slice(-MAX_ROWS) : rows,
  };
}
