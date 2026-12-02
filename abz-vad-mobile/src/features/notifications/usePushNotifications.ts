import { useEffect } from 'react';
import { Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { router, type Href } from 'expo-router';

import { notificationsApi } from '@/api/notifications.api';
import type { EntityType } from '@/types';

/** Маршрут объекта, на который ссылается уведомление (ТЗ, п. 6.10, 12.3). */
export function entityRoute(entityType?: EntityType | null, entityId?: number | null): Href | null {
  if (!entityType || !entityId) return null;
  switch (entityType) {
    case 'TRANSFER':
      return { pathname: '/transfers/[id]', params: { id: entityId } };
    case 'REQUEST':
      return { pathname: '/requests/[id]', params: { id: entityId } };
    case 'OPERATION':
      return { pathname: '/operations/details/[id]', params: { id: entityId } };
    case 'INVENTORY_CHECK':
      return { pathname: '/inventory-check/[id]', params: { id: entityId } };
    case 'PRODUCT':
      return { pathname: '/inventory/[id]', params: { id: entityId } };
    default:
      return null;
  }
}

/**
 * Push-уведомления. В Expo Go удалённые push недоступны (начиная с SDK 53),
 * поэтому модуль загружается лениво и только в development/production-сборке.
 * Внутренние уведомления приложения работают всегда — через API.
 */
export function usePushNotifications() {
  useEffect(() => {
    const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;
    if (isExpoGo || Platform.OS === 'web') return;

    let cleanup: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      const Notifications = await import('expo-notifications');
      Notifications.setNotificationHandler({
        handleNotification: async () => ({
          shouldShowBanner: true,
          shouldShowList: true,
          shouldPlaySound: false,
          shouldSetBadge: true,
        }),
      });

      const sub = Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data as {
          entityType?: EntityType;
          entityId?: number;
        };
        const href = entityRoute(data?.entityType, Number(data?.entityId));
        if (href) router.push(href);
      });
      cleanup = () => sub.remove();

      try {
        if (Platform.OS === 'android') {
          await Notifications.setNotificationChannelAsync('default', {
            name: 'АБЗ-ВАД',
            importance: Notifications.AndroidImportance.HIGH,
          });
        }
        const perm = await Notifications.getPermissionsAsync();
        const granted = perm.granted || (await Notifications.requestPermissionsAsync()).granted;
        const projectId = Constants.expoConfig?.extra?.eas?.projectId as string | undefined;
        if (!granted || !projectId || cancelled) return;
        const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
        await notificationsApi.registerPushToken(token, Platform.OS);
      } catch {
        // Push — дополнительный канал; ошибки регистрации не мешают работе.
      }
    })();

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, []);
}
