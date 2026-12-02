import { randomBytes } from 'node:crypto';

import ExcelJS from 'exceljs';

import { prisma } from '../../config/database.js';
import { Prisma } from '../../../generated/prisma/client.js';
import { assertWarehouseAccess } from '../../middleware/warehouse-access.middleware.js';
import type { AuthUser } from '../../types/express.js';
import { qty } from '../../utils/decimal.js';
import { errors } from '../../utils/http.js';
import { periodFilter } from '../../utils/pagination.js';
import { EXPENSE_KIND_LABEL } from '../operations/operations.service.js';
import { inboxFilter } from '../requests/requests.service.js';

export type ReportKind = 'stocks' | 'operations' | 'transfers' | 'requests' | 'inventory';

export interface ReportParams {
  dateFrom?: string;
  dateTo?: string;
  warehouseId?: number;
  categoryId?: number;
}

export interface ReportResult {
  title: string;
  columns: { key: string; title: string }[];
  rows: Record<string, string | number | null>[];
}

const MAX_ROWS = 5000;

const OP_LABEL: Record<string, string> = { RECEIPT: 'Приход', EXPENSE: 'Расход', ADJUSTMENT: 'Корректировка', INVENTORY: 'Инвентаризация', TRANSFER: 'Перемещение' };
const TRANSFER_LABEL: Record<string, string> = { DRAFT: 'Черновик', PENDING_APPROVAL: 'На согласовании', APPROVED: 'Одобрено', IN_TRANSIT: 'В пути', RECEIVING: 'На приёмке', COMPLETED: 'Завершено', CANCELLED: 'Отменено' };
const REQUEST_LABEL: Record<string, string> = {
  DRAFT: 'Черновик',
  PENDING_APPROVAL: 'На согласовании',
  APPROVED: 'В снабжении',
  IN_PROGRESS: 'В исполнении',
  PARTIALLY_RECEIVED: 'Частично получена',
  DONE: 'Выполнена',
  REJECTED: 'Отклонена',
  CANCELLED: 'Отменена',
};
const REQUEST_TYPE: Record<string, string> = { PURCHASE: 'Закупка', TRANSFER: 'Перемещение' };

const fmtDate = (d: Date | null | undefined) => (d ? d.toISOString().replace('T', ' ').slice(0, 16) : null);

/** Склады, по которым строится отчёт, с учётом прав пользователя. */
function warehouseFilter(user: AuthUser, warehouseId?: number) {
  if (warehouseId) {
    assertWarehouseAccess(user, warehouseId);
    return [warehouseId];
  }
  return user.warehouseIds; // null — все
}

