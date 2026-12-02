import { router } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { CheckCheck } from 'lucide-react-native';

import { notificationsApi } from '@/api/notifications.api';
import { NotificationItem } from '@/components/cards';
import { Button } from '@/components/common';
import { DataList } from '@/components/lists/DataList';
import { entityRoute } from '@/features/notifications/usePushNotifications';
import { queryKeys } from '@/hooks/queries';
import { usePagedList } from '@/hooks/usePagedList';
import type { AppNotification } from '@/types';

export default function NotificationsScreen() {
  const qc = useQueryClient();
  const list = usePagedList(queryKeys.notifications, (p) => notificationsApi.list(p));

  const refresh = () => qc.invalidateQueries({ queryKey: queryKeys.notifications });
  const markRead = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh });
  const markAll = useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh });

  const open = (n: AppNotification) => {
    if (!n.isRead) markRead.mutate(n.id);
    const href = entityRoute(n.entityType, n.entityId);
    if (href) router.push(href);
  };

  return (
    <DataList
      {...list}
      data={list.items}
      onEndReached={list.loadMore}
      keyExtractor={(n) => String(n.id)}
      renderItem={({ item }) => <NotificationItem notification={item} onPress={() => open(item)} />}
      emptyTitle="Уведомлений нет"
      header={
        list.items?.some((n) => !n.isRead) ? (
          <Button title="Прочитать все" icon={CheckCheck} variant="secondary" compact loading={markAll.isPending} onPress={() => markAll.mutate()} />
        ) : undefined
      }
    />
  );
}
