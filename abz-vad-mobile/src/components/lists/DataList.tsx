import type { ReactElement } from 'react';
import { ActivityIndicator, FlatList, RefreshControl, View, type ListRenderItem } from 'react-native';

import { EmptyState, ErrorState, LoadingState } from '@/components/feedback/States';
import { spacing, useTheme } from '@/theme';

interface Props<T> {
  data: T[] | undefined;
  renderItem: ListRenderItem<T>;
  keyExtractor: (item: T) => string;
  isLoading: boolean;
  error: unknown;
  refetch: () => void;
  isRefetching?: boolean;
  onEndReached?: () => void;
  isFetchingMore?: boolean;
  header?: ReactElement;
  emptyTitle?: string;
  emptyMessage?: string;
}

/** Единый список с состояниями загрузки/ошибки/пустоты и pull-to-refresh. */
export function DataList<T>({
  data,
  renderItem,
  keyExtractor,
  isLoading,
  error,
  refetch,
  isRefetching,
  onEndReached,
  isFetchingMore,
  header,
  emptyTitle,
  emptyMessage,
}: Props<T>) {
  const { colors } = useTheme();
  return (
    <FlatList
      data={data ?? []}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, flexGrow: 1 }}
      ListHeaderComponent={header}
      ListHeaderComponentStyle={{ gap: spacing.sm }}
      keyboardShouldPersistTaps="handled"
      onEndReachedThreshold={0.4}
      onEndReached={onEndReached}
      refreshControl={
        <RefreshControl refreshing={!!isRefetching && !isLoading} onRefresh={refetch} tintColor={colors.primary} />
      }
      ListEmptyComponent={
        isLoading ? (
          <LoadingState />
        ) : error ? (
          <ErrorState error={error} onRetry={refetch} />
        ) : (
          <EmptyState title={emptyTitle} message={emptyMessage} />
        )
      }
      ListFooterComponent={
        isFetchingMore ? (
          <View style={{ padding: spacing.lg }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : undefined
      }
    />
  );
}
