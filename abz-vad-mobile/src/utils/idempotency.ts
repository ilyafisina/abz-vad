import { randomUUID } from 'expo-crypto';

/**
 * Ключ идемпотентности (ТЗ, п. 14.2). Генерируется один раз на экземпляр формы
 * и повторно используется при ретраях, чтобы сервер не провёл операцию дважды.
 */
export function createIdempotencyKey(): string {
  return randomUUID();
}
