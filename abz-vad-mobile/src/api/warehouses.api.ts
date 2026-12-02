import type { ListParams, ProductMovements, Site, Warehouse, WarehouseStock } from '@/types';

import { get, getPaginated, patch, post } from './client';

export interface StockListParams extends ListParams {
  warehouseId?: number;
  categoryId?: number;
  sort?: 'name' | 'quantity' | 'available';
  lowStock?: boolean;
}

export const warehousesApi = {
  /** Сервер возвращает только склады, доступные текущему пользователю. */
  list: () => get<Warehouse[]>('/warehouses'),
  /** Справочник складов-получателей для перемещений (только id/название, без остатков). */
  destinations: () => get<Warehouse[]>('/warehouses', { params: { scope: 'destinations' } }),
  byId: (id: number) => get<Warehouse>(`/warehouses/${id}`),
  create: (input: Pick<Warehouse, 'siteId' | 'name' | 'description'>) =>
    post<Warehouse>('/warehouses', input),
  update: (id: number, input: Partial<Pick<Warehouse, 'name' | 'description' | 'isActive'>>) =>
    patch<Warehouse>(`/warehouses/${id}`, input),
  sites: () => get<Site[]>('/sites'),
};

export const stocksApi = {
  list: (params?: StockListParams) => getPaginated<WarehouseStock>('/stocks', { params }),
  byWarehouse: (warehouseId: number, params?: StockListParams) =>
    getPaginated<WarehouseStock>(`/stocks/${warehouseId}`, { params }),
  byProduct: (productId: number) => get<WarehouseStock[]>(`/stocks/product/${productId}`),
  movements: (productId: number, params: { warehouseId?: number; dateFrom?: string; dateTo?: string }) =>
    get<ProductMovements>(`/stocks/product/${productId}/movements`, { params }),
};
