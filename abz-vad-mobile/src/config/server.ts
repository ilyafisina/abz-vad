import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import { env } from './env';

/**
 * Адрес сервера, который пользователь может изменить в приложении (экран входа → «Сервер»).
 * Нужен, потому что релизный APK собирается один, а сервер у каждого свой
 * (компьютер в локальной сети, учебный стенд, продуктивный сервер).
 */
const KEY = 'abzvad.serverUrl';
const API_PATH = '/api/v1';

let current: string = env.apiUrl;

export const getApiUrl = () => current;
export const getDefaultApiUrl = () => env.apiUrl;

/**
 * «192.168.1.10:3000» → «http://192.168.1.10:3000/api/v1».
 * Возвращает null, если адрес некорректен.
 */
export function normalizeServerUrl(input: string): string | null {
  let v = input.trim();
  if (!v) return null;
  if (!/^https?:\/\//i.test(v)) v = `http://${v}`;
  try {
    const u = new URL(v);
    if (!u.hostname) return null;
    const path = u.pathname.replace(/\/+$/, '');
    return `${u.protocol}//${u.host}${path && path !== '' ? path : API_PATH}`;
  } catch {
    return null;
  }
}

const read = () => (Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(KEY));

/** Читает сохранённый адрес при запуске приложения. */
export async function loadServerUrl(): Promise<string> {
  const saved = await read();
  if (saved) current = saved;
  return current;
}

/** Сохраняет адрес сервера; пустое значение — вернуть адрес по умолчанию. */
export async function saveServerUrl(url: string | null): Promise<string> {
  if (!url) {
    current = env.apiUrl;
    if (Platform.OS !== 'web') await SecureStore.deleteItemAsync(KEY);
  } else {
    current = url;
    if (Platform.OS !== 'web') await SecureStore.setItemAsync(KEY, url);
  }
  return current;
}
