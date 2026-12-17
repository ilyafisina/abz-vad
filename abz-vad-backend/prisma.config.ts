import 'dotenv/config';
import { defineConfig, env } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: env('DATABASE_URL'),
    // Служебная база для `prisma migrate dev` — нужна, когда у пользователя БД нет права CREATE DATABASE.
    shadowDatabaseUrl: process.env.SHADOW_DATABASE_URL,
  },
});
