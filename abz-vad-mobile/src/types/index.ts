/**
 * Доменные типы АБЗ-ВАД. Должны соответствовать контрактам REST API (/api/v1).
 * Количества приходят с сервера строкой (MySQL DECIMAL), чтобы не терять точность.
 */

export type Role = 'ADMIN' | 'MANAGER' | 'WAREHOUSEMAN';

export type Decimal = string;

export interface Site {
  id: number;
  name: string;
  address?: string | null;
  description?: string | null;
  isActive: boolean;
}

export interface Warehouse {
  id: number;
  siteId: number;
  site?: Site;
  name: string;
  description?: string | null;
  isActive: boolean;
}

export interface User {
  id: number;
  fullName: string;
  username: string;
  role: Role;
  isActive: boolean;
  phone?: string | null;
  email?: string | null;
  warehouses: Warehouse[];
  createdAt?: string;
}

export interface Category {
  id: number;
  name: string;
  description?: string | null;
}

export interface Product {
  id: number;
  name: string;
  categoryId: number;
  category?: Category;
  abkhCode: string;
  barcode?: string | null;
  unit: string;
  description?: string | null;
  minStock?: Decimal | null;
  isActive: boolean;
}

export interface WarehouseStock {
  id: number;
  warehouseId: number;
  warehouse?: Warehouse;
  productId: number;
  product?: Product;
  quantity: Decimal;
  reservedQuantity: Decimal;
  /** Доступно = quantity − reservedQuantity (вычисляет сервер). */
  availableQuantity: Decimal;
  updatedAt: string;
}

export type OperationType = 'RECEIPT' | 'EXPENSE' | 'ADJUSTMENT' | 'INVENTORY' | 'TRANSFER';
export type OperationStatus = 'DRAFT' | 'PENDING_APPROVAL' | 'COMPLETED' | 'REJECTED' | 'CANCELLED';
export type ExpenseKind = 'PRODUCTION' | 'REPAIR' | 'EMPLOYEE' | 'WRITE_OFF' | 'OTHER';
type UserBrief = Pick<User, 'id' | 'fullName'>;

export interface StockOperationItem {
  id: number;
  productId: number;
  product?: Product;
  quantity: Decimal;
  unit: string;
}

export interface StockOperation {
  id: number;
  operationNumber: string;
  operationType: OperationType;
  warehouseId: number;
  warehouse?: Warehouse;
  userId: number;
  user?: Pick<User, 'id' | 'fullName'>;
  status: OperationStatus;
  basis?: string | null;
  comment?: string | null;
  supplier?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  expenseKind?: ExpenseKind | null;
  recipient?: string | null;
  approvedBy?: UserBrief | null;
  approvedAt?: string | null;
  rejectReason?: string | null;
  requestId?: number | null;
  request?: { id: number; requestNumber: string; status: RequestStatus } | null;
  transferId?: number | null;
  transfer?: { id: number; transferNumber: string } | null;
  items: StockOperationItem[];
  createdAt: string;
  completedAt?: string | null;
}

export type TransferStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'IN_TRANSIT'
  | 'RECEIVING'
  | 'COMPLETED'
  | 'CANCELLED';

export interface TransferItem {
  id: number;
  productId: number;
  product?: Product;
  quantity: Decimal;
  receivedQuantity?: Decimal | null;
}

export interface Transfer {
  id: number;
  transferNumber: string;
  sourceWarehouseId: number;
  sourceWarehouse?: Warehouse;
  destinationWarehouseId: number;
  destinationWarehouse?: Warehouse;
  createdBy: Pick<User, 'id' | 'fullName'>;
  approvedBy?: Pick<User, 'id' | 'fullName'> | null;
  status: TransferStatus;
  comment?: string | null;
  cancelReason?: string | null;
  receiveComment?: string | null;
  requestId?: number | null;
  request?: { id: number; requestNumber: string; status: RequestStatus } | null;
  items: TransferItem[];
  createdAt: string;
  approvedAt?: string | null;
  shippedAt?: string | null;
  completedAt?: string | null;
}

/** Способ обеспечения заявки (выбирается при согласовании). */
export type Fulfillment = 'PURCHASE' | 'TRANSFER';
export type RequestStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'IN_PROGRESS'
  | 'PARTIALLY_RECEIVED'
  | 'DONE'
  | 'REJECTED'
  | 'CANCELLED';

