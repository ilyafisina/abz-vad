import jwt, { type SignOptions } from 'jsonwebtoken';

import { env } from './env.js';

export interface AccessPayload {
  sub: string;
  typ: 'access';
}

export function signAccessToken(userId: number): string {
  return jwt.sign({ typ: 'access' }, env.JWT_ACCESS_SECRET, {
    subject: String(userId),
    expiresIn: env.JWT_ACCESS_TTL as SignOptions['expiresIn'],
    algorithm: 'HS256',
  });
}

/** Возвращает id пользователя или null, если токен недействителен/истёк. */
export function verifyAccessToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] }) as jwt.JwtPayload;
    if (payload.typ !== 'access' || !payload.sub) return null;
    const id = Number(payload.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}
