/**
 * Преобразование записей Prisma в формат API, ожидаемый мобильным клиентом
 * (src/types в abz-vad-mobile). DECIMAL → строка, служебные поля скрыты.
 */
import { qty } from '../utils/decimal.js';
import type { Prisma } from '../../generated/prisma/client.js';

export const siteSelect = { id: true, name: true, address: true, description: true, isActive: true } as const;

export const warehouseInclude = { site: { select: siteSelect } } as const;

export const productInclude = { category: true } as const;

export const userBrief = { select: { id: true, fullName: true } } as const;

type ProductRow = Prisma.ProductGetPayload<{ include: { category: true } }>;

export function mapProduct(p: ProductRow) {
  return {
    id: p.id,
    name: p.name,
    categoryId: p.categoryId,
    category: p.category ? { id: p.category.id, name: p.category.name, description: p.category.description } : undefined,
    abkhCode: p.abkhCode,
    barcode: p.barcode,
    unit: p.unit,
    description: p.description,
    minStock: qty(p.minStock),
    isActive: p.isActive,
  };
}

export const stockInclude = {
  product: { include: productInclude },
  warehouse: { include: warehouseInclude },
} as const;

type StockRow = Prisma.WarehouseStockGetPayload<{ include: typeof stockInclude }>;

export function mapStock(s: StockRow) {
  return {
    id: s.id,
    warehouseId: s.warehouseId,
    warehouse: s.warehouse,
    productId: s.productId,
    product: mapProduct(s.product),
    quantity: qty(s.quantity)!,
    reservedQuantity: qty(s.reservedQuantity)!,
    availableQuantity: qty(s.quantity.minus(s.reservedQuantity))!,
    updatedAt: s.updatedAt,
  };
}

export const userInclude = {
  role: true,
  warehouses: { include: { warehouse: { include: warehouseInclude } } },
} as const;

type UserRow = Prisma.UserGetPayload<{ include: typeof userInclude }>;

export function mapUser(u: UserRow) {
  return {
    id: u.id,
    fullName: u.fullName,
    username: u.username,
    role: u.role.name,
    isActive: u.isActive,
    phone: u.phone,
    email: u.email,
    warehouses: u.warehouses.map((w) => w.warehouse),
    createdAt: u.createdAt,
  };
}

const requestBrief = { select: { id: true, requestNumber: true, status: true } } as const;

export const operationInclude = {
  warehouse: { include: warehouseInclude },
  user: userBrief,
  approvedBy: userBrief,
  request: requestBrief,
  transfer: { select: { id: true, transferNumber: true } },
  items: { include: { product: { include: productInclude } }, orderBy: { id: 'asc' } },
} as const;

type OperationRow = Prisma.StockOperationGetPayload<{ include: typeof operationInclude }>;

export function mapOperation(o: OperationRow) {
  return {
    id: o.id,
    operationNumber: o.operationNumber,
    operationType: o.operationType,
    warehouseId: o.warehouseId,
    warehouse: o.warehouse,
    userId: o.userId,
    user: o.user,
    status: o.status,
    basis: o.basis,
    supplier: o.supplier,
    documentNumber: o.documentNumber,
    documentDate: o.documentDate,
    expenseKind: o.expenseKind,
    recipient: o.recipient,
    comment: o.comment,
    approvedBy: o.approvedBy,
    approvedAt: o.approvedAt,
    rejectReason: o.rejectReason,
    transferId: o.transferId,
    transfer: o.transfer,
    requestId: o.requestId,
    request: o.request,
    inventoryCheckId: o.inventoryCheckId,
    items: o.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      product: mapProduct(i.product),
      quantity: qty(i.quantity)!,
      unit: i.unit,
    })),
    createdAt: o.createdAt,
    completedAt: o.completedAt,
  };
}

