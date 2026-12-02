import type { AppNotification, ListParams } from '@/types';

import { getPaginated, patch, post } from './client';

export const notificationsApi = {
  list: (params?: ListParams & { unreadOnly?: boolean }) =>
    getPaginated<AppNotification>('/notifications', { params }),
  markRead: (id: number) => patch<void>(`/notifications/${id}/read`),
  markAllRead: () => patch<void>('/notifications/read-all'),
  registerPushToken: (token: string, platform: string) =>
    post<void>('/notifications/push-token', { token, platform }),
};
