import type { Db } from '../config/database.js';
import type { Prisma } from '../../generated/prisma/client.js';

export interface AuditEntry {
  userId: number | null;
  action: string;
  entityType: string;
  entityId?: number | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
}

/** Убираем из аудита чувствительные поля. */
function sanitize(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) return undefined;
  return JSON.parse(
    JSON.stringify(value, (key, v) => (['password', 'passwordHash', 'tokenHash', 'refreshToken'].includes(key) ? undefined : v)),
  ) as Prisma.InputJsonValue;
}

/**
 * Запись в журнал аудита (ТЗ, п. 14.1). Вызывается в той же транзакции,
 * что и само действие: нет записи аудита — нет и изменения.
 */
export async function audit(db: Db, entry: AuditEntry) {
  await db.auditLog.create({
    data: {
      userId: entry.userId,
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      oldValues: sanitize(entry.oldValues),
      newValues: sanitize(entry.newValues),
      ipAddress: entry.ipAddress ?? null,
    },
  });
}
