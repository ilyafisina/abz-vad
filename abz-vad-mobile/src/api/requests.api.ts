import type { ListParams, RequestStatus, SupplyRequest } from '@/types';
import type { RequestInput } from '@/schemas/request.schema';

import { get, getPaginated, idempotent, patch, post, put } from './client';

export interface RequestListParams extends ListParams {
  status?: RequestStatus;
  warehouseId?: number;
  /** Только заявки, ждущие действия текущего пользователя. */
  inbox?: boolean;
}

export interface OrderInput {
  supplier: string;
  orderNumber?: string;
  expectedDate?: string;
  comment?: string;
}

export interface RequestReceiveInput {
  documentNumber: string;
  documentDate?: string;
  supplier?: string;
  comment?: string;
  items: { itemId: number; quantity: string }[];
}

export const requestsApi = {
  list: (params?: RequestListParams) => getPaginated<SupplyRequest>('/requests', { params }),
  byId: (id: number) => get<SupplyRequest>(`/requests/${id}`),
  create: (input: RequestInput, key: string) => post<SupplyRequest>('/requests', input, idempotent(key)),
  update: (id: number, input: RequestInput) => put<SupplyRequest>(`/requests/${id}`, input),
  submit: (id: number) => post<SupplyRequest>(`/requests/${id}/submit`),
  cancel: (id: number) => post<SupplyRequest>(`/requests/${id}/cancel`),
  // Менеджер склада
  approve: (id: number) => post<SupplyRequest>(`/requests/${id}/approve`),
  fulfilByTransfer: (id: number, sourceWarehouseId: number) =>
    post<SupplyRequest>(`/requests/${id}/fulfil-transfer`, { sourceWarehouseId }),
  reject: (id: number, reason: string) => post<SupplyRequest>(`/requests/${id}/reject`, { reason }),
  return: (id: number, reason: string) => post<SupplyRequest>(`/requests/${id}/return`, { reason }),
  close: (id: number, reason: string) => post<SupplyRequest>(`/requests/${id}/close`, { reason }),
  // Снабжение
  linkItem: (id: number, itemId: number, productId: number) =>
    patch<SupplyRequest>(`/requests/${id}/items/${itemId}/link`, { productId }),
  order: (id: number, input: OrderInput) => post<SupplyRequest>(`/requests/${id}/order`, input),
  // Кладовщик
  receive: (id: number, input: RequestReceiveInput, key: string) =>
    post<SupplyRequest>(`/requests/${id}/receive`, input, idempotent(key)),
};
