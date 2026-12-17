import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Токены хранятся только в SecureStore (ТЗ, п. 5.1). Пароли не сохраняются.
 * На web SecureStore недоступен — используем память (только для отладки).
 */
const ACCESS_KEY = 'abzvad.accessToken';
const REFRESH_KEY = 'abzvad.refreshToken';

const memory = new Map<string, string>();
const isWeb = Platform.OS === 'web';

async function getItem(key: string) {
  return isWeb ? (memory.get(key) ?? null) : SecureStore.getItemAsync(key);
}
async function setItem(key: string, value: string) {
  if (isWeb) memory.set(key, value);
  else await SecureStore.setItemAsync(key, value);
}
async function deleteItem(key: string) {
  if (isWeb) memory.delete(key);
  else await SecureStore.deleteItemAsync(key);
}

export const tokenStorage = {
  getAccessToken: () => getItem(ACCESS_KEY),
  getRefreshToken: () => getItem(REFRESH_KEY),
  async setTokens(accessToken: string, refreshToken?: string | null) {
    await setItem(ACCESS_KEY, accessToken);
    if (refreshToken) await setItem(REFRESH_KEY, refreshToken);
  },
  async clear() {
    await Promise.all([deleteItem(ACCESS_KEY), deleteItem(REFRESH_KEY)]);
  },
};
