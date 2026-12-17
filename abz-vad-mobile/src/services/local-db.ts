import type { SQLiteDatabase } from 'expo-sqlite';

// Веб-отладка работает без постоянного хранилища.
export const openLocalDb = (): SQLiteDatabase | null => null;
