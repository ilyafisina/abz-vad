import { networkInterfaces } from 'node:os';

import { createApp } from './app.js';
import { prisma } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './utils/logger.js';

/** Адреса в локальной сети — подсказка для настройки EXPO_PUBLIC_API_URL. */
function lanAddresses() {
  return Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i!.address);
}

async function main() {
  await prisma.$connect();
  const app = createApp();
  const server = app.listen(env.PORT, env.HOST, () => {
    logger.info(`АБЗ-ВАД API: http://localhost:${env.PORT}/api/v1  (документация: /api/docs)`);
    for (const ip of lanAddresses()) logger.info(`  для телефона: EXPO_PUBLIC_API_URL=http://${ip}:${env.PORT}/api/v1`);
  });

  const shutdown = async (signal: string) => {
    logger.info(`${signal}: остановка сервера`);
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

main().catch((err) => {
  logger.fatal({ err }, 'Не удалось запустить сервер. Проверьте, что MySQL запущен (npm run db:up) и DATABASE_URL верен.');
  process.exit(1);
});
