import type { User } from '@/types';

import { get, post } from './client';

export interface LoginResponse {
  accessToken: string;
  refreshToken?: string;
  user: User;
}

export const authApi = {
  login: (username: string, password: string) =>
    post<LoginResponse>('/auth/login', { username, password }),
  logout: (refreshToken?: string | null) => post<void>('/auth/logout', refreshToken ? { refreshToken } : {}),
  me: () => get<User>('/auth/me', { timeout: 5000 }),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<void>('/auth/change-password', { currentPassword, newPassword }),
};
