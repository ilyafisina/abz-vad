import { useEffect, useState } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { SyncStatus } from '@/components/SyncStatus';
import { ApiError } from '@/api/client';
import { useAuthStore } from '@/store/auth.store';
import { useTheme } from '@/theme';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Не повторяем запросы при ошибках прав/валидации — только сетевые/5xx.
        retry: (count, error) =>
          count < 2 && (!(error instanceof ApiError) ||
            (error.code !== 'CACHE_MISS' && (error.status === null || error.status >= 500))),
      },
      mutations: { retry: false },
    },
  });
}

export default function RootLayout() {
  const [queryClient] = useState(createQueryClient);
  const { colors, isDark } = useTheme();
  const status = useAuthStore((s) => s.status);
  const bootstrap = useAuthStore((s) => s.bootstrap);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    // При выходе очищаем кеш, чтобы данные одного пользователя не увидел другой.
    if (status === 'unauthenticated') queryClient.clear();
  }, [status, queryClient]);

  const isAuthed = status === 'authenticated';

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <QueryClientProvider client={queryClient}>
          <StatusBar style={isDark ? 'light' : 'dark'} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }}>
            <Stack.Screen name="index" />
            <Stack.Protected guard={!isAuthed}>
              <Stack.Screen name="(auth)" />
            </Stack.Protected>
            <Stack.Protected guard={isAuthed}>
              <Stack.Screen name="(app)" />
            </Stack.Protected>
          </Stack>
          {isAuthed && <SyncStatus />}
        </QueryClientProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
