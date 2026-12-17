import Constants from 'expo-constants';

const API_PORT = 3000;
const API_PATH = '/api/v1';

/**
 * IP компьютера, с которого Metro раздаёт приложение (например, "192.168.31.186").
 * В Expo Go телефон уже подключён к этому компьютеру — значит, и API доступен там же.
 */
function devMachineHost(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as unknown as { expoGoConfig?: { debuggerHost?: string } }).expoGoConfig?.debuggerHost;
  const host = hostUri?.split(':')[0];
  return host && host !== 'localhost' && host !== '127.0.0.1' ? host : null;
}

const isLocalhost = (url: string) => /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url);

/**
 * Адрес API:
 *  1. EXPO_PUBLIC_API_URL, если задан и это не localhost (продакшен, отдельный сервер);
 *  2. в разработке — IP компьютера с Metro + порт API (работает без .env и при смене IP);
 *  3. запасной вариант — localhost (эмулятор iOS / web).
 */
function resolveApiUrl(): string {
  const configured = process.env.EXPO_PUBLIC_API_URL;
  if (configured && !isLocalhost(configured)) return configured;
  if (__DEV__) {
    const host = devMachineHost();
    if (host) return `http://${host}:${API_PORT}${API_PATH}`;
  }
  return configured ?? `http://localhost:${API_PORT}${API_PATH}`;
}

/**
 * Публичная конфигурация клиента. Секреты сюда класть нельзя (ТЗ, п. 13):
 * всё, что начинается с EXPO_PUBLIC_, попадает в бандл приложения.
 */
export const env = {
  apiUrl: resolveApiUrl(),
  requestTimeoutMs: 15_000,
  appVersion: Constants.expoConfig?.version ?? '1.0.0',
} as const;