export const transferInclude = {
  sourceWarehouse: { include: warehouseInclude },
  destinationWarehouse: { include: warehouseInclude },
  createdBy: userBrief,
  approvedBy: userBrief,
  request: requestBrief,
  items: { include: { product: { include: productInclude } }, orderBy: { id: 'asc' } },
} as const;

type TransferRow = Prisma.TransferGetPayload<{ include: typeof transferInclude }>;

export function mapTransfer(t: TransferRow) {
  return {
    id: t.id,
    transferNumber: t.transferNumber,
    sourceWarehouseId: t.sourceWarehouseId,
    sourceWarehouse: t.sourceWarehouse,
    destinationWarehouseId: t.destinationWarehouseId,
    destinationWarehouse: t.destinationWarehouse,
    createdBy: t.createdBy,
    approvedBy: t.approvedBy,
    status: t.status,
    comment: t.comment,
    cancelReason: t.cancelReason,
    receiveComment: t.receiveComment,
    requestId: t.requestId,
    request: t.request,
    items: t.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      product: mapProduct(i.product),
      quantity: qty(i.quantity)!,
      receivedQuantity: qty(i.receivedQuantity),
    })),
    createdAt: t.createdAt,
    approvedAt: t.approvedAt,
    shippedAt: t.shippedAt,
    completedAt: t.completedAt,
  };
}

export const requestInclude = {
  warehouse: { include: warehouseInclude },
  createdBy: userBrief,
  approvedBy: userBrief,
  orderedBy: userBrief,
  items: { include: { product: { include: productInclude } }, orderBy: { id: 'asc' } },
  history: { include: { user: userBrief }, orderBy: { id: 'asc' } },
  transfers: { select: { id: true, transferNumber: true, status: true }, orderBy: { id: 'asc' } },
  operations: {
    select: { id: true, operationNumber: true, documentNumber: true, documentDate: true, createdAt: true },
    orderBy: { id: 'asc' },
  },
} as const;

type RequestRow = Prisma.RequestGetPayload<{ include: typeof requestInclude }>;

export function mapRequest(r: RequestRow) {
  return {
    id: r.id,
    requestNumber: r.requestNumber,
    fulfillment: r.fulfillment,
    warehouseId: r.warehouseId,
    warehouse: r.warehouse,
    createdBy: r.createdBy,
    approvedBy: r.approvedBy,
    orderedBy: r.orderedBy,
    status: r.status,
    reason: r.reason,
    comment: r.comment,
    supplier: r.supplier,
    orderNumber: r.orderNumber,
    expectedDate: r.expectedDate,
    orderedAt: r.orderedAt,
    closeReason: r.closeReason,
    items: r.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      product: i.product ? mapProduct(i.product) : null,
      itemName: i.itemName,
      quantity: qty(i.quantity)!,
      receivedQuantity: qty(i.receivedQuantity)!,
      unit: i.unit,
      comment: i.comment,
    })),
    history: r.history.map((h) => ({ id: h.id, status: h.status, user: h.user, reason: h.reason, createdAt: h.createdAt })),
    transfers: r.transfers,
    operations: r.operations,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
  };
}

export const inventoryInclude = {
  warehouse: { include: warehouseInclude },
  createdBy: userBrief,
  items: { include: { product: { include: productInclude } }, orderBy: { id: 'asc' } },
} as const;

type InventoryRow = Prisma.InventoryCheckGetPayload<{ include: typeof inventoryInclude }>;

export function mapInventory(c: InventoryRow) {
  return {
    id: c.id,
    warehouseId: c.warehouseId,
    warehouse: c.warehouse,
    createdBy: c.createdBy,
    status: c.status,
    comment: c.comment,
    items: c.items.map((i) => ({
      id: i.id,
      productId: i.productId,
      product: mapProduct(i.product),
      systemQuantity: qty(i.systemQuantity)!,
      actualQuantity: qty(i.actualQuantity),
      difference: qty(i.difference),
    })),
    createdAt: c.createdAt,
    completedAt: c.completedAt,
  };
}
