import { createHash, randomBytes } from 'node:crypto';

import bcrypt from 'bcryptjs';

import { prisma } from '../../config/database.js';
import { env } from '../../config/env.js';
import { signAccessToken } from '../../config/jwt.js';
import { audit } from '../../services/audit.service.js';
import { mapUser, userInclude } from '../../services/mappers.js';
import { errors } from '../../utils/http.js';

export const BCRYPT_ROUNDS = 12;

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

// Хеш-заглушка: сравнение выполняется даже для несуществующего логина,
// чтобы по времени ответа нельзя было определить, существует ли пользователь.
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', BCRYPT_ROUNDS);

async function issueTokens(userId: number) {
  const refreshToken = randomBytes(48).toString('base64url');
  const expiresAt = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  await prisma.refreshToken.create({ data: { userId, tokenHash: hashToken(refreshToken), expiresAt } });
  return { accessToken: signAccessToken(userId), refreshToken };
}

export async function login(username: string, password: string, ip?: string) {
  const user = await prisma.user.findUnique({ where: { username }, include: userInclude });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

  if (!user || !valid) {
    await audit(prisma, { userId: user?.id ?? null, action: 'AUTH_LOGIN_FAILED', entityType: 'USER', entityId: user?.id, newValues: { username }, ipAddress: ip });
    throw errors.unauthorized('Неверный логин или пароль');
  }
  if (!user.isActive) {
    await audit(prisma, { userId: user.id, action: 'AUTH_LOGIN_BLOCKED', entityType: 'USER', entityId: user.id, ipAddress: ip });
    throw errors.forbidden('Учётная запись заблокирована. Обратитесь к администратору.');
  }

  const tokens = await issueTokens(user.id);
  await audit(prisma, { userId: user.id, action: 'AUTH_LOGIN', entityType: 'USER', entityId: user.id, ipAddress: ip });
  return { ...tokens, user: mapUser(user) };
}

/** Ротация refresh-токена: старый отзывается, выдаётся новая пара. */
export async function refresh(refreshToken: string) {
  const record = await prisma.refreshToken.findUnique({
    where: { tokenHash: hashToken(refreshToken) },
    include: { user: { select: { isActive: true } } },
  });
  if (!record || record.revokedAt || record.expiresAt < new Date() || !record.user.isActive) {
    // Повторное использование отозванного токена — признак кражи: отзываем все сессии.
    if (record?.revokedAt) {
      await prisma.refreshToken.updateMany({ where: { userId: record.userId, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    throw errors.unauthorized('Сессия истекла. Войдите снова.');
  }
  const revoked = await prisma.refreshToken.updateMany({
    where: { id: record.id, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  if (revoked.count !== 1) throw errors.unauthorized('Сессия истекла. Войдите снова.');
  return issueTokens(record.userId);
}

export async function logout(userId: number, refreshToken?: string, ip?: string) {
  await prisma.refreshToken.updateMany({
    where: refreshToken ? { userId, tokenHash: hashToken(refreshToken), revokedAt: null } : { userId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  await audit(prisma, { userId, action: 'AUTH_LOGOUT', entityType: 'USER', entityId: userId, ipAddress: ip });
}

export async function me(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: userInclude });
  if (!user) throw errors.notFound('Пользователь');
  return mapUser(user);
}

export async function changePassword(userId: number, currentPassword: string, newPassword: string, ip?: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user || !(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw errors.badRequest('Текущий пароль указан неверно');
  }
  if (currentPassword === newPassword) throw errors.badRequest('Новый пароль должен отличаться от текущего');

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash: await bcrypt.hash(newPassword, BCRYPT_ROUNDS) } });
    // После смены пароля все сессии завершаются.
    await tx.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, { userId, action: 'AUTH_PASSWORD_CHANGED', entityType: 'USER', entityId: userId, ipAddress: ip });
  });
}
