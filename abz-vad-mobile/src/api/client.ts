import axios, { AxiosError, type AxiosRequestConfig } from 'axios';

import { env } from '@/config/env';
import { getApiUrl } from '@/config/server';
import { tokenStorage } from '@/services/token-storage';
import type { ApiErrorBody, ApiResponse, Paginated } from '@/types';

/** Нормализованная ошибка API для единообразного отображения. */
export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly code: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

let onUnauthorized: (() => void) | null = null;
/** Регистрируется стором авторизации: автоматический выход при истечении сессии. */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

export const api = axios.create({
  baseURL: getApiUrl(),
  timeout: env.requestTimeoutMs,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

api.interceptors.request.use(async (config) => {
  // Адрес можно сменить в приложении без перезапуска.
  config.baseURL = getApiUrl();
  const token = await tokenStorage.getAccessToken();
  // Токен передаётся только в заголовке, никогда в URL (ТЗ, п. 13).
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await tokenStorage.getRefreshToken();
  if (!refreshToken) return null;
  try {
    const { data } = await axios.post<ApiResponse<{ accessToken: string; refreshToken?: string }>>(
      `${getApiUrl()}/auth/refresh`,
      { refreshToken },
      { timeout: env.requestTimeoutMs },
    );
    await tokenStorage.setTokens(data.data.accessToken, data.data.refreshToken);
    return data.data.accessToken;
  } catch {
    return null;
  }
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiErrorBody>) => {
    const original = error.config as (AxiosRequestConfig & { _retry?: boolean }) | undefined;
    const status = error.response?.status ?? null;
    const isAuthCall = original?.url?.includes('/auth/login') || original?.url?.includes('/auth/refresh');

    if (status === 401 && original && !original._retry && !isAuthCall) {
      original._retry = true;
      refreshPromise ??= refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
      const newToken = await refreshPromise;
      if (newToken) {
        original.headers = { ...original.headers, Authorization: `Bearer ${newToken}` };
        return api.request(original);
      }
      onUnauthorized?.();
    }

    return Promise.reject(toApiError(error));
  },
);

function toApiError(error: AxiosError<ApiErrorBody>): ApiError {
  if (!error.response) {
    const message =
      error.code === 'ECONNABORTED'
        ? 'Сервер не ответил вовремя. Проверьте соединение.'
        : `Нет соединения с сервером (${getApiUrl()}). Проверьте, что сервер запущен, телефон в той же Wi-Fi сети, а адрес сервера указан верно (экран входа → «Сервер»).`;
    return new ApiError(message, null, 'NETWORK_ERROR');
  }
  const body = error.response.data;
  const status = error.response.status;
  const fallback: Record<number, string> = {
    400: 'Некорректные данные запроса.',
    401: 'Сессия истекла. Войдите снова.',
    403: 'Недостаточно прав для выполнения действия.',
    404: 'Объект не найден.',
    409: 'Конфликт данных. Обновите информацию и повторите.',
    429: 'Слишком много попыток. Повторите позже.',
  };
  return new ApiError(
    body?.error?.message ?? fallback[status] ?? 'Ошибка сервера. Повторите позже.',
    status,
    body?.error?.code ?? `HTTP_${status}`,
    body?.error?.details,
  );
}

/** Хелперы, разворачивающие единый формат ответа { success, data, meta }. */
export async function get<T>(url: string, config?: AxiosRequestConfig): Promise<T> {
  const { data } = await api.get<ApiResponse<T>>(url, config);
  return data.data;
}

export async function getPaginated<T>(url: string, config?: AxiosRequestConfig): Promise<Paginated<T>> {
  const { data } = await api.get<ApiResponse<T[]>>(url, config);
  return { items: data.data, meta: data.meta };
}

export async function post<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const { data } = await api.post<ApiResponse<T>>(url, body, config);
  return data.data;
}

export async function patch<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const { data } = await api.patch<ApiResponse<T>>(url, body, config);
  return data.data;
}

export async function put<T>(url: string, body?: unknown, config?: AxiosRequestConfig): Promise<T> {
  const { data } = await api.put<ApiResponse<T>>(url, body, config);
  return data.data;
}

/** Заголовок идемпотентности для критичных операций (ТЗ, п. 14.2). */
export function idempotent(key: string): AxiosRequestConfig {
  return { headers: { 'Idempotency-Key': key } };
}
