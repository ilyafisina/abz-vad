import { create } from 'zustand';

import { getApiUrl } from '@/config/server';
import type { User } from '@/types';

import { openLocalDb } from './local-db';

export interface Job {
  key: string;
  url: string;
  body: string;
  error: string | null;
}

function init() {
  const db = openLocalDb();
  db?.execSync(`
    CREATE TABLE IF NOT EXISTS profile(server TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS cache(path TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS jobs(owner TEXT, key TEXT UNIQUE, url TEXT, body TEXT, error TEXT);
  `);
  return db;
}

let db: ReturnType<typeof init>;
let storageError = false;
try {
  db = init();
} catch (error) {
  storageError = true;
  console.warn('Локальное хранилище недоступно', error);
}

export const useOffline = create(() => ({
  offline: false,
  pending: 0,
  failed: null as Job | null,
  storageError,
}));

let owner = '';
let generation = 0;
export const sessionId = () => generation;
export const isOffline = () => useOffline.getState().offline;
export const markOffline = () => useOffline.setState({ offline: true });

function safe<T>(fn: () => T) {
  try {
    return fn();
  } catch {
    useOffline.setState({ storageError: true });
    return undefined;
  }
}

export function savedUser() {
  return safe(() => {
    const row = db?.getFirstSync<{ data: string }>('SELECT data FROM profile WHERE server=?', getApiUrl());
    return row ? JSON.parse(row.data) as User : null;
  });
}

function permissions(user: User) {
  return JSON.stringify([user.id, user.username, user.role, user.warehouses.map(w => w.id).sort()]);
}

export function remember(user: User) {
  const previous = savedUser();
  const changed = !previous || permissions(previous) !== permissions(user);
  owner = JSON.stringify([getApiUrl(), user.id, user.username]);
  safe(() => db?.withTransactionSync(() => {
    if (changed) db?.execSync('DELETE FROM cache; DELETE FROM profile');
    db?.runSync('INSERT OR REPLACE INTO profile VALUES (?,?)', getApiUrl(), JSON.stringify(user));
  }));
  refreshJobs();
  return changed;
}

export function endSession() {
  generation++;
  owner = '';
  // Непереданные документы останутся только для повторного входа их автора.
  safe(() => db?.execSync('DELETE FROM profile; DELETE FROM cache'));
  useOffline.setState({ offline: false, pending: 0, failed: null });
}

export function cached<T>(path: string) {
  if (!owner) return;
  return safe(() => {
    const row = db?.getFirstSync<{ data: string }>('SELECT data FROM cache WHERE path=?', owner + path);
    if (row) return JSON.parse(row.data) as T;
  });
}

export function saveResponse(path: string, value: unknown) {
  if (!owner) return;
  safe(() => {
    db?.runSync('INSERT OR REPLACE INTO cache VALUES (?,?)', owner + path, JSON.stringify(value));
    db?.execSync('DELETE FROM cache WHERE rowid IN (SELECT rowid FROM cache ORDER BY rowid DESC LIMIT -1 OFFSET 400)');
  });
}

function refreshJobs() {
  safe(() => {
    const head = db?.getFirstSync<Job>('SELECT * FROM jobs WHERE owner=? ORDER BY rowid LIMIT 1', owner);
    const count = db?.getFirstSync<{ n: number }>('SELECT count(*) AS n FROM jobs WHERE owner=?', owner);
    useOffline.setState({ pending: count?.n ?? 0, failed: head?.error ? head : null });
  });
}

export function enqueue(key: string, url: string, body: unknown) {
  if (!owner || !db) return false;
  const result = db.runSync('INSERT INTO jobs(owner,key,url,body) VALUES (?,?,?,?)',
    owner, key, url, JSON.stringify(body ?? null));
  refreshJobs();
  return result.changes === 1;
}

export function removeJob(key: string) {
  db?.runSync('DELETE FROM jobs WHERE owner=? AND key=?', owner, key);
  refreshJobs();
}

export async function flush(send: (job: Job) => Promise<void>, temporary: (error: unknown) => boolean) {
  const current = generation;
  while (owner && generation === current) {
    const job = db?.getFirstSync<Job>('SELECT * FROM jobs WHERE owner=? ORDER BY rowid LIMIT 1', owner);
    if (!job || job.error) break;
    try {
      await send(job);
    } catch (error) {
      if (generation !== current || temporary(error)) throw error;
      db?.runSync('UPDATE jobs SET error=? WHERE key=?', error instanceof Error ? error.message : 'Ошибка', job.key);
      refreshJobs();
      break;
    }
    if (generation === current) removeJob(job.key);
  }
}
