import { useInfiniteQuery } from '@tanstack/react-query';

import type { Paginated } from '@/types';

const PAGE_SIZE = 30;

/** Постраничная загрузка списков с единым форматом { items, meta }. */
export function usePagedList<T>(
  key: readonly unknown[],
  fetcher: (params: { page: number; pageSize: number }) => Promise<Paginated<T>>,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: key,
    enabled,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => fetcher({ page: pageParam, pageSize: PAGE_SIZE }),
    getNextPageParam: (last, pages) => {
      const meta = last.meta;
      if (!meta) return last.items.length < PAGE_SIZE ? undefined : pages.length + 1;
      return meta.page * meta.pageSize < meta.total ? meta.page + 1 : undefined;
    },
  });

  return {
    items: query.data?.pages.flatMap((p) => p.items),
    total: query.data?.pages[0]?.meta?.total,
    isLoading: query.isLoading,
    error: query.error,
    refetch: () => void query.refetch(),
    isRefetching: query.isRefetching,
    loadMore: () => {
      if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
    },
    isFetchingMore: query.isFetchingNextPage,
  };
}
