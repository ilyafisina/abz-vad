import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

import { authenticate } from '../../middleware/auth.middleware.js';
import { validate } from '../../middleware/validate.middleware.js';
import * as c from './auth.controller.js';
import { changePasswordSchema, loginSchema, logoutSchema, refreshSchema } from './auth.schema.js';

/** Ограничение попыток входа (ТЗ, п. 13.9): 10 попыток за 15 минут на IP + логин. */
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  // ipKeyGenerator группирует IPv6 по подсети /56 — нельзя обойти лимит сменой адреса.
  keyGenerator: (req) => `${ipKeyGenerator(req.ip ?? '')}:${String(req.body?.username ?? '').toLowerCase()}`,
  skipSuccessfulRequests: true,
  handler: (_req, res) =>
    res.status(429).json({
      success: false,
      error: { code: 'TOO_MANY_ATTEMPTS', message: 'Слишком много попыток входа. Повторите через 15 минут.' },
    }),
});

export const authRouter = Router();

authRouter.post('/login', loginLimiter, validate({ body: loginSchema }), c.login);
authRouter.post('/refresh', validate({ body: refreshSchema }), c.refresh);
authRouter.post('/logout', authenticate, validate({ body: logoutSchema }), c.logout);
authRouter.get('/me', authenticate, c.me);
authRouter.post('/change-password', authenticate, validate({ body: changePasswordSchema }), c.changePassword);