export async function build(user: AuthUser, kind: ReportKind, p: ReportParams): Promise<ReportResult> {
  const whs = warehouseFilter(user, p.warehouseId);
  const whIn = whs === null ? undefined : { in: whs };
  const period = periodFilter(p.dateFrom, p.dateTo);

  switch (kind) {
    case 'stocks': {
      const rows = await prisma.warehouseStock.findMany({
        where: { warehouseId: whIn, product: { categoryId: p.categoryId } },
        include: { product: { include: { category: true } }, warehouse: true },
        orderBy: [{ warehouseId: 'asc' }, { product: { name: 'asc' } }],
        take: MAX_ROWS,
      });
      return {
        title: 'Остатки товаров',
        columns: [
          { key: 'warehouse', title: 'Склад' },
          { key: 'code', title: 'Код АБПХ' },
          { key: 'product', title: 'Наименование' },
          { key: 'category', title: 'Категория' },
          { key: 'unit', title: 'Ед.' },
          { key: 'quantity', title: 'Остаток' },
          { key: 'reserved', title: 'Резерв' },
          { key: 'available', title: 'Доступно' },
          { key: 'minStock', title: 'Минимум' },
        ],
        rows: rows.map((s) => ({
          warehouse: s.warehouse.name,
          code: s.product.abkhCode,
          product: s.product.name,
          category: s.product.category.name,
          unit: s.product.unit,
          quantity: qty(s.quantity),
          reserved: qty(s.reservedQuantity),
          available: qty(s.quantity.minus(s.reservedQuantity)),
          minStock: qty(s.product.minStock),
        })),
      };
    }

    case 'operations': {
      const items = await prisma.stockOperationItem.findMany({
        where: {
          product: { categoryId: p.categoryId },
          operation: { warehouseId: whIn, createdAt: period, status: 'COMPLETED' },
        },
        include: { product: true, operation: { include: { warehouse: true, user: { select: { fullName: true } } } } },
        orderBy: { operation: { createdAt: 'desc' } },
        take: MAX_ROWS,
      });
      return {
        title: 'Движение товаров',
        columns: [
          { key: 'date', title: 'Дата' },
          { key: 'number', title: 'Номер' },
          { key: 'type', title: 'Тип' },
          { key: 'warehouse', title: 'Склад' },
          { key: 'code', title: 'Код АБПХ' },
          { key: 'product', title: 'Товар' },
          { key: 'quantity', title: 'Количество' },
          { key: 'unit', title: 'Ед.' },
          { key: 'counterparty', title: 'Поставщик / получатель' },
          { key: 'user', title: 'Сотрудник' },
          { key: 'basis', title: 'Основание' },
        ],
        rows: items.map((i) => ({
          date: fmtDate(i.operation.createdAt),
          number: i.operation.operationNumber,
          type: i.operation.expenseKind ? EXPENSE_KIND_LABEL[i.operation.expenseKind] : OP_LABEL[i.operation.operationType],
          counterparty: i.operation.supplier ?? i.operation.recipient,
          warehouse: i.operation.warehouse.name,
          code: i.product.abkhCode,
          product: i.product.name,
          quantity: qty(i.quantity),
          unit: i.unit,
          user: i.operation.user.fullName,
          basis: i.operation.basis,
        })),
      };
    }

    case 'transfers': {
      const where: Prisma.TransferWhereInput = {
        createdAt: period,
        ...(whs === null ? {} : { OR: [{ sourceWarehouseId: { in: whs } }, { destinationWarehouseId: { in: whs } }] }),
      };
      const rows = await prisma.transfer.findMany({
        where,
        include: { sourceWarehouse: true, destinationWarehouse: true, createdBy: { select: { fullName: true } }, items: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_ROWS,
      });
      return {
        title: 'Перемещения между складами',
        columns: [
          { key: 'number', title: 'Номер' },
          { key: 'date', title: 'Создано' },
          { key: 'from', title: 'Отправитель' },
          { key: 'to', title: 'Получатель' },
          { key: 'status', title: 'Статус' },
          { key: 'positions', title: 'Позиций' },
          { key: 'discrepancies', title: 'Расхождений' },
          { key: 'author', title: 'Автор' },
          { key: 'completed', title: 'Завершено' },
        ],
        rows: rows.map((t) => ({
          number: t.transferNumber,
          date: fmtDate(t.createdAt),
          from: t.sourceWarehouse.name,
          to: t.destinationWarehouse.name,
          status: TRANSFER_LABEL[t.status],
          positions: t.items.length,
          discrepancies: t.items.filter((i) => i.receivedQuantity !== null && !i.receivedQuantity.equals(i.quantity)).length,
          author: t.createdBy.fullName,
          completed: fmtDate(t.completedAt),
        })),
      };
    }

    case 'requests': {
      const rows = await prisma.request.findMany({
        where: { warehouseId: whIn, createdAt: period, NOT: { status: 'DRAFT' } },
        include: { warehouse: true, createdBy: { select: { fullName: true } }, approvedBy: { select: { fullName: true } }, items: true },
        orderBy: { createdAt: 'desc' },
        take: MAX_ROWS,
      });
      return {
        title: 'Заявки и их статусы',
        columns: [
          { key: 'number', title: 'Номер' },
          { key: 'date', title: 'Дата' },
          { key: 'type', title: 'Обеспечение' },
          { key: 'warehouse', title: 'Склад' },
          { key: 'status', title: 'Статус' },
          { key: 'positions', title: 'Позиций' },
          { key: 'received', title: 'Получено позиций' },
          { key: 'supplier', title: 'Поставщик' },
          { key: 'author', title: 'Автор' },
          { key: 'approvedBy', title: 'Согласовал' },
        ],
        rows: rows.map((r) => ({
          number: r.requestNumber,
          date: fmtDate(r.createdAt),
          type: r.fulfillment ? REQUEST_TYPE[r.fulfillment] : null,
          warehouse: r.warehouse.name,
          status: REQUEST_LABEL[r.status],
          positions: r.items.length,
          received: r.items.filter((i) => i.receivedQuantity.greaterThanOrEqualTo(i.quantity)).length,
          supplier: r.supplier,
          author: r.createdBy.fullName,
          approvedBy: r.approvedBy?.fullName ?? null,
        })),
      };
    }

    case 'inventory': {
      const items = await prisma.inventoryCheckItem.findMany({
        where: {
          product: { categoryId: p.categoryId },
          inventoryCheck: { warehouseId: whIn, createdAt: period, status: 'COMPLETED' },
        },
        include: { product: true, inventoryCheck: { include: { warehouse: true } } },
        orderBy: { inventoryCheck: { completedAt: 'desc' } },
        take: MAX_ROWS,
      });
      return {
        title: 'Результаты инвентаризации',
        columns: [
          { key: 'check', title: 'Инвентаризация' },
          { key: 'date', title: 'Дата' },
          { key: 'warehouse', title: 'Склад' },
          { key: 'code', title: 'Код АБПХ' },
          { key: 'product', title: 'Товар' },
          { key: 'system', title: 'Учёт' },
          { key: 'actual', title: 'Факт' },
          { key: 'difference', title: 'Расхождение' },
        ],
        rows: items.map((i) => ({
          check: `#${i.inventoryCheckId}`,
          date: fmtDate(i.inventoryCheck.completedAt),
          warehouse: i.inventoryCheck.warehouse.name,
          code: i.product.abkhCode,
          product: i.product.name,
          system: qty(i.systemQuantity),
          actual: qty(i.actualQuantity),
          difference: qty(i.difference),
        })),
      };
    }
  }
}

// ───── Экспорт ─────
// Файл формируется сразу и отдаётся по одноразовой ссылке со случайным
// идентификатором (живёт 10 минут). JWT в URL не передаётся (ТЗ, п. 13).

interface StoredFile {
  name: string;
  mime: string;
  data: Buffer;
  expiresAt: number;
}
const files = new Map<string, StoredFile>();
const FILE_TTL = 10 * 60 * 1000;

function cleanup() {
  const now = Date.now();
  for (const [id, f] of files) if (f.expiresAt < now) files.delete(id);
}

function toCsv(r: ReportResult): Buffer {
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Защита от CSV-инъекций формул в Excel.
    const safe = /^[=+\-@]/.test(s) && Number.isNaN(Number(s)) ? `'${s}` : s;
    return /[";\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const lines = [r.columns.map((c) => esc(c.title)).join(';'), ...r.rows.map((row) => r.columns.map((c) => esc(row[c.key])).join(';'))];
  // BOM — чтобы Excel корректно открыл кириллицу.
  return Buffer.from(`﻿${lines.join('\r\n')}`, 'utf8');
}

async function toXlsx(r: ReportResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'АБЗ-ВАД';
  const ws = wb.addWorksheet(r.title.slice(0, 31));
  ws.columns = r.columns.map((c) => ({ header: c.title, key: c.key, width: Math.max(12, c.title.length + 4) }));
  ws.getRow(1).font = { bold: true };
  for (const row of r.rows) {
    const values: Record<string, string | number | null> = {};
    for (const c of r.columns) {
      const v = row[c.key];
      values[c.key] = typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    }
    ws.addRow(values);
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function exportReport(user: AuthUser, kind: ReportKind, p: ReportParams, format: 'csv' | 'xlsx' | 'pdf') {
  if (format === 'pdf') throw errors.badRequest('Экспорт в PDF будет добавлен в следующей версии. Используйте CSV или Excel.');
  cleanup();
  const report = await build(user, kind, p);
  const id = randomBytes(24).toString('base64url');
  const stamp = new Date().toISOString().slice(0, 10);
  files.set(id, {
    name: `abz-vad-${kind}-${stamp}.${format}`,
    mime: format === 'csv' ? 'text/csv; charset=utf-8' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    data: format === 'csv' ? toCsv(report) : await toXlsx(report),
    expiresAt: Date.now() + FILE_TTL,
  });
  return id;
}

export function takeFile(id: string) {
  cleanup();
  const f = files.get(id);
  if (!f) throw errors.notFound('Файл отчёта');
  files.delete(id);
  return f;
}

// ───── Сводка для главного экрана ─────

export async function dashboard(user: AuthUser) {
  const whs = user.warehouseIds;
  const whIn = whs === null ? undefined : { in: whs };
  const startOfDay = new Date();
  startOfDay.setUTCHours(0, 0, 0, 0);

  const scopeSql =
    whs === null ? Prisma.empty : whs.length ? Prisma.sql`AND s.warehouse_id IN (${Prisma.join(whs)})` : Prisma.sql`AND 1 = 0`;
  const lowStockRows = await prisma.$queryRaw<{ cnt: bigint }[]>`
    SELECT COUNT(*) AS cnt FROM warehouse_stocks s JOIN products p ON p.id = s.product_id
     WHERE p.is_active = 1 AND p.min_stock IS NOT NULL AND (s.quantity - s.reserved_quantity) <= p.min_stock
     ${scopeSql}`;

  const transferScope: Prisma.TransferWhereInput = whs === null ? {} : { OR: [{ sourceWarehouseId: { in: whs } }, { destinationWarehouseId: { in: whs } }] };
  const awaitingDelivery: Prisma.RequestWhereInput = { warehouseId: whIn, fulfillment: 'PURCHASE', status: { in: ['IN_PROGRESS', 'PARTIALLY_RECEIVED'] } };

  // «Входящие» — что ждёт действия именно этого пользователя (см. docs/PROCESSES.md).
  const [productsCount, activeTransfers, operationsToday, unreadNotifications, requestsInbox, transfersToAct, writeOffsToApprove, awaitingCount] =
    await Promise.all([
      whs === null
        ? prisma.product.count({ where: { isActive: true } })
        : prisma.warehouseStock.count({ where: { warehouseId: whIn, quantity: { gt: 0 } } }),
      prisma.transfer.count({ where: { ...transferScope, status: { in: ['APPROVED', 'IN_TRANSIT', 'RECEIVING'] } } }),
      prisma.stockOperation.count({ where: { warehouseId: whIn, createdAt: { gte: startOfDay } } }),
      prisma.notification.count({ where: { userId: user.id, isRead: false } }),
      prisma.request.count({ where: { AND: [{ warehouseId: whIn }, inboxFilter(user)] } }),
      user.role === 'WAREHOUSEMAN'
        ? prisma.transfer.count({
            where: {
              OR: [
                { status: 'APPROVED', sourceWarehouseId: whIn },
                { status: { in: ['IN_TRANSIT', 'RECEIVING'] }, destinationWarehouseId: whIn },
              ],
            },
          })
        : prisma.transfer.count({ where: { ...transferScope, status: 'PENDING_APPROVAL' } }),
      user.role === 'WAREHOUSEMAN'
        ? Promise.resolve(0)
        : prisma.stockOperation.count({ where: { warehouseId: whIn, status: 'PENDING_APPROVAL', expenseKind: 'WRITE_OFF' } }),
      prisma.request.count({ where: awaitingDelivery }),
    ]);

  const result: Record<string, number> = {
    productsCount,
    activeTransfers,
    operationsToday,
    lowStockCount: Number(lowStockRows[0]?.cnt ?? 0),
    unreadNotifications,
    /** Заявки, ждущие действия пользователя (кладовщик: черновики и поставки к приёмке; менеджер: на согласование; админ: к закупке). */
    requestsInbox,
    /** Кладовщик: перемещения к отправке/приёмке; менеджер/админ: на согласовании. */
    transfersToAct,
    writeOffsToApprove,
    /** Заказано у поставщиков и ждёт поставки. */
    awaitingDelivery: awaitingCount,
  };
  if (user.role === 'ADMIN') {
    const [usersCount, sitesCount, warehousesCount] = await Promise.all([
      prisma.user.count({ where: { isActive: true } }),
      prisma.site.count({ where: { isActive: true } }),
      prisma.warehouse.count({ where: { isActive: true } }),
    ]);
    Object.assign(result, { usersCount, sitesCount, warehousesCount });
  }
  return result;
}
