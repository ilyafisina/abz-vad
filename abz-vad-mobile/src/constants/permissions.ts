import type { Role } from '@/types';

/**
 * Клиентская матрица прав — только для отображения UI.
 * Реальная проверка выполняется сервером по JWT (ТЗ, п. 13). Процессы — docs/PROCESSES.md.
 */
export const PERMISSIONS = {
  'stock.view': ['ADMIN', 'MANAGER', 'WAREHOUSEMAN'],
  'operation.receipt': ['WAREHOUSEMAN', 'ADMIN'],
  'operation.expense': ['WAREHOUSEMAN', 'ADMIN'],
  'operation.view': ['ADMIN', 'MANAGER', 'WAREHOUSEMAN'],
  /** Утверждение списаний */
  'writeoff.approve': ['MANAGER', 'ADMIN'],
  'transfer.create': ['WAREHOUSEMAN', 'MANAGER'],
  'transfer.approve': ['MANAGER', 'ADMIN'],
  'transfer.ship': ['WAREHOUSEMAN'],
  'transfer.receive': ['WAREHOUSEMAN'],
  'request.create': ['WAREHOUSEMAN', 'MANAGER', 'ADMIN'],
  /** Согласование заявок склада */
  'request.approve': ['MANAGER', 'ADMIN'],
  /** Снабжение: привязка позиций, заказ у поставщика */
  'request.procure': ['ADMIN'],
  /** Поступление по накладной на заказанную заявку */
  'request.receive': ['WAREHOUSEMAN', 'ADMIN'],
  'inventory.manage': ['WAREHOUSEMAN', 'ADMIN'],
  'reports.view': ['MANAGER', 'ADMIN'],
  'product.edit': ['ADMIN'],
  'admin.access': ['ADMIN'],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role | undefined, permission: Permission): boolean {
  if (!role) return false;
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}
