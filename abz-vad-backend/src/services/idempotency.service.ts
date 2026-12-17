import type { Request } from 'express';

import { prisma, type Tx } from '../config/database.js';
import { Prisma } from '../../generated/prisma/client.js';
import { errors } from '../utils/http.js';

const KEY_RE = /^[A-Za-z0-9-]{8,64}$/;

/**
 * Идемпотентное выполнение критичной операции (ТЗ, п. 14.2).
 *
 * Клиент передаёт заголовок Idempotency-Key. Ключ сохраняется В ТОЙ ЖЕ
 * транзакции, что и операция, с уникальным индексом (user_id, key):
 *  - повтор после успешного выполнения → возвращается сохранённый результат;
 *  - два одновременных запроса → второй упирается в уникальный индекс,
 *    его транзакция откатывается, и он получает результат первого.
 */
export async function runIdempotent<T>(
  req: Request,
  endpoint: string,
  fn: (tx: Tx) => Promise<T>,
): Promise<{ status: number; body: T }> {
  const userId = req.user!.id;
  const key = req.header('Idempotency-Key');
  if (!key) throw errors.badRequest('Отсутствует заголовок Idempotency-Key');
  if (!KEY_RE.test(key)) throw errors.badRequest('Некорректный Idempotency-Key');

  const existing = await findStored<T>(userId, key, endpoint);
  if (existing) return existing;

  try {
    const body = await prisma.$transaction(
      async (tx) => {
        // Сначала занимаем ключ: параллельный дубль заблокируется на уникальном индексе.
        const record = await tx.idempotencyKey.create({
          data: { key, userId, endpoint, statusCode: 201, responseBody: {} },
        });
        const result = await fn(tx);
        await tx.idempotencyKey.update({
          where: { id: record.id },
          data: { responseBody: JSON.parse(JSON.stringify(result)) as Prisma.InputJsonValue },
        });
        return result;
      },
      { timeout: 20_000, isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );
    return { status: 201, body };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      // Дубль ключа от параллельного запроса — отдаём его результат.
      // Если записи нет, это другое нарушение уникальности — пробрасываем исходную ошибку.
      const stored = await findStored<T>(userId, key, endpoint);
      if (stored) return stored;
    }
    throw err;
  }
}

async function findStored<T>(userId: number, key: string, endpoint: string) {
  const record = await prisma.idempotencyKey.findUnique({ where: { userId_key: { userId, key } } });
  if (!record) return null;
  if (record.endpoint !== endpoint) {
    throw errors.conflict('Ключ идемпотентности уже использован для другого действия', 'IDEMPOTENCY_KEY_REUSED');
  }
  return { status: record.statusCode, body: record.responseBody as T };
}
