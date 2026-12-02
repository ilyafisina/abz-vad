import type { Category, ListParams, Product } from '@/types';

import { get, getPaginated, patch, post } from './client';

export interface ProductListParams extends ListParams {
  categoryId?: number;
}

export type ProductInput = Omit<Product, 'id' | 'category' | 'isActive'> & { isActive?: boolean };

export const productsApi = {
  list: (params?: ProductListParams) => getPaginated<Product>('/products', { params }),
  byId: (id: number) => get<Product>(`/products/${id}`),
  /** Поиск по коду АБПХ (или штрихкоду — сервер проверяет оба поля). */
  byCode: (code: string) => get<Product>(`/products/code/${encodeURIComponent(code)}`),
  create: (input: ProductInput) => post<Product>('/products', input),
  update: (id: number, input: Partial<ProductInput>) => patch<Product>(`/products/${id}`, input),
  categories: () => get<Category[]>('/categories'),
};
