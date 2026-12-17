import { openDatabaseSync } from 'expo-sqlite';

export const openLocalDb = () => openDatabaseSync('abz-offline.db');
