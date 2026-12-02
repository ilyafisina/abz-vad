import { prisma, type Db } from '../config/database.js';
import { env } from '../config/env.js';
import type { RoleName } from '../../generated/prisma/client.js';
import { logger } from '../utils/logger.js';

export type EntityType = 'TRANSFER' | 'REQUEST' | 'OPERATION' | 'INVENTORY_CHECK' | 'PRODUCT';

export interface NotificationInput {
  title: string;
  message: string;
  type: string;
  entityType?: EntityType;
  entityId?: number;
}

/** Внутренние уведомления пишутся в транзакции вместе с событием. */
export async function notifyUsers(db: Db, userIds: number[], n: NotificationInput) {
  const unique = [...new Set(userIds)];
  if (!unique.length) return [];
  await db.notification.createMany({
    data: unique.map((userId) => ({
      userId,
      title: n.title,
      message: n.message,
      notificationType: n.type,
      entityType: n.entityType ?? null,
      entityId: n.entityId ?? null,
    })),
  });
  return unique;
}

/**
 * Пользователи, которых касается событие по складу: активные пользователи
 * указанных ролей, назначенные на склад (+ администраторы, если запрошены).
 */
export async function usersForWarehouse(db: Db, warehouseIds: number[], roles: RoleName[], excludeUserId?: number) {
  const users = await db.user.findMany({
    where: {
      isActive: true,
      id: excludeUserId ? { not: excludeUserId } : undefined,
      OR: [
        { role: { name: { in: roles.filter((r) => r !== 'ADMIN') } }, warehouses: { some: { warehouseId: { in: warehouseIds } } } },
        ...(roles.includes('ADMIN') ? [{ role: { name: 'ADMIN' as const } }] : []),
      ],
    },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/** Активные администраторы (снабжение). */
export async function adminIds(db: Db, excludeUserId?: number) {
  const users = await db.user.findMany({
    where: { isActive: true, role: { name: 'ADMIN' }, id: excludeUserId ? { not: excludeUserId } : undefined },
    select: { id: true },
  });
  return users.map((u) => u.id);
}

/**
 * Кто согласует по складу: менеджеры, назначенные на склад.
 * Если менеджера нет — администраторы, чтобы документ не «завис».
 */
export async function approversFor(db: Db, warehouseId: number, excludeUserId?: number) {
  const managers = await usersForWarehouse(db, [warehouseId], ['MANAGER'], excludeUserId);
  return managers.length ? managers : adminIds(db, excludeUserId);
}

/**
 * Push через Expo Push Service — после коммита транзакции, без ожидания.
 * Ошибки push не влияют на результат операции.
 */
export function sendPush(userIds: number[], n: NotificationInput) {
  if (!env.PUSH_ENABLED || !userIds.length) return;
  void (async () => {
    try {
      const tokens = await prisma.pushToken.findMany({ where: { userId: { in: userIds } }, select: { token: true } });
      if (!tokens.length) return;
      await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(
          tokens.map((t) => ({
            to: t.token,
            title: n.title,
            body: n.message,
            data: { entityType: n.entityType, entityId: n.entityId },
            channelId: 'default',
          })),
        ),
      });
    } catch (err) {
      logger.warn({ err }, 'Не удалось отправить push-уведомление');
    }
  })();
}

/** Очередь push, собираемая внутри транзакции и отправляемая после коммита. */
export class PushQueue {
  private items: { userIds: number[]; n: NotificationInput }[] = [];
  async notify(db: Db, userIds: number[], n: NotificationInput) {
    const ids = await notifyUsers(db, userIds, n);
    this.items.push({ userIds: ids, n });
  }
  flush() {
    for (const i of this.items) sendPush(i.userIds, i.n);
    this.items = [];
  }
}
