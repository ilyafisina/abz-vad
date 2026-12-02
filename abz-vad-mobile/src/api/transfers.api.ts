import type { ListParams, Transfer, TransferStatus } from '@/types';
import type { TransferInput } from '@/schemas/transfer.schema';

import { get, getPaginated, idempotent, post } from './client';

export interface TransferListParams extends ListParams {
  status?: TransferStatus;
  warehouseId?: number;
}

export interface ReceiveInput {
  items: { itemId: number; receivedQuantity: string }[];
  comment?: string;
}

export const transfersApi = {
  list: (params?: TransferListParams) => getPaginated<Transfer>('/transfers', { params }),
  byId: (id: number) => get<Transfer>(`/transfers/${id}`),
  create: (input: TransferInput, key: string) => post<Transfer>('/transfers', input, idempotent(key)),
  submit: (id: number) => post<Transfer>(`/transfers/${id}/submit`),
  approve: (id: number) => post<Transfer>(`/transfers/${id}/approve`),
  reject: (id: number, reason: string) => post<Transfer>(`/transfers/${id}/reject`, { reason }),
  ship: (id: number, key: string) => post<Transfer>(`/transfers/${id}/ship`, undefined, idempotent(key)),
  receive: (id: number, input: ReceiveInput, key: string) =>
    post<Transfer>(`/transfers/${id}/receive`, input, idempotent(key)),
  cancel: (id: number, reason?: string) => post<Transfer>(`/transfers/${id}/cancel`, { reason }),
};
