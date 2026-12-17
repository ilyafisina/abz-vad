// node --test tests/offline.test.cjs (Node 22.13+)
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const axios = require('axios');

// Настоящие SQL и перехватчики Axios, вместо телефона — адаптер SQLite Node.
function phone() {
  const db = new DatabaseSync(':memory:');
  const storage = {
    execSync: sql => db.exec(sql),
    runSync: (sql, ...args) => db.prepare(sql).run(...args),
    getFirstSync: (sql, ...args) => db.prepare(sql).get(...args),
    getAllSync: (sql, ...args) => db.prepare(sql).all(...args),
    withTransactionSync: fn => { db.exec('BEGIN'); fn(); db.exec('COMMIT'); },
  };
  let token, refresh;
  const tokenStorage = {
    getAccessToken: async () => token,
    getRefreshToken: async () => refresh,
    setTokens: async (a, r) => { token = a; refresh = r; },
    clear: async () => { token = refresh = null; },
  };
  const user = { id: 1, username: 'test', role: 'ADMIN', warehouses: [], isActive: true };
  function start() {
    const modules = new Map();
    function load(name, dir = path.join(__dirname, '../src')) {
      if (name === './local-db') return { openLocalDb: () => storage };
      if (name === '@/config/server') return { getApiUrl: () => 'http://test', loadServerUrl: async () => {} };
      if (name === '@/config/env') return { env: { requestTimeoutMs: 100 } };
      if (name === '@/services/token-storage') return { tokenStorage };
      if (!name.startsWith('.') && !name.startsWith('@/')) return require(name);
      const file = (name.startsWith('@/') ? path.join(__dirname, '../src', name.slice(2)) : path.join(dir, name)) + '.ts';
      if (!modules.has(file)) {
        const code = ts.transpileModule(readFileSync(file, 'utf8'), {
          compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
        }).outputText;
        const exports = {};
        modules.set(file, exports);
        new Function('require', 'exports', code)(id => load(id, path.dirname(file)), exports);
      }
      return modules.get(file);
    }
    const client = load('@/api/client');
    client.api.defaults.adapter = async config => ({
      config, status: 200, data: { data: config.url === '/auth/login'
        ? { user, accessToken: 'access', refreshToken: 'refresh' }
        : config.url === '/auth/me' ? user : [42] },
    });
    const auth = load('@/store/auth.store').useAuthStore;
    return { client, auth, offline: load('@/services/offline'), warehouse: load('@/store/warehouse.store').useWarehouseStore };
  }
  return { start, tokenStorage, user };
}

test('перезапуск без сети, кеш, очередь, смена пользователя и повторная отправка', async () => {
  const { start, user } = phone();
  const first = start();
  await first.auth.getState().login('test', 'pwd');
  await first.client.get('/stocks');
  const { client, offline, auth, warehouse } = start();
  await auth.getState().bootstrap();
  assert.equal(auth.getState().status, 'authenticated');
  assert.equal(offline.isOffline(), true);
  assert.deepEqual(await client.get('/stocks'), [42]);
  await assert.rejects(client.get('/stocks/2'), { code: 'CACHE_MISS' });
  await assert.rejects(client.post('/operations/expense', { qty: 3 }, client.idempotent('key')), client.QueuedError);
  warehouse.getState().setSelectedWarehouse(8);
  await auth.getState().logout();
  assert.equal(warehouse.getState().selectedWarehouseId, null);
  assert.equal(offline.savedUser(), null);
  offline.remember({ ...user, id: 2 });
  assert.equal(offline.useOffline.getState().pending, 0);
  assert.equal(offline.cached('/stocks'), undefined);
  const next = start();
  await next.auth.getState().login('test', 'pwd');
  const keys = [];
  await assert.rejects(next.offline.flush(async job => { keys.push(job.key); throw Error('timeout'); }, () => true));
  await next.offline.flush(async job => { keys.push(job.key); assert.equal(JSON.parse(job.body).qty, 3); }, () => false);
  assert.deepEqual(keys, ['key', 'key']);
  assert.equal(next.offline.useOffline.getState().pending, 0);
});

test('конфликт останавливает очередь и не приводит к повторной отправке', async () => {
  const { start } = phone();
  const { auth, offline, client } = start();
  await auth.getState().login('test', 'pwd');
  offline.markOffline();
  for (const key of ['first', 'second']) {
    await assert.rejects(client.post('/operations/expense', {}, client.idempotent(key)), client.QueuedError);
  }
  await auth.getState().refreshUser();
  const sent = [];
  const send = async job => {
    sent.push(job.key);
    if (job.key === 'first') throw new client.ApiError('Недостаточно материала', 409, 'CONFLICT');
  };
  await offline.flush(send, client.temporary);
  await offline.flush(send, client.temporary);
  assert.deepEqual(sent, ['first']);
  assert.equal(offline.useOffline.getState().failed.error, 'Недостаточно материала');
  offline.removeJob('first');
  await offline.flush(send, client.temporary);
  assert.deepEqual(sent, ['first', 'second']);
});

test('сбой refresh сохраняет сессию, подтверждённый 401 завершает её', async t => {
  const { start, tokenStorage } = phone();
  const { auth, client } = start();
  await auth.getState().login('test', 'pwd');
  const denied = config => new axios.AxiosError('401', 'ERR_BAD_REQUEST', config, null, { status: 401 });
  client.api.defaults.adapter = async config => { throw denied(config); };
  const refresh = t.mock.method(axios, 'post', async () => { throw new axios.AxiosError('timeout'); });
  await assert.rejects(auth.getState().refreshUser(), { code: 'NETWORK_ERROR' });
  assert.equal(await tokenStorage.getAccessToken(), 'access');
  refresh.mock.mockImplementation(async () => { throw denied({}); });
  await assert.rejects(auth.getState().refreshUser());
  assert.equal(auth.getState().status, 'unauthenticated');
  assert.equal(await tokenStorage.getAccessToken(), null);
});
