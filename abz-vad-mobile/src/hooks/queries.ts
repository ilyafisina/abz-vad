import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';

import { productsApi } from '@/api/products.api';
import { warehousesApi } from '@/api/warehouses.api';
import type { SelectOption } from '@/components/forms/SelectInput';
import { useCurrentUser } from '@/store/auth.store';

export const queryKeys = {
  warehouses: ['warehouses'] as const,
  sites: ['sites'] as const,
  categories: ['categories'] as const,
  products: (params?: object) => ['products', params ?? {}] as const,
  product: (id: number) => ['products', 'detail', id] as const,
  stocks: (params?: object) => ['stocks', params ?? {}] as const,
  productStocks: (id: number) => ['stocks', 'product', id] as const,
  productMovements: (id: number, params: object) => ['stocks', 'movements', id, params] as const,
  operations: (params?: object) => ['operations', params ?? {}] as const,
  operation: (id: number) => ['operations', 'detail', id] as const,
  transfers: (params?: object) => ['transfers', params ?? {}] as const,
  transfer: (id: number) => ['transfers', 'detail', id] as const,
  requests: (params?: object) => ['requests', params ?? {}] as const,
  request: (id: number) => ['requests', 'detail', id] as const,
  inventoryChecks: (params?: object) => ['inventory-checks', params ?? {}] as const,
  inventoryCheck: (id: number) => ['inventory-checks', 'detail', id] as const,
  notifications: ['notifications'] as const,
  dashboard: ['dashboard'] as const,
  users: (params?: object) => ['users', params ?? {}] as const,
  audit: (params?: object) => ['audit', params ?? {}] as const,
  report: (kind: string, params: object) => ['reports', kind, params] as const,
};

/** Склады, доступные пользователю (сервер фильтрует по правам). */
export function useWarehouses() {
  const user = useCurrentUser();
  return useQuery({
    queryKey: queryKeys.warehouses,
    queryFn: warehousesApi.list,
    enabled: !!user,
    staleTime: 5 * 60_000,
  });
}

export function useWarehouseOptions(): SelectOption<number>[] {
  const { data } = useWarehouses();
  return useMemo(
    () =>
      (data ?? [])
        .filter((w) => w.isActive)
        .map((w) => ({ value: w.id, label: w.name, description: w.site?.name })),
    [data],
  );
}

export function useCategories() {
  return useQuery({ queryKey: queryKeys.categories, queryFn: productsApi.categories, staleTime: 10 * 60_000 });
}

export function useProductOptions(): SelectOption<number>[] {
  const { data } = useQuery({
    queryKey: queryKeys.products({ all: true }),
    queryFn: () => productsApi.list({ pageSize: 1000 }),
    staleTime: 5 * 60_000,
  });
  return useMemo(
    () =>
      (data?.items ?? [])
        .filter((p) => p.isActive)
        .map((p) => ({ value: p.id, label: p.name, description: `АБПХ: ${p.abkhCode} · ${p.unit}` })),
    [data],
  );
}
