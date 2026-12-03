import { create } from 'zustand';

import { authApi } from '@/api/auth.api';
import { setUnauthorizedHandler } from '@/api/client';
import { loadServerUrl } from '@/config/server';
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
    await loadServerUrl(); // адрес сервера, сохранённый пользователем
    const token = await tokenStorage.getAccessToken();
    if (!token) {
      set({ status: 'unauthenticated', user: null });
      return;
    }
    try {
      const user = await authApi.me();
      set({ status: 'authenticated', user });
    } catch {
      await tokenStorage.clear();
      set({ status: 'unauthenticated', user: null });
    }
  },

  login: async (username, password) => {
    const { accessToken, refreshToken, user } = await authApi.login(username, password);
    await tokenStorage.setTokens(accessToken, refreshToken);
    set({ status: 'authenticated', user });
  },

  logout: async () => {
    try {
      await authApi.logout(await tokenStorage.getRefreshToken());
    } catch {
      // Сессию всё равно завершаем локально.
    }
    await get().reset();
  },

  refreshUser: async () => {
    const user = await authApi.me();
    set({ user });
  },

  reset: async () => {
    await tokenStorage.clear();
    set({ status: 'unauthenticated', user: null });
  },
}));

setUnauthorizedHandler(() => {
  void useAuthStore.getState().reset();
});

export const useCurrentUser = () => useAuthStore((s) => s.user);
export const useRole = () => useAuthStore((s) => s.user?.role);
