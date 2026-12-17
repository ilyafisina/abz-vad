import { useCallback, useState } from 'react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';

import { Alert } from 'react-native';
import { router } from 'expo-router';
import { QueuedError } from '@/api/client';
import { createIdempotencyKey } from '@/utils/idempotency';

/**
 * Мутация с ключом идемпотентности (ТЗ, п. 14.2).
 * Ключ живёт, пока операция не завершилась успешно: повторное нажатие или
 * ретрай после тайм-аута отправят тот же ключ, и сервер не проведёт операцию дважды.
 */
export function useIdempotentMutation<TVars, TResult>(
  fn: (vars: TVars, key: string) => Promise<TResult>,
  invalidate: QueryKey[] = [],
) {
  const qc = useQueryClient();
  const [key, setKey] = useState(createIdempotencyKey);

  const mutation = useMutation({
    mutationFn: (vars: TVars) => fn(vars, key),
    onError: (error) => {
      if (!(error instanceof QueuedError)) return;
      setKey(createIdempotencyKey());
      router.replace('/dashboard');
      Alert.alert('Сохранено на устройстве', error.message);
    },
    onSuccess: async () => {
      setKey(createIdempotencyKey());
      await Promise.all(invalidate.map((k) => qc.invalidateQueries({ queryKey: k })));
      await qc.invalidateQueries({ queryKey: ['dashboard'] });
    },
  });

  const resetKey = useCallback(() => setKey(createIdempotencyKey()), []);
  return { ...mutation, resetKey };
}
