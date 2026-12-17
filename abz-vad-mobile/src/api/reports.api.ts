import type { AuditLog, DashboardSummary, InventoryCheck, ListParams, Role, User } from '@/types';

import { get, getPaginated, idempotent, patch, post, put } from './client';

export type ReportKind = 'stocks' | 'operations' | 'transfers' | 'requests' | 'inventory';

export interface ReportParams {
  dateFrom?: string;
  dateTo?: string;
  warehouseId?: number;
  categoryId?: number;
}

export interface ReportResult {
  columns: { key: string; title: string }[];
  rows: Record<string, string | number | null>[];
  totals?: Record<string, string | number>;
}

export const reportsApi = {
  get: (kind: ReportKind, params: ReportParams) => get<ReportResult>(`/reports/${kind}`, { params }),
  /** Сервер формирует файл и возвращает временную ссылку на скачивание. */
  export: (kind: ReportKind, params: ReportParams, format: 'csv' | 'xlsx' | 'pdf') =>
    get<{ url: string }>(`/reports/${kind}/export`, { params: { ...params, format } }),
  dashboard: () => get<DashboardSummary>('/dashboard/summary'),
};

export const inventoryApi = {
  list: (params?: ListParams & { warehouseId?: number }) =>
    getPaginated<InventoryCheck>('/inventory-checks', { params }),
  byId: (id: number) => get<InventoryCheck>(`/inventory-checks/${id}`),
  create: (input: { warehouseId: number; productIds?: number[]; comment?: string }, key: string) =>
    post<InventoryCheck>('/inventory-checks', input, idempotent(key)),
  saveCounts: (id: number, items: { itemId: number; actualQuantity: string }[]) =>
    patch<InventoryCheck>(`/inventory-checks/${id}/items`, { items }),
  /** Подтверждение результатов; корректировка создаётся сервером (ТЗ, п. 6.7). */
  complete: (id: number, key: string) =>
    post<InventoryCheck>(`/inventory-checks/${id}/complete`, undefined, idempotent(key)),
};

export interface UserInput {
  fullName: string;
  username: string;
  password?: string;
  role: Role;
  phone?: string;
  email?: string;
}

export const usersApi = {
  list: (params?: ListParams) => getPaginated<User>('/users', { params }),
  byId: (id: number) => get<User>(`/users/${id}`),
  create: (input: UserInput) => post<User>('/users', input),
  update: (id: number, input: Partial<UserInput>) => patch<User>(`/users/${id}`, input),
  setStatus: (id: number, isActive: boolean) => patch<User>(`/users/${id}/status`, { isActive }),
  setRole: (id: number, role: Role) => patch<User>(`/users/${id}/role`, { role }),
  setWarehouses: (id: number, warehouseIds: number[]) =>
    put<User>(`/users/${id}/warehouses`, { warehouseIds }),
};

export const auditApi = {
  list: (params?: ListParams & { entityType?: string; userId?: number }) =>
    getPaginated<AuditLog>('/audit', { params }),
};
