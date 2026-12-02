import type { ListParams, OperationStatus, OperationType, StockOperation } from '@/types';
import type { ExpenseInput, ReceiptInput } from '@/schemas/operation.schema';

import { get, getPaginated, idempotent, post } from './client';

export interface OperationListParams extends ListParams {
  type?: OperationType;
  status?: OperationStatus;
  warehouseId?: number;
  productId?: number;
  userId?: number;
  dateFrom?: string;
  dateTo?: string;
}

export const operationsApi = {
  list: (params?: OperationListParams) => getPaginated<StockOperation>('/operations', { params }),
  byId: (id: number) => get<StockOperation>(`/operations/${id}`),
  receipt: (input: ReceiptInput, idempotencyKey: string) =>
    post<StockOperation>('/operations/receipt', input, idempotent(idempotencyKey)),
  expense: (input: ExpenseInput, idempotencyKey: string) =>
    post<StockOperation>('/operations/expense', input, idempotent(idempotencyKey)),
  approveWriteOff: (id: number) => post<StockOperation>(`/operations/${id}/approve`),
  rejectWriteOff: (id: number, reason: string) => post<StockOperation>(`/operations/${id}/reject`, { reason }),
};
