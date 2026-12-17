import type { Request, Response } from 'express';

import { ok } from '../../utils/http.js';
import * as service from './auth.service.js';

export async function login(req: Request, res: Response) {
  const { username, password } = req.valid.body;
  ok(res, await service.login(username, password, req.ip));
}

export async function refresh(req: Request, res: Response) {
  ok(res, await service.refresh(req.valid.body.refreshToken));
}

export async function logout(req: Request, res: Response) {
  await service.logout(req.user!.id, req.valid.body.refreshToken, req.ip);
  ok(res, null);
}

export async function me(req: Request, res: Response) {
  ok(res, await service.me(req.user!.id));
}

export async function changePassword(req: Request, res: Response) {
  const { currentPassword, newPassword } = req.valid.body;
  await service.changePassword(req.user!.id, currentPassword, newPassword, req.ip);
  ok(res, null);
}