export interface RequestItem {
  id: number;
  /** null — новая позиция, ещё нет карточки товара (см. itemName). */
  productId: number | null;
  product?: Product | null;
  itemName?: string | null;
  quantity: Decimal;
  receivedQuantity: Decimal;
  unit: string;
  comment?: string | null;
}

export interface RequestStatusHistory {
  id: number;
  status: RequestStatus;
  user: Pick<User, 'id' | 'fullName'>;
  reason?: string | null;
  createdAt: string;
}

export interface SupplyRequest {
  id: number;
  requestNumber: string;
  fulfillment?: Fulfillment | null;
  warehouseId: number;
  warehouse?: Warehouse;
  createdBy: UserBrief;
  approvedBy?: UserBrief | null;
  orderedBy?: UserBrief | null;
  status: RequestStatus;
  reason?: string | null;
  comment?: string | null;
  supplier?: string | null;
  orderNumber?: string | null;
  expectedDate?: string | null;
  orderedAt?: string | null;
  closeReason?: string | null;
  items: RequestItem[];
  history?: RequestStatusHistory[];
  transfers?: { id: number; transferNumber: string; status: TransferStatus }[];
  operations?: { id: number; operationNumber: string; documentNumber?: string | null; documentDate?: string | null; createdAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export type InventoryCheckStatus = 'DRAFT' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export interface InventoryCheckItem {
  id: number;
  productId: number;
  product?: Product;
  systemQuantity: Decimal;
  actualQuantity?: Decimal | null;
  difference?: Decimal | null;
}

export interface InventoryCheck {
  id: number;
  warehouseId: number;
  warehouse?: Warehouse;
  createdBy: Pick<User, 'id' | 'fullName'>;
  status: InventoryCheckStatus;
  comment?: string | null;
  items: InventoryCheckItem[];
  createdAt: string;
  completedAt?: string | null;
}

export type EntityType = 'TRANSFER' | 'REQUEST' | 'OPERATION' | 'INVENTORY_CHECK' | 'PRODUCT';

export interface AppNotification {
  id: number;
  title: string;
  message: string;
  notificationType: string;
  entityType?: EntityType | null;
  entityId?: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: number;
  user?: Pick<User, 'id' | 'fullName'> | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  createdAt: string;
}

/** Строка карточки движения товара. quantity со знаком: «+» поступление, «−» расход. */
export interface MovementRow {
  id: number;
  operationId: number;
  operationNumber: string;
  operationType: OperationType;
  expenseKind?: ExpenseKind | null;
  label: string;
  date: string;
  warehouse: { id: number; name: string };
  quantity: Decimal;
  /** Остаток после операции (нарастающим итогом). */
  balance: Decimal;
  counterparty?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  basis?: string | null;
  user: UserBrief;
  request?: { id: number; requestNumber: string } | null;
  transfer?: { id: number; transferNumber: string } | null;
}

export interface ExpectedIncoming {
  kind: 'REQUEST' | 'TRANSFER';
  id: number;
  number: string;
  quantity: Decimal;
  warehouse: string;
  source?: string | null;
  expectedDate?: string | null;
}

export interface ProductMovements {
  product: Product;
  period: { dateFrom: string | null; dateTo: string | null };
  warehouseId: number | null;
  openingBalance: Decimal;
  totalIn: Decimal;
  totalOut: Decimal;
  closingBalance: Decimal;
  currentQuantity: Decimal;
  reservedQuantity: Decimal;
  stocks: { warehouse: { id: number; name: string }; quantity: Decimal; reservedQuantity: Decimal; availableQuantity: Decimal }[];
  expected: ExpectedIncoming[];
  truncated: boolean;
  rows: MovementRow[];
}

export interface DashboardSummary {
  productsCount?: number;
  /** Заявки, ждущие действия пользователя (по роли). */
  requestsInbox?: number;
  /** Кладовщик: перемещения к отправке/приёмке; менеджер/админ: на согласовании. */
  transfersToAct?: number;
  writeOffsToApprove?: number;
  awaitingDelivery?: number;
  activeTransfers?: number;
  usersCount?: number;
  sitesCount?: number;
  warehousesCount?: number;
  operationsToday?: number;
  lowStockCount?: number;
  unreadNotifications?: number;
}

/** Единый формат ответа API. */
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  meta?: PaginationMeta;
}

export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface ApiErrorBody {
  success: false;
  error: { code: string; message: string; details?: unknown };
}

export interface Paginated<T> {
  items: T[];
  meta?: PaginationMeta;
}

export interface ListParams {
  page?: number;
  pageSize?: number;
  search?: string;
}
