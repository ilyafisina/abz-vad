import { create } from 'zustand';

import { authApi } from '@/api/auth.api';
import { setUnauthorizedHandler } from '@/api/client';
import { loadServerUrl } from '@/config/server';
import { endSession, isOffline, markOffline, remember, savedUser, sessionId, useOffline } from '@/services/offline';
import { useWarehouseStore } from './warehouse.store';
import { useScanStore } from './scan.store';
import { tokenStorage } from '@/services/token-storage';
import type { User } from '@/types';

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  status: AuthStatus;
  user: User | null;
  /** Восстановление сессии при запуске: токен из SecureStore → /auth/me. */
  bootstrap: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  /** Локальный сброс сессии без запроса на сервер (истёкший токен). */
  reset: () => Promise<void>;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'idle',
  user: null,

  bootstrap: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading' });
    const current = sessionId();
    try {
      await loadServerUrl();
      if (await tokenStorage.getAccessToken()) {
        const saved = savedUser();
        if (saved?.isActive) {
          remember(saved);
          markOffline();
          set({ status: 'authenticated', user: saved });
          return;
        }
        const user = await authApi.me();
        if (current !== sessionId()) return;
        remember(user);
        set({ status: 'authenticated', user });
        return;
      }
    } catch {
      // Не удаляем токены при сетевой ошибке во время первого запуска после обновления.
      if (current !== sessionId()) return;
    }
    set({ status: 'unauthenticated', user: null });
  },

  login: async (username, password) => {
    const { accessToken, refreshToken, user } = await authApi.login(username, password);
    endSession();
    await tokenStorage.setTokens(accessToken, refreshToken);
    remember(user);
    set({ status: 'authenticated', user });
  },

  logout: async () => {
    try {
      if (!isOffline()) await authApi.logout(await tokenStorage.getRefreshToken());
    } catch {
      // Сессию всё равно завершаем локально.
    }
    await get().reset();
  },

  refreshUser: async () => {
    const current = sessionId();
    const user = await authApi.me();
    if (current !== sessionId()) return;
    if (user.id !== get().user?.id || !user.isActive) return get().reset();
    if (remember(user)) useWarehouseStore.getState().setSelectedWarehouse(null);
    useOffline.setState({ offline: false });
    set({ user });
  },

  reset: async () => {
    endSession();
    useWarehouseStore.getState().setSelectedWarehouse(null);
    useScanStore.getState().setLastScan(null);
    await tokenStorage.clear();
    set({ status: 'unauthenticated', user: null });
  },
}));

setUnauthorizedHandler(() => {
  void useAuthStore.getState().reset();
});

export const useCurrentUser = () => useAuthStore((s) => s.user);
export const useRole = () => useAuthStore((s) => s.user?.role);
