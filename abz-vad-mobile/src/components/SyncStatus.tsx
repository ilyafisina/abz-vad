import { useEffect } from 'react';
import { Alert, AppState, Pressable, Text } from 'react-native';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';

import { api, ApiError, idempotent, temporary } from '@/api/client';
import { productsApi } from '@/api/products.api';
import { stocksApi, warehousesApi } from '@/api/warehouses.api';
import { flush, markOffline, removeJob, sessionId, useOffline } from '@/services/offline';
import { useAuthStore } from '@/store/auth.store';

let busy = false;

async function sync(client: QueryClient, force = false, heartbeat = false) {
  const { offline, pending, failed } = useOffline.getState();
  if (busy || (!force && !heartbeat && !offline && (!pending || failed))) return;
  if (useAuthStore.getState().status !== 'authenticated') return;
  busy = true;
  const current = sessionId();
  try {
    const previous = useAuthStore.getState().user;
    await useAuthStore.getState().refreshUser();
    if (sessionId() !== current) return;
    const user = useAuthStore.getState().user;
    const accessChanged = previous?.role !== user?.role ||
      JSON.stringify(previous?.warehouses) !== JSON.stringify(user?.warehouses);
    if (accessChanged) await client.resetQueries();
    if (sessionId() !== current) return;
    await flush(async job => {
      if (!/^\/(operations\/(receipt|expense)|requests(\/\d+\/receive)?|transfers(\/\d+\/(ship|receive))?|inventory-checks(\/\d+\/complete)?)$/.test(job.url)) {
        throw new ApiError('Неизвестная операция', 400, 'INVALID_JOB');
      }
      await api.post(job.url, JSON.parse(job.body) ?? undefined, idempotent(job.key));
    }, error => temporary(error) || !(error instanceof ApiError) || [401, 429].includes(error.status ?? 0));
    if (sessionId() !== current) return;
    if (offline || (pending && !failed)) await client.invalidateQueries();
    if ((offline || force || (pending && !failed)) && current === sessionId()) {
      // Справочники нужны формам даже до первого открытия экрана.
      await Promise.allSettled([
        warehousesApi.list(), warehousesApi.destinations(), productsApi.categories(),
        productsApi.list({ pageSize: 1000 }),
        stocksApi.list({ sort: 'name', lowStock: false, page: 1, pageSize: 30 }),
      ]);
    }
  } catch (error) {
    if (current !== sessionId()) return;
    if (error instanceof ApiError && error.status === 403) await useAuthStore.getState().reset();
    else markOffline();
  } finally {
    busy = false;
  }
}

export function SyncStatus() {
  const client = useQueryClient();
  const { offline, pending, failed, storageError } = useOffline();

  useEffect(() => {
    void sync(client, true);
    let ticks = 0;
    const timer = setInterval(() => {
      if (AppState.currentState === 'active') void sync(client, false, ++ticks % 3 === 0);
    }, 10000);
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void sync(client, true);
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, [client]);

  if (!offline && !pending && !storageError) return null;
  const show = () => {
    if (!failed) return void sync(client, true);
    Alert.alert('Сервер отклонил операцию', [
      failed.url, failed.error, JSON.stringify(JSON.parse(failed.body), null, 2),
      'Очередь остановлена. Сохраните сведения для повторного ввода перед удалением.',
    ].join('\n'), [
      { text: 'Закрыть', style: 'cancel' },
      { text: 'Удалить из очереди', style: 'destructive', onPress: () => {
        removeJob(failed.key);
        void sync(client, true);
      } },
    ]);
  };
  return (
    <Pressable onPress={show} style={{ backgroundColor: '#774500', padding: 10, paddingBottom: 22 }}>
      <Text style={{ color: 'white', textAlign: 'center' }}>
        {[storageError && 'Ошибка хранения данных', offline && 'Офлайн · данные могут устареть',
          pending > 0 && `В очереди: ${pending}`, failed ? 'Ошибка · Подробнее' : 'Обновить'].filter(Boolean).join(' · ')}
      </Text>
    </Pressable>
  );
}
