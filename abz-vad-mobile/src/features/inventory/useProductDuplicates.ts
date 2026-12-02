import { useQuery } from '@tanstack/react-query';

import { ApiError } from '@/api/client';
import { productsApi } from '@/api/products.api';
import { useDebounce } from '@/hooks/useDebounce';
import type { Product } from '@/types';

/**
 * Поиск существующего товара по коду АБПХ или штрихкоду во время ввода.
 * Возвращает найденный товар (кроме редактируемого) — чтобы не завести дубль.
 */
export function useExistingProductByCode(code: string, excludeId?: number) {
  const debounced = useDebounce(code.trim(), 400);
  const query = useQuery({
    queryKey: ['products', 'code-check', debounced],
    enabled: debounced.length >= 2,
    retry: false,
    staleTime: 10_000,
    queryFn: async (): Promise<Product | null> => {
      try {
        return await productsApi.byCode(debounced);
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  });
  const found = query.data && query.data.id !== excludeId ? query.data : null;
  // Пока пользователь печатает (debounce) — результат ещё не актуален.
  const checking = code.trim() !== debounced || query.isFetching;
  return { found, checking };
}

/** Похожие по названию товары — мягкая подсказка при создании. */
export function useSimilarProducts(name: string, excludeId?: number) {
  const debounced = useDebounce(name.trim(), 500);
  const query = useQuery({
    queryKey: ['products', 'similar', debounced],
    enabled: debounced.length >= 4,
    staleTime: 10_000,
    queryFn: () => productsApi.list({ search: debounced, pageSize: 5 }),
  });
  return (query.data?.items ?? []).filter((p) => p.id !== excludeId);
}
