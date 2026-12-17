import bcrypt from 'bcryptjs';
import type { z } from 'zod';

import { prisma } from '../../config/database.js';
import type { RoleName } from '../../../generated/prisma/client.js';
import { audit } from '../../services/audit.service.js';
import { mapUser, userInclude } from '../../services/mappers.js';
import type { AuthUser } from '../../types/express.js';
import { errors } from '../../utils/http.js';
import { pageArgs } from '../../utils/pagination.js';
import { BCRYPT_ROUNDS } from '../auth/auth.service.js';
import type { createUserSchema, updateUserSchema } from './users.schema.js';

export async function list(p: { page: number; pageSize: number; search?: string }) {
  const where = p.search
    ? { OR: [{ fullName: { contains: p.search } }, { username: { contains: p.search } }] }
    : {};
  const [items, total] = await Promise.all([
    prisma.user.findMany({ where, include: userInclude, orderBy: { fullName: 'asc' }, ...pageArgs(p) }),
    prisma.user.count({ where }),
  ]);
  return { items: items.map(mapUser), meta: { page: p.page, pageSize: p.pageSize, total } };
}

export async function byId(id: number) {
  const user = await prisma.user.findUnique({ where: { id }, include: userInclude });
  if (!user) throw errors.notFound('Пользователь');
  return mapUser(user);
}

async function roleId(name: RoleName) {
  const role = await prisma.role.findUnique({ where: { name } });
  if (!role) throw errors.badRequest('Роль не найдена');
  return role.id;
}

export async function create(actor: AuthUser, input: z.output<typeof createUserSchema>, ip?: string) {
  const exists = await prisma.user.findUnique({ where: { username: input.username } });
  if (exists) throw errors.conflict('Пользователь с таким логином уже существует');

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: input.fullName,
        username: input.username,
        passwordHash: await bcrypt.hash(input.password, BCRYPT_ROUNDS),
        roleId: await roleId(input.role),
        phone: input.phone,
        email: input.email,
      },
      include: userInclude,
    });
    const { password: _omit, ...logged } = input;
    await audit(tx, { userId: actor.id, action: 'USER_CREATED', entityType: 'USER', entityId: user.id, newValues: logged, ipAddress: ip });
    return mapUser(user);
  });
}

export async function update(actor: AuthUser, id: number, input: z.output<typeof updateUserSchema>, ip?: string) {
  const before = await prisma.user.findUnique({ where: { id } });
  if (!before) throw errors.notFound('Пользователь');

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id },
      data: {
        fullName: input.fullName,
        phone: input.phone,
        email: input.email,
        passwordHash: input.password ? await bcrypt.hash(input.password, BCRYPT_ROUNDS) : undefined,
      },
      include: userInclude,
    });
    if (input.password) {
      await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    }
    await audit(tx, {
      userId: actor.id,
      action: input.password ? 'USER_UPDATED_WITH_PASSWORD_RESET' : 'USER_UPDATED',
      entityType: 'USER',
      entityId: id,
      oldValues: { fullName: before.fullName, phone: before.phone, email: before.email },
      newValues: { fullName: user.fullName, phone: user.phone, email: user.email },
      ipAddress: ip,
    });
    return mapUser(user);
  });
}

export async function setStatus(actor: AuthUser, id: number, isActive: boolean, ip?: string) {
  if (actor.id === id && !isActive) throw errors.badRequest('Нельзя заблокировать собственную учётную запись');
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id } });
    if (!before) throw errors.notFound('Пользователь');
    const user = await tx.user.update({ where: { id }, data: { isActive }, include: userInclude });
    if (!isActive) await tx.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(tx, {
      userId: actor.id,
      action: isActive ? 'USER_ACTIVATED' : 'USER_BLOCKED',
      entityType: 'USER',
      entityId: id,
      oldValues: { isActive: before.isActive },
      newValues: { isActive },
      ipAddress: ip,
    });
    return mapUser(user);
  });
}

export async function setRole(actor: AuthUser, id: number, role: RoleName, ip?: string) {
  if (actor.id === id && role !== 'ADMIN') throw errors.badRequest('Нельзя снять с себя роль администратора');
  const newRoleId = await roleId(role);
  return prisma.$transaction(async (tx) => {
    const before = await tx.user.findUnique({ where: { id }, include: { role: true } });
    if (!before) throw errors.notFound('Пользователь');
    const user = await tx.user.update({ where: { id }, data: { roleId: newRoleId }, include: userInclude });
    await audit(tx, { userId: actor.id, action: 'USER_ROLE_CHANGED', entityType: 'USER', entityId: id, oldValues: { role: before.role.name }, newValues: { role }, ipAddress: ip });
    return mapUser(user);
  });
}

export async function setWarehouses(actor: AuthUser, id: number, warehouseIds: number[], ip?: string) {
  const unique = [...new Set(warehouseIds)];
  const found = await prisma.warehouse.count({ where: { id: { in: unique } } });
  if (found !== unique.length) throw errors.badRequest('Некоторые склады не найдены');

  return prisma.$transaction(async (tx) => {
    const before = await tx.userWarehouse.findMany({ where: { userId: id }, select: { warehouseId: true } });
    if (!(await tx.user.findUnique({ where: { id } }))) throw errors.notFound('Пользователь');
    await tx.userWarehouse.deleteMany({ where: { userId: id } });
    if (unique.length) await tx.userWarehouse.createMany({ data: unique.map((warehouseId) => ({ userId: id, warehouseId })) });
    await audit(tx, {
      userId: actor.id,
      action: 'USER_WAREHOUSES_CHANGED',
      entityType: 'USER',
      entityId: id,
      oldValues: { warehouseIds: before.map((b) => b.warehouseId) },
      newValues: { warehouseIds: unique },
      ipAddress: ip,
    });
    const user = await tx.user.findUniqueOrThrow({ where: { id }, include: userInclude });
    return mapUser(user);
  });
}
